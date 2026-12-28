import * as THREE from 'three'
import type { BikeModel } from './model'
import { TUNING } from './physics'
import { secretWord, tune } from './secret'
import type { Input } from '../input'
import { showTrick } from '../hud'
import { clamp, damp, wrapAngle } from '../world/math'
import { mergeStatic } from '../world/merge'
import { glow, glowMat, NEON } from '../world/neon'
import { Tyres } from '../world/tyres'
import { groundHeight } from '../world/world'

/**
 * La voiture secrète : taper « plouf » en roulant. Une petite voiture française toute ronde, au toit de toile roulé, avec un turbo qui sort du capot.
 * Tout est dans les suspensions : la caisse est une masse posée sur des ressorts mous. Elle se cabre, plonge, penche vers l'extérieur
 * des virages, s'écrase à la réception et met du temps à se calmer ; chaque roue suit le sol de son côté.
 */
// Solide : quelle que soit la hauteur, les ressorts encaissent. Il faut retomber sur le toit, ou prendre un mur de face à fond de turbo
const DRIVE = { maxSpeed: 25, sprintSpeed: 25, timeSpeed: 25, pedal: 17, brake: 16, turn: 2.05, hopMin: 3, hopCharge: 3.6, crashWall: 60, crashImpact: 200, crashTilt: 2.3, crashSkew: 0, drift: 0.72 }
/**
 * Le turbo, sur Maj : trois secondes, en l'air aussi. Vidé, Maj ne fait plus rien tant que la jauge n'est pas pleine ;
 * il faut alors rappuyer, le garder enfoncé ne relance rien. On roule pour de vrai à 72 m/s : au-delà, la carte se traverse
 * en trois secondes et on ne tourne plus. Le compteur, lui, s'emballe jusqu'à 500 (celui de la monoplace triche aussi).
 */
const TURBO = { sprintSpeed: 72, timeSpeed: 72, pedal: 55 }, TANK = 3, REFILL = 6, TOP = 500 / 3.6
const R = 0.32, AXLE = 1.08, TRACK = 0.61
/** Raideur et amortissement des ressorts : une oscillation de six dixièmes de seconde, qui rebondit deux ou trois fois. */
const SPRING = 105, DAMPER = 4.4
/** Débattement des roues, course de la caisse vers le bas et vers le haut, inclinaisons au plus. */
const TRAVEL = 0.17, LOW = -0.19, HIGH = 0.15, TILT = 0.24
const SEAT = 0.25
const WARM = glow(0xff7a1a, 2.6), HOT = glow(0x4fb4ff, 3)
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0)

function build() {
  const root = new THREE.Group(), chassis = new THREE.Group(), shell = new THREE.Group(), wheels: { hub: THREE.Group; spin: THREE.Group; x: number; z: number; y: number }[] = [], flames: THREE.Mesh[] = []
  const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  const paint = std(0xffd21a, 0.3, 0.05), black = std(0x11131d, 0.35, 0.3), cloth = std(0x2a2f48, 0.9), chrome = std(0xc4ccd8, 0.22, 0.85), tyre = std(0x14151c, 0.85), seat = std(0x8c2350, 0.8)
  const glass = new THREE.MeshStandardMaterial({ color: 0x9fd8ff, roughness: 0.05, metalness: 0.2, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })
  const neon = glowMat(NEON.pink, 2), white = glowMat(0xfff0cf, 2.6), red = glowMat(0xff1c30, 3), fire = glowMat(0xff7a1a, 2.6), jet = glowMat(0xff7a1a, 2.6)
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = shell) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = m === paint || m === black || m === tyre; parent.add(o)
    return o
  }
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
  /** Un profil [z, y] lissé, extrudé sur la largeur, aux arêtes rondes. */
  const slab = (pts: [number, number][], w: number, round = 0.05) => new THREE.ExtrudeGeometry(new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y))), { depth: w - round * 2, bevelSize: round, bevelThickness: round, bevelSegments: 4 }).translate(0, 0, -w / 2 + round).rotateY(-Math.PI / 2)
  const smooth = (pts: [number, number][], n: number) => new THREE.SplineCurve(pts.map(([z, y]) => new THREE.Vector2(z, y))).getPoints(n).map((q) => [q.x, q.y] as [number, number])
  const wire = (pts: THREE.Vector3[], r: number, m: THREE.Material) => add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), pts.length * 5, r, 6), m)

  // La caisse, jusqu'à la ceinture, puis le dos tout rond derrière les sièges
  add(slab([[-1.36, 0.36], [-1.45, 0.55], [-1.43, 0.86], [-1.38, 0.93], [0.6, 0.93], [0.66, 0.82], [0.66, 0.36]], 1.1), paint)
  add(slab([[-0.78, 0.93], [-1.4, 0.93], ...smooth([[-1.42, 0.98], [-1.32, 1.2], [-1.08, 1.4], [-0.8, 1.47]], 12), [-0.72, 1.46]], 1.06), paint)
  add(box(0.62, 0.2, 0.03), black, 0, 1.17, -1.4).rotation.x = 0.42
  add(box(1, 0.02, 1.2), black, 0, 0.985, -0.08)
  // Le bas de caisse noir, en vague, comme les vieilles bicolores
  for (const s of [-1, 1]) {
    add(slab([...smooth([[-1.3, 0.62], [-0.9, 0.84], [-0.3, 0.8], [0.3, 0.6], [0.66, 0.56]], 18), [0.66, 0.4], [-1.3, 0.4]], 0.03, 0.008), black, s * 0.56)
    wire(smooth([[-1.28, 0.64], [-0.9, 0.86], [-0.3, 0.82], [0.3, 0.62], [0.64, 0.58]], 14).map(([z, y]) => V(s * 0.585, y, z)), 0.01, neon)
    add(box(0.03, 0.03, 1.5), neon, s * 0.5, 0.32, 0)
    // Montants, rails de toit et petites vitres
    wire(smooth([[0.6, 0.95], [0.32, 1.34], [0.18, 1.46], [-0.1, 1.5], [-0.8, 1.47]], 14).map(([z, y]) => V(s * 0.49, y, z)), 0.028, paint)
    wire([V(s * 0.52, 0.94, -0.12), V(s * 0.5, 1.2, -0.12), V(s * 0.49, 1.49, -0.12)], 0.02, paint)
    add(new THREE.ShapeGeometry(new THREE.Shape(([[0.55, 0.95], [0.2, 1.42], [-0.1, 1.48], [-0.76, 1.44], [-0.76, 0.95]] as [number, number][]).map(([z, y]) => new THREE.Vector2(z, y)))).rotateY(-Math.PI / 2), glass, s * 0.5)
    add(box(0.02, 0.025, 0.12), chrome, s * 0.575, 0.88, -0.28)
    // Les sièges, tendus comme des hamacs
    add(box(0.4, 0.4, 0.07), seat, s * SEAT, 1.12, -0.52).rotation.x = -0.16
  }
  // Pare-brise, et la capote roulée derrière
  add(box(0.96, 0.52, 0.015), glass, 0, 1.2, 0.41).rotation.x = -0.62
  add(new THREE.CylinderGeometry(0.03, 0.03, 0.98, 8).rotateZ(Math.PI / 2), paint, 0, 1.46, 0.17)
  add(new THREE.CylinderGeometry(0.085, 0.085, 1.02, 14).rotateZ(Math.PI / 2), cloth, 0, 1.53, -0.8)
  for (const x of [-0.3, 0.3]) add(new THREE.TorusGeometry(0.09, 0.012, 6, 16).rotateY(Math.PI / 2), chrome, x, 1.53, -0.8)
  // Le capot : un long museau rond et nervuré, plus étroit devant
  const nose = (r0: number, r1: number, z0: number, z1: number, m: THREE.Material) => add(new THREE.CylinderGeometry(r1, r0, z1 - z0, 22, 1, false).rotateX(Math.PI / 2).scale(1, 0.92, 1), m, 0, 0.6, (z0 + z1) / 2)
  nose(0.43, 0.3, 0.6, 1.42, paint); add(new THREE.SphereGeometry(0.3, 20, 12).scale(1, 0.92, 0.35), paint, 0, 0.6, 1.42)
  for (let i = 0; i < 5; i++) { const r = 0.42 - i * 0.026; add(new THREE.TorusGeometry(r, 0.012, 6, 22, Math.PI).scale(1, 0.92, 1), black, 0, 0.6, 0.68 + i * 0.16) }
  for (let i = 0; i < 4; i++) add(box(0.34 - i * 0.03, 0.022, 0.03), neon, 0, 0.7 - i * 0.075, 1.525)
  // Le turbo qui dépasse : elle a l'air sage, elle ne l'est pas
  add(box(0.24, 0.12, 0.3), chrome, 0, 1.0, 0.9); add(box(0.32, 0.13, 0.22), black, 0, 1.11, 0.93); add(box(0.27, 0.08, 0.02), fire, 0, 1.11, 1.045)
  // Les phares ronds, sur leur barre
  add(new THREE.CylinderGeometry(0.018, 0.018, 0.84, 8).rotateZ(Math.PI / 2), chrome, 0, 0.87, 1.22)
  for (const s of [-1, 1]) {
    add(new THREE.SphereGeometry(0.14, 18, 12).scale(1, 1, 0.85), paint, s * 0.43, 0.92, 1.25)
    add(new THREE.CylinderGeometry(0.115, 0.115, 0.03, 20).rotateX(Math.PI / 2), white, s * 0.43, 0.92, 1.35); add(new THREE.TorusGeometry(0.122, 0.016, 8, 22), chrome, s * 0.43, 0.92, 1.36)
    add(box(0.07, 0.13, 0.03), red, s * 0.45, 0.66, -1.47)
    // Les ailes : deux gouttes devant, plus plates derrière
    const wing = (z: number, x: number, w: number, h: number, l: number) => add(new THREE.SphereGeometry(1, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(w, h, l), paint, s * x, 0.38, z)
    wing(AXLE + 0.02, 0.58, 0.17, 0.46, 0.53); wing(-AXLE + 0.02, 0.53, 0.18, 0.44, 0.5)
    // Les pots
    add(new THREE.CylinderGeometry(0.055, 0.045, 0.34, 12, 1, true).rotateX(Math.PI / 2), chrome, s * 0.24, 0.36, -1.52)
    const flame = add(new THREE.ConeGeometry(0.06, 0.5, 8).rotateX(-Math.PI / 2).translate(0, 0, -0.25), jet, s * 0.24, 0.36, -1.66, chassis); flame.visible = false; flames.push(flame)
  }
  for (const z of [1.56, -1.52]) add(new THREE.CapsuleGeometry(0.035, 1.06, 4, 10).rotateZ(Math.PI / 2), chrome, 0, 0.44, z)
  // Le petit aileron de trop
  for (const s of [-1, 1]) add(box(0.03, 0.2, 0.08), black, s * 0.3, 1.06, -1.5)
  add(box(0.96, 0.03, 0.24), black, 0, 1.17, -1.54); add(box(0.9, 0.025, 0.02), neon, 0, 1.175, -1.665)
  add(box(0.94, 0.1, 2.5), black, 0, 0.34, 0)
  chassis.add(mergeStatic(shell)); root.add(chassis)

  // Le volant, devant le pilote
  const wheel = new THREE.Group(); wheel.position.set(SEAT, 1.09, 0.13); wheel.rotation.x = -0.75; chassis.add(wheel)
  add(new THREE.TorusGeometry(0.15, 0.014, 8, 24), black, 0, 0, 0, wheel); add(box(0.28, 0.02, 0.015), black, 0, 0, 0, wheel)

  // Les roues, hautes et fines, chacune au bout de son bras
  for (const z of [AXLE, -AXLE]) for (const x of [TRACK, -TRACK]) {
    const hub = new THREE.Group(), spin = new THREE.Group(), out = Math.sign(x); hub.position.set(x, R, z); root.add(hub)
    add(new THREE.CylinderGeometry(R, R, 0.15, 26).rotateZ(Math.PI / 2), tyre, 0, 0, 0, spin)
    add(new THREE.CylinderGeometry(0.2, 0.2, 0.16, 20).rotateZ(Math.PI / 2), paint, 0, 0, 0, spin); add(new THREE.SphereGeometry(0.09, 14, 8).scale(0.5, 1, 1), chrome, out * 0.08, 0, 0, spin)
    add(new THREE.TorusGeometry(0.235, 0.012, 6, 28).rotateY(Math.PI / 2), neon, out * 0.078, 0, 0, spin)
    for (let i = 0; i < 3; i++) { const a = (i / 3) * Math.PI * 2; add(box(0.012, 0.05, 0.05), black, out * 0.082, Math.cos(a) * 0.14, Math.sin(a) * 0.14, spin) } // sinon on ne la voit pas tourner
    hub.add(mergeStatic(spin)); wheels.push({ hub, spin, x, z, y: 0 })
  }
  paint.emissive.copy(paint.color).multiplyScalar(0.16) // la nuit, le jaune vire vite au marron
  root.visible = false
  return { root, chassis, wheel, wheels, flames, jet, paint, neon }
}

/** Articulation (genou, coude) entre a et b, pliée vers `pole`. */
function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const ab = b.clone().sub(a), d = Math.min(ab.length(), l1 + l2 - 0.001); ab.normalize()
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d), out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  return a.clone().addScaledVector(ab, along).addScaledVector(pole.addScaledVector(ab, -pole.dot(ab)).normalize(), out)
}
function stretch(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  const d = b.clone().sub(a), l = d.length()
  m.position.copy(a).addScaledVector(d, 0.5); m.scale.set(1, l, 1); m.quaternion.setFromUnitVectors(UP, d.divideScalar(l || 1))
}

/** Un ressort amorti : `x` revient vers `to`, en dépassant. */
class Spring {
  x = 0
  v = 0
  constructor(private low: number, private high: number) {}
  step(to: number, dt: number) {
    this.v += ((to - this.x) * SPRING - this.v * DAMPER) * dt
    this.x += this.v * dt
    // En butée : un petit rebond sec
    if (this.x < this.low) { this.x = this.low; this.v = Math.abs(this.v) * 0.25 } else if (this.x > this.high) { this.x = this.high; this.v = -Math.abs(this.v) * 0.25 }
  }
  rest() { this.x = this.v = 0 }
}

/** Installe un rider dans la voiture, le nôtre ou celui d'un autre visiteur. `set` passe du vélo à la voiture. */
export function deuche(rider: BikeModel) {
  const model = rider as any, car = build(), { root, chassis, wheels } = car
  const heave = new Spring(LOW, HIGH), nose = new Spring(-0.18, 0.18), roll = new Spring(-TILT, TILT), at = V(0, 0, 0)
  let on = false, speed = 0, push = 0, fall = 0, height = 0, pitch = 0, fresh = true, burn = 0, clock = 0
  const parts = model.body.children.filter((o: THREE.Object3D) => !(o as THREE.Light).isLight && ![model.rider, model.car.group, model.muncher.group, model.boat.group, model.racer.group, model.ski.group].includes(o)) as THREE.Object3D[]
  model.body.add(root)

  const dress = model.dress.bind(model), setCar = model.setCar.bind(model), pose = model.pose.bind(model), streak = model.streak.update.bind(model.streak)
  model.dress = () => {
    dress()
    root.visible = on && model.fork.visible
    if (!on) return
    for (const o of parts) o.visible = false
    if (root.visible) model.beam.position.z = 1.8
  }
  // Pas de DeLorean : c'est déjà une voiture
  model.setCar = (go: boolean) => { if (!go || !on) setCar(go) }
  // La traînée part des pots
  model.streak.update = (from: THREE.Vector3, v: number, dt: number) => streak(on && root.visible ? model.body.localToWorld(at.set(0, 0.4, -1.7)) : from, v, dt)

  /** La suspension : ce que le sol et la conduite font à la caisse. */
  const bounce = (p: any, pos: THREE.Vector3, dt: number) => {
    const v = p.grounded ? p.speed : Math.hypot(p.vx, p.vz), jump = Math.abs(pos.y - height) > 3
    if (fresh || jump) { speed = v; height = pos.y; pitch = p.pitch; push = fall = 0; fresh = false; heave.rest(); nose.rest(); roll.rest() }
    const flat = p.grounded || p.clearance < 0.12
    // Chaque roue cherche le sol de son côté ; en l'air, elles pendent toutes
    model.root.updateMatrixWorld(true)
    for (const w of wheels) {
      let to = -TRAVEL
      if (flat) { model.body.localToWorld(at.set(w.x, 0, w.z)); to = clamp(groundHeight(at.x, at.z, at.y + 0.35) - at.y, -TRAVEL, TRAVEL) }
      w.y = damp(w.y, to, flat ? 26 : 9, dt); w.hub.position.y = R + w.y
      w.spin.rotation.x += (v / R) * dt
      if (w.z > 0) w.hub.rotation.y = damp(w.hub.rotation.y, (p.steer * 0.5) / (1 + Math.abs(v) * 0.05) - (p.slip ?? 0) * 0.9, 12, dt) // en glisse, elle contre-braque
    }
    const [fl, fr, bl, br] = wheels.map((w) => (flat ? w.y : 0))
    // La caisse a son inertie : quand les roues changent de vitesse vers le haut ou le bas, elle continue sur sa lancée
    const climb = (pos.y - height) / Math.max(dt, 1e-3); height = pos.y
    if (flat) { heave.v -= clamp(climb - fall, -9, 9) * 0.55; nose.x += clamp(wrapAngle(p.pitch - pitch), -0.2, 0.2) * 0.5 }
    fall = climb; pitch = p.pitch
    push = damp(push, clamp((v - speed) / Math.max(dt, 1e-3), -22, 22), 14, dt); speed = v
    const steps = Math.ceil(dt / 0.008)
    for (let i = 0; i < steps; i++) {
      heave.step(flat ? (fl + fr + bl + br) / 4 - p.preload * 0.17 - p.compress * 0.1 : 0.05, dt / steps)
      nose.step(flat ? -push * 0.0075 - ((fl + fr - bl - br) / 2 / (AXLE * 2)) * 0.7 : 0, dt / steps)
      roll.step(flat ? p.lean * 0.34 + (p.slip ?? 0) * 0.16 + ((fl + bl - fr - br) / 2 / (TRACK * 2)) * 0.7 : 0, dt / steps)
    }
    // Le moteur fait trembler la caisse, surtout au ralenti
    clock += dt
    const shake = Math.sin(clock * 74) * 0.0035 / (1 + Math.abs(v) * 0.25)
    chassis.position.set(0, heave.x + shake, 0); chassis.rotation.set(nose.x, 0, roll.x + shake * 0.8)
    const wild = clamp((v - 33) / 22, 0, 1) // des flammes au turbo seulement, de plus en plus longues et bleues
    burn = damp(burn, wild > 0 ? 1 : 0, 9, dt)
    car.flames.forEach((f, i) => { f.visible = burn > 0.05; f.scale.set(0.7 + burn * 0.5, 0.7 + burn * 0.5, burn * (0.9 + 0.45 * Math.sin(clock * 61 + i * 2)) * (1 + wild * 2.4)) })
    car.jet.color.lerpColors(WARM, HOT, wild)
  }
  /** Le pilote est assis à gauche et suit la caisse, la tête un peu en retard. */
  const sit = (p: any) => {
    chassis.updateMatrix()
    const put = (x: number, y: number, z: number) => V(x, y, z).applyMatrix4(chassis.matrix)
    const sway = roll.x * 0.35, nod = nose.x * 0.3, hip = put(SEAT, 0.86, -0.36), chest = put(SEAT - sway * 0.5, 1.26, -0.38 + nod * 0.4)
    stretch(model.torso, hip, chest)
    model.head.position.copy(put(SEAT - sway, 1.49, -0.33 + nod)); model.head.rotation.set(nod, p.steer * 0.4, sway)
    for (const l of model.legs) {
      const h = put(SEAT + l.side * 0.09, 0.84, -0.34), foot = put(SEAT + l.side * 0.1, 0.45, 0.4), k = joint(h, foot, 0.43, 0.42, V(0, 0.2, 1))
      stretch(l.thigh, k, h); stretch(l.shin, foot, k); l.shoe.position.copy(foot)
    }
    car.wheel.rotation.z = -p.steer * 1.1
    for (const a of model.arms) {
      const turn = -p.steer * 1.1, hand = V(a.side * 0.15 * Math.cos(turn), a.side * 0.15 * Math.sin(turn), 0).applyEuler(new THREE.Euler(car.wheel.rotation.x, 0, 0)).add(car.wheel.position).applyMatrix4(chassis.matrix), shoulder = put(SEAT - sway * 0.5 + a.side * 0.17, 1.22, -0.36 + nod * 0.4)
      const elbow = joint(shoulder, hand, 0.29, 0.28, V(a.side, -0.7, -0.1))
      stretch(a.upper, elbow, shoulder); stretch(a.lower, hand, elbow)
    }
  }
  model.pose = (p: any, pos: THREE.Vector3, gas: boolean, dt: number) => {
    pose(p, pos, gas && !on, dt)
    if (!on || dt <= 0) return
    if (model.falling || !root.visible) { fresh = true; chassis.position.set(0, 0, 0); chassis.rotation.set(0, 0, 0); for (const f of car.flames) f.visible = false; return }
    model.root.rotation.z = 0 // un vélo se couche dans le virage, pas une voiture : c'est la caisse qui penche, de l'autre côté
    bounce(p, pos, dt)
    if (!model.munching) sit(p) // la boule jaune conduit toute seule, la tête par le toit ouvert
  }

  return {
    get on() { return on },
    set(go: boolean) {
      if (go === on) return
      on = go; fresh = true
      if (on && model.car.active) setCar(false)
      model.dress()
    },
    tint(color: number) { car.paint.color.set(color).multiplyScalar(0.85); car.paint.emissive.copy(car.paint.color).multiplyScalar(0.16); car.neon.color.copy(glow(color, 2)) },
  }
}

/** Le bicylindre : il hoquette au ralenti, puis le turbo siffle, et souffle quand on lâche les gaz. */
class Twin {
  private nodes: { out: GainNode; puff: GainNode; low: BiquadFilterNode; osc: OscillatorNode[]; beat: OscillatorNode; turbo: OscillatorNode; whistle: GainNode } | null = null
  private rev = 0
  private boost = 0
  update(sound: any, on: boolean, v: number, gas: boolean, dt: number) {
    const ctx: AudioContext | null = sound.ctx
    if (!ctx || (!on && !this.nodes)) return
    if (!this.nodes) {
      const out = ctx.createGain(), puff = ctx.createGain(), low = ctx.createBiquadFilter(), whistle = ctx.createGain(), depth = ctx.createGain()
      out.gain.value = whistle.gain.value = 0; puff.gain.value = 0.6; depth.gain.value = 0.4; low.type = 'lowpass'; low.Q.value = 1.5
      const make = (type: OscillatorType, f: number, to: AudioNode) => { const o = ctx.createOscillator(); o.type = type; o.frequency.value = f; o.connect(to); o.start(); return o }
      const osc = [make('sawtooth', 40, puff), make('square', 60, puff)], beat = make('sine', 12, depth), turbo = make('sine', 900, whistle)
      depth.connect(puff.gain); puff.connect(low).connect(out).connect(sound.out); whistle.connect(out)
      this.nodes = { out, puff, low, osc, beat, turbo, whistle }
    }
    const gear = Math.min(3, Math.floor(v / 7.5)), want = 0.12 + (v / 7.5 - gear) * 0.6 + gear * 0.08 + (gas ? 0.14 : 0), n = this.nodes, t = ctx.currentTime
    this.rev += (want - this.rev) * (1 - Math.exp(-8 * dt))
    const f = 34 + this.rev * 78
    n.osc[0].frequency.setTargetAtTime(f, t, 0.03); n.osc[1].frequency.setTargetAtTime(f * 1.5, t, 0.03); n.beat.frequency.setTargetAtTime(f / 3.2, t, 0.03)
    n.low.frequency.setTargetAtTime(260 + this.rev * (gas ? 1000 : 480), t, 0.05)
    const was = this.boost
    this.boost = damp(this.boost, on && gas && v > 6 ? clamp((v - 6) / 16, 0, 1) : 0, gas ? 2.5 : 12, dt)
    if (on && !gas && was > 0.5 && this.boost <= 0.5) sound.burst(2600, 0.28, 0.12, 'bandpass')
    n.turbo.frequency.setTargetAtTime(700 + this.boost * 1900, t, 0.05); n.whistle.gain.setTargetAtTime(this.boost * 0.09, t, 0.06)
    n.out.gain.setTargetAtTime(on ? (gas ? 0.16 : 0.1) : 0, t, 0.08)
  }
}

interface Game { world: { scene: THREE.Scene }; bike: any; model: BikeModel; sound: any; /** L'autre véhicule secret : on ne conduit pas les deux. */ other: { on: boolean; set(go: boolean): void } }
/** Le mot secret, le moteur et la conduite. Rend la voiture, pour dire aux autres riders quand on roule avec. */
export function secretDeuche({ world, bike, model, sound, other }: Game) {
  const car = deuche(model), engine = new Twin(), hear = sound.update.bind(sound), tyres = new Tyres(TRACK, AXLE)
  world.scene.add(tyres.group)
  /** `tank` : secondes de turbo restantes. `blast` : il souffle. `dry` : vidé, il attend d'être plein. `held` : Maj n'a pas été lâché depuis.
   * `rest` : le répit avant de se recharger. `fade` : le turbo vient de finir, l'allure retombe. */
  let tank = TANK, blast = false, dry = false, held = false, rest = 0, fade = false
  const pace = () => (bike.grounded ? Math.abs(bike.speed) : Math.hypot(bike.vx, bike.vz))
  const usable = () => car.on && bike.crashed <= 0 && !bike.boat && !bike.rail && !bike.skis && bike.loop < 0
  const step = bike.step.bind(bike)
  bike.step = (dt: number, input: Input) => {
    if (!car.on) return step(dt, input)
    if (!input.sprint) held = false
    const go = usable() && input.sprint && (!input.back || input.forward) && !dry && !held
    if (go) { rest = 1; if ((tank -= dt) <= 0) { tank = rest = 0; dry = held = true } }
    else if ((rest -= dt) <= 0 && (tank = Math.min(TANK, tank + (dt * TANK) / REFILL)) >= TANK) dry = false
    if (go !== blast) { blast = go; fade = !go; tune(go ? { ...DRIVE, ...TURBO } : DRIVE); if (go) { sound.boost(); bike.compress = 0.6 } }
    const v = pace()
    // Plus on va vite, plus le volant mord : sinon elle irait tout droit
    TUNING.turn = DRIVE.turn * (1 + Math.max(0, v - 24) * 0.036)
    // Turbo fini : au sol l'air freine tout seul, en vol il faut l'aider
    if (v < 31) fade = false
    else if (fade && !bike.grounded) { const k = damp(v, 30, 1.8, dt) / v; bike.vx *= k; bike.vz *= k }
    if (go && bike.grounded && !input.forward) input = { ...input, forward: true } // Maj suffit
    // Très vite, on avance par demi-pas : pas question de traverser un mur
    if (v > 36) { step(dt / 2, input); step(dt / 2, input) } else step(dt, input)
  }
  sound.update = (p: any, gas: boolean, dt: number, driving = false) => {
    hear(p, gas || (car.on && !driving), dt, driving) // pas de cliquetis de roue libre
    engine.update(sound, car.on && !driving && p.crashed <= 0 && !p.boat && !p.skis, Math.min(40, pace()), gas || blast, dt) // plus haut, il hurlerait
  }
  secretWord('plouf', () => {
    const on = !car.on
    other.set(false); car.set(on); tune(on ? DRIVE : {})
    tank = TANK; blast = dry = held = fade = false; rest = 0
    if (!model.falling) (model as any).puff(V(bike.x, bike.y + 0.4, bike.z), 12)
    sound.boost()
    showTrick(on ? 'Ploufmobile!' : 'Back to the bike')
  })
  return Object.assign(car, {
    /** Ce que dit le compteur : la vraie vitesse jusqu'à 110, puis il s'emballe avec le turbo. */
    shown: (v: number) => (car.on && Math.abs(v) > 31 && usable() ? 31 + ((Math.abs(v) - 31) * (TOP - 31)) / (TURBO.sprintSpeed - 31) : v),
    /** À chaque image : la gomme et la fumée des dérapages. */
    skid(dt: number) {
      const v = bike.speed, way = bike.yaw - bike.slip, slide = usable() && bike.grounded && v > 6 ? clamp((Math.abs(bike.slip) - 0.1) / 0.4, 0, 1) : 0
      tyres.update({ x: bike.x, y: bike.y, z: bike.z, yaw: bike.yaw, vx: Math.sin(way) * v, vz: Math.cos(way) * v }, slide, dt)
    },
    /** Le réservoir, de 0 à 1, ou null quand il ne sert pas. */
    left: () => (usable() ? tank / TANK : null),
    /** Vidé : il se recharge, Maj ne fait rien. */
    cooling: () => dry,
  })
}
