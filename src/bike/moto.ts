import * as THREE from 'three'
import { TUNING } from './physics'
import type { BikeModel } from './model'
import { inGame } from '../arcade'
import { showTrick } from '../hud'
import { glow, glowMat, NEON } from '../world/neon'

/**
 * La moto secrète : taper « thomas » en roulant. Taper le mot de nouveau rend le vélo.
 * Une moto de lumière : deux grandes roues sans moyeu, le pilote couché, et un mur de lumière derrière elle.
 * Les autres riders la voient aussi, dans leur couleur (src/riders.ts).
 */
const WORD = 'thomas', PAUSE = 2000
// Elle tourne large : on se penche et on prend la courbe, sans pivoter sur place
const FAST = { maxSpeed: 17, sprintSpeed: 27.85, timeSpeed: 27.85, pedal: 15, turn: 1.9 }
const R = 0.46, REAR = -0.86, FRONT = 0.92, ARCH = R + 0.035, SEAT = -0.42
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0)

function build() {
  const root = new THREE.Group(), fork = new THREE.Group(), wheels: THREE.Group[] = []
  const std = (color: number, roughness: number, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
  const shell = std(0x0b0f1c, 0.16, 0.55), tyre = std(0x07080d, 0.45, 0.2), dark = std(0x141a2b, 0.4, 0.5)
  const cyan = glowMat(NEON.cyan, 1.7), white = glowMat(0xdff8ff, 1.8)
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = root) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = m !== cyan && m !== white; parent.add(o)
    return o
  }
  /** Points [z, y] d'un arc autour d'une roue, angles en degrés depuis l'avant. */
  const arc = (z: number, r: number, from: number, to: number, n = 14) => Array.from({ length: n + 1 }, (_, i) => {
    const a = THREE.MathUtils.degToRad(from + ((to - from) * i) / n)
    return [z + Math.cos(a) * r, R + Math.sin(a) * r] as [number, number]
  })
  const smooth = (pts: [number, number][], n: number) => new THREE.SplineCurve(pts.map(([z, y]) => new THREE.Vector2(z, y))).getPoints(n).map((q) => [q.x, q.y] as [number, number])
  /** Filet lumineux posé sur chaque flanc. */
  const line = (pts: [number, number][], x: number, r = 0.011, m: THREE.Material = cyan) => {
    for (const s of [-1, 1]) add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([z, y]) => V(s * x, y, z))), pts.length * 3, r, 6), m)
  }

  // La coque : une seule ligne, qui passe par-dessus les deux roues
  const top: [number, number][] = [[-1.31, 0.67], [-1.27, 0.86], [-1.02, 1.0], [-0.72, 0.95], [SEAT, 0.8], [-0.05, 0.76], [0.28, 0.88], [0.6, 1.03], [0.95, 1.05], [1.24, 0.9], [1.385, 0.63]]
  const side = [...smooth(top, 40), ...arc(FRONT, ARCH, 20, 212), ...arc(REAR, ARCH, -32, 155)]
  const shape = new THREE.Shape(side.map(([z, y]) => new THREE.Vector2(z, y)))
  add(new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelSize: 0.028, bevelThickness: 0.055, bevelSegments: 4 }).translate(0, 0, -0.08).rotateY(-Math.PI / 2), shell)
  // Bloc moteur, un peu plus large que la coque, et repose-pieds
  add(new THREE.CapsuleGeometry(0.15, 0.3, 6, 16).rotateX(Math.PI / 2).scale(1.25, 1, 1), dark, 0, 0.47, 0.03)
  add(new THREE.CylinderGeometry(0.02, 0.02, 0.46, 8).rotateZ(Math.PI / 2), dark, 0, 0.36, -0.36)
  line(arc(FRONT, ARCH + 0.045, 24, 205), 0.139); line(arc(REAR, ARCH + 0.045, -25, 150), 0.139)
  line(smooth([[-0.33, 0.56], [-0.1, 0.62], [0.16, 0.62], [0.38, 0.55]], 12), 0.185, 0.013)
  line([[-0.26, 0.3], [0, 0.28], [0.3, 0.3]], 0.12, 0.009)
  // Phare et feu arrière : deux fentes
  add(new THREE.BoxGeometry(0.16, 0.03, 0.05), white, 0, 0.79, 1.335); add(new THREE.BoxGeometry(0.15, 0.03, 0.04), cyan, 0, 0.79, -1.315)

  // Guidons : deux poignées de part et d'autre de la roue avant
  fork.position.set(0, 0, FRONT); root.add(fork)
  for (const s of [-1, 1]) {
    add(new THREE.CylinderGeometry(0.02, 0.02, 0.2, 8).rotateZ(Math.PI / 2), dark, s * 0.2, 0.9, -0.36)
    add(new THREE.CylinderGeometry(0.026, 0.026, 0.05, 8).rotateZ(Math.PI / 2), cyan, s * 0.315, 0.9, -0.36)
  }

  // Roues sans moyeu : un pneu large, un vide au milieu, un anneau de lumière de chaque côté
  const w = 0.115, rubber = new THREE.LatheGeometry([[0.3, -w], [0.4, -w], [0.445, -w * 0.72], [R, 0], [0.445, w * 0.72], [0.4, w], [0.3, w], [0.3, -w]].map(([r, y]) => new THREE.Vector2(r, y)), 44).rotateZ(Math.PI / 2)
  const ring = new THREE.TorusGeometry(0.345, 0.019, 8, 48).rotateY(Math.PI / 2), hoop = new THREE.TorusGeometry(0.298, 0.008, 6, 40).rotateY(Math.PI / 2), dash = new THREE.BoxGeometry(0.008, 0.045, 0.014)
  for (const [parent, z] of [[root, REAR], [fork, 0]] as const) {
    const g = new THREE.Group(); g.position.set(0, R, z); parent.add(g); wheels.push(g)
    add(rubber, tyre, 0, 0, 0, g); add(hoop, white, 0, 0, 0, g)
    for (const s of [-1, 1]) {
      add(ring, cyan, s * w, 0, 0, g)
      for (let i = 0; i < 8; i++) { const a = i * Math.PI / 4, o = add(dash, cyan, s * w, Math.cos(a) * 0.4, Math.sin(a) * 0.4, g); o.rotation.x = a }
    }
  }
  root.visible = false
  return { root, fork, wheels, cyan }
}

/** Le mur de lumière laissé par la roue arrière : une nappe pâle, un bord vif. */
class LightWall {
  private static N = 170
  readonly mesh: THREE.Mesh
  private pts: { low: THREE.Vector3; high: THREE.Vector3; age: number; cut: boolean }[] = []
  private pos = new Float32Array(LightWall.N * 12)
  private col = new Float32Array(LightWall.N * 12)
  private gap = true
  readonly tint = glow(NEON.cyan, 1)
  constructor() {
    const g = new THREE.BufferGeometry(), idx: number[] = []
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3))
    for (let i = 0; i < LightWall.N - 1; i++) for (const k of [0, 2]) { const a = i * 4 + k, b = a + 4; idx.push(a, a + 1, b, a + 1, b + 1, b) }
    g.setIndex(idx)
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }))
    this.mesh.frustumCulled = false
  }
  clear() { this.pts.length = 0; this.gap = true; this.mesh.visible = false }
  update(body: THREE.Object3D, on: boolean, speed: number, dt: number) {
    const LIFE = 2.6
    for (const q of this.pts) q.age += dt
    while (this.pts.length && this.pts[this.pts.length - 1].age > LIFE) this.pts.pop()
    if (on && speed > 2) {
      body.updateWorldMatrix(true, false)
      const low = body.localToWorld(V(0, 0.05, -1.18)), high = body.localToWorld(V(0, 0.8, -1.3)), last = this.pts[0]
      const jump = !!last && last.low.distanceTo(low) > 4 // téléportée
      if (this.gap || jump || !last) { this.pts.unshift({ low, high, age: 0, cut: true }); this.gap = false }
      else if (last.cut || last.low.distanceTo(this.pts[1]?.low ?? low) > 0.42) this.pts.unshift({ low, high, age: 0, cut: false })
      else { last.low = low; last.high = high; last.age = 0 } // la tête suit la roue entre deux points
      if (this.pts.length > LightWall.N) this.pts.length = LightWall.N
    } else this.gap = true
    const n = this.pts.length
    this.mesh.visible = n > 1
    if (n < 2) return
    for (let i = 0; i < LightWall.N; i++) {
      const q = this.pts[Math.min(i, n - 1)], next = this.pts[Math.min(i + 1, n - 1)], o = i * 12
      // Une coupure (saut, téléportation) : le point s'éteint des deux côtés
      const f = i >= n - 1 || q.cut || (i > 0 && this.pts[i - 1].cut && next.cut) ? 0 : Math.min(1, (LIFE - q.age) / 1.1), rim = q.high.clone().sub(q.low).setLength(0.05).add(q.high)
      for (const [k, p] of [q.low, q.high, q.high, rim].entries()) this.pos.set([p.x, p.y, p.z], o + k * 3)
      const a = 0.22 * f, b = 0.5 * f, c = 2.4 * f
      const { r, g, b: u } = this.tint
      this.col.set([r * a, g * a, u * a, r * 0.02 * f, g * b, u * b, 0.25 * c + r * c, 0.25 * c + g * c, 0.25 * c + u * c, 0.25 * c + r * c, 0.25 * c + g * c, 0.25 * c + u * c], o)
    }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.color.needsUpdate = true
  }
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

/** La combinaison : noire, des filets de lumière et le disque dans le dos. */
function suit(model: any) {
  const cyan = glowMat(NEON.cyan, 1.6), black = new THREE.MeshStandardMaterial({ color: 0x0c101c, roughness: 0.3, metalness: 0.3 }), extras: THREE.Object3D[] = []
  const strip = (on: THREE.Object3D, x: number, y: number, z: number, h: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(0.014, h, 0.014), cyan); o.position.set(x, y, z); o.visible = false; on.add(o); extras.push(o) }
  const ring = (r: number, t: number, m: THREE.Material, z: number) => { const o = new THREE.Mesh(new THREE.TorusGeometry(r, t, 8, 32).scale(1, 1 / 0.53, 1), m); o.position.set(0, 0.16, z); o.visible = false; model.torso.add(o); extras.push(o) }
  ring(0.105, 0.016, cyan, -0.185); ring(0.07, 0.03, black, -0.175)
  for (const l of model.legs) { strip(l.thigh, l.side * 0.074, 0, 0, 0.8); strip(l.shin, l.side * 0.054, 0, 0, 0.8) }
  for (const a of model.arms) { strip(a.upper, a.side * 0.054, 0, 0, 0.8); strip(a.lower, a.side * 0.042, 0, 0, 0.8) }
  const parts: THREE.Mesh[] = [model.torso, ...model.legs.flatMap((l: any) => [l.thigh, l.shin, l.shoe]), ...model.arms.flatMap((a: any) => [a.upper, a.lower])]
  const own = parts.map((m) => m.material), pink = model.paint.neon.color.clone()
  let worn = false
  const wear = (on: boolean) => {
    if (on === worn) return
    worn = on
    if (on) pink.copy(model.paint.neon.color)
    parts.forEach((m, i) => { m.material = on ? black : own[i] })
    for (const o of extras) o.visible = on
    model.paint.neon.color.copy(on ? cyan.color : pink) // le filet du casque
  }
  return { wear, cyan }
}

/** Le moteur : deux dents de scie dans un filtre, avec des rapports qui passent. */
class Engine {
  private nodes: { gain: GainNode; low: BiquadFilterNode; osc: OscillatorNode[] } | null = null
  private rev = 0
  update(sound: any, on: boolean, v: number, gas: boolean, dt: number) {
    const ctx: AudioContext | null = sound.ctx
    if (!ctx || (!on && !this.nodes)) return
    if (!this.nodes) {
      const gain = ctx.createGain(), low = ctx.createBiquadFilter(); gain.gain.value = 0; low.type = 'lowpass'; low.Q.value = 2
      const osc = [1, 1.01, 0.5].map((k) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 50 * k; o.connect(low); o.start(); return o })
      low.connect(gain).connect(sound.out); this.nodes = { gain, low, osc }
    }
    const gear = Math.min(4, Math.floor(v / 5)), want = 0.15 + (v / 5 - gear) * 0.55 + gear * 0.06 + (gas ? 0.12 : 0)
    this.rev += (want - this.rev) * (1 - Math.exp(-9 * dt))
    const t = ctx.currentTime, f = 42 + this.rev * 95
    ;[1, 1.01, 0.5].forEach((k, i) => this.nodes!.osc[i].frequency.setTargetAtTime(f * k, t, 0.03))
    this.nodes.low.frequency.setTargetAtTime(220 + this.rev * (gas ? 1100 : 600), t, 0.05)
    this.nodes.gain.gain.setTargetAtTime(on ? (gas ? 0.13 : 0.075) : 0, t, 0.08)
  }
}

/** Habille un rider en moto de lumière, le nôtre ou celui d'un autre visiteur. `set` passe du vélo à la moto. */
export function lightCycle(rider: BikeModel) {
  const model = rider as any, moto = build(), wall = new LightWall(), { wear, cyan } = suit(model), under = model.under.intensity
  let on = false
  const parts = model.body.children.filter((o: THREE.Object3D) => !(o as THREE.Light).isLight && ![model.rider, model.car.group, model.muncher.group, model.boat.group, model.racer.group, model.ski.group].includes(o)) as THREE.Object3D[]
  model.body.add(moto.root)

  const dress = model.dress.bind(model), setCar = model.setCar.bind(model), pose = model.pose.bind(model), streak = model.streak.update.bind(model.streak)
  model.dress = () => {
    dress()
    moto.root.visible = on && model.fork.visible
    if (on) for (const o of parts) o.visible = false
  }
  // Pas de DeLorean à moto
  model.setCar = (go: boolean) => { if (!go || !on) setCar(go) }
  // Le mur de lumière remplace la traînée du vélo
  model.streak.update = (at: THREE.Vector3, v: number, dt: number) => streak(at, on ? 0 : v, dt)
  model.pose = (p: any, pos: THREE.Vector3, gas: boolean, dt: number) => {
    pose(p, pos, gas && !on, dt)
    const riding = on && moto.root.visible && !model.falling && !model.munching
    wall.update(model.body, riding, p.grounded ? p.speed : Math.hypot(p.vx, p.vz), dt)
    if (!on) return
    // La roue avant braque à peine : c'est la moto qui se penche
    moto.fork.rotation.y = model.fork.rotation.y * 0.3
    for (const w of moto.wheels) w.rotation.x = model.wheels[0].rotation.x * 0.36 / R
    if (model.falling || model.boat.group.visible || model.ski.group.visible) return
    // Couché sur la coque, les bras tendus vers les poignées
    const c = model.crouch, hip = V(0, 1.02 - c * 0.05, SEAT - 0.06), chest = V(0, 1.17 - c * 0.08, SEAT + 0.44)
    stretch(model.torso, hip, chest)
    model.head.position.set(0, chest.y + 0.13, chest.z + 0.2); model.head.rotation.set(0.12, p.steer * 0.25, 0)
    for (const l of model.legs) {
      const h = V(l.side * 0.1, hip.y - 0.02, hip.z), ankle = V(l.side * 0.2, 0.43, -0.47), k = joint(h, ankle, 0.43, 0.42, V(l.side * 0.5, 0, 1))
      stretch(l.thigh, k, h); stretch(l.shin, ankle, k); l.shoe.position.set(l.side * 0.2, 0.39, -0.4)
    }
    for (const a of model.arms) {
      const hand = V(a.side * 0.25, 0.92, -0.36).applyAxisAngle(UP, moto.fork.rotation.y).add(moto.fork.position), shoulder = V(a.side * 0.18, chest.y - 0.04, chest.z)
      const elbow = joint(shoulder, hand, 0.29, 0.28, V(a.side, -0.1, -0.2))
      stretch(a.upper, elbow, shoulder); stretch(a.lower, hand, elbow)
    }
  }

  return {
    /** Le mur de lumière, à poser dans la scène. */
    wall: wall.mesh,
    get on() { return on },
    set(go: boolean) {
      if (go === on) return
      on = go
      if (on && model.car.active) setCar(false)
      wear(on)
      model.under.intensity = on ? 0.35 : under // sinon la coque noire devient bleue
      model.dress()
    },
    tint(color: number) { moto.cyan.color.copy(glow(color, 1.7)); cyan.color.copy(glow(color, 1.6)); wall.tint.copy(glow(color, 1)) },
    clear() { wall.clear() },
  }
}

interface Game { bike: any; model: BikeModel; sound: any; world: { scene: THREE.Scene } }
/** Le mot secret, le moteur et la conduite. Rend la moto, pour dire aux autres riders quand on roule avec. */
export function secretMoto({ bike, model, sound, world }: Game) {
  const moto = lightCycle(model), engine = new Engine(), slow = { ...TUNING }, hear = sound.update.bind(sound)
  world.scene.add(moto.wall)
  sound.update = (p: any, gas: boolean, dt: number, driving = false) => {
    hear(p, gas || (moto.on && !driving), dt, driving) // pas de cliquetis de roue libre
    const riding = moto.on && !driving && p.crashed <= 0 && !p.boat && !p.skis
    engine.update(sound, riding, p.grounded ? Math.abs(p.speed) : Math.hypot(p.vx, p.vz), gas, dt)
  }

  function toggle() {
    const on = !moto.on
    for (const k of Object.keys(FAST) as (keyof typeof FAST)[]) TUNING[k] = on ? FAST[k] : slow[k]
    moto.set(on)
    if (!model.falling) (model as any).puff(V(bike.x, bike.y + 0.4, bike.z), 9)
    sound.boost()
    showTrick(on ? 'Light cycle!' : 'Back to the bike')
  }

  // Le mot est lu avant les raccourcis du jeu : sinon H ouvre l'aide et M coupe le son
  let n = 0, at = 0
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || inGame() || e.key.length !== 1) return
    const key = e.key.toLowerCase(), now = performance.now()
    if (e.repeat) { if (n > 1 && key === WORD[n - 1] && now - at < PAUSE) e.stopImmediatePropagation(); return }
    if (now - at > PAUSE) n = 0
    if (key !== WORD[n]) n = 0
    if (key !== WORD[n]) return
    n++; at = now
    if (n > 1) e.stopImmediatePropagation()
    if (n === WORD.length) { n = 0; toggle() }
  }, true)
  return moto
}
