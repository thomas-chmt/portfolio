import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BikePhysics } from '../bike/physics'
import type { Input } from '../input'
import { clamp, damp, lerp, wrapAngle } from './math'
import { glow, glowMat } from './neon'
import { BASIN, basinSide, BOOSTS, inTunnel, LAP, MOUTHS, ROAD, road, roadPoint, roadUnder, tube, TUBE, TUNNELS, wrapS } from './circuit-ground'
import { circuitDecor, TONE } from './circuit-decor'
import { terrainHeight } from './terrain'
import { canvasTexture } from './texture'

/** Tours d'une course, et réglages de la monoplace. */
export const LAPS = 2
const CAR = { max: 36, sprint: 42, boost: 52, push: 24, brake: 38, grip: 62 }
/** Compte à rebours en arrivant seul, et moment où une course à plusieurs ramène tout le monde sur la grille. */
const SOLO = 3, LINE_UP = 4
/** L'entrée, derrière la place : on la franchit et on est sur la grille. */
const GATE = { x: 78, z: -67, half: 4.4 }
/** Où on redescend de voiture : devant l'entrée. */
const PADDOCK = { x: 78, z: -61, yaw: 0 }

/** Plus on va vite, plus ça rapporte. */
export const lapPoints = (time: number) => clamp(Math.round((105 - time) * 10) * 10, 200, 5000)

/** Un autre pilote : son tour (0 : sur la grille, `LAPS` + 1 : arrivé) et sa place sur le circuit. */
export interface Rival { id: number; lap: number; x: number; z: number }
type Phase = 'free' | 'soon' | 'race' | 'done'

/** Le circuit de Monaco : la chaussée et ses tunnels, la conduite de la monoplace, les tours et la course. */
export class Circuit {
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
  private onPad = false
  private hurt = 0
  private rest = 0
  private last = { x: 0, z: 0 }
  private clock = 0
  private deck = this.ribbon()
  private veil = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { t: { value: 0 } },
    vertexShader: 'varying vec2 u; void main(){ u = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `uniform float t; varying vec2 u;
      void main(){
        // Un drapeau à damier fait de lumière, qui ondule et s'efface vers le bas
        vec2 p = u + vec2(0., sin(u.x * 1.3 + t * 2.4) * .16); vec2 k = floor(p / .8); float on = mod(k.x + k.y, 2.);
        float a = smoothstep(-.6, 4.6, u.y);
        gl_FragColor = vec4(mix(vec3(.02, .03, .07), vec3(.85, .95, 1.15), on), (.14 + .5 * on) * a);
        #include <colorspace_fragment>
      }`,
  })
  private decor = circuitDecor()
  private lamps: THREE.MeshBasicMaterial[] = []

  constructor() {
    this.group.add(this.deck, ...this.tunnels(), ...this.portals(), this.gantry(), this.gate(), this.decor.group)
  }

  get speed() { return this.v }

  update(b: BikePhysics, dt: number) {
    this.clock += dt
    this.group.visible = b.y > -3 // sous la ville, on ne la voit pas
    this.deck.material.uniforms.t.value = this.veil.uniforms.t.value = this.clock % 1000
    this.decor.tick(this.clock)
    this.deck.material.uniforms.bike.value.set(b.x, b.y, b.z)
    if (this.driving && b.rail !== this.drive) this.stop()
    this.rest = Math.max(0, this.rest - dt)
    if (!this.driving && this.rest <= 0 && b.crashed <= 0 && !b.boat && !b.rail && b.loop < 0) {
      if (Math.abs(b.x - GATE.x) < GATE.half && Math.abs(b.z - GATE.z) < 1.1 && b.y < terrainHeight(GATE.x, GATE.z) + 4) this.enter(b)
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
  /** Redescend devant l'entrée. */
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
    this.s = wrapS(ROAD.start - 5 - slot * 4); this.d = slot % 2 ? -1.8 : 1.8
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
    if (pad && !this.onPad) this.onEvent('boost')
    this.onPad = pad

    // Aucune aide : la voiture va tout droit si on ne tourne pas. L'adhérence borne le virage, donc trop vite, elle élargit
    const turn = b.steer * Math.min(1.6, CAR.grip / Math.max(8, Math.abs(this.v))) * clamp(this.v / 6, -1, 1)
    // Braquer fort à pleine vitesse use les pneus et ralentit
    this.v -= Math.sign(this.v) * Math.max(0, Math.abs(turn * this.v) - CAR.grip * 0.7) * 0.3 * dt
    const from = this.s, limit = ROAD.half - 1.05, along = (this.v * Math.cos(this.h)) / (1 - clamp(this.d * q.curve, -0.5, 0.5))
    this.h = clamp(this.h + (turn - q.curve * along) * dt, -1.2, 1.2)
    this.s = wrapS(this.s + along * dt)
    this.d += this.v * Math.sin(this.h) * dt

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
    const on = this.driving && lights > 0 && lights <= 3 ? 4 - Math.ceil(lights) : 0, green = this.driving && lights <= 0 && lights > -2 && this.raceTime + this.lapTime < 2
    this.lamps.forEach((m, i) => m.color.copy(green ? GREEN : on > i ? RED : OFF))
  }

  /**
   * La chaussée, d'une glissière à l'autre, et les trottoirs. `info` : écart à l'axe en mètres, abscisse,
   * nature (0 : bitume, 1 : glissière, 2 : trottoir, 3 : mur extérieur), courbure voisine, qui pose les vibreurs.
   */
  private ribbon() {
    const { half } = ROAD, a = half + 0.1, o = half + 0.42, pos: number[] = [], info: number[] = [], idx: number[] = []
    const near = road.map((_, i) => { let k = 0; for (let j = -7; j <= 7; j++) { const c = roadPoint(i + j).curve; if (Math.abs(c) > Math.abs(k)) k = c } return k })
    /** Jusqu'où va le trottoir : au bord de l'eau le long du port, contre la paroi dans les tunnels. */
    const reach = (i: number, side: number) => {
      const p = roadPoint(i)
      if (inTunnel(wrapS(i), 1)) return [tube(wrapS(i)).half + 0.2, -0.4]
      if (side > 0) { const d = BASIN.quay + 2.4; if (basinSide(p.x + Math.cos(p.yaw) * d, p.z - Math.sin(p.yaw) * d) > 0) return [BASIN.quay + 1.4, BASIN.bed - p.y] }
      return [o + 2.5, -1.6]
    }
    const wide = [1, -1].map((side) => road.map((_, i) => reach(i, side)))
    for (let i = 0; i <= LAP; i++) {
      const p = roadPoint(i), cx = Math.cos(p.yaw), cz = -Math.sin(p.yaw), w = wrapS(i), [l, r] = wide.map((v) => v[w])
      const cut: [number, number, number][] = [[-r[0], r[1], 3], [-r[0], 0.12, 3], [-r[0], 0.12, 2], [-o, 0.12, 2], [-o, 0.12, 1], [-o, 0.95, 1], [-a, 0.95, 1], [-a, -0.02, 1], [-a, 0, 0]]
      const all = [...cut.map(([d, h, k]) => [d, h, k]), ...[[a, 0, 0], [a, -0.02, 1], [a, 0.95, 1], [o, 0.95, 1], [o, 0.12, 1], [o, 0.12, 2], [l[0], 0.12, 2], [l[0], 0.12, 3], [l[0], l[1], 3]]]
      for (const [d, h, kind] of all) { pos.push(p.x + cx * d, p.y - clamp(d, -o, o) * p.bank + h, p.z + cz * d); info.push(d, i, kind, near[w]) }
      if (i) for (let k = 0; k < all.length - 1; k++) { if (all[k][2] !== all[k + 1][2]) continue; const q = (i - 1) * all.length + k, c = q + all.length; idx.push(q, c, q + 1, q + 1, c, c + 1) }
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('info', new THREE.Float32BufferAttribute(info, 4)); g.setIndex(idx)
    const m = new THREE.ShaderMaterial({
      side: THREE.DoubleSide, uniforms: { t: { value: 0 }, bike: { value: new THREE.Vector3() }, pads: { value: BOOSTS.map(([a, b, side]) => new THREE.Vector3(a, b, side)) } },
      vertexShader: `attribute vec4 info; varying vec4 i; varying vec3 w;
        void main(){ i = info; w = position; gl_Position = projectionMatrix * viewMatrix * vec4(position, 1.); }`,
      fragmentShader: `uniform float t; uniform vec3 bike, pads[${BOOSTS.length}]; varying vec4 i; varying vec3 w;
        ${TONE}
        float bar(float x, float r){ float e = fwidth(x); return (1. - smoothstep(r, r + e * 1.3, abs(x))) * min(1., r * 2.2 / e); }
        float hash(vec2 v){ return fract(sin(dot(v, vec2(12.9898, 78.233))) * 43758.5453); }
        void main(){
          float d = i.x, s = i.y, ad = abs(d), away = distance(w, cameraPosition), under = inside(s), turn = i.w * sign(d);
          vec3 lit = tone(s), c;
          // Rouge et blanc, par blocs
          vec3 kerb = mix(vec3(.62, .015, .03), vec3(.62, .64, .7), step(.5, fract(s / 2.4)));
          // La lumière des lampadaires, tous les 30 m
          float pool = mix(exp(-pow(mod(s, 30.) - 15., 2.) / 34.), .55, under);
          if (i.z < .5) {
            c = vec3(.02, .022, .04) * (.85 + .3 * hash(floor(w.xz * 6.)) * smoothstep(40., 5., away));
            c += lit * (.012 + .05 * pool);
            // Le bitume mouillé garde un reflet, plus fort de loin
            c += lit * .16 * pow(1. - abs(normalize(cameraPosition - w).y), 4.) * (.6 + .4 * sin(d * 2.1 + s * .05));
            // La trajectoire, plus sombre
            c *= 1. - .22 * smoothstep(1.5, .3, abs(d - clamp(i.w * 60., -1.9, 1.9)));
            float in_ = smoothstep(.02, .026, turn), out_ = smoothstep(.034, .042, -turn), edge = step(3.28, ad) * max(in_, out_);
            c += vec3(.5) * bar(ad - 3.2, .055) * (1. - max(in_, out_));
            c = mix(c, kerb * (.5 + .6 * pool), edge);
            for (int k = 0; k < ${BOOSTS.length}; k++) {
              float on = step(pads[k].x, s) * step(s, pads[k].y) * step(.05, d * pads[k].z) * step(ad, 3.1);
              c = mix(c, vec3(.15, 1.05, 1.2), on * smoothstep(.5, .56, fract((s + abs(ad - 1.6) * 1.4) / 3. - t * 1.6)));
            }
            // Les cases de la grille, en quinconce, puis la ligne en damier
            float back = ${LAP.toFixed(1)} - s - 2.2, slot = floor(back / 4.), at = fract(back / 4.) * 4., side = mod(slot, 2.) < .5 ? 1. : -1.;
            if (back > 0. && slot < 10.) c += vec3(.55) * max(bar(at - .25, .09) * step(abs(d - side * 1.8), 1.05), bar(abs(d - side * 1.8) - 1., .06) * step(at, 1.6) * step(.2, at));
            if (s < .8 || s > ${(LAP - 0.8).toFixed(1)}) c = vec3(mod(floor(d) + floor(s / .8) + 40., 2.)) * .8 + .04;
            c *= 1. - .6 * smoothstep(1.7, .4, length((w.xz - bike.xz) * .8)) * step(abs(bike.y - w.y), 1.);
          } else if (i.z < 1.5) {
            // La glissière : trois lisses d'acier, un fil de lumière en haut, des piles de pneus dehors dans les virages serrés
            c = vec3(.045, .05, .085) * (.8 + .4 * bar(fract(s / 4.) - .5, .02)) + lit * .07 * (.4 + pool);
            c = mix(c, kerb * .6, smoothstep(.03, .036, -turn));
            c += lit * 1.25 * step(${(ROAD.half + 0.11).toFixed(2)}, ad) * step(ad, ${(ROAD.half + 0.41).toFixed(2)});
          } else if (i.z < 2.5) {
            vec2 slab = abs(fract(vec2(d, s) / vec2(.8, 1.2)) - .5);
            c = vec3(.034, .036, .062) * (.8 + .2 * step(max(slab.x, slab.y), .47)) + lit * (.015 + .05 * pool);
          } else c = vec3(.03, .034, .06) + lit * .04;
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

  /** L'intérieur des deux tunnels : arceaux froids dans la montée, puis les rampes de lampes orange jusqu'au Tabac. */
  private tunnels() {
    return TUNNELS.map(([a, b], low) => {
      const pos: number[] = [], info: number[] = [], idx: number[] = [], n = 13
      for (let s = a; s <= b; s++) {
        const p = roadPoint(s), { half, height } = tube(s), cx = Math.cos(p.yaw), cz = -Math.sin(p.yaw)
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
            ${low
              // Des lampes par paires au plafond, et une bande rouge et blanche le long du mur
              ? `float lamp = strip(abs(i.z) - .36, .05) * roof * smoothstep(.0, .06, .3 - abs(fract(i.x / 4.) - .5));
                 c += lit * lamp * 2.6;
                 float glowing = exp(-pow((abs(i.z) - .36) * 5., 2.)) * roof; c += lit * glowing * .16;
                 float wall = 1. - roof;
                 c = mix(c, vec3(.5, .02, .03), wall * strip(i.y - .26, .035) * .8); c = mix(c, vec3(.5, .5, .52), wall * strip(i.y - .34, .035) * .6);`
              : `float rib = strip(fract((i.x + .37) / 10.) - .5, .012) * step(.0, i.y); c += lit * rib * 1.5;
                 c += lit * strip(i.z, .035) * roof * 1.7 + lit * exp(-pow(i.z * 4., 2.)) * roof * .14;`}
            c = mix(c, lit * .12, smoothstep(60., 260., dist));
            gl_FragColor = vec4(c, 1.);
            #include <tonemapping_fragment>
            #include <colorspace_fragment>
          }`,
      }))
    })
  }

  /** Les bouches : un portique pris dans la pente, souligné d'un fil de lumière. */
  private portals() {
    const { half, height } = TUBE, W = half + 8.4, H = height + 3.6, stone: THREE.BufferGeometry[] = [], wire: THREE.BufferGeometry[] = []
    const inner: [number, number][] = [[-half, -0.5], [-half, height * 0.42], [-half * 0.95, height * 0.62], [-half * 0.8, height * 0.82], [-half * 0.52, height * 0.96], [half * 0.52, height * 0.96], [half * 0.8, height * 0.82], [half * 0.95, height * 0.62], [half, height * 0.42], [half, -0.5]]
    MOUTHS.forEach((m, k) => {
      const shape = new THREE.Shape([[-W, -9], [W, -9], [W, H * 0.34], [W * 0.62, H * 0.86], [W * 0.4, H], [-W * 0.4, H], [-W * 0.62, H * 0.86], [-W, H * 0.34]].map(([x, y]) => new THREE.Vector2(x, y)))
      shape.holes.push(new THREE.Path(inner.map(([x, y]) => new THREE.Vector2(x * 1.03, y * 1.03 - 0.1))))
      const at = new THREE.Matrix4().makeRotationY(m.yaw).setPosition(m.x, m.y, m.z).multiply(new THREE.Matrix4().makeShear(0, 0, 0, 0, 0, m.slope))
      stone.push(new THREE.ExtrudeGeometry(shape, { depth: m.depth + 1, bevelEnabled: false }).translate(0, 0, -1).applyMatrix4(at))
      const path = new THREE.CatmullRomCurve3(inner.map(([x, y]) => new THREE.Vector3(x * 1.06, y * 1.06, -1.08)), false, 'catmullrom', 0.2)
      const g = new THREE.TubeGeometry(path, 60, 0.09, 6).applyMatrix4(at), n = g.attributes.position.count, c = glow(k < 2 ? 0x35c8ff : 0xff8a2a, 1.7)
      g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n }, () => [c.r, c.g, c.b]).flat(), 3)); wire.push(g)
    })
    return [new THREE.Mesh(mergeGeometries(stone)!, new THREE.MeshStandardMaterial({ color: 0x23274a, roughness: 0.85, flatShading: true })), new THREE.Mesh(mergeGeometries(wire)!, new THREE.MeshBasicMaterial({ vertexColors: true }))]
  }

  /** Le portique de départ et ses trois feux. */
  private gantry() {
    const group = new THREE.Group(), p = roadPoint(ROAD.start), dark = new THREE.MeshStandardMaterial({ color: 0x1b1f3a, roughness: 0.6 })
    group.position.set(p.x, p.y, p.z); group.rotation.y = p.yaw
    const box = (w: number, h: number, d: number, m: THREE.Material | THREE.Material[], x: number, y: number, z = 0) => { const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); o.position.set(x, y, z); group.add(o) }
    for (const s of [-1, 1]) box(0.45, 7, 0.45, dark, s * 5.1, 3)
    const flag = new THREE.MeshBasicMaterial({ map: canvasTexture(512, 40, (c) => { for (let i = 0; i < 26; i++) for (let j = 0; j < 2; j++) { c.fillStyle = (i + j) % 2 ? '#0c0f1e' : '#cfd6ea'; c.fillRect(i * 20, j * 20, 20, 20) } }) })
    box(10.7, 0.95, 0.4, [dark, dark, dark, dark, flag, flag], 0, 6.4)
    for (let i = 0; i < 3; i++) {
      const m = new THREE.MeshBasicMaterial({ color: OFF })
      this.lamps.push(m)
      box(1.3, 1.3, 0.35, dark, (1 - i) * 1.7, 5.1)
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.46, 24).rotateY(Math.PI), m)
      lamp.position.set((1 - i) * 1.7, 5.1, -0.19); group.add(lamp)
    }
    return group
  }

  /** L'entrée, face à la place : un arceau rouge et blanc et un voile à damier. */
  private gate() {
    const group = new THREE.Group(), w = GATE.half + 0.5, h = 5.4, reds: THREE.BufferGeometry[] = [], whites: THREE.BufferGeometry[] = []
    const path = new THREE.CatmullRomCurve3([[-w, -1.5], [-w, h - 1.6], [-w + 1.6, h], [w - 1.6, h], [w, h - 1.6], [w, -1.5]].map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'catmullrom', 0.2)
    const N = 26
    for (let i = 0; i < N; i++) {
      const pts = [0, 0.5, 1].map((k) => path.getPointAt((i + k) / N))
      ;(i % 2 ? whites : reds).push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 4, 0.3, 10))
    }
    group.add(new THREE.Mesh(mergeGeometries(reds)!, glowMat(0xff1c30, 1.15)), new THREE.Mesh(mergeGeometries(whites)!, glowMat(0xdfe6ff, 0.8)))
    const veil = new THREE.Mesh(new THREE.PlaneGeometry(w * 2, h + 1.4).translate(0, (h - 1.4) / 2, 0), this.veil)
    group.add(veil)
    group.position.set(GATE.x, terrainHeight(GATE.x, GATE.z), GATE.z)
    return group
  }
}

const RED = glow(0xff1c30, 3), GREEN = glow(0x2bff7a, 2.6), OFF = new THREE.Color(0x150a12)
