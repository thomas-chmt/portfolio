import type { Input } from '../input'
import { clamp, damp, wrapAngle } from '../world/math'
import { boosts, KAIJU, LOOP, loopPoint, pads, PORTALS } from '../world/layout'
import { deepSnow, glideAt, onPiste } from '../world/snow-ground'
import { DOCKS, edgeDist, homeOf, inSea, WATER } from '../world/plan'
import { terrainHeight } from '../world/terrain'
import { inTown } from '../world/town'
import { ceilingHeight, groundHeight, HEAD, hitsPost } from '../world/world'

export const STEP = 1 / 120

/** Tous les réglages de sensation de conduite sont ici. */
export const TUNING = {
  gravity: 13,
  maxSpeed: 11,
  sprintSpeed: 15.5,
  /** Vitesse tenue au-delà de 88 km/h, tant qu'on pédale. */
  timeSpeed: 27,
  pedal: 7.5,
  brake: 13,
  drag: 0.008,
  rolling: 0.35,
  turn: 2.7,
  hopMin: 3.4,
  hopCharge: 2.8,
  spinRate: 4.6,
  flipRate: 6.4,
  crashWall: 10,
  crashImpact: 17,
  /** À la réception : écart d'inclinaison au plus (radians), et part de la vitesse qui doit être dans l'axe. */
  crashTilt: 1.15,
  crashSkew: 0.42,
  /** Dérapage, frein et accélérateur ensemble : angle au plus (radians), 0 pour un vélo. */
  drift: 0,
  /** Marche maximale (m) que la roue avale sans être bloquée. */
  maxStep: 0.32,
  /** Catamaran : vitesses, poussée, et tenue de cap (plus c'est bas, plus il dérape). */
  sail: 13,
  sailSprint: 19,
  thrust: 8,
  keel: 1.9,
}

const WHEEL = 0.58
/** Le monstre, à sa place dans la baie. */
const BEAST = { x: KAIJU.x + DOCKS.x, z: KAIJU.z + DOCKS.z }
export const CRASH_TIME = 3

/** `flat` : simple saut sur place, sans tremplin ni dénivelé. */
export interface Landing { air: number; flip: number; spin: number; flat: boolean }

export class BikePhysics {
  x = 0; y = 0; z = 0
  yaw = 0; pitch = 0; lean = 0
  /** Vitesse le long de la pente quand le vélo est au sol. */
  speed = 0
  vx = 0; vy = 0; vz = 0
  grounded = true
  airTime = 0
  clearance = 0
  preload = 0
  steer = 0
  /** Temps restant avant de repartir (0 = pas de chute). */
  crashed = 0
  crashInfo = { vx: 0, vy: 0, vz: 0, wall: false }
  /** Décalages purement visuels, amortis à chaque pas. */
  stepOffset = 0
  revert = 0
  compress = 0

  onLand: (l: Landing) => void = () => {}
  onCrash: () => void = () => {}
  /** Trampoline, accélérateur, looping réussi. */
  onEvent: (e: 'hop' | 'bounce' | 'boost' | 'loop' | 'portal' | 'splash' | 'ashore') => void = () => {}

  /** Vrai sur l'eau : le vélo est un catamaran. `sliding` : il finit sa glissade sur la pente avant de redevenir vélo. */
  boat = false
  sliding = 0
  private deflect = 1
  /** Géant : il saute plus haut. */
  power = 1
  /** Dans le labyrinthe, c'est lui qui conduit : le vélo suit les couloirs au lieu de rouler librement. */
  rail: ((dt: number, input: Input) => void) | null = null

  /** Sur la neige et la glace : écart entre le cap du vélo et sa trajectoire. Toujours 0 ailleurs. */
  slip = 0
  /** En travers sur le bitume : frein et accélérateur ensemble, volant tourné. */
  drifting = false
  /** Vrai dans la descente enneigée : on est à skis, seule la pente fait avancer. */
  skis = false
  /** À skis, depuis combien de temps on pousse sans avancer. */
  private stall = 0
  /** L'altitude où on s'est arrêté : on n'en remonte que de trois mètres. */
  private stallY = 0

  /** Angle dans le looping, ou -1 quand on n'y est pas. */
  loop = -1
  private loopX = 0
  private boosting = false

  private spinVel = 0
  /** Hauteur de départ d'un saut à plat ; -Infinity si le relief ou un tremplin a aidé. */
  private hopFrom = -Infinity
  private flipVel = 0
  private spin = 0
  private flip = 0
  private flipArmed = { forward: false, back: false }
  private hopHeld = false
  private safe = { x: 0, y: 0, z: 0, yaw: 0 }
  private safeTimer = 0

  spawn(x: number, z: number, yaw: number, y = Infinity) {
    this.x = x; this.z = z; this.yaw = yaw
    this.y = groundHeight(x, z, y)
    this.pitch = this.slope()
    this.lean = this.speed = this.vx = this.vy = this.vz = 0
    this.airTime = this.preload = this.crashed = this.stepOffset = this.revert = this.compress = 0
    this.spinVel = this.flipVel = this.spin = this.flip = 0
    this.hopHeld = false
    this.loop = -1
    this.boosting = this.boat = false
    this.sliding = 0
    this.slip = 0
    this.drifting = false
    this.grounded = true
    this.safe = { x, y: this.y, z, yaw }
    this.safeTimer = 0
  }

  /** Où l'on revient après une chute. */
  mark(x: number, y: number, z: number, yaw: number) { this.safe = { x, y, z, yaw }; this.safeTimer = 0 }
  respawn() { this.spawn(this.safe.x, this.safe.z, this.safe.yaw, this.safe.y) }

  /** Soufflé en l'air par une explosion : on garde son élan, à soi d'en faire une figure. */
  launch(power: number) {
    if (this.crashed > 0 || this.loop >= 0 || !this.grounded) return false
    this.vx = Math.sin(this.yaw) * this.speed; this.vz = Math.cos(this.yaw) * this.speed; this.vy = power
    this.y += 0.05; this.grounded = false; this.airTime = 0
    this.spin = this.flip = this.spinVel = this.flipVel = 0
    this.flipArmed = { forward: false, back: false }
    return true
  }

  /** Déplacé par un autre rider, sans passer à travers les murs. */
  nudge(dx: number, dz: number) {
    if (this.crashed > 0 || this.loop >= 0 || this.rail) return
    if (this.boat) { if (!this.aground(this.x + dx, this.z + dz)) { this.x += dx; this.z += dz } return }
    this.move(dx, dz)
    if (!this.grounded) return
    const g = groundHeight(this.x, this.z, this.y)
    if (Math.abs(g - this.y) < 0.35) this.y = g // plus bas que ça, le prochain pas le fera tomber
  }

  /** Renversé par plus gros que soi. Faux si on n'était pas en état de l'être. */
  knock() {
    if (this.crashed > 0 || this.loop >= 0 || this.boat) return false
    this.crash()
    return true
  }

  /** Pente (radians) sous le vélo, en ignorant les bords francs. */
  private slope(): number {
    const sx = Math.sin(this.yaw) * WHEEL, sz = Math.cos(this.yaw) * WHEEL
    const c = groundHeight(this.x, this.z, this.y)
    let f = groundHeight(this.x + sx, this.z + sz, this.y) - c
    let r = c - groundHeight(this.x - sx, this.z - sz, this.y)
    const limit = WHEEL * 2.2
    if (Math.abs(f) > limit && Math.abs(r) > limit) return 0
    if (Math.abs(f) > limit) f = r
    if (Math.abs(r) > limit) r = f
    // À la lèvre d'un tremplin l'avant plonge d'un coup : on garde la pente de l'arrière.
    if (f < -0.4 && r > 0.1) f = r
    return Math.atan2(f + r, WHEEL * 2)
  }

  /** Le vélo s'arrête ici ; la chute elle-même est jouée par le ragdoll du modèle. */
  private crash(wall = false) {
    if (this.crashed > 0) return
    this.crashed = CRASH_TIME
    if (this.grounded) {
      this.vx = Math.sin(this.yaw) * this.speed
      this.vz = Math.cos(this.yaw) * this.speed
    }
    this.crashInfo = { vx: this.vx, vy: this.vy, vz: this.vz, wall }
    this.vx = this.vy = this.vz = this.speed = 0
    this.hopHeld = false
    this.preload = 0
    this.onCrash()
  }

  private blocked(x: number, z: number, dx: number, dz: number): boolean {
    if (edgeDist(x + dx, z + dz) < 0) return true
    // Marge de hauteur : on est arrêté juste avant que le passage devienne trop bas.
    const h1 = groundHeight(x + dx, z + dz, this.y, HEAD + 0.15)
    const h0 = Math.max(groundHeight(x, z, this.y), this.y)
    return h1 - h0 > TUNING.maxStep || hitsPost(x + dx, this.y, z + dz)
  }

  /** Déplacement horizontal avec collision ; renvoie la direction réellement libre. */
  private move(dx: number, dz: number): 'free' | 'slideX' | 'slideZ' | 'stopped' {
    const dir = this.speed < 0 && this.grounded ? -1 : 1
    const fx = Math.sin(this.yaw) * WHEEL * dir, fz = Math.cos(this.yaw) * WHEEL * dir
    const hit = (ax: number, az: number) =>
      this.blocked(this.x + fx, this.z + fz, ax, az) || this.blocked(this.x, this.z, ax, az)
    if (!hit(dx, dz)) { this.x += dx; this.z += dz; return 'free' }
    if (Math.abs(dx) > Math.abs(dz) && !hit(dx, 0)) { this.x += dx; return 'slideX' }
    if (Math.abs(dz) >= Math.abs(dx) && !hit(0, dz)) { this.z += dz; return 'slideZ' }
    return 'stopped'
  }

  step(dt: number, input: Input) {
    this.stepOffset *= Math.exp(-16 * dt)
    this.revert *= Math.exp(-9 * dt)
    this.compress = damp(this.compress, 0, 7, dt)

    if (this.crashed > 0) return this.stepCrashed(dt, input)

    if (this.loop >= 0) return this.stepLoop(dt)
    if (this.rail) return this.rail(dt, input)
    this.sliding = Math.max(0, this.sliding - dt)
    if (this.boat) return this.stepBoat(dt, input)

    this.steer = damp(this.steer, (input.left ? 1 : 0) - (input.right ? 1 : 0), 9, dt)

    // Bunny hop : on charge en maintenant, on saute en relâchant.
    const canHop = this.grounded || (this.airTime < 0.2 && this.clearance < 0.4)
    if (input.hop) {
      this.hopHeld = true
      this.preload = Math.min(1, this.preload + dt / 0.35)
    } else if (this.hopHeld) {
      this.hopHeld = false
      if (canHop) {
        const flat = this.vy < 1.5
        this.takeOff(Math.max(0, this.vy) + (TUNING.hopMin + TUNING.hopCharge * this.preload) * this.power)
        if (flat) this.hopFrom = this.y
        this.onEvent('hop')
      }
      this.preload = 0
    }

    if (this.grounded) this.stepGround(dt, input)
    else this.stepAir(dt, input)
  }

  private takeOff(vy: number) {
    if (this.grounded) {
      // Une partie de la vitesse est déjà verticale si on décolle d'un tremplin.
      const h = Math.sign(this.speed) * Math.sqrt(Math.max(0, this.speed ** 2 - Math.min(this.vy ** 2, this.speed ** 2 * 0.8)))
      this.vx = Math.sin(this.yaw - this.slip) * h
      this.vz = Math.cos(this.yaw - this.slip) * h
      this.slip = 0
      this.airTime = this.spin = this.flip = this.spinVel = this.flipVel = 0
      this.flipArmed = { forward: false, back: false }
    }
    this.vy = vy
    this.hopFrom = -Infinity
    this.grounded = false
  }

  private stepGround(dt: number, input: Input) {
    const T = TUNING
    const slope = this.slope()
    this.skis = onPiste(this.x, this.y, this.z, this.skis)
    const flying = T.timeSpeed > T.maxSpeed && input.forward && !this.skis && this.speed * 3.6 >= 88
    const max = flying ? T.timeSpeed : input.sprint ? T.sprintSpeed : T.maxSpeed

    this.drifting = T.drift > 0 && !this.skis && input.back && input.forward && this.speed > 6 && (Math.abs(this.steer) > 0.25 || Math.abs(this.slip) > 0.15)

    let acc = -T.gravity * Math.sin(slope)
    if (this.skis) acc += this.push(input, slope, dt)
    else if (input.forward && this.speed < max) acc += T.pedal * (1 - 0.75 * Math.max(0, this.speed / max)) * (input.sprint ? 1.25 : 1)
    if (this.drifting) acc -= T.pedal * 0.4 + this.speed * 0.12 + Math.abs(this.slip) * 5
    else if (input.back) acc -= this.speed > 0.3 ? T.brake : this.speed > -2.5 ? 4 : 0
    if (!flying) acc -= T.drag * this.speed * Math.abs(this.speed)
    this.speed += acc * dt
    const roll = (T.rolling + (!input.forward && !input.back && Math.abs(this.speed) < 0.6 ? 6 : 0)) * dt
    this.speed = Math.abs(this.speed) < roll ? 0 : this.speed - Math.sign(this.speed) * roll

    const snowy = this.glide(dt, input, this.turn(dt))

    // Près du bord du monde, le vélo tourne de lui-même vers le centre.
    if (edgeDist(this.x, this.z) < 6) {
      const h = homeOf(this.x, this.z), home = wrapAngle(Math.atan2(h.x - this.x, h.z - this.z) - this.yaw)
      if (Math.abs(home) > 0.9) this.yaw += Math.sign(home) * Math.min(4.5, 1 + Math.abs(this.speed) * 0.35) * dt
    }

    const oldGround = groundHeight(this.x, this.z, this.y), oldZ = this.z
    const d = this.speed * Math.cos(slope) * dt
    const result = this.move(Math.sin(this.yaw - this.slip) * d, Math.cos(this.yaw - this.slip) * d)
    if (result !== 'free') this.hitWall(result, dt)
    if (this.crashed > 0) return

    const ground = groundHeight(this.x, this.z, this.y)
    const rise = ground - oldGround
    const expected = Math.abs(d) * 2.2 + 0.03
    if (rise > expected) {
      // Marche ou trottoir : la roue l'avale, en perdant un peu de vitesse.
      this.stepOffset -= rise
      this.compress = Math.min(1, this.compress + rise)
      this.speed = Math.sign(this.speed) * Math.sqrt(Math.max(0.2, this.speed ** 2 - 2 * T.gravity * rise * 0.7))
      this.vy = 0
      this.y = ground
    } else {
      if (rise > -expected) this.vy = damp(this.vy, rise / dt, 30, dt)
      const ballistic = this.y + this.vy * dt - 0.5 * T.gravity * dt * dt
      if (ground < ballistic - 0.009) {
        this.takeOff(this.vy)
        this.y = ballistic
      } else {
        this.y = ground
      }
    }

    if (this.grounded && this.y < WATER - 0.3 && this.y > -8 && inSea(this.x, this.z)) return this.launchBoat()
    this.clearance = this.y - ground
    this.pitch += wrapAngle(slope - this.pitch) * (1 - Math.exp(-20 * dt))
    if (this.grounded) this.specials(oldZ)

    this.safeTimer += dt
    if (this.safeTimer > (snowy ? 0.7 : 2) && this.grounded && Math.abs(slope) < (snowy ? 0.8 : 0.12)) {
      this.safeTimer = 0
      this.safe = { x: this.x, y: this.y, z: this.z, yaw: this.yaw }
    }
  }

  /**
   * À skis, ni pédales ni moteur : une petite poussée de bâtons pour repartir à plat, trop faible pour grimper.
   * En descente, se mettre en boule fait gagner un peu ; en montée, l'élan s'épuise vite et on finit par reculer doucement.
   * Arrêté dans un creux, on remonte en canard, au pas : lent, et trois mètres au plus : assez pour en sortir, pas pour gravir la montagne.
   */
  private push(input: Input, slope: number, dt: number) {
    const v = this.speed
    this.stall = !input.forward || slope < -0.03 || v > 3 || (this.stall > 0 && this.y > this.stallY + 3) ? 0 : Math.abs(v) < 1 || this.stall > 1 ? this.stall + dt : 0
    if (this.stall <= 1) this.stallY = this.y
    if (this.stall > 1 && slope > -0.03) return TUNING.gravity * Math.sin(slope) + (2.4 - v) * 5
    const up = Math.sin(slope) * Math.sign(v)
    let acc = up > 0 && v > 0 ? -TUNING.gravity * up * 0.8 : 0
    if (input.forward) acc += v < 3.4 ? 2.3 * (1 - Math.max(0, v) / 3.4) : slope < -0.03 ? 0.6 : 0
    if (v < -2.5) acc += (-2.5 - v) * 6
    return acc
  }

  /** La neige : moins de frottement, moins de frein, et la trajectoire suit le guidon avec un temps de retard. */
  private glide(dt: number, input: Input, turned: number) {
    const g = this.y > -4 ? glideAt(this.x, this.z) : null // pas de neige dans le métro, dessous
    if (!g) {
      if (!TUNING.drift) { this.slip = 0; return false }
      // L'arrière part : le nez rentre dans le virage, la trajectoire suit plus lentement. Relâché, l'adhérence ramène la trajectoire vers le nez
      const was = this.slip
      if (this.drifting) { this.slip = damp(was, this.steer * TUNING.drift, 5, dt); this.yaw += this.slip - was + turned * 0.35 }
      else this.slip = Math.abs(was) < 0.01 ? 0 : damp(was, 0, 3.4, dt)
      return false
    }
    const v = this.speed, way = Math.sign(v)
    if (Math.abs(v) > 0.6) this.speed += way * (g.drag * v * v + g.roll + (input.back && v > 0.3 ? g.brake : 0)) * dt
    this.slip = clamp((this.slip + turned) * Math.exp(-g.hold * dt), -1, 1)
    return true
  }

  /** À l'eau : le vélo devient catamaran et garde son élan. */
  private launchBoat() {
    if (this.grounded) { this.vx = Math.sin(this.yaw) * this.speed; this.vz = Math.cos(this.yaw) * this.speed }
    else if (this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw) < 0) this.yaw += Math.PI
    this.boat = this.grounded = true
    this.sliding = this.preload = this.airTime = this.clearance = this.stepOffset = this.revert = 0
    this.hopHeld = this.boosting = false
    this.y = WATER; this.vy = 0
    this.pitch = wrapAngle(this.pitch) * 0.3
    this.compress = 1
    this.onEvent('splash')
  }

  /** Vrai si la coque ne peut pas être là : quai, cargo, plateformes, monstre, tours du large. */
  private aground(x: number, z: number) {
    if (!inSea(x, z) || (x - BEAST.x) ** 2 + (z - BEAST.z) ** 2 < 100 || inTown(x, WATER + 0.5, z, 0.3)) return true
    const land = terrainHeight(x, z)
    // Une plage ou une cale laisse passer ; le bord d'un quai, lui, est un mur. 8,6 m de tirant d'air : le mât ne passe pas sous les tremplins
    return groundHeight(x, z, WATER, 8.6) > Math.max(land, WATER) + 0.05
  }

  private stepBoat(dt: number, input: Input) {
    const T = TUNING, max = input.sprint ? T.sailSprint : T.sail
    this.steer = damp(this.steer, (input.left ? 1 : 0) - (input.right ? 1 : 0), 5, dt)
    let sx = Math.sin(this.yaw), sz = Math.cos(this.yaw), v = this.vx * sx + this.vz * sz
    // On tourne même presque à l'arrêt, pour ne jamais rester coincé contre un mur
    const rate = this.steer * 1.55 * clamp(0.45 + Math.abs(v) / 7, 0, 1) * (v < -0.5 ? -1 : 1)
    this.yaw += rate * dt
    sx = Math.sin(this.yaw); sz = Math.cos(this.yaw)
    v = this.vx * sx + this.vz * sz
    let side = this.vx * sz - this.vz * sx
    if (this.grounded) {
      if (input.forward && v < max) v += T.thrust * (1 - 0.7 * Math.max(0, v / max)) * dt
      if (input.back && v > -4) v -= (v > 0 ? 9 : 4) * dt
      v *= Math.exp(-(input.forward ? 0.08 : 0.4) * dt)
      side *= Math.exp(-T.keel * dt)
      if (input.hop) { this.hopHeld = true; this.preload = Math.min(1, this.preload + dt / 0.35) }
      else if (this.hopHeld) { this.hopHeld = false; this.vy = T.hopMin + T.hopCharge * this.preload; this.preload = 0; this.grounded = false; this.onEvent('hop') }
    }
    this.vx = sx * v + sz * side; this.vz = sz * v - sx * side

    // La coque fait 5 m : on teste l'avant et l'arrière, un axe après l'autre pour glisser le long des murs
    const hits = (x: number, z: number) => [2.2, 0, -1.8].some((d) => this.aground(x + sx * d, z + sz * d))
    const nx = this.x + this.vx * dt, nz = this.z + this.vz * dt
    if (!hits(nx, nz)) { this.x = nx; this.z = nz }
    else {
      if (Math.abs(v) > 4) this.compress = 0.6
      if (!hits(nx, this.z)) { this.x = nx; this.vz *= -0.35 }
      else if (!hits(this.x, nz)) { this.z = nz; this.vx *= -0.35 }
      else { this.vx *= -0.35; this.vz *= -0.35 }
      // La coque s'écarte du mur et l'avant dévie vers l'eau libre : pousser tout droit ne bloque jamais
      if (this.aground(this.x, this.z)) {
        // Tombé contre le quai, le milieu de la coque dedans : on dérive vers l'eau libre la plus proche
        let best = Infinity, bx = 0, bz = 0
        for (let i = 0; i < 8; i++) for (const d of [1, 2, 4, 9]) {
          const ax = Math.sin((i * Math.PI) / 4), az = Math.cos((i * Math.PI) / 4)
          if (d < best && !this.aground(this.x + ax * d, this.z + az * d)) { best = d; bx = ax; bz = az }
        }
        this.x += bx * 4 * dt; this.z += bz * 4 * dt
      }
      const bow = this.aground(this.x + sx * 2.6, this.z + sz * 2.6), push = (bow ? -2.5 : 2.5) * dt
      if (!this.aground(this.x + sx * push, this.z + sz * push)) { this.x += sx * push; this.z += sz * push }
      if (bow && Math.abs(this.steer) < 0.3) { // si on braque, c'est le joueur qui décide
        const free = (turn: number) => { let n = 0; for (const a of [0.5, 1, 1.5, 2]) { const y = this.yaw + a * turn; if (!this.aground(this.x + Math.sin(y) * 4, this.z + Math.cos(y) * 4)) n++ } return n }
        const l = free(1), r = free(-1)
        this.deflect = l === r ? this.deflect || 1 : l > r ? 1 : -1
        this.yaw += this.deflect * 2.4 * dt
      }
    }

    if (!this.grounded) {
      this.vy -= T.gravity * dt; this.y += this.vy * dt
      if (this.y <= WATER) { this.y = WATER; this.vy = 0; this.grounded = true; this.compress = 0.7 }
    }
    this.speed = this.vx * sx + this.vz * sz
    this.pitch = damp(this.pitch, clamp(this.speed / 19, 0, 1) * 0.1 + (this.grounded ? 0 : this.vy * 0.03), 4, dt)
    this.lean = damp(this.lean, -this.steer * clamp(this.speed / 13, -1, 1) * 0.2, 4, dt)

    // La pente est sous la coque : on glisse au sec, et le catamaran redevient vélo
    const land = terrainHeight(this.x, this.z)
    if (this.y <= land && this.grounded || land > this.y) {
      this.boat = false; this.sliding = 0.75
      this.y = land; this.grounded = true; this.vy = 0
      this.yaw = v < 0 ? this.yaw + Math.PI : this.yaw
      this.speed = Math.max(8, Math.abs(this.speed))
      this.lean = 0
      this.onEvent('ashore')
    }
  }

  private specials(oldZ: number) {
    // Portails : il faut rouler vers le mur.
    if (this.y < 1 && this.z < PORTALS.z + 1.5 && this.z > PORTALS.z && this.speed > 0.5 && Math.cos(this.yaw) < -0.4) {
      const gate = PORTALS.gates.find((g) => Math.abs(this.x - g.x) < 1.5)
      if (gate) {
        const v = Math.max(this.speed, 6)
        this.spawn(gate.to.x, gate.to.z, gate.to.yaw)
        this.speed = v
        this.onEvent('portal')
        return
      }
    }
    if (oldZ < LOOP.z && this.z >= LOOP.z && this.y < 1 && Math.abs(this.x - LOOP.x) < LOOP.half && Math.abs(wrapAngle(this.yaw)) < 0.6 && this.speed > 5) {
      this.loop = 0
      this.loopX = this.x
      return
    }
    for (const p of pads) {
      if (Math.abs(p.y - this.y) < 1.5 && (p.x - this.x) ** 2 + (p.z - this.z) ** 2 < p.r * p.r) {
        this.takeOff(p.power)
        this.y += 0.05
        // À la chaîne : si on roule vers l'un de ses deux voisins, on retombe pile dessus
        for (const [x, z] of p.ends ?? []) {
          const dx = x - this.x, dz = z - this.z, off = wrapAngle(Math.atan2(dx, dz) - this.yaw), air = (2 * p.power) / TUNING.gravity
          if (Math.abs(off) < 0.8) { this.yaw += off * 0.8; this.vx = dx / air; this.vz = dz / air }
        }
        this.compress = 1
        this.onEvent('bounce')
        return
      }
    }
    // Une bande qui vise n'agit que dans son sens, une bande qui freine que si on la prend à contresens : elles peuvent se croiser
    const toward = (d: string) => (d[0] === '-' ? -1 : 1) * (d.endsWith('x') ? Math.sin(this.yaw) : Math.cos(this.yaw))
    const b = boosts.find((b) => Math.abs(b.y - this.y) < 1.5 && this.x > b.x0 && this.x < b.x1 && this.z > b.z0 && this.z < b.z1 && (b.brake ? toward(b.dir) < -0.6 : !b.aim || toward(b.dir) > 0.69))
    if (b?.brake) this.speed = Math.sign(this.speed) * Math.min(Math.abs(this.speed), Math.max(b.speed, Math.abs(this.speed) - 0.4))
    const off = b?.aim ? wrapAngle((b.dir.endsWith('x') ? Math.PI / 2 : 0) + (b.dir[0] === '-' ? Math.PI : 0) - this.yaw) : 0
    if (b && !b.brake && this.speed > 1 && Math.abs(off) < 0.8) {
      this.yaw += off * (b.aim ? 0.11 : 0)
      this.speed = Math.max(this.speed, Math.min(b.speed, this.speed + (b.aim ? 0.9 : 0.35)))
      if (!this.boosting) this.onEvent('boost')
    }
    this.boosting = !!b && !b.brake
  }

  /** Dans le looping, le vélo suit le rail ; trop lent en haut, il décroche. */
  private stepLoop(dt: number) {
    this.speed -= TUNING.gravity * 0.55 * Math.sin(this.loop) * dt
    this.loop += (this.speed / LOOP.r) * dt
    const p = loopPoint(clamp(this.loop, 0, Math.PI * 2), this.loopX)
    this.x = p.x; this.y = p.y; this.z = p.z
    this.yaw = damp(this.yaw, 0, 12, dt)
    this.pitch = this.loop
    this.lean = this.steer = 0
    if (this.loop >= Math.PI * 2) {
      this.loop = -1
      this.pitch = this.vy = 0
      this.y = groundHeight(this.x, this.z, this.y)
      this.onEvent('loop')
    } else if (this.speed < 3 && this.loop > 0.9 && this.loop < 4.6) {
      const v = Math.max(0, this.speed)
      this.vx = 0
      this.vz = v * Math.cos(this.loop)
      this.vy = v * Math.sin(this.loop)
      this.loop = -1
      this.grounded = false
      this.airTime = 0.5
      this.spin = this.flip = this.spinVel = this.flipVel = 0
      this.flipArmed = { forward: false, back: false }
    } else if (this.loop < 0) this.loop = -1
  }

  private turn(dt: number) {
    const v = this.grounded ? this.speed : Math.hypot(this.vx, this.vz)
    // À skis, on pivote sur place
    const rate = (TUNING.turn * (this.skis && this.grounded && Math.abs(v) < 1.2 ? 0.48 : clamp(v / 2.5, -1, 1))) / (1 + Math.abs(v) * 0.075)
    this.yaw += this.steer * rate * dt
    this.lean = damp(this.lean, clamp((this.steer * rate * v) / TUNING.gravity, -0.75, 0.75), 9, dt)
    return this.steer * rate * dt
  }

  private hitWall(result: 'slideX' | 'slideZ' | 'stopped', dt: number) {
    this.slip *= Math.exp(-12 * dt)
    const sx = Math.sin(this.yaw), sz = Math.cos(this.yaw)
    const along = result === 'slideX' ? Math.abs(sx) : result === 'slideZ' ? Math.abs(sz) : 0
    if (along > 0.72) {
      // On frotte le mur : le guidon s'aligne dessus.
      const sign = this.speed < 0 ? -1 : 1
      const target = result === 'slideX' ? Math.atan2(sx, 0) : Math.atan2(0, sz)
      this.yaw += wrapAngle(target - this.yaw) * (1 - Math.exp(-10 * dt))
      this.speed -= sign * Math.min(Math.abs(this.speed), 5 * dt)
      return
    }
    if (Math.abs(this.speed) > TUNING.crashWall) return this.crash(true)
    this.speed *= -0.25
    this.compress = 0.5
  }

  private stepAir(dt: number, input: Input) {
    const T = TUNING
    this.airTime += dt
    this.vy -= T.gravity * dt
    // Plafond : on bute dessous au lieu de le traverser.
    const roof = ceilingHeight(this.x, this.z, this.y + HEAD - 0.1) - HEAD - 0.02
    this.y += this.vy * dt
    if (this.y > roof) { this.y = roof; this.vy = Math.min(0, this.vy) }

    const nearGround = this.airTime < 0.25 && this.clearance < 0.35
    if (nearGround) {
      // Petits décollages (marches, bosses) : on garde le contrôle comme au sol.
      const a = this.turn(dt)
      const c = Math.cos(a), s = Math.sin(a)
      ;[this.vx, this.vz] = [this.vx * c + this.vz * s, this.vz * c - this.vx * s]
      this.pitch += wrapAngle(this.slope() - this.pitch) * (1 - Math.exp(-12 * dt))
    } else {
      this.spinVel = damp(this.spinVel, this.steer * T.spinRate, 7, dt)
      this.yaw += this.spinVel * dt
      this.spin += this.spinVel * dt
      this.lean = damp(this.lean, this.steer * 0.35, 6, dt)

      // Un flip demande un nouvel appui en l'air : pédaler en décollant ne fait pas basculer.
      if (!input.forward) this.flipArmed.forward = true
      if (!input.back) this.flipArmed.back = true
      const flip = (input.back && this.flipArmed.back ? 1 : 0) - (input.forward && this.flipArmed.forward ? 1 : 0)
      this.flipVel = damp(this.flipVel, flip * T.flipRate, flip ? 9 : 6, dt)
      this.pitch += this.flipVel * dt
      this.flip += this.flipVel * dt
      if (!flip) {
        const target = Math.atan2(this.vy, Math.hypot(this.vx, this.vz) + 5) * 0.8
        this.pitch += wrapAngle(target - this.pitch) * (1 - Math.exp(-3 * dt))
      }
    }

    if (this.y < WATER && this.y > -8 && inSea(this.x, this.z) && terrainHeight(this.x, this.z) < WATER) return this.launchBoat()
    const vh = Math.hypot(this.vx, this.vz)
    const result = this.move(this.vx * dt, this.vz * dt)
    if (result !== 'free') {
      if (vh > T.crashWall && result === 'stopped') return this.crash(true)
      if (result !== 'slideX') this.vx *= result === 'stopped' ? -0.2 : 0
      if (result !== 'slideZ') this.vz *= result === 'stopped' ? -0.2 : 0
    }

    const ground = groundHeight(this.x, this.z, this.y)
    this.clearance = this.y - ground
    if (this.y <= ground) this.land(ground)
  }

  private land(ground: number) {
    const T = TUNING
    const vh = Math.hypot(this.vx, this.vz)
    let dot = vh > 0.1 ? (this.vx * Math.sin(this.yaw) + this.vz * Math.cos(this.yaw)) / vh : 1
    const real = this.airTime > 0.3

    if (real && dot < 0 && vh > 1) {
      // Atterrissage en fakie : le vélo se remet dans le sens de la marche.
      this.yaw += Math.PI
      this.revert -= Math.PI
      this.pitch = -this.pitch
      dot = -dot
    }
    const slope = this.slope()
    const impact = vh * dot * Math.sin(slope) - this.vy * Math.cos(slope)
    if (real) {
      const badPitch = Math.abs(wrapAngle(this.pitch - slope)) > T.crashTilt
      const sideways = vh > 4 && Math.abs(dot) < T.crashSkew
      // La poudreuse du hors-piste avale les très grosses réceptions
      const soft = this.skis && deepSnow(this.x, this.z, 32)
      if ((badPitch && !soft) || sideways || impact > T.crashImpact * (soft ? 2.7 : 1)) {
        this.y = ground
        return this.crash()
      }
    }

    // Une voiture qui retombe un peu de travers repart en glissade, au lieu de perdre son élan
    const askew = TUNING.drift && vh > 6 ? wrapAngle(this.yaw - Math.atan2(this.vx, this.vz)) : 0
    if (askew && Math.abs(askew) < 0.9) { this.slip = askew; dot = 1 }

    this.speed = vh * dot * Math.cos(slope) + this.vy * Math.sin(slope)
    if (dot > 0) this.speed = Math.max(-2, this.speed)
    this.stepOffset += this.y - ground
    this.y = ground
    this.vy = this.speed * Math.sin(slope)
    this.grounded = true
    this.clearance = 0
    this.compress = clamp(Math.max(this.compress, impact / 11), 0, 1)
    if (real) this.onLand({ air: this.airTime, flip: this.flip, spin: this.spin, flat: this.airTime < 1.1 && ground > this.hopFrom - 1.2 && this.hopFrom > -Infinity })
    this.airTime = 0
    this.hopFrom = -Infinity
  }

  private stepCrashed(dt: number, input: Input) {
    this.crashed -= dt
    // Espace pour repartir sans attendre la fin de la chute.
    if (input.hop && this.crashed < CRASH_TIME - 0.7) this.crashed = 0
    if (this.crashed <= 0) {
      this.crashed = 0
      this.respawn()
    }
  }
}
