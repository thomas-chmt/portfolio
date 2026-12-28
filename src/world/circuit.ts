import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BikePhysics } from '../bike/physics'
import type { Input } from '../input'
import { clamp, damp, lerp, wrapAngle } from './math'
import { glow } from './neon'
import { BOOSTS, inTunnel, LAP, MOUTHS, onQuay, PORT, RAIL, RAILS, reach, ROAD, road, roadPoint, roadUnder, TUBE, TUNNEL_S, WALL, wrapS, type OnRoad } from './circuit-ground'
import { beside, EDGE, LIGHT, OPEN, roomAt, SOLID, WATERSIDE } from './circuit-room'
import { circuitDecor, TONE } from './circuit-decor'
import { touch, type Car } from './contact'
import { boreAt, boreRoof } from './landing'
import { SEABED } from './plan'
import { joined } from './streets'
import { Sparks } from './sparks'
import { Tyres } from './tyres'
import { canvasTexture } from './texture'
import { groundHeight, hitsPost } from './world'

/** Tours d'une course. */
export const LAPS = 2
/**
 * La monoplace : vitesses, poussée, freins et adhérence (tous deux meilleurs quand l'air appuie), vitesse de braquage au plus.
 * Il faut une cinquantaine de mètres pour passer de la pleine vitesse à celle d'une épingle.
 */
const CAR = { max: 38, sprint: 44, boost: 52, push: 20, brake: 13, bite: 0.13, grip: 18.5, press: 0.17, turn: 2.3, half: 1 }
/** Le dérapage, frein et accélérateur ensemble : l'angle de la voiture, ce qu'elle accroche en travers, ce qu'elle perd, l'allure où il s'éteint. */
const DRIFT = { angle: 0.72, grip: 1.16, drag: 8.6, from: 7 }
/** Glissade naturelle : en braquant trop pour l'allure, et davantage encore au frein. */
const LOOSE = { over: 0.2, brake: 0.3 }
/**
 * Un choc entre deux voitures : `bounce` est la part de l'élan échangée (chacun ne calcule que la sienne), puis on attend `again` secondes que
 * l'autre ait réagi chez lui. Le choc de côté pousse en travers (`fade` : à quelle vitesse ça s'arrête), et loin du milieu il fait pivoter.
 */
const CRASH = { bounce: 0.65, again: 0.25, fade: 3.5, spin: 0.42, settle: 5, clear: 5.5 }
const gripAt = (v: number) => CAR.grip + CAR.press * Math.abs(v)
/** Le temps qu'il faut au mieux pour aller jusqu'à chaque mètre du tour, en coupant bien les virages. */
const IDEAL = [0]
for (let s = 0; s < LAP; s++) { const k = Math.abs(road[s].curve); let v = CAR.sprint; for (let i = 0; i < 4; i++) v = Math.min(CAR.sprint, Math.sqrt((gripAt(v) * 1.5) / Math.max(1e-4, k))); IDEAL.push(IDEAL[s] + 1 / v) }
/** Compte à rebours en arrivant seul, et moment où une course à plusieurs ramène tout le monde sur la grille. */
const SOLO = 3, LINE_UP = 4
/** Secondes à vélo hors de la piste avant de perdre la voiture ; allure gardée en sortant. */
export const AWAY = 10
const TUMBLE = 14
/**
 * Passé le vibreur, à `EDGE`, la voiture roule encore, mais au ralenti : c'est à la limite de circuit-room.ts qu'on est sorti.
 * Pour revenir à vélo, il faut être franchement sur la piste, à `CUT` mètres au plus de là où on l'a quittée.
 * Couper ne rapporte rien : la voiture ne repart qu'après le temps qu'aurait pris la piste, plus `FINE` secondes.
 */
const BACK = ROAD.half - 0.6, CUT = 110, FINE = 1.5, RESCUE = 3
/** À côté du bitume : l'allure vers laquelle on retombe, et l'adhérence qui reste. */
const ROUGH = { speed: 17, drag: 1.1, grip: 0.8 }
/** De combien il faut pointer vers une barrière de lumière pour la traverser (sinus de l'angle) : 30° en ville, 35° au bord de l'eau, 55° à la corde d'un virage serré, où on arrive forcément de travers. */
const THROUGH = { light: 0.5, water: 0.57, tight: 0.82, bend: 0.03 }

const idealTime = (from: number, ahead: number) => { const a = Math.floor(wrapS(from)), b = a + Math.round(ahead); return b <= LAP ? IDEAL[b] - IDEAL[a] : IDEAL[LAP] - IDEAL[a] + IDEAL[b - LAP] }

/** Plus on va vite, plus ça rapporte. */
export const lapPoints = (time: number) => clamp(Math.round((112 - time) * 10) * 10, 200, 5000)

/** Un autre pilote : son tour (0 : sur la grille, `LAPS` + 1 : arrivé) et sa place sur le circuit. */
export interface Rival { id: number; lap: number; x: number; z: number }
type Phase = 'free' | 'soon' | 'race' | 'done'

/**
 * Le circuit de Monaco : la chaussée et son tunnel, la conduite de la monoplace, les tours et la course.
 * À vélo, c'est une route de la ville comme les autres ; en monoplace, elle s'habille pour la course : vibreurs, grille, et deux barrières de lumière.
 */
export class Circuit {
  readonly group = new THREE.Group()
  driving = false
  /** Temps qu'il reste pour revenir sur la piste, à vélo ; 0 quand on est en voiture. */
  away = 0
  /** Vrai près de la ligne de départ : F y donne une monoplace. */
  near = false
  phase: Phase = 'free'
  /** Secondes avant le départ ; négatif ensuite. */
  lights = 0
  lapTime = 0
  best = 0
  /** Tour en cours pendant une course. */
  lap = 0
  place = 1
  rivals: Rival[] = []
  onEvent: (e: 'enter' | 'leave' | 'light' | 'go' | 'boost' | 'bump' | 'off' | 'back' | 'cut' | 'lost' | 'hit', force?: number) => void = () => {}
  onLap: (time: number) => void = () => {}
  onFinish: (place: number, total: number, time: number) => void = () => {}
  private s = 0
  private v = 0
  /** Le cap de la course, et de combien la voiture est en travers. */
  private course = 0
  private slip = 0
  /** Vrai tant qu'on tient le dérapage. */
  drifting = false
  /** Secondes à attendre à l'arrêt, après avoir coupé ou s'être fait remettre sur la piste. */
  private wait = 0
  private cutting = false
  private tyres = new Tyres()
  private sparks = new Sparks()
  /** Les autres voitures, telles qu'on les voit. */
  cars: Iterable<Car> = []
  /** Celles qu'on traverse : quelqu'un vient d'être posé dessus. Elles redeviennent solides une fois écartées. */
  private through = new Set<number>()
  private placed = false
  private hits = new Map<number, number>()
  /** L'élan en travers et la rotation laissés par un choc. */
  private shove = { x: 0, z: 0 }
  private spin = 0
  private raceTime = 0
  private slot = 0
  private grid: number[] = []
  private onPad = false
  private down = false
  private hurt = 0
  private last = { x: 0, z: 0 }
  private clock = 0
  private bike: BikePhysics | null = null
  /** 0 : une rue, 1 : une piste de course. */
  private race = 0
  private deck = this.ribbon()
  private fence = this.barriers()
  private decor = circuitDecor()
  private lamps: THREE.MeshBasicMaterial[] = []

  constructor() {
    this.group.add(this.deck, this.fence, this.tunnel(), ...this.portals(), this.gantry(), this.decor.group, this.tyres.group, this.sparks.mesh)
  }

  get speed() { return this.v }
  /** En voiture : ni sur la grille à pied, ni en train de revenir à vélo. */
  get inCar() { return this.driving && this.away <= 0 }

  update(b: BikePhysics, dt: number) {
    this.clock += dt
    this.group.visible = b.y > -7 // sous la ville, on ne la voit pas
    this.race = Math.abs(this.race - (this.driving ? 1 : 0)) < 0.01 ? (this.driving ? 1 : 0) : damp(this.race, this.driving ? 1 : 0, 5, dt)
    for (const m of [this.deck.material, this.fence.material]) { m.uniforms.t.value = this.clock % 1000; m.uniforms.race.value = this.race }
    this.fence.visible = this.race > 0
    this.decor.tick(this.clock)
    this.deck.material.uniforms.bike.value.set(b.x, b.y, b.z)
    this.tyres.group.visible = this.race > 0
    if (this.race > 0) this.tyres.update(b, this.inCar && Math.abs(this.v) > 6 ? clamp((Math.abs(this.slip) - 0.1) / 0.4, 0, 1) : 0, dt)
    this.sparks.update(dt)
    if (this.inCar && b.rail !== this.drive) this.stop()
    const q = !this.driving && !b.rail && !b.boat && b.crashed <= 0 ? roadUnder(b.x, b.z) : null
    this.near = !!q && Math.abs(b.y - q.y) < 2 && (q.s > LAP - 60 || q.s < 34)
    if (this.away > 0) this.walk(b, dt)
    if (!this.driving) return this.show(-1)
    // Le classement : ceux qui ont fini d'abord, puis la distance parcourue
    if (this.phase === 'race') this.place = 1 + this.rivals.filter((r) => r.lap > LAPS || this.reached(r) > this.progress(this.lap, this.s)).length
    this.show(this.lights)
  }

  /** F : une monoplace près de la ligne de départ, ou retour au vélo, là où on est. */
  toggle(b: BikePhysics) {
    if (this.driving) this.leave(b)
    else if (this.near) this.enter(b)
    else return false
    return true
  }
  /** Monte dans la monoplace, sur la grille. */
  enter(b: BikePhysics) {
    this.driving = true; this.away = 0; this.near = false
    this.phase = 'free'; this.lap = 0
    this.bike = b
    this.line(0, SOLO)
    b.rail = this.drive
    this.onEvent('enter')
  }
  leave(b: BikePhysics) {
    const off = this.away > 0
    this.stop()
    if (!off) this.unseat(b)
    this.onEvent('leave')
  }
  /** Redevient un vélo sans s'arrêter. */
  private unseat(b: BikePhysics) {
    if (b.rail === this.drive) { b.rail = null; b.yaw = this.course }
    b.slip = this.slip = 0; this.drifting = false
    b.speed = clamp(this.v, -3, TUMBLE); b.lean = b.steer = b.vy = 0
    b.vx = Math.sin(b.yaw) * b.speed; b.vz = Math.cos(b.yaw) * b.speed
  }
  private stop() { this.driving = false; this.away = 0; this.phase = 'free'; this.lap = 0; this.rivals = []; if (this.bike?.rail === this.drive) this.bike.rail = null }

  /** Sorti de la piste : dix secondes à vélo pour y revenir. */
  private walk(b: BikePhysics, dt: number) {
    // Téléporté, ou monté dans autre chose ; se relever d'une chute ne compte pas
    if ((Math.hypot(b.x - this.last.x, b.z - this.last.z) > 6 && !this.down) || b.rail) return this.stop()
    this.down = b.crashed > 0
    this.last.x = b.x; this.last.z = b.z
    this.lapTime += dt; if (this.phase === 'race') this.raceTime += dt
    if (this.lights > 0) this.lights -= dt
    const q = roadUnder(b.x, b.z), ahead = q ? wrapS(q.s - this.s + LAP / 2) - LAP / 2 : Infinity
    if (q && Math.abs(q.d) < BACK && Math.abs(b.y - q.y) < 0.5 && b.grounded && b.crashed <= 0 && !b.boat && Math.abs(ahead) < CUT) {
      const gone = AWAY - this.away
      this.wait = ahead > 0 ? Math.max(0, idealTime(this.s, ahead) + FINE - gone) * clamp((ahead - 20) / 12, 0, 1) : 0 // un simple écart ne coûte que son élan
      this.away = 0; this.count(this.s, q.s); this.s = q.s; this.v = this.wait > 0 ? 0 : Math.max(0, b.speed)
      this.course = b.yaw; this.slip = 0; this.cutting = true
      this.calm()
      b.rail = this.drive
      this.onEvent(this.wait > 0 ? 'cut' : 'back')
    } else if ((this.away -= dt) <= 0) { this.stop(); this.onEvent('lost') }
  }

  /** R : remis au milieu de la piste, à l'arrêt, là où on l'a quittée. Quelques secondes de pénalité, sinon foncer dans le décor irait plus vite que freiner. */
  reset(b: BikePhysics) {
    this.away = 0; this.v = 0
    this.put(b, this.s, 0); b.rail = this.drive
    if (this.lights <= 0) { this.wait = RESCUE; this.cutting = false }
  }
  private put(b: BikePhysics, s: number, d: number) {
    const p = roadPoint(Math.floor(s)), k = s - Math.floor(s), q = roadPoint(Math.floor(s) + 1)
    b.spawn(lerp(p.x, q.x, k) + Math.cos(p.yaw) * d, lerp(p.z, q.z, k) - Math.sin(p.yaw) * d, p.yaw, lerp(p.y, q.y, k) + 0.5)
    b.pitch = Math.atan(p.slope); this.s = s
    this.course = p.yaw; this.slip = this.wait = 0; this.drifting = false
    this.calm()
    this.last.x = b.x; this.last.z = b.z
  }

  /** Le relais annonce une course dans `ms` entre ces riders. */
  announce(ms: number, ids: number[], me: number) {
    if (!this.driving || !ids.includes(me)) return
    this.phase = 'soon'; this.lap = 0
    this.lights = Math.max(0.1, ms / 1000); this.grid = ids; this.slot = ids.indexOf(me)
    if (this.lights <= LINE_UP) this.line(this.slot, this.lights)
  }
  private line(slot: number, lights: number) {
    this.away = 0
    if (this.bike) { this.put(this.bike, wrapS(ROAD.start - 5 - slot * 4), slot % 2 ? -2.5 : 2.5); this.bike.rail = this.drive }
    this.v = 0; this.lights = lights; this.lapTime = this.raceTime = 0; this.whole = false
  }
  /** À l'arrêt sur la grille ; avant une course, on peut encore rouler. */
  private get held() { return this.lights > 0 && (this.phase !== 'soon' || this.lights <= LINE_UP) }

  private progress(lap: number, s: number) { return lap * LAP + wrapS(s - ROAD.start) - (lap ? 0 : LAP) }
  private reached(r: Rival) { const p = roadUnder(r.x, r.z); return p ? this.progress(r.lap, p.s) : -Infinity }
  /** Ce que dit l'écran. */
  get status() {
    const sec = (v: number) => `${v.toFixed(1)} s`
    if (this.away > 0) return `Back to the track: ${Math.ceil(this.away)}`
    if (this.wait > 0) return `${this.cutting ? 'No shortcuts! Go' : 'Go'} in ${Math.ceil(this.wait)}`
    if (this.phase === 'soon') return this.held ? 'Get ready' : `Race in ${Math.ceil(this.lights)}`
    if (this.phase === 'race') return `P${this.place}/${this.rivals.length + 1}   Lap ${Math.max(1, this.lap)}/${LAPS}   ${sec(this.raceTime)}`
    if (this.rivals.length) return `Lap ${sec(this.lapTime)}   Next race soon` // une course tourne déjà, ou vient de finir
    return `Lap ${sec(this.lapTime)}${this.best ? `   Best ${sec(this.best)}` : ''}`
  }

  private drive = (dt: number, input: Input) => { if (this.bike) this.step(this.bike, dt, input) }

  private step(b: BikePhysics, dt: number, input: Input) {
    // Téléporté par une touche : on rend le vélo
    if (Math.hypot(b.x - this.last.x, b.z - this.last.z) > 1) { b.rail = null; this.stop(); return }
    b.steer = damp(b.steer, (input.left ? 1 : 0) - (input.right ? 1 : 0), 10, dt)
    this.hurt -= dt
    if (this.lights > 0) {
      const was = Math.ceil(this.lights), lined = this.held
      this.lights -= dt
      if (this.held && !lined) this.line(this.slot, this.lights)
      if (this.held && Math.ceil(this.lights) !== was && this.lights > 0 && this.lights <= 3) this.onEvent('light')
      if (this.lights <= 0) {
        this.lapTime = this.raceTime = 0
        if (this.phase === 'soon') { this.phase = 'race'; this.lap = 0 }
        this.onEvent('go')
      }
    }
    const q = this.under(b)
    if (!q) return this.fall(b)
    if (this.held) { this.v = 0; return this.settle(b, q) }

    if (this.wait > 0) {
      this.wait -= dt; this.v = 0
      this.lapTime += dt; if (this.phase === 'race') this.raceTime += dt
      return this.settle(b, q)
    }

    const racing = this.phase === 'race', rough = Math.abs(q.d) > EDGE
    let max = input.sprint ? CAR.sprint : CAR.max
    if (racing && this.place > 1) {
      // L'aspiration : celui qui est derrière revient un peu
      const lead = Math.max(...this.rivals.map((r) => this.reached(r)))
      max *= 1 + clamp((lead - this.progress(this.lap, this.s)) / 1200, 0, 0.08)
    }
    const way = Math.sign(this.v), speed = Math.abs(this.v)
    // Frein et accélérateur ensemble, volant tourné : l'arrière part et la voiture se met en travers
    this.drifting = input.back && input.forward && this.v > DRIFT.from && (Math.abs(b.steer) > 0.25 || Math.abs(this.slip) > 0.2)
    if (this.drifting) this.v -= DRIFT.drag * clamp((this.v - 9) / 8, 0.15, 1.5) * dt
    else if (input.back && this.v > 0.4) this.v = Math.max(0, this.v - (CAR.brake + CAR.bite * speed) * (input.forward ? 0.7 : 1) * dt)
    else if (input.back) this.v = Math.max(-6, this.v - 8 * dt)
    else if (input.forward && this.v < max) this.v += (this.v < 0 ? CAR.brake : CAR.push * (1 - 0.85 * (Math.max(0, this.v) / max) ** 1.5)) * dt
    else this.v -= way * Math.min(speed, (input.forward ? 7 : 3 + speed * 0.12) * dt)
    if (rough) this.v -= Math.max(0, this.v - ROUGH.speed) * ROUGH.drag * dt
    this.v -= 13 * Math.sin(Math.atan(roadPoint(Math.floor(q.s)).slope)) * Math.cos(b.yaw - roadPoint(Math.floor(q.s)).yaw) * 0.45 * dt // la pente se sent, sans plus

    const pad = BOOSTS.some(([from, to, side]) => q.s > from && q.s < to && q.d * side > -0.4)
    if (pad && this.v > 2) this.v = Math.min(CAR.boost, this.v + 60 * dt)
    if (pad && !this.onPad) this.onEvent('boost')
    this.onPad = pad

    // Aucune aide : la voiture va tout droit si on ne tourne pas. L'adhérence est partagée entre le frein et le virage :
    // trop vite, elle élargit ; freiner en braquant élargit encore plus. En dérapage, elle accroche mieux mais perd de l'allure
    const hard = input.back && !this.drifting && this.v > 8, most = (gripAt(this.v) * (rough ? ROUGH.grip : 1) * (this.drifting ? DRIFT.grip : hard ? 0.66 : 1)) / Math.max(6, Math.abs(this.v))
    const want = b.steer * CAR.turn + this.slip * 0.8, over = clamp(Math.abs(b.steer * CAR.turn) / most - 1, 0, 1)
    const aim = this.v < 6 ? 0 : this.drifting ? b.steer * DRIFT.angle : b.steer * (over * LOOSE.over + (hard ? LOOSE.brake * clamp(this.v / 24, 0, 1) : 0))
    this.slip = damp(this.slip, aim, this.drifting ? 5 : 4, dt) + this.spin * dt
    this.spin *= Math.exp(-CRASH.settle * dt)
    // Braquer au-delà de ce que les pneus tiennent les use et ralentit
    if (!this.drifting) this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), clamp(Math.abs(want) - most, 0, 1.4) * 4 * dt)
    this.course += clamp(want, -most, most) * clamp(this.v / 5, -1, 1) * dt
    b.yaw = this.course + this.slip
    b.x += (Math.sin(this.course) * this.v + this.shove.x) * dt; b.z += (Math.cos(this.course) * this.v + this.shove.z) * dt
    this.collide(b, q.y, dt)

    let at = this.under(b)
    if (at) { const wall = this.wall(at); if (wall && Math.abs(at.d) > wall) { this.scrape(b, at, wall); at = this.under(b) } }
    if (at && Math.abs(at.d) > EDGE - 0.6 && this.hurt <= 0) this.knock(b, at)
    this.lapTime += dt
    if (racing) this.raceTime += dt
    if (!at || Math.abs(at.d) > roomAt(at.s, at.d).limit + 0.05) return this.fall(b)
    this.count(this.s, at.s)
    this.s = at.s
    this.settle(b, at)
  }

  /** La route sous la voiture, ou à côté d'elle ; jamais celle d'à côté. */
  private under(b: BikePhysics): OnRoad | null {
    return beside(b.x, b.z, this.s, b.y)
  }
  /** Jusqu'où la voiture peut aller avant d'être retenue, de ce côté ; 0 si rien ne la retient. */
  private wall(q: OnRoad) {
    if (inTunnel(q.s)) return TUBE.half - CAR.half
    if (RAILS.some(([a, b, side]) => q.s > a && q.s < b && side * q.d > 0)) return RAIL.at - CAR.half
    const { limit, kind } = roomAt(q.s, q.d)
    if (kind === OPEN) return 0
    // Une barrière de lumière ne retient que ceux qui la frôlent : en fonçant dedans, on la traverse
    const p = roadPoint(Math.floor(q.s)), side = Math.sign(q.d), into = Math.sign(this.v) * Math.sin(this.course - p.yaw) * side
    const least = p.curve * side > THROUGH.bend ? THROUGH.tight : kind === LIGHT ? THROUGH.light : kind === WATERSIDE ? THROUGH.water : Infinity
    return kind !== SOLID && into > least ? 0 : limit
  }
  /** Contre un mur : on glisse le long, en perdant de la vitesse selon l'angle du choc. */
  private scrape(b: BikePhysics, q: OnRoad, wall: number) {
    const p = roadPoint(Math.floor(q.s)), side = Math.sign(q.d), over = Math.abs(q.d) - wall, h = wrapAngle(this.course - p.yaw), hit = this.v * Math.sin(h) * side
    b.x -= Math.cos(p.yaw) * over * side; b.z += Math.sin(p.yaw) * over * side
    if (hit <= 0) return
    this.course = p.yaw + (Math.abs(h) < Math.PI / 2 ? -h * 0.2 : Math.sign(h) * Math.PI - wrapAngle(h - Math.PI) * 0.2)
    this.slip *= 0.4; b.yaw = this.course + this.slip
    this.v *= 1 - Math.min(0.45, hit * 0.03)
    if (hit > 3 && this.hurt <= 0) { this.hurt = 0.5; this.onEvent('bump') }
  }
  /** Vient d'être posé sur la piste : plus d'élan, et on ne cogne pas ceux qui sont déjà là. */
  private calm() { this.shove.x = this.shove.z = this.spin = 0; this.placed = true }
  /** Les contacts. Chaque joueur ne déplace que sa voiture ; l'autre sent le même choc de son côté. */
  private collide(b: BikePhysics, y: number, dt: number) {
    const fade = Math.exp(-CRASH.fade * dt), { shove, through } = this
    shove.x *= fade; shove.z *= fade
    for (const c of this.cars) {
      const far = Math.hypot(b.x - c.x, b.z - c.z)
      if (far > CRASH.clear) through.delete(c.id)
      else if (this.placed || c.fresh) through.add(c.id)
      c.fresh = false
      const t = far > CRASH.clear || through.has(c.id) || Math.abs(c.y - y) > 2 ? null : touch(b, c)
      if (!t) continue
      const out = t.deep * (1 - Math.exp(-14 * dt))
      b.x += t.nx * out; b.z += t.nz * out
      const sx = Math.sin(this.course), sz = Math.cos(this.course), closing = -((sx * this.v + shove.x - c.vx) * t.nx + (sz * this.v + shove.z - c.vz) * t.nz)
      if (closing <= 0) continue
      const first = this.clock - (this.hits.get(c.id) ?? -1) > CRASH.again, j = closing * (first ? CRASH.bounce : 2 * dt)
      // Dans l'axe, on perd ou on gagne de la vitesse ; en travers, on est poussé
      const long = (t.nx * sx + t.nz * sz) * j
      this.v += long; shove.x += t.nx * j - sx * long; shove.z += t.nz * j - sz * long
      if (!first || closing < 0.6) continue
      this.hits.set(c.id, this.clock)
      this.spin = clamp(this.spin + (t.lz * t.nx - t.lx * t.nz) * j * CRASH.spin, -5, 5)
      this.sparks.burst(b.x + t.lx, y, b.z + t.lz, (b.vx + c.vx) / 2, (b.vz + c.vz) / 2, closing)
      this.onEvent('hit', closing)
    }
    this.placed = false
  }
  /** Un lampadaire ou un arbre à côté du bitume : le choc casse l'élan et renvoie vers la piste. */
  private knock(b: BikePhysics, q: OnRoad) {
    const c = Math.cos(b.yaw), s = Math.sin(b.yaw)
    for (const [f, x] of [[1.6, 0], [1.2, 0.7], [1.2, -0.7], [-0.8, 0.7], [-0.8, -0.7]]) if (hitsPost(b.x + s * f + c * x, q.y + 0.6, b.z + c * f - s * x)) {
      const p = roadPoint(Math.floor(q.s)), side = Math.sign(q.d)
      this.course = b.yaw = p.yaw + (Math.abs(wrapAngle(this.course - p.yaw)) < Math.PI / 2 ? 0 : Math.PI) - side * 0.12
      b.x -= Math.cos(p.yaw) * side * 0.5; b.z += Math.sin(p.yaw) * side * 0.5
      this.slip = 0; this.v *= 0.45; this.hurt = 0.4; this.onEvent('bump')
      return
    }
  }
  private fall(b: BikePhysics) {
    this.unseat(b)
    this.away = AWAY; this.down = false; this.last.x = b.x; this.last.z = b.z
    // Une chute nous rend au bord de la piste, là où on l'a quittée
    const p = roadPoint(Math.floor(this.s)), q = roadUnder(b.x, b.z), side = q && q.d < 0 ? -1 : 1
    b.mark(p.x + Math.cos(p.yaw) * 6.8 * side, p.y, p.z - Math.sin(p.yaw) * 6.8 * side, p.yaw)
    this.onEvent('off')
  }

  /** Vrai une fois le milieu du tour passé : reculer sur la ligne ne fait pas un tour. */
  private whole = false
  /** La ligne : on ne la compte qu'en marche avant. */
  private count(from: number, to: number) {
    const a = wrapS(from - ROAD.start), z = wrapS(to - ROAD.start)
    if (a > LAP * 0.75 && z < LAP * 0.25) this.cross()
    else if (z > LAP * 0.75 && a < LAP * 0.25) { if (this.phase === 'race' && this.lap > 0) this.lap--; this.whole = false }
    if (z > LAP * 0.4 && z < LAP * 0.6) this.whole = true
  }
  private cross() {
    const full = this.whole
    if (full) this.onLap(this.lapTime)
    if (full && (!this.best || this.lapTime < this.best)) this.best = this.lapTime
    this.whole = false; this.lapTime = 0
    if (this.phase !== 'race') return
    if (++this.lap > LAPS) {
      this.phase = 'done'
      this.onFinish((this.place = 1 + this.rivals.filter((r) => r.lap > LAPS).length), this.grid.length, this.raceTime)
    }
  }

  /** Pose la voiture sur la route : sa hauteur, sa pente. */
  private settle(b: BikePhysics, q: OnRoad) {
    const p = roadPoint(Math.floor(q.s)), n = roadPoint(Math.floor(q.s) + 1), k = q.s - Math.floor(q.s)
    b.y = q.y
    b.pitch = Math.atan(lerp(p.slope, n.slope, k) * Math.cos(b.yaw - p.yaw)); b.lean = 0
    b.speed = this.v; b.vx = Math.sin(this.course) * this.v; b.vz = Math.cos(this.course) * this.v; b.vy = 0
    b.grounded = true
    b.airTime = b.clearance = b.stepOffset = b.preload = b.compress = b.revert = 0
    b.slip = this.slip
    this.last.x = b.x; this.last.z = b.z
  }

  /** Les feux : trois rouges qui s'allument, puis tout au vert. */
  private show(lights: number) {
    const on = this.driving && lights > 0 && lights <= 3 ? 4 - Math.ceil(lights) : 0, green = this.driving && lights <= 0 && lights > -2 && this.raceTime + this.lapTime < 2
    this.lamps.forEach((m, i) => m.color.copy(green ? GREEN : on > i ? RED : OFF))
  }

  /**
   * La chaussée et ses accotements, de plain-pied : on entre et on sort où on veut. `info` : écart à l'axe en mètres, abscisse,
   * nature (0 : bitume, 1 : muret, 2 : accotement, 3 : mur vers le vide), courbure voisine, qui pose les vibreurs.
   */
  private ribbon() {
    const { half } = ROAD, pos: number[] = [], info: number[] = [], open: number[] = [], idx: number[] = [], near = this.bends()
    const doors = [1, -1].map((side) => road.map((_, s) => (joined(s, side) ? 1 : 0)))
    /** Le bas du mur, au bord : dans l'eau le long du port, au pied de la montée, ou juste sous le terrain. */
    const foot = (s: number, side: number, L: number) => {
      const p = roadPoint(s)
      if (inTunnel(s, 1)) return -0.4
      if (onQuay(s, side)) return SEABED - 0.5 - p.y
      if (side < 0 && s > WALL[0] - 6 && s < WALL[1] + 8) {
        const x = p.x - Math.cos(p.yaw) * L, z = p.z + Math.sin(p.yaw) * L, b = boreAt(x, z)
        return Math.min(-0.3, b ? boreRoof(b, z) + 0.05 - p.y : -0.6 - p.y)
      }
      return -1.6
    }
    const strip = (n: number, a: number, b: number, at: (i: number) => [number, number, number][]) => {
      const base = pos.length / 3
      for (let i = a; i <= b; i++) {
        const p = roadPoint(i), cx = Math.cos(p.yaw), cz = -Math.sin(p.yaw), w = wrapS(i)
        for (const [d, h, kind] of at(w)) { pos.push(p.x + cx * d, p.y + h, p.z + cz * d); info.push(d, i, kind, near[w]); open.push(kind % 2 ? 0 : doors[d > 0 ? 0 : 1][w]) }
        if (i > a) for (let k = 0; k < n - 1; k += 2) { const q = base + (i - a - 1) * n + k, c = q + n; idx.push(q, c, q + 1, q + 1, c, c + 1) }
      }
    }
    // Par paires de points : chaque paire est une bande
    strip(14, 0, LAP, (s) => {
      const L = reach(s, 1), R = reach(s, -1), fade = (r: number, side: number) => (onQuay(s, side) || inTunnel(s, 1) || r < 8 ? 0 : -0.12), kl = Math.min(L, ROAD.side - 0.8), kr = Math.min(R, ROAD.side - 0.8)
      return [[-R, foot(s, -1, R), 3], [-R, fade(R, -1), 3], [-R, fade(R, -1), 2], [-kr, 0, 2], [-kr, 0, 2], [-half, 0, 2], [-half, 0, 0], [half, 0, 0], [half, 0, 2], [kl, 0, 2], [kl, 0, 2], [L, fade(L, 1), 2], [L, fade(L, 1), 3], [L, foot(s, 1, L), 3]]
    })
    const a = RAIL.at, o = RAIL.at + RAIL.thick
    for (const [from, to, side] of RAILS) strip(6, from, to, () => [[a * side, -0.05, 1], [a * side, RAIL.h, 1], [a * side, RAIL.h, 1], [o * side, RAIL.h, 1], [o * side, RAIL.h, 1], [o * side, -0.05, 1]])
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4)); g.setAttribute('open', new THREE.Float32BufferAttribute(open, 1)); g.setIndex(idx)
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { t: { value: 0 }, race: { value: 0 }, bike: { value: new THREE.Vector3() }, pads: { value: BOOSTS.map(([a, b, side]) => new THREE.Vector3(a, b, side)) } },
      vertexShader: `attribute vec4 info; attribute float open; varying vec4 i; varying vec3 w; varying float door;
        void main(){ i = info; w = position; door = open; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float t, race; uniform vec3 bike, pads[${BOOSTS.length}]; varying vec4 i; varying vec3 w; varying float door;
        ${TONE}
        float bar(float x, float r){ float e = fwidth(x); return (1. - smoothstep(r, r + e * 1.3, abs(x))) * min(1., r * 2.2 / e); }
        float hash(vec2 v){ return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          float d = i.x, s = i.y, ad = abs(d), away = distance(w, cameraPosition), under = inside(s), turn = i.w * sign(d);
          // En ville, la lumière bleue des autres rues ; en course et dans le tunnel, la couleur du quartier
          vec3 mood = tone(s), lit = mix(vec3(.06, .1, .36), mood, max(race, under)), c;
          // Rouge et blanc, par blocs
          vec3 kerb = mix(vec3(.62, .015, .03), vec3(.62, .64, .7), step(.5, fract(s / 2.4)));
          // La lumière des lampadaires, tous les 30 m
          float pool = mix(exp(-pow(mod(s, 30.) - 15., 2.) / 34.), .55, under);
          float shadow = 1. - .6 * smoothstep(1.7, .4, length((w.xz - bike.xz) * .8)) * step(abs(bike.y - w.y), 1.);
          // Là où une rue la rejoint, le trottoir s'ouvre
          float gap = step(.5, door), quay = step(${PORT[0].toFixed(1)}, s) * step(s, ${PORT[1].toFixed(1)}) * step(0., d);
          vec3 tar = vec3(.02, .022, .04) * (.85 + .3 * hash(floor(w.xz * 6.)) * smoothstep(40., 5., away));
          tar += lit * (.012 + .05 * pool);
          // Le bitume mouillé garde un reflet, plus fort de loin
          tar += lit * .16 * pow(1. - abs(normalize(cameraPosition - w).y), 4.) * (.6 + .4 * sin(d * 1.3 + s * .05));
          if (i.z < .5) {
            c = tar;
            // Une rue : des pointillés au milieu, un filet au bord
            c += vec3(.12, .27, .42) * bar(d, .1) * step(fract(s / 6.), .5) * (1. - race) * step(6., s) * step(s, ${(LAP - 6).toFixed(1)});
            c += mix(vec3(.12, .2, .3), vec3(.7), race) * bar(ad - 5.8, .07) * (1. - gap * (1. - race));
            // La trajectoire, plus sombre
            c *= 1. - .22 * race * smoothstep(2., .4, abs(d - clamp(i.w * 90., -3.6, 3.6)));
            for (int k = 0; k < ${BOOSTS.length}; k++) {
              float on = step(pads[k].x, s) * step(s, pads[k].y) * step(.05, d * pads[k].z) * step(ad, 5.4);
              c = mix(c, vec3(.15, 1.05, 1.2), race * on * smoothstep(.5, .56, fract((s + abs(ad - 2.7) * 1.4) / 3. - t * 1.6)));
            }
            // Les cases de la grille, en quinconce, puis la ligne en damier
            float back = ${LAP.toFixed(1)} - s - 2.2, slot = floor(back / 4.), at = fract(back / 4.) * 4., side = mod(slot, 2.) < .5 ? 1. : -1.;
            if (back > 0. && slot < 10.) c += vec3(.55) * race * max(bar(at - .25, .09) * step(abs(d - side * 2.5), 1.25), bar(abs(d - side * 2.5) - 1.2, .06) * step(at, 1.6) * step(.2, at));
            if (s < .8 || s > ${(LAP - 0.8).toFixed(1)}) c = vec3(mod(floor(d) + floor(s / .8) + 40., 2.)) * .8 + .04;
            c *= shadow;
          } else if (i.z < 1.5) {
            // Le muret, seulement là où il y a du vide : un fil de lumière en haut
            c = vec3(.055, .06, .1) * (.8 + .4 * bar(fract(s / 4.) - .5, .02)) + lit * .07 * (.4 + pool);
            c += mood * 1.25 * step(${(RAIL.at + 0.02).toFixed(2)}, ad) * step(ad, ${(RAIL.at + RAIL.thick - 0.02).toFixed(2)});
          } else if (i.z < 2.5) {
            // Un trottoir de dalles ; en course, un vibreur dans les virages
            float in_ = smoothstep(.012, .016, turn), out_ = smoothstep(.03, .036, -turn);
            vec2 slab = abs(fract(vec2(d, s) / vec2(1.2, 1.2)) - .5);
            c = vec3(.04, .042, .07) * (.8 + .2 * step(max(slab.x, slab.y), .47)) + lit * (.015 + .05 * pool);
            c = mix(c, vec3(.1, .03, .28), bar(ad - 6.08, .05) * (1. - under) * (1. - race));
            c = mix(c, tar, gap);
            c = mix(c, kerb * (.5 + .6 * pool), race * step(ad, 7.) * max(in_, out_) * (1. - under));
            // Le bord du quai
            c += mood * .9 * quay * bar(ad - 8.15, .07);
            c *= shadow;
          } else {
            if (quay < .5) {
              // Le flanc de la montée : les mêmes courbes de niveau que la colline
              float lvl = w.y / 2.5, e = fwidth(lvl);
              c = vec3(.008, .009, .05) + vec3(.02, .5, .62) * .55 * (1. - smoothstep(e * .7, e * 1.6, abs(fract(lvl - .5) - .5))) * (1. - smoothstep(.12, .4, e));
            } else {
            vec2 stone = abs(fract(vec2(s / 2.4 + step(.5, fract(w.y / 2.4)) * .5, w.y / 1.2)) - .5);
            c = vec3(.045, .048, .085) * (.75 + .25 * step(max(stone.x, stone.y), .47)) + lit * (.02 + .06 * pool);
            }
          }
          c = mix(c, vec3(.03, .02, .06), smoothstep(160., 620., away) * .85);
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    })
    const mesh = new THREE.Mesh(g, m)
    mesh.frustumCulled = false
    return mesh
  }

  /** La courbure la plus forte aux alentours de chaque mètre. */
  private bends() { return road.map((_, i) => { let k = 0; for (let j = -9; j <= 9; j++) { const c = roadPoint(i + j).curve; if (Math.abs(c) > Math.abs(k)) k = c } return k }) }

  /** Les limites de la piste, en course seulement : deux barrières de lumière qui sortent du sol. Les franchir, c'est sortir. */
  private barriers() {
    const pos: number[] = [], info: number[] = [], idx: number[] = [], near = this.bends()
    for (const side of [1, -1]) for (let i = 0; i <= LAP; i++) {
      const p = roadPoint(i), w = wrapS(i), rail = RAILS.some(([a, b, k]) => k === side && w > a - 1 && w < b + 1), d = side * (inTunnel(w, 1) ? TUBE.half - 0.15 : rail ? RAIL.at - 0.1 : roomAt(w, side).limit + 0.75), n = pos.length / 3, x = p.x + Math.cos(p.yaw) * d, z = p.z - Math.sin(p.yaw) * d
      const y = inTunnel(w, 1) || rail ? p.y : Math.min(p.y + 0.6, Math.max(p.y - 0.6, groundHeight(x, z, p.y + 0.8)))
      for (const h of [0, 1]) { pos.push(x, y - 0.05, z); info.push(i, h, near[w] * side) }
      if (i < LAP) idx.push(n, n + 2, n + 1, n + 1, n + 2, n + 3)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(info, 3)); g.setIndex(idx)
    const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, race: { value: 0 } },
      vertexShader: 'attribute vec3 info; uniform float race; varying vec3 i; varying float away; void main(){ i = info; vec4 v = viewMatrix * vec4(position + vec3(0., info.y * 1.15 * race, 0.), 1.); away = -v.z; gl_Position = projectionMatrix * v; }',
      fragmentShader: `uniform float t, race; varying vec3 i; varying float away; ${TONE}
        void main(){
          // Rouge à l'extérieur des virages, là où on risque de sortir ; ailleurs, la couleur du quartier
          vec3 c = mix(tone(i.x), vec3(1., .06, .16), smoothstep(.012, .03, -i.z));
          float e = fwidth(i.y), top = smoothstep(.9 - e, .9, i.y), foot = 1. - smoothstep(.05, .05 + e, i.y);
          // Des chevrons qui filent dans le sens de la course
          float arrow = smoothstep(.62, .66, fract((i.x + abs(i.y - .5) * 1.6) / 3.2 - t * .9)) * smoothstep(90., 25., away);
          gl_FragColor = vec4(c * (top * 2.4 + foot * 1.2 + arrow * .55 + .1) * race * smoothstep(620., 200., away), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
    mesh.frustumCulled = false; mesh.visible = false; mesh.renderOrder = 3
    return mesh
  }

  /** L'intérieur du tunnel : des rampes de lampes orange, de Portier jusqu'au port. */
  private tunnel() {
    const [a, b] = TUNNEL_S, { half, height } = TUBE, pos: number[] = [], info: number[] = [], idx: number[] = [], n = 13
    for (let s = a; s <= b; s++) {
      const p = roadPoint(s), cx = Math.cos(p.yaw), cz = -Math.sin(p.yaw)
      const shape: [number, number][] = [[-half, -0.5], [-half, height * 0.42], [-half * 0.95, height * 0.62], [-half * 0.8, height * 0.82], [-half * 0.52, height * 0.96], [-half * 0.2, height], [half * 0.2, height], [half * 0.52, height * 0.96], [half * 0.8, height * 0.82], [half * 0.95, height * 0.62], [half, height * 0.42], [half, -0.5], [-half, -0.5]]
      for (const [d, h] of shape) { pos.push(p.x + cx * d, p.y + h, p.z + cz * d); info.push(s, h / height, d / half) }
      if (s > a) for (let k = 0; k < n - 1; k++) { const q = (s - a - 1) * n + k, r = q + n; idx.push(q, q + 1, r, q + 1, r + 1, r) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(info, 3)); g.setIndex(idx)
    return new THREE.Mesh(g, new THREE.ShaderMaterial({
      side: THREE.DoubleSide,
      vertexShader: 'attribute vec3 info; varying vec3 i; varying vec3 w; void main(){ i = info; w = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec3 i; varying vec3 w; ${TONE}
        float strip(float x, float r){ float e = fwidth(x); return 1. - smoothstep(r, r + e * 1.4, abs(x)); }
        void main(){
          vec3 n = normalize(cross(dFdx(w), dFdy(w))), lit = tone(i.x);
          float roof = step(.55, i.y), dist = distance(w, cameraPosition);
          vec3 c = vec3(.03, .032, .055) * (.6 + .6 * abs(dot(n, normalize(vec3(.4, .7, .5))))) + lit * (.05 + .1 * i.y);
          // Les joints des panneaux
          c *= 1. - .35 * strip(fract((i.x + .37) / 6.) - .5, .008);
          // Des lampes par paires au plafond, et une bande rouge et blanche le long du mur
          float lamp = strip(abs(i.z) - .36, .05) * roof * smoothstep(.0, .06, .3 - abs(fract(i.x / 4.) - .5));
          c += lit * lamp * 2.6;
          float glowing = exp(-pow((abs(i.z) - .36) * 5., 2.)) * roof; c += lit * glowing * .16;
          float wall = 1. - roof;
          c = mix(c, vec3(.5, .02, .03), wall * strip(i.y - .26, .035) * .8); c = mix(c, vec3(.5, .5, .52), wall * strip(i.y - .34, .035) * .6);
          c = mix(c, lit * .12, smoothstep(60., 260., dist));
          gl_FragColor = vec4(c, 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }))
  }

  /** Les bouches : un portique pris dans la pente, souligné d'un fil de lumière. */
  private portals() {
    const { half, height } = TUBE, W = half + 8.4, H = height + 3.6, stone: THREE.BufferGeometry[] = [], wire: THREE.BufferGeometry[] = []
    const inner: [number, number][] = [[-half, -0.5], [-half, height * 0.42], [-half * 0.95, height * 0.62], [-half * 0.8, height * 0.82], [-half * 0.52, height * 0.96], [half * 0.52, height * 0.96], [half * 0.8, height * 0.82], [half * 0.95, height * 0.62], [half, height * 0.42], [half, -0.5]]
    MOUTHS.forEach((m) => {
      const shape = new THREE.Shape([[-W, -9], [W, -9], [W, H * 0.34], [W * 0.62, H * 0.86], [W * 0.4, H], [-W * 0.4, H], [-W * 0.62, H * 0.86], [-W, H * 0.34]].map(([x, y]) => new THREE.Vector2(x, y)))
      shape.holes.push(new THREE.Path(inner.map(([x, y]) => new THREE.Vector2(x * 1.03, y * 1.03 - 0.1))))
      const at = new THREE.Matrix4().makeRotationY(m.yaw).setPosition(m.x, m.y, m.z).multiply(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0, m.slope))
      stone.push(new THREE.ExtrudeGeometry(shape, { depth: m.depth + 1, bevelEnabled: false }).translate(0, 0, -1).applyMatrix4(at))
      const path = new THREE.CatmullRomCurve3(inner.map(([x, y]) => new THREE.Vector3(x * 1.06, y * 1.06, -1.08)), false, 'catmullrom', 0.2)
      const g = new THREE.TubeGeometry(path, 60, 0.09, 6).applyMatrix4(at), n = g.attributes.position.count, c = glow(0xff8a2a, 1.7)
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3)); wire.push(g)
    })
    return [new THREE.Mesh(mergeGeometries(stone)!, new THREE.MeshStandardMaterial({ color: 0x23274a, roughness: 0.85, flatShading: true })), new THREE.Mesh(mergeGeometries(wire)!, new THREE.MeshBasicMaterial({ vertexColors: true }))]
  }

  /** Le portique de départ et ses trois feux. */
  private gantry() {
    const group = new THREE.Group(), p = roadPoint(ROAD.start), dark = new THREE.MeshStandardMaterial({ color: 0x1b1f3a, roughness: 0.6 })
    group.position.set(p.x, p.y, p.z); group.rotation.y = p.yaw
    const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x: number, y: number, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); group.add(o) }
    for (const s of [-1, 1]) box(0.5, 7.6, 0.5, dark, s * 8.9, 3.3)
    const flag = new THREE.MeshBasicMaterial({ map: canvasTexture(860, 40, (c) => { for (let i = 0; i < 43; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#0c0f1e' : '#cfd6ea'; c.fillRect(i * 20, j * 20, 20, 20) } }) })
    box(18.3, 0.95, 0.4, [dark, dark, dark, dark, flag, flag], 0, 7)
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshBasicMaterial({ color: OFF })
      this.lamps.push(m)
      box(1.3, 1.3, 0.35, dark, (1 - i) * 1.7, 5.7)
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.46, 24).rotateY(Math.PI), m)
      lamp.position.set((1 - i) * 1.7, 5.7, -0.19); group.add(lamp)
    }
    return group
  }
}

const RED = glow(0xff1c30, 3), GREEN = glow(0x2bff7a, 2.6), OFF = new THREE.Color(0x150a12)
