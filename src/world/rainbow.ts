import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BikePhysics } from '../bike/physics'
import type { Input } from '../input'
import { clamp, damp, lerp, seeded, wrapAngle } from './math'
import { glow, glowMat } from './neon'
import { farHeight } from './outskirts'
import { BOOSTS, inTunnel, LAP, MOUTHS, ROAD, road, roadPoint, roadUnder, tube, TUBE, TUNNELS, wrapS } from './rainbow-ground'
import { TERRAIN, terrainHeight } from './terrain'
import { canvasTexture } from './texture'

/** Tours d'une course, et réglages de la monoplace. */
export const LAPS = 3
const CAR = { max: 36, sprint: 42, boost: 52, push: 24, brake: 38, grip: 62 }
/** Compte à rebours en arrivant seul, et moment où une course à plusieurs ramène tout le monde sur la grille. */
const SOLO = 3, LINE_UP = 4
/** La sortie des stands : sur la droite, pour redevenir vélo. */
const EXIT = { from: wrapS(ROAD.start - 28), to: wrapS(ROAD.start - 10) }
/** Où on redescend de voiture : devant les stands. */
const PADDOCK = { x: 78, z: -61, yaw: 0 }

/** Plus on va vite, plus ça rapporte. */
export const lapPoints = (time: number) => clamp(Math.round((45 - time) * 20) * 10, 200, 5000)

/** Un autre pilote : son tour (0 : sur la grille, `LAPS` + 1 : arrivé) et sa place sur le circuit. */
export interface Rival { id: number; lap: number; x: number; z: number }
type Phase = 'free' | 'soon' | 'race' | 'done'

/** La route arc-en-ciel : son décor, la conduite de la monoplace, les tours et la course. */
export class RainbowRoad {
  readonly group = new THREE.Group()
  driving = false
  phase: Phase = 'free'
  /** Secondes avant le départ ; négatif ensuite. */
  lights = 0
  lapTime = 0
  best = 0
  /** Tour en cours pendant une course. */
  lap = 0
  place = 1
  rivals: Rival[] = []
  onEvent: (e: 'enter' | 'leave' | 'light' | 'go' | 'boost' | 'bump') => void = () => {}
  onLap: (time: number) => void = () => {}
  onFinish: (place: number, total: number, time: number) => void = () => {}
  private s = 0
  private d = 0
  /** Angle entre la voiture et la route. */
  private h = 0
  private v = 0
  private raceTime = 0
  private slot = 0
  private grid: number[] = []
  private pads = false
  private hurt = 0
  private rest = 0
  private last = { x: 0, z: 0 }
  private clock = 0
  private deck = this.ribbon()
  private lamps: THREE.MeshBasicMaterial[] = []

  constructor() {
    this.group.add(this.deck, ...this.tunnels(), this.crystals(), ...this.portals(), ...this.pylons(), this.gantry(), this.gate())
  }

  get speed() { return this.v }

  update(b: BikePhysics, dt: number) {
    this.clock += dt
    this.group.visible = b.y > -3 // sous la ville, on ne la voit pas
    this.deck.material.uniforms.t.value = this.clock % 1000
    this.deck.material.uniforms.bike.value.set(b.x, b.y, b.z)
    if (this.driving && b.rail !== this.drive) this.stop()
    this.rest = Math.max(0, this.rest - dt)
    if (!this.driving && this.rest <= 0 && b.crashed <= 0 && !b.boat && !b.rail && b.loop < 0) {
      const p = roadUnder(b.x, b.z)
      if (p && Math.abs(p.y - b.y) < 1.6) this.enter(b)
    }
    if (!this.driving) return this.show(-1)
    // Le classement : ceux qui ont fini d'abord, puis la distance parcourue
    if (this.phase === 'race') this.place = 1 + this.rivals.filter((r) => r.lap > LAPS || this.reached(r) > this.progress(this.lap, this.s)).length
    this.show(this.lights)
  }

  /** Monte dans la monoplace, sur la grille. */
  enter(b: BikePhysics) {
    this.driving = true
    this.phase = 'free'; this.lap = 0
    this.line(0, SOLO)
    b.rail = this.drive
    this.pose(b)
    this.onEvent('enter')
  }
  /** Redescend devant les stands. */
  leave(b: BikePhysics) {
    b.rail = null
    this.stop()
    b.spawn(PADDOCK.x, PADDOCK.z, PADDOCK.yaw)
    b.speed = 5
    this.onEvent('leave')
  }
  private stop() { this.driving = false; this.phase = 'free'; this.lap = 0; this.rivals = []; this.rest = 1.5 }

  /** Le relais annonce une course dans `ms` entre ces riders. */
  announce(ms: number, ids: number[], me: number) {
    if (!this.driving || !ids.includes(me)) return
    this.phase = 'soon'; this.lap = 0
    this.lights = Math.max(0.1, ms / 1000); this.grid = ids; this.slot = ids.indexOf(me)
    if (this.lights <= LINE_UP) this.line(this.slot, this.lights)
  }
  private line(slot: number, lights: number) {
    this.s = wrapS(ROAD.start - 5 - slot * 4); this.d = slot % 2 ? -2.3 : 2.3
    this.h = this.v = 0; this.lights = lights; this.lapTime = this.raceTime = 0
  }
  /** À l'arrêt sur la grille ; avant une course, on peut encore rouler. */
  private get held() { return this.lights > 0 && (this.phase !== 'soon' || this.lights <= LINE_UP) }

  private progress(lap: number, s: number) { return lap * LAP + wrapS(s - ROAD.start) - (lap ? 0 : LAP) }
  private reached(r: Rival) { const p = roadUnder(r.x, r.z); return p ? this.progress(r.lap, p.s) : -Infinity }
  /** Ce que dit l'écran. */
  get status() {
    const sec = (v: number) => `${v.toFixed(1)} s`
    if (this.phase === 'soon') return this.held ? 'Get ready' : `Race in ${Math.ceil(this.lights)}`
    if (this.phase === 'race') return `P${this.place}/${this.rivals.length + 1}   Lap ${Math.max(1, this.lap)}/${LAPS}   ${sec(this.raceTime)}`
    if (this.rivals.length) return `Lap ${sec(this.lapTime)}   Next race soon` // une course tourne déjà, ou vient de finir
    return `Lap ${sec(this.lapTime)}${this.best ? `   Best ${sec(this.best)}` : ''}`
  }

  private drive = (dt: number, input: Input) => { if (this.bike) this.step(this.bike, dt, input) }
  private bike: BikePhysics | null = null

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
    if (this.held) { this.v = 0; return this.pose(b) }

    const q = roadPoint(Math.floor(this.s)), racing = this.phase === 'race'
    let max = input.sprint ? CAR.sprint : CAR.max
    if (racing && this.place > 1) {
      // L'aspiration : celui qui est derrière revient un peu
      const lead = Math.max(...this.rivals.map((r) => this.reached(r)))
      max *= 1 + clamp((lead - this.progress(this.lap, this.s)) / 1200, 0, 0.08)
    }
    if (input.forward && this.v < max) this.v += CAR.push * (1 - 0.8 * Math.max(0, this.v / max)) * dt
    else if (!input.forward || this.v > max) this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), (input.forward ? 6 : 5) * dt)
    if (input.back) this.v = Math.max(-6, this.v - (this.v > 0 ? CAR.brake : 8) * dt)

    const pad = BOOSTS.some(([from, to, side]) => this.s > from && this.s < to && this.d * side > -0.4)
    if (pad && this.v > 2) this.v = Math.min(CAR.boost, this.v + 60 * dt)
    if (pad && !this.pads) this.onEvent('boost')
    this.pads = pad

    // Aucune aide : la voiture va tout droit si on ne tourne pas. L'adhérence borne le virage, donc trop vite, elle élargit
    const turn = b.steer * Math.min(1.6, CAR.grip / Math.max(8, Math.abs(this.v))) * clamp(this.v / 6, -1, 1)
    // Braquer fort à pleine vitesse use les pneus et ralentit
    this.v -= Math.sign(this.v) * Math.max(0, Math.abs(turn * this.v) - CAR.grip * 0.7) * 0.3 * dt
    const from = this.s, limit = ROAD.half - 1.05, along = (this.v * Math.cos(this.h)) / (1 - clamp(this.d * q.curve, -0.5, 0.5))
    this.h = clamp(this.h + (turn - q.curve * along) * dt, -1.2, 1.2)
    this.s = wrapS(this.s + along * dt)
    this.d += this.v * Math.sin(this.h) * dt

    if (!racing && this.d < -limit && b.steer < -0.4 && this.s > EXIT.from && this.s < EXIT.to) return this.leave(b)
    if (Math.abs(this.d) > limit) {
      const hit = this.v * Math.sin(this.h) * Math.sign(this.d)
      this.d = clamp(this.d, -limit, limit)
      if (hit > 0) {
        this.h *= -0.25
        this.v *= 1 - Math.min(0.3, hit * 0.022)
        this.v = Math.max(Math.min(this.v, 8), this.v - 16 * dt) // frotter la glissière freine : elle ne conduit pas à notre place
        if (hit > 3.5 && this.hurt <= 0) { this.hurt = 0.5; this.onEvent('bump') }
      }
    }

    this.lapTime += dt
    if (racing) this.raceTime += dt
    // La ligne : on ne la compte qu'en marche avant
    const a = wrapS(from - ROAD.start), z = wrapS(this.s - ROAD.start)
    if (a > LAP * 0.75 && z < LAP * 0.25) this.cross()
    else if (z > LAP * 0.75 && a < LAP * 0.25) { if (racing && this.lap > 0) this.lap--; this.whole = false }
    if (z > LAP * 0.4 && z < LAP * 0.6) this.whole = true
    this.pose(b)
  }

  /** Vrai une fois le milieu du tour passé : reculer sur la ligne ne fait pas un tour. */
  private whole = false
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

  /** Pose le vélo (donc la voiture) sur la route. */
  private pose(b: BikePhysics) {
    this.bike = b
    const i = Math.floor(this.s), k = this.s - i, p = roadPoint(i), q = roadPoint(i + 1), yaw = p.yaw + wrapAngle(q.yaw - p.yaw) * k, bank = lerp(p.bank, q.bank, k)
    b.x = lerp(p.x, q.x, k) + Math.cos(yaw) * this.d; b.z = lerp(p.z, q.z, k) - Math.sin(yaw) * this.d
    b.y = lerp(p.y, q.y, k) - this.d * bank
    b.yaw = yaw + this.h
    b.pitch = Math.atan(lerp(p.slope, q.slope, k)); b.lean = Math.atan(bank)
    b.speed = this.v; b.vx = Math.sin(b.yaw) * this.v; b.vz = Math.cos(b.yaw) * this.v; b.vy = 0
    b.grounded = true
    b.airTime = b.clearance = b.stepOffset = b.preload = b.compress = b.revert = b.slip = 0
    this.last.x = b.x; this.last.z = b.z
  }

  /** Les feux : trois rouges qui s'allument, puis tout au vert. */
  private show(lights: number) {
    const on = lights > 0 && lights <= 3 ? 4 - Math.ceil(lights) : 0, green = this.driving && lights <= 0 && lights > -2 && this.raceTime + this.lapTime < 2
    this.lamps.forEach((m, i) => m.color.copy(green ? GREEN : on > i ? RED : OFF))
  }

  /** La chaussée : bitume sombre, liserés de lumière. `info` : écart en travers (-1 à 1), abscisse, bord. */
  private ribbon() {
    const { half } = ROAD, o = half + 0.35
    const cut: [number, number, number][] = [[-o, -0.55, 2], [-o, 0.3, 1], [-half - 0.17, 0.3, 1], [-half, 0, 1], [-half, 0, 0], [half, 0, 0], [half, 0, 1], [half + 0.17, 0.3, 1], [o, 0.3, 1], [o, -0.55, 2], [-o, -0.55, 2]]
    const n = cut.length, pos: number[] = [], info: number[] = [], idx: number[] = []
    for (let i = 0; i <= LAP; i++) {
      const p = roadPoint(i), cx = Math.cos(p.yaw), cz = -Math.sin(p.yaw)
      for (const [d, h, edge] of cut) { pos.push(p.x + cx * d, p.y - d * p.bank + h, p.z + cz * d); info.push(d / half, i, edge) }
      if (i) for (let k = 0; k < n - 1; k++) { if (k === 3 || k === 5) continue; const a = (i - 1) * n + k, c = a + n; idx.push(a, c, a + 1, a + 1, c, c + 1) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(info, 3)); g.setIndex(idx)
    const pads = BOOSTS.map(([a, b, side]) => new THREE.Vector3(a, b, side))
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { t: { value: 0 }, bike: { value: new THREE.Vector3() }, pads: { value: pads } },
      vertexShader: `attribute vec3 info; varying vec3 i; varying vec3 w;
        void main(){ i = info; w = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float t; uniform vec3 bike, pads[${BOOSTS.length}]; varying vec3 i; varying vec3 w;
        ${HUE}
        float bar(float x, float r){ float e = fwidth(x); return (1. - smoothstep(r, r + e * 1.3, abs(x))) * min(1., r * 2.2 / e); }
        void main(){
          float u = i.x, s = i.y, side = u * ${half.toFixed(1)};
          float away = distance(w, cameraPosition), out_ = step(${EXIT.from.toFixed(1)}, s) * step(s, ${EXIT.to.toFixed(1)}) * step(u, 0.);
          vec3 tone = hue(s / ${LAP.toFixed(1)} * 3. - t * .03), c = vec3(.017, .019, .042);
          // Un reflet mouillé, qui prend la couleur du moment
          c += tone * .025 * (.6 + .4 * sin(side * 2.1 + s * .05));
          c += tone * .06 * pow(1. - abs(normalize(cameraPosition - w).y), 3.);
          // Sept fils de lumière très fins, comme les voies d'un arc-en-ciel, et des pointillés blancs au milieu
          float lane = (u + 1.) * 4.;
          c += hue(floor(lane + .5) / 7.5) * bar(fract(lane + .5) - .5, .012) * step(.5, lane) * step(lane, 7.5) * .42;
          c += vec3(.5) * bar(side, .06) * step(.5, fract(s / 6.));
          for (int k = 0; k < ${BOOSTS.length}; k++) {
            float on = step(pads[k].x, s) * step(s, pads[k].y) * step(.02, u * pads[k].z) * step(abs(u), .9);
            c = mix(c, vec3(1.1, .95, .25), on * smoothstep(.5, .56, fract((s + abs(abs(u) - .46) * 6.) / 3. - t * 1.6)));
          }
          // La ligne, en damier
          if (abs(s - ${ROAD.start.toFixed(1)}) < .8${ROAD.start < 1 ? ` || s > ${(LAP - 0.8 + ROAD.start).toFixed(1)}` : ''}) c = vec3(mod(floor(side) + floor(s / .8) + 40., 2.)) * .8 + .04;
          c = mix(c, vec3(.1, 1.1, .45), out_ * step(u, -.62) * smoothstep(.5, .56, fract((-side * 1. + abs(fract(s / 3.) - .5) * 2.) / 1.6 - t * 1.4)));
          c *= 1. - .6 * smoothstep(1.7, .4, length((w.xz - bike.xz) * .8)) * step(abs(bike.y - w.y), 1.);
          if (i.z > .5) {
            if (i.z < 1.01 && out_ > .5) discard; // la sortie des stands est ouverte
            c = i.z > 1.01 ? vec3(.012, .014, .03) + tone * .12 : mix(vec3(.02, .024, .05) + tone * .18, tone * 1.1 + .05, smoothstep(${(0.12 / 5 + 1).toFixed(3)}, ${(0.17 / 5 + 1).toFixed(3)}, abs(u)));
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

  /** L'intérieur des deux tunnels : béton et arceaux sous la crête, roche et cristaux sous le sommet. */
  private tunnels() {
    return TUNNELS.map(([a, b], cave) => {
      const pos: number[] = [], info: number[] = [], idx: number[] = [], rnd = seeded(83), n = 11
      for (let s = a; s <= b; s++) {
        const p = roadPoint(s), { half, height } = tube(s), cx = Math.cos(p.yaw), cz = -Math.sin(p.yaw), rough = cave ? clamp(Math.min(s - a - 10, b - 10 - s) / 14, 0, 1) : 0
        const shape: [number, number][] = [[-half, -0.62], [-half, height * 0.35], [-half * 0.94, height * 0.6], [-half * 0.7, height * 0.86], [-half * 0.3, height], [half * 0.3, height], [half * 0.7, height * 0.86], [half * 0.94, height * 0.6], [half, height * 0.35], [half, -0.62], [-half, -0.62]]
        shape.forEach(([d, h], k) => {
          const grow = k > 0 && k < 9 ? 1 + rnd() * 0.16 * rough : 1
          // Le sol penche avec la route, sinon il la recouvre dans les virages
          pos.push(p.x + cx * d * grow, p.y + h * grow - (h < 0 ? d * p.bank : 0), p.z + cz * d * grow); info.push(s, h)
        })
        if (s > a) for (let k = 0; k < n - 1; k++) { const q = (s - a - 1) * n + k, r = q + n; idx.push(q, q + 1, r, q + 1, r + 1, r) }
      }
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(info, 2)); g.setIndex(idx)
      return new THREE.Mesh(g, new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        vertexShader: 'attribute vec2 info; varying vec2 i; varying vec3 w; void main(){ i = info; w = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }',
        fragmentShader: `varying vec2 i; varying vec3 w; ${HUE}
          void main(){
            vec3 n = normalize(cross(dFdx(w), dFdy(w))), tone = hue(i.x / ${LAP.toFixed(1)} * 3.);
            float facet = .5 + .5 * dot(n, normalize(vec3(.4, .7, .5))), low = exp(-max(0., i.y) * ${cave ? '.16' : '.3'});
            ${cave
              ? 'vec3 c = vec3(.05, .035, .095) * (.35 + facet) + tone * low * (.05 + .13 * facet);'
              : `vec3 c = vec3(.028, .031, .058) * (.6 + facet * .6) + tone * low * .05;
                 float r = fract(i.x / 7.) - .5, e = fwidth(i.x / 7.);
                 c += vec3(.35, .85, 1.1) * (1. - smoothstep(.02, .02 + e, abs(r))) * step(.0, i.y) * .9;`}
            gl_FragColor = vec4(c, 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }))
    })
  }

  /** Les cristaux de la grotte : la couleur suit la route, tout l'arc-en-ciel d'un bout à l'autre. */
  private crystals() {
    const [a, b] = TUNNELS[1], rnd = seeded(59), N = 330, color = new THREE.Color(), o = new THREE.Object3D(), up = new THREE.Vector3(0, 1, 0), dir = new THREE.Vector3()
    const mesh = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.0, 0.5, 1, 6).translate(0, 0.42, 0).toNonIndexed(), new THREE.ShaderMaterial({
      vertexShader: 'varying vec3 c, w; varying float k; void main(){ c = instanceColor; k = position.y; vec4 p = instanceMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }',
      fragmentShader: `varying vec3 c, w; varying float k;
        void main(){ vec3 n = normalize(cross(dFdx(w), dFdy(w))); float f = .5 + .5 * dot(n, normalize(vec3(.5, .6, -.4)));
          gl_FragColor = vec4(c * (.16 + .75 * f * f + .55 * k * k), 1.);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`,
    }), N)
    for (let i = 0; i < N; i++) {
      // Par bouquets : au sol le long des murs, et quelques-uns qui pendent
      const lot = Math.floor(i / 5), s = a + 14 + ((lot * 37.7) % (b - a - 26)) + rnd() * 3, p = roadPoint(s), { half, height } = tube(s)
      const side = lot % 2 ? 1 : -1, hang = lot % 4 === 3, d = side * (hang ? half * (0.35 + rnd() * 0.35) : half - 0.4 - rnd() * Math.max(0.5, (half - 8.2) * 0.7)), y = hang ? height * 1.02 : -0.7 - d * p.bank
      const x = p.x + Math.cos(p.yaw) * d, z = p.z - Math.sin(p.yaw) * d, size = (hang ? 1.6 : 1.2) + rnd() * (half - 6.4) * 0.45
      dir.set(-Math.cos(p.yaw) * side * (hang ? 0.1 : 0.35) + (rnd() - 0.5) * 0.7, hang ? -1 : 1, Math.sin(p.yaw) * side * (hang ? 0.1 : 0.35) + (rnd() - 0.5) * 0.7).normalize()
      o.position.set(x, p.y + y, z); o.quaternion.setFromUnitVectors(up, dir); o.scale.set(size * 0.36, size, size * 0.36); o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, color.setHSL(((s - a) / (b - a)) * 0.86, 0.85, 0.5).multiplyScalar(1.5))
    }
    mesh.computeBoundingSphere()
    return mesh
  }

  /** Les bouches : un portique taillé dans la pente, souligné d'un fil arc-en-ciel. */
  private portals() {
    const { half, height } = TUBE, W = half + 4, H = height + 3.4, stone: THREE.BufferGeometry[] = [], wire: THREE.BufferGeometry[] = []
    const inner: [number, number][] = [[-half, -0.62], [-half, height * 0.35], [-half * 0.94, height * 0.6], [-half * 0.7, height * 0.86], [-half * 0.3, height], [half * 0.3, height], [half * 0.7, height * 0.86], [half * 0.94, height * 0.6], [half, height * 0.35], [half, -0.62]]
    for (const m of MOUTHS) {
      const shape = new THREE.Shape([[-W, -12], [W, -12], [W, H * 0.62], [W * 0.62, H], [-W * 0.62, H], [-W, H * 0.62]].map(([x, y]) => new THREE.Vector2(x, y)))
      shape.holes.push(new THREE.Path(inner.map(([x, y]) => new THREE.Vector2(x * 1.07, y * 1.05 - 0.1))))
      const at = new THREE.Matrix4().makeRotationY(m.yaw).setPosition(m.x, m.y, m.z).multiply(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0, m.slope))
      stone.push(new THREE.ExtrudeGeometry(shape, { depth: m.depth + 1, bevelEnabled: false }).translate(0, 0, -1).applyMatrix4(at))
      const path = new THREE.CatmullRomCurve3(inner.map(([x, y]) => new THREE.Vector3(x * 1.09, y * 1.07, -1.08)), false, 'catmullrom', 0.2)
      const g = new THREE.TubeGeometry(path, 60, 0.1, 6).applyMatrix4(at), n = g.attributes.position.count, col: number[] = [], c = new THREE.Color()
      for (let i = 0; i < n; i++) { c.setHSL((Math.floor(i / 7) / 60) * 0.83, 1, 0.55).multiplyScalar(1.7); col.push(c.r, c.g, c.b) }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); wire.push(g)
    }
    return [new THREE.Mesh(mergeGeometries(stone)!, new THREE.MeshStandardMaterial({ color: 0x23274a, roughness: 0.85, flatShading: true })), new THREE.Mesh(mergeGeometries(wire)!, new THREE.MeshBasicMaterial({ vertexColors: true }))]
  }

  /** Des piles fines tiennent la route au-dessus de la ville. */
  private pylons() {
    const legs: THREE.BufferGeometry[] = [], lines: THREE.BufferGeometry[] = []
    for (let s = 0; s < LAP; s += 33) {
      const p = road[s]
      if (inTunnel(s, 14)) continue
      const ground = p.x > TERRAIN.x1 ? Math.min(farHeight(p.x, p.z), terrainHeight(130, p.z)) - 7 : terrainHeight(p.x, p.z), h = p.y - 0.5 - ground
      if (h < 6) continue
      const at = new THREE.Matrix4().makeRotationY(p.yaw).setPosition(p.x, p.y - 0.5, p.z).multiply(new THREE.Matrix4().makeShear(-p.bank, 0, 0, 0, 0, p.slope))
      legs.push(new THREE.BoxGeometry(1.5, h, 2.2).translate(0, -h / 2, 0).applyMatrix4(at), new THREE.BoxGeometry(9.6, 0.7, 1.6).translate(0, -0.35, 0).applyMatrix4(at))
      for (const z of [-1.12, 1.12]) lines.push(new THREE.BoxGeometry(0.12, h - 1.2, 0.05).translate(0, -h / 2 - 0.4, z).applyMatrix4(at))
    }
    return [new THREE.Mesh(mergeGeometries(legs)!, new THREE.MeshStandardMaterial({ color: 0x1b1f3a, roughness: 0.7 })), new THREE.Mesh(mergeGeometries(lines)!, glowMat(0x19b8ff, 1.1))]
  }

  /** Le portique de départ et ses trois feux. */
  private gantry() {
    const group = new THREE.Group(), p = roadPoint(ROAD.start), dark = new THREE.MeshStandardMaterial({ color: 0x1b1f3a, roughness: 0.6 })
    group.position.set(p.x, p.y, p.z); group.rotation.y = p.yaw
    const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x: number, y: number, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); group.add(o) }
    for (const s of [-1, 1]) box(0.45, 7, 0.45, dark, s * 6.1, 3)
    const flag = new THREE.MeshBasicMaterial({ map: canvasTexture(512, 40, (c) => { for (let i = 0; i < 26; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#0c0f1e' : '#cfd6ea'; c.fillRect(i * 20, j * 20, 20, 20) } }) })
    box(12.7, 0.95, 0.4, [dark, dark, dark, dark, flag, flag], 0, 6.4)
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshBasicMaterial({ color: OFF })
      this.lamps.push(m)
      box(1.3, 1.3, 0.35, dark, (1 - i) * 1.7, 5.1)
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.46, 24).rotateY(Math.PI), m)
      lamp.position.set((1 - i) * 1.7, 5.1, -0.19); group.add(lamp)
    }
    return group
  }

  /** L'entrée des stands, face à la place : un simple cadre aux couleurs de la route. */
  private gate() {
    const parts: THREE.BufferGeometry[] = [], c = new THREE.Color(), y = terrainHeight(78, -67)
    for (let i = 0; i < 3; i++) {
      const w = 5 - i * 0.28, h = 5.2 - i * 0.28, path = new THREE.CatmullRomCurve3([[-w, -1], [-w, h - 1], [-w + 1, h], [w - 1, h], [w, h - 1], [w, -1]].map(([x, v]) => new THREE.Vector3(x, v, 0)), false, 'catmullrom', 0.15)
      const g = new THREE.TubeGeometry(path, 80, 0.055, 6), n = g.attributes.position.count, col: number[] = []
      for (let k = 0; k < n; k++) { c.setHSL(((Math.floor(k / 7) / 80) * 0.5 + i * 0.16) % 1, 1, 0.55).multiplyScalar(1.6); col.push(c.r, c.g, c.b) }
      g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); parts.push(g)
    }
    const mesh = new THREE.Mesh(mergeGeometries(parts)!, new THREE.MeshBasicMaterial({ vertexColors: true }))
    mesh.position.set(78, y, -67)
    return mesh
  }
}

const HUE = 'vec3 hue(float h){ vec3 c = .5 + .5 * cos(6.2832 * (h + vec3(0., .67, .33))); return c * c; }'
const RED = glow(0xff1c30, 3), GREEN = glow(0x2bff7a, 2.6), OFF = new THREE.Color(0x150a12)
