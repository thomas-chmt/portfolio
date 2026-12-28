import * as THREE from 'three'
import { BikeModel } from './bike/model'
import { deuche } from './bike/deuche'
import { lightCycle } from './bike/moto'
import type { BikePhysics } from './bike/physics'
import { DEUCHE, FLAG, MOTO, secretOf, type Remote, type State } from './online'
import { solid } from './world/bumps'
import { Cars } from './world/contact'
import { clamp, lerp, wrapAngle } from './world/math'
import { glow } from './world/neon'

/** Mêmes couleurs que l'ordre choisi par le relais (server/src/index.ts, COLORS). */
export const PAINT = [0x19e0ff, 0xf4e52e, 0x6dff7a, 0xff7a1a, 0x9a5bff, 0xff5ec4, 0x4d7dff, 0xe8f6ff]
/** On dessine les autres avec un léger retard, pour toujours avoir deux positions entre lesquelles glisser. */
const DELAY = 180
/** Modèles complets affichés au plus ; les riders plus loin gardent leur repère lumineux. */
const FULL = 8, REACH = 110, MAX = 30

/** `who` : le visiteur affiché, null quand le modèle est libre. */
interface Body { model: BikeModel; moto: ReturnType<typeof lightCycle> | null; deuche: ReturnType<typeof deuche> | null; p: BikePhysics; who: Remote | null }

/** Les autres visiteurs : de vrais riders de près, un losange de leur couleur au-dessus de la tête. */
export class Riders {
  readonly group = new THREE.Group()
  /** Les monoplaces des autres, sans le retard du réseau : on les voit là où on les touche. */
  readonly cars = new Cars()
  /** Pareil pour tous les autres : on ne les y place que tout près, là où on peut les toucher. */
  readonly others = new Cars(false)
  /** Vrai pour un rider encore superposé à nous (voir bumps.ts). */
  mixed: (id: number) => boolean = () => true
  private bodies: Body[] = []
  private marks: THREE.InstancedMesh
  private o = new THREE.Object3D()
  private color = new THREE.Color()

  constructor() {
    this.marks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.2).scale(1, 1.5, 1), new THREE.MeshBasicMaterial(), MAX)
    this.marks.frustumCulled = false; this.marks.count = 0
    this.marks.setColorAt(0, this.color)
    this.group.add(this.marks)
  }

  private body(who: Remote) {
    let b = this.bodies.find((b) => b.who === who) ?? this.bodies.find((b) => !b.who)
    if (!b) {
      if (this.bodies.length >= FULL) return null
      const model = new BikeModel(true)
      b = { model, moto: null, deuche: null, who: null, p: { vy: 0, airTime: 0, clearance: 0, preload: 0, compress: 0, revert: 0, crashInfo: { vx: 0, vy: 0, vz: 0, wall: false } } as unknown as BikePhysics }
      this.bodies.push(b)
      this.group.add(model.root, model.streak.mesh, model.car.fire)
    }
    if (b.who !== who) { const paint = PAINT[who.color % PAINT.length]; b.who = who; b.moto?.set(false); b.deuche?.set(false); b.model.tint(paint); b.moto?.tint(paint); b.deuche?.tint(paint); b.moto?.clear(); this.show(b, true) }
    return b
  }
  private show(b: Body, on: boolean) { b.model.root.visible = b.model.streak.mesh.visible = b.model.car.fire.visible = on }

  /** De loin, le mouvement lissé ; de près, la place réelle : on glisse de l'un à l'autre entre 22 et 10 m. */
  private close(id: number, s: State, me: THREE.Vector3): State {
    const c = this.others.list.get(id)
    if (!c) return s
    const k = clamp((22 - Math.hypot(c.x - me.x, c.y - me.y, c.z - me.z)) / 12, 0, 1)
    return k ? [lerp(s[0], c.x, k), lerp(s[1], c.y, k), lerp(s[2], c.z, k), s[3] + wrapAngle(c.yaw - s[3]) * k, ...s.slice(4)] : s
  }

  update(remotes: Map<number, Remote>, me: THREE.Vector3, time: number, dt: number) {
    const now = performance.now() - DELAY
    this.cars.update(remotes.values(), (f) => !!(f & FLAG.driving), performance.now(), dt)
    this.others.update(remotes.values(), solid, performance.now(), dt)
    const list = [...remotes.values()].filter((r) => r.track.length).slice(0, MAX).map((r) => {
      const car = this.cars.list.get(r.id), s = car ? [car.x, car.y, car.z, car.yaw, ...r.track[r.track.length - 1].s.slice(4)] : this.close(r.id, at(r, now), me)
      return { r, s, d: Math.hypot(s[0] - me.x, s[1] - me.y, s[2] - me.z) }
    }).sort((a, b) => a.d - b.d)
    const near = list.slice(0, FULL).filter((e) => e.d < REACH), keep = new Set(near.map((e) => e.r))
    for (const b of this.bodies) if (b.who && !keep.has(b.who)) { b.who = null; b.p.crashed = 0; b.moto?.set(false); b.deuche?.set(false); b.moto?.clear(); b.model.reset(); this.show(b, false) }

    for (const { r, s, d } of near) {
      const b = this.body(r)
      if (!b) continue
      const p = b.p, f = s[8], v = s[6], was = p.crashed > 0
      p.yaw = s[3]; p.pitch = s[4]; p.lean = s[5]; p.steer = s[7]; p.speed = v
      p.vx = Math.sin(p.yaw) * v; p.vz = Math.cos(p.yaw) * v
      p.grounded = !!(f & FLAG.grounded); p.boat = !!(f & FLAG.boat); p.loop = f & FLAG.loop ? 1 : -1; p.sliding = f & FLAG.sliding ? 1 : 0
      p.airTime = p.grounded ? 0 : p.airTime + dt; p.clearance = p.grounded ? 0 : 1
      p.crashed = f & FLAG.crashed ? 1 : 0
      if (!was && p.crashed) { const q = r.track[Math.max(0, r.track.length - 3)].s; p.crashInfo = { vx: Math.sin(q[3]) * q[6], vy: 0, vz: Math.cos(q[3]) * q[6], wall: false } }
      b.model.munching = !!(f & FLAG.munching); b.model.racing = !!(f & FLAG.driving)
      // Les véhicules secrets ne sont construits que pour un rider qui les a trouvés
      const secret = secretOf(f), paint = PAINT[r.color % PAINT.length]
      if (secret === MOTO && !b.moto) { b.moto = lightCycle(b.model); b.moto.tint(paint); this.group.add(b.moto.wall) }
      if (secret === DEUCHE && !b.deuche) { b.deuche = deuche(b.model); b.deuche.tint(paint) }
      b.moto?.set(secret === MOTO); b.deuche?.set(secret === DEUCHE)
      pos.set(s[0], s[1], s[2])
      b.model.update(p, pos, !!(f & FLAG.pedalling), dt, me)
      // Au départ tout le monde est au même endroit : celui qui est pile sur nous s'efface
      b.model.root.visible = d > 1 || !this.mixed(r.id)
    }

    // Repères : même taille à l'écran quand on s'éloigne, pour savoir où sont les autres
    this.marks.count = list.length
    list.forEach(({ r, s, d }, i) => {
      const k = d < 1 && this.mixed(r.id) ? 0.0001 : clamp(d / 22, 1, 9)
      this.o.position.set(s[0], s[1] + (s[8] & FLAG.boat ? 7.9 : 2.25) + k * 0.25 + Math.sin(time * 2 + r.id) * 0.06 * k, s[2])
      this.o.rotation.y = time * 1.6 + r.id; this.o.scale.setScalar(k); this.o.updateMatrix()
      this.marks.setMatrixAt(i, this.o.matrix)
      this.marks.setColorAt(i, this.color.copy(glow(PAINT[r.color % PAINT.length], 1.7)))
    })
    this.marks.instanceMatrix.needsUpdate = this.marks.instanceColor!.needsUpdate = true
  }
}

const pos = new THREE.Vector3()

/** Position lissée d'un rider à l'instant t. */
function at({ track }: Remote, t: number): State {
  let i = track.length - 1
  while (i > 0 && track[i - 1].t > t) i--
  const b = track[i], a = track[i - 1]
  if (!a || t >= b.t || Math.hypot(b.s[0] - a.s[0], b.s[2] - a.s[2]) > (b.s[8] & FLAG.driving ? 26 : 12)) return b.s // arrêté, ou téléporté
  const k = clamp((t - a.t) / (b.t - a.t), 0, 1)
  return b.s.map((v, j) => (j === 8 ? (k < 0.5 ? a.s[j] : v) : j === 3 || j === 4 ? a.s[j] + wrapAngle(v - a.s[j]) * k : lerp(a.s[j], v, k)))
}
