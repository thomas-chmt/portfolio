import * as THREE from 'three'
import { damp } from '../world/math'
import type { BikePhysics } from './physics'
import { glow, glowMat, NEON } from '../world/neon'
import { RaceCar } from './f1'
import { TimeCar } from './car'
import { Catamaran } from './boat'
import { Skis } from './ski'
import { onPiste } from '../world/snow-ground'
import { Muncher } from './muncher'
import { Streak } from './streak'
import { Ragdoll } from './ragdoll'

const UP = new THREE.Vector3(0, 1, 0)
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z)
const PIVOT = 0.85
const WHEEL_R = 0.36
const dir = V(0, 0, 0), TAIL = V(0, 0, 0)
const BASIS = new THREE.Matrix4()
const PUFF_GEO = new THREE.IcosahedronGeometry(1, 0)
const PUFF_MAT = new THREE.MeshStandardMaterial({ color: 0x8f7fd0, roughness: 1, flatShading: true })

/** Cylindre de longueur 1, étiré entre deux points. */
function limb(r: number, mat: THREE.Material, r2 = r) {
  const m = new THREE.Mesh(new THREE.CylinderGeometry(r2, r, 1, 8), mat)
  m.castShadow = true
  return m
}
function stretch(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  dir.subVectors(b, a)
  const l = dir.length()
  m.position.copy(a).addScaledVector(dir, 0.5)
  m.scale.set(1, l, 1)
  m.quaternion.setFromUnitVectors(UP, dir.divideScalar(l || 1))
}
/** Articulation (genou, coude) entre a et b, pliée vers `pole`. */
function joint(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3) {
  const ab = b.clone().sub(a)
  const d = Math.min(ab.length(), l1 + l2 - 0.001)
  ab.normalize()
  const along = (l1 * l1 - l2 * l2 + d * d) / (2 * d)
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along))
  const perp = pole.clone().addScaledVector(ab, -pole.dot(ab)).normalize()
  return a.clone().addScaledVector(ab, along).addScaledVector(perp, out)
}

export class BikeModel {
  readonly root = new THREE.Group()
  private body = new THREE.Group()
  private rider = new THREE.Group()
  private fall: { rider: Ragdoll; bike: Ragdoll } | null = null
  private dust: { mesh: THREE.Mesh; v: THREE.Vector3; life: number }[] = []
  /** Point que la caméra suit pendant une chute. */
  readonly focus = new THREE.Vector3()
  private fork = new THREE.Group()
  private wheels: THREE.Group[] = []
  private cranks = new THREE.Group()
  private torso: THREE.Mesh
  private head = new THREE.Group()
  private legs: { thigh: THREE.Mesh; shin: THREE.Mesh; shoe: THREE.Mesh; side: number }[] = []
  private arms: { upper: THREE.Mesh; lower: THREE.Mesh; side: number }[] = []
  private tail: THREE.Mesh
  readonly streak = new Streak()
  readonly car = new TimeCar()
  readonly muncher = new Muncher()
  readonly boat = new Catamaran()
  readonly ski = new Skis()
  readonly racer = new RaceCar()
  /** Vrai sur le circuit : une monoplace. */
  racing = false
  /** Vrai dans le tunnel : le vélo est une boule jaune. */
  munching = false
  /** Secondes depuis que le fantôme l'a croqué, -1 sinon. */
  dying = -1
  private carTime = 0
  private crankAngle = 0
  private beam = new THREE.SpotLight(0xd4ecff, 34, 32, 0.5, 0.7, 1.7)
  private under = new THREE.PointLight(NEON.cyan, 2.2, 5, 1.8)
  private crouch = 0
  private pivot = 0

  private paint: { hoodie: THREE.MeshStandardMaterial; frame: THREE.MeshStandardMaterial; neon: THREE.MeshBasicMaterial }

  /** `guest` : un autre visiteur, sans phare (chaque lumière ralentirait toute la scène). */
  constructor(guest = false) {
    const std = (color: number, roughness = 0.7, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
    const frame = std(0xf4e52e, 0.25, 0.3), dark = std(0x14161f, 0.6), metal = std(0xb9bec4, 0.35, 0.8)
    const hoodie = std(0xc21d56, 0.45), jeans = std(0x232a48, 0.6), skin = std(0xc98e68), shoe = std(0xd8f7ff), helmet = std(0x10131f, 0.15, 0.4)
    const cyan = glowMat(NEON.cyan, 2.2), pink = glowMat(NEON.pink, 2.6)
    this.paint = { hoodie, frame, neon: pink }

    this.root.add(this.body)
    this.body.add(this.car.group, this.muncher.group, this.boat.group, this.racer.group, this.ski.group)

    // Cadre
    const bb = V(0, 0.36, -0.06), seat = V(0, 0.8, -0.24), headTop = V(0, 0.86, 0.36), headLow = V(0, 0.74, 0.4), rear = V(0, WHEEL_R, -0.58)
    const tube = (a: THREE.Vector3, b: THREE.Vector3, r: number, mat: THREE.Material, parent: THREE.Object3D = this.body) => {
      const m = limb(r, mat); stretch(m, a, b); parent.add(m)
    }
    tube(bb, seat, 0.026, frame); tube(seat, headTop, 0.028, frame); tube(bb, headLow, 0.036, frame); tube(headLow, headTop, 0.034, frame)
    for (const s of [-1, 1]) {
      const o = V(s * 0.065, 0, 0)
      tube(bb.clone().add(o), rear.clone().add(o), 0.016, frame)
      tube(seat, rear.clone().add(o), 0.014, frame)
    }
    tube(seat, V(0, 0.9, -0.28), 0.018, metal)
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.13, 0.045, 0.28), dark)
    saddle.position.set(0, 0.92, -0.29); saddle.castShadow = true
    this.body.add(saddle)

    // Fourche, guidon et roue avant tournent ensemble
    this.fork.position.set(0, 0, 0.38)
    this.body.add(this.fork)
    for (const s of [-1, 1]) {
      tube(V(s * 0.075, 0.74, 0.02), V(s * 0.075, WHEEL_R, 0.22), 0.022, dark, this.fork)
      tube(V(0, 0.99, 0), V(s * 0.36, 1.04, -0.05), 0.016, dark, this.fork)
      tube(V(s * 0.25, 1.025, -0.035), V(s * 0.37, 1.042, -0.052), 0.024, hoodie, this.fork)
    }
    tube(V(0, 0.74, 0.02), V(0, 0.99, -0.02), 0.024, metal, this.fork)

    const tyre = new THREE.TorusGeometry(WHEEL_R - 0.035, 0.038, 8, 28)
    tyre.rotateY(Math.PI / 2)
    const rimGeo = new THREE.TorusGeometry(WHEEL_R - 0.085, 0.012, 6, 28).rotateY(Math.PI / 2)
    const makeWheel = (parent: THREE.Object3D, z: number) => {
      const g = new THREE.Group()
      const t = new THREE.Mesh(tyre, dark); t.castShadow = true
      g.add(t)
      // Jantes lumineuses : cyan devant, rose derrière.
      g.add(new THREE.Mesh(rimGeo, z > 0 ? cyan : pink))
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI, r = WHEEL_R - 0.05
        tube(V(0, Math.sin(a) * r, Math.cos(a) * r), V(0, -Math.sin(a) * r, -Math.cos(a) * r), 0.005, metal, g)
      }
      tube(V(-0.06, 0, 0), V(0.06, 0, 0), 0.03, metal, g)
      g.position.set(0, WHEEL_R, z)
      parent.add(g); this.wheels.push(g)
    }
    makeWheel(this.body, -0.58)
    makeWheel(this.fork, 0.22)

    // Phare, feu arrière et lueur sous le cadre
    const bar = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D) => {
      const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
      o.position.set(x, y, z); parent.add(o)
      return o
    }
    bar(0.09, 0.06, 0.05, glowMat(0xe8f6ff, 3), 0, 0.95, 0.1, this.fork)
    this.tail = bar(0.1, 0.04, 0.03, glowMat(0xff1c30, 5), 0, 0.86, -0.4, this.body)
    const beam = this.beam
    beam.position.set(0, 1, 0.5); beam.target.position.set(0, -0.6, 9)
    const under = this.under
    under.position.set(0, 0.45, 0)
    if (!guest) this.body.add(beam, beam.target, under)

    // Pédalier
    this.cranks.position.copy(bb)
    const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.012, 18), metal)
    ring.rotation.z = Math.PI / 2; ring.position.x = -0.05
    this.cranks.add(ring)
    for (const s of [-1, 1]) tube(V(s * 0.08, 0, 0), V(s * 0.09, 0, s * 0.17), 0.013, metal, this.cranks)
    this.body.add(this.cranks)

    // Rider
    this.torso = limb(0.14, hoodie, 0.18)
    this.body.add(this.rider)
    this.rider.add(this.torso)
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.115, 14, 12), skin)
    const lid = new THREE.Mesh(new THREE.SphereGeometry(0.15, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), helmet)
    lid.position.y = 0.02
    const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.02, 0.13), helmet)
    visor.position.set(0, 0.06, 0.17)
    const shades = new THREE.Mesh(new THREE.BoxGeometry(0.19, 0.045, 0.05), cyan)
    shades.position.set(0, 0.012, 0.1)
    const stripe = new THREE.Mesh(new THREE.TorusGeometry(0.152, 0.009, 6, 20, Math.PI), pink)
    stripe.position.y = 0.02; stripe.rotation.y = Math.PI / 2
    this.head.add(shades, stripe)
    for (const m of [skull, lid, visor]) { m.castShadow = true; this.head.add(m) }
    this.rider.add(this.head)
    for (const side of [-1, 1]) {
      const l = { thigh: limb(0.06, jeans, 0.085), shin: limb(0.045, jeans, 0.06), shoe: new THREE.Mesh(new THREE.BoxGeometry(0.09, 0.07, 0.25), shoe), side }
      l.shoe.castShadow = true
      const a = { upper: limb(0.045, hoodie, 0.06), lower: limb(0.035, skin, 0.045), side }
      this.legs.push(l); this.arms.push(a)
      this.rider.add(l.thigh, l.shin, l.shoe, a.upper, a.lower)
    }
  }

  /** Peint le rider d'une autre couleur : sweat, cadre et néons. */
  tint(color: number) {
    this.paint.hoodie.color.set(color).multiplyScalar(0.6)
    this.paint.frame.color.set(color)
    this.paint.neon.color.copy(glow(color, 2.4))
    this.streak.tint(color)
    this.racer.tint(color)
    this.ski.tint(color)
  }
  /** Remet le modèle à zéro avant qu'un autre visiteur l'utilise. */
  reset() {
    if (this.fall) this.endFall()
    for (const d of this.dust) d.mesh.removeFromParent()
    this.dust = []
    this.munching = this.racing = false
    if (this.racer.active) { this.racer.toggle(false); this.dress() }
    this.car.toggle(false)
    this.boat.toggle(false)
    this.ski.group.visible = false
    this.muncher.group.visible = false
    this.dress()
  }

  get falling() { return this.fall !== null }

  /** Le rider passe par-dessus le guidon et le vélo part de son côté. */
  private startFall(p: BikePhysics) {
    if (this.car.active) this.setCar(false)
    this.muncher.group.visible = false
    this.dress()
    this.root.updateMatrixWorld(true)
    const w = (x: number, y: number, z: number) => this.body.localToWorld(V(x, y, z))
    const { vx, vy, vz, wall } = p.crashInfo
    const speed = Math.hypot(vx, vz)
    const fwd = speed > 1 ? V(vx / speed, 0, vz / speed) : V(Math.sin(p.yaw), 0, Math.cos(p.yaw))
    const side = V(fwd.z, 0, -fwd.x)
    const luck = Math.random() < 0.5 ? -1 : 1

    // Rider : garde son élan, bascule vers l'avant (le haut du corps va plus vite que les pieds).
    const hip = w(0, 1.05, -0.35)
    const body = new Ragdoll(0.03, 0.28)
    const roll = 2.5 + Math.min(6, speed * 0.35)
    const base = fwd.clone().multiplyScalar(speed * (wall ? 0.72 : 0.85)).add(V(0, Math.max(vy * 0.2, 0) + (wall ? 3.6 : 2.4), 0)).addScaledVector(side, luck * 0.8)
    const put = (x: number, y: number, z: number, r: number) => {
      const at = w(x, y, z)
      const v = base.clone().addScaledVector(fwd, (at.y - hip.y) * roll)
      v.y -= at.clone().sub(hip).dot(fwd) * roll
      v.addScaledVector(side, (Math.random() - 0.5) * 1.6)
      return body.add(at, v, r)
    }
    put(0, 1.05, -0.35, 0.13)
    put(0, 1.4, 0.05, 0.15)
    put(0, 1.63, 0.16, 0.15)
    for (const s of [-1, 1]) { put(s * 0.36, 1.2, 0.02, 0.05); put(s * 0.33, 1.05, 0.32, 0.05) }
    for (const s of [-1, 1]) { put(s * 0.15, 0.82, 0.02, 0.07); put(s * 0.13, 0.45, -0.06, 0.07) }
    body.link(0, 1, 0.5); body.link(1, 2, 0.25); body.keepApart(0, 2, 0.62)
    for (const [elbow, hand, knee, foot] of [[3, 4, 7, 8], [5, 6, 9, 10]]) {
      body.link(1, elbow, 0.33); body.link(elbow, hand, 0.28); body.keepApart(hand, 1, 0.24); body.keepApart(hand, 0, 0.3)
      body.link(0, knee, 0.44); body.link(knee, foot, 0.42); body.keepApart(foot, 0, 0.38); body.keepApart(knee, 1, 0.4)
    }
    body.keepApart(7, 9, 0.22); body.keepApart(8, 10, 0.2); body.keepApart(3, 5, 0.42)
    let lastPuff = 0
    body.onHit = (at, v) => {
      const now = performance.now()
      if (v > 4 && now - lastPuff > 90) { lastPuff = now; this.puff(at, v) }
    }

    // Vélo : cinq points reliés rigidement, il fait des tonneaux.
    const bike = new Ragdoll(0.035, 0.42)
    const push = fwd.clone().multiplyScalar(speed * (wall ? -0.22 : 0.55)).add(V(0, wall ? 2.4 : 2.8, 0)).addScaledVector(side, -luck * 1.6)
    const part = (x: number, y: number, z: number, r: number) => {
      const v = push.clone().addScaledVector(side, luck * (y - 0.5) * 3)
      v.y += (wall ? -1 : 1) * -z * 4.5
      return bike.add(w(x, y, z), v, r)
    }
    part(0, WHEEL_R, -0.58, 0.32); part(0, WHEEL_R, 0.6, 0.32); part(0, 0.92, -0.28, 0.05); part(-0.36, 1.03, 0.33, 0.04); part(0.36, 1.03, 0.33, 0.04)
    for (let i = 0; i < 5; i++) for (let j = i + 1; j < 5; j++) bike.link(i, j)

    this.fall = { rider: body, bike }
    this.root.parent!.add(this.rider)
    this.puff(w(0, 0.2, 0.5), 8)
  }

  private endFall() {
    this.fall = null
    for (const l of this.legs) l.shoe.quaternion.identity() // les chaussures gardaient l'angle de la chute
    this.body.add(this.rider)
    this.pivot = this.crouch = 0
  }

  private puff(at: THREE.Vector3, power: number) {
    for (let i = 0; i < 7; i++) {
      const mesh = new THREE.Mesh(PUFF_GEO, PUFF_MAT)
      mesh.position.copy(at); mesh.scale.setScalar(0.001)
      this.root.parent!.add(mesh)
      this.dust.push({ mesh, life: 1, v: V(Math.random() - 0.5, 0.25 + Math.random() * 0.5, Math.random() - 0.5).multiplyScalar(1 + power * 0.22) })
    }
  }

  private updateDust(dt: number) {
    this.dust = this.dust.filter((d) => {
      d.life -= dt * 1.7
      d.v.multiplyScalar(Math.exp(-3 * dt))
      d.mesh.position.addScaledVector(d.v, dt)
      d.mesh.scale.setScalar(Math.sin(Math.max(0, d.life) * Math.PI) * 0.17 + 0.001)
      if (d.life <= 0) d.mesh.removeFromParent()
      return d.life > 0
    })
  }

  private updateFall(dt: number) {
    const { rider, bike } = this.fall!
    rider.update(dt); bike.update(dt)

    const r = rider.points.map((q) => q.p)
    stretch(this.torso, r[0], r[1])
    const spine = r[1].clone().sub(r[0]).normalize(), neck = r[2].clone().sub(r[1]).normalize()
    this.head.position.copy(r[2])
    // Le visage regarde perpendiculairement à la nuque, côté ventre.
    const chestSide = r[5].clone().sub(r[3]).normalize()
    const face = chestSide.clone().cross(neck).normalize()
    this.head.quaternion.setFromRotationMatrix(BASIS.makeBasis(neck.clone().cross(face).normalize(), neck, face))
    this.legs.forEach((l, i) => {
      const knee = r[7 + i * 2], foot = r[8 + i * 2]
      const hip = r[0].clone().addScaledVector(chestSide, l.side * 0.09)
      stretch(l.thigh, knee, hip); stretch(l.shin, foot, knee)
      const shin = knee.clone().sub(foot).normalize()
      const toe = spine.clone().cross(chestSide).negate().addScaledVector(shin, 0)
      toe.addScaledVector(shin, -toe.dot(shin)).normalize()
      l.shoe.position.copy(foot).addScaledVector(toe, 0.05)
      l.shoe.quaternion.setFromRotationMatrix(BASIS.makeBasis(shin.clone().cross(toe), shin, toe))
    })
    this.arms.forEach((a, i) => {
      const elbow = r[3 + i * 2], hand = r[4 + i * 2]
      const shoulder = r[1].clone().addScaledVector(chestSide, a.side * 0.17)
      stretch(a.upper, elbow, shoulder); stretch(a.lower, hand, elbow)
    })

    const b = bike.points.map((q) => q.p)
    const mid = b[0].clone().add(b[1]).multiplyScalar(0.5)
    const z = b[1].clone().sub(b[0]).normalize()
    const y = b[2].clone().add(b[3]).add(b[4]).multiplyScalar(1 / 3).sub(mid)
    y.addScaledVector(z, -y.dot(z)).normalize()
    this.root.quaternion.setFromRotationMatrix(BASIS.makeBasis(y.clone().cross(z), y, z))
    this.body.position.y = 0
    this.root.position.copy(mid).sub(V(0, WHEEL_R, 0.01).applyQuaternion(this.root.quaternion))
    for (const w of this.wheels) w.rotation.x += 9 * dt
    this.focus.set(r[0].x, r[0].y - 0.4, r[0].z)
  }

  /** Lance la scène de mort de la boule (le jeu fige le vélo pendant ce temps). */
  die() {
    this.dying = 0
    this.muncher.die(this.root.parent!)
    this.rider.visible = false
  }
  revive() {
    if (this.dying < 0) return
    this.dying = -1
    this.muncher.revive(this.body)
    this.rider.visible = true
  }
  private updateDeath(pos: THREE.Vector3, eye: THREE.Vector3, dt: number) {
    this.dying += dt
    this.muncher.updateDeath(this.dying, dt, eye, pos.y)
    // Le vélo, sans pilote, bascule sur le côté et rebondit un peu.
    const k = Math.min(1, Math.max(0, this.dying - 0.4) / 0.55), fall = k * k
    this.root.rotation.z = fall * 1.42 - Math.max(0, Math.sin((this.dying - 0.95) * 11)) * 0.12 * Math.exp(-(this.dying - 0.95) * 5) * (k >= 1 ? 1 : 0)
    this.root.position.y = pos.y + fall * 0.12
    for (const w of this.wheels) w.rotation.x += 6 * Math.exp(-this.dying) * dt
    this.streak.update(this.tail.getWorldPosition(TAIL), 0, dt)
  }

  update(p: BikePhysics, pos: THREE.Vector3, pedalling: boolean, dt: number, eye: THREE.Vector3) {
    if (this.dying >= 0) return this.updateDeath(pos, eye, dt)
    // La descente enneigée se fait à skis. Pendant une chute, on garde ce qu'on avait aux pieds
    const ski = this.ski.group.visible
    if (p.crashed <= 0 && ski !== (!p.boat && !this.racing && onPiste(pos.x, pos.y, pos.z, ski))) { this.ski.group.visible = !ski; if (this.car.active) this.setCar(false); this.dress(); this.puff(pos, 6) }
    this.pose(p, pos, pedalling && !p.boat && p.sliding <= 0, dt)
    const v = p.grounded ? Math.abs(p.speed) : Math.hypot(p.vx, p.vz)
    // 88 km/h pour se transformer, un peu moins pour redevenir vélo : pas de clignotement à la limite.
    this.carTime += dt
    const on = p.crashed <= 0 && p.loop < 0 && !this.munching && !this.racing && !this.ski.group.visible && !p.boat && p.sliding <= 0 && v * 3.6 >= (this.car.active ? 86 : 88)
    if (on !== this.car.active && (on || p.crashed > 0 || this.munching || this.racing || this.carTime > 0.4)) this.setCar(on)
    if (this.muncher.group.visible !== (this.munching && p.crashed <= 0)) { this.muncher.group.visible = !this.muncher.group.visible; this.dress() }
    if (this.munching) this.muncher.update(v, dt)
    const sail = (p.boat || p.sliding > 0) && p.crashed <= 0
    if (sail !== this.boat.group.visible) { this.boat.toggle(sail); this.dress(); if (!sail) this.puff(pos, 5) }
    this.boat.update(v, p.steer, p.boat, dt)
    const race = this.racing && p.crashed <= 0
    if (race !== this.racer.active) { this.racer.toggle(race); this.dress(); this.puff(pos, 5) }
    this.racer.update(v * (p.speed < 0 ? -1 : 1), p.steer, dt)
    this.car.update(pos, p.yaw, v, p.grounded, dt)
    this.streak.update(this.tail.getWorldPosition(TAIL), this.car.active || this.munching || race || sail || this.ski.group.visible ? 0 : p.grounded ? Math.abs(p.speed) : Math.hypot(p.vx, p.vy, p.vz), dt)
  }

  onCar: (on: boolean) => void = () => {}
  private setCar(on: boolean) {
    this.car.toggle(on)
    this.carTime = 0
    this.dress()
    this.onCar(on)
  }
  /** Cache le vélo et le rider quand une autre forme les remplace. */
  private dress() {
    const plain = !this.car.active && !this.racer.active, sail = this.boat.group.visible, bare = sail || this.ski.group.visible
    this.under.position.y = sail ? -0.25 : 0.45 // sous le pont, sinon elle éblouit les jambes
    this.beam.position.z = sail || this.racer.active ? 2.8 : 0.5 // devant le mât, sinon il devient tout blanc
    this.torso.visible = this.head.visible = !this.muncher.group.visible
    for (const o of this.body.children) if (o !== this.car.group && o !== this.muncher.group && o !== this.boat.group && o !== this.racer.group && o !== this.ski.group && !(o as THREE.Light).isLight) o.visible = plain && (!bare || o === this.rider)
  }

  /** À bord du catamaran : assis sur le pont du côté opposé à la voile, ou dessous quand elle est droite. */
  private sit(p: BikePhysics, c: number, dt: number) {
    const k = this.boat.sit(dt), yaw = -k * 0.85, base = V(k * 0.9, 0, -0.72)
    /** Du repère du pilote à celui du bateau. */
    const at = (x: number, y: number, z: number) => V(x, y, z).applyAxisAngle(UP, yaw).add(base)
    // Il se penche vers l'extérieur pour faire contrepoids
    const out = Math.abs(k) * 0.16, hip = at(0, 0.66, 0), chest = at(0, 1.1 - c * 0.05, 0.05 - out + c * 0.1)
    stretch(this.torso, hip, chest)
    this.head.position.copy(at(0, 1.33 - c * 0.05, 0.1 - out * 1.2 + c * 0.1))
    this.head.rotation.set(0.02, p.steer * 0.3, 0)
    for (const l of this.legs) {
      const h = at(l.side * 0.1, 0.64, 0.05), ankle = at(l.side * 0.16, 0.47, 0.56)
      const knee = joint(h, ankle, 0.43, 0.42, V(l.side * 0.15, 1, 0.2).applyAxisAngle(UP, yaw))
      stretch(l.thigh, knee, h); stretch(l.shin, ankle, knee)
      l.shoe.position.copy(at(l.side * 0.16, 0.4, 0.62)); l.shoe.rotation.set(0, yaw, 0)
    }
    // Une main sur la barre, l'autre sur l'écoute ; elles échangent quand il change de bord
    const helm = at(-k * 0.24, 0.86, 0.3), sheet = at(k * 0.2, 1, 0.4)
    this.boat.hold(helm, sheet)
    for (const a of this.arms) {
      const hand = sheet.clone().lerp(helm, (1 - a.side * k) / 2), shoulder = at(a.side * 0.18, 1.07 - c * 0.05, 0.05 - out + c * 0.1)
      const elbow = joint(shoulder, hand, 0.29, 0.28, V(a.side * 0.8, -0.6, -0.2).applyAxisAngle(UP, yaw))
      stretch(a.upper, elbow, shoulder); stretch(a.lower, hand, elbow)
    }
  }

  /** À skis : souple sur les genoux, puis en boule quand on accélère. */
  private slide(p: BikePhysics, pushing: boolean, c: number, dt: number) {
    const v = p.grounded ? Math.abs(p.speed) : Math.hypot(p.vx, p.vz), { hip, chest, hands } = this.ski.stance(v, pushing, p.grounded, c, p.lean, dt)
    stretch(this.torso, hip, chest)
    this.head.position.set(chest.x, chest.y + 0.2, chest.z + 0.12); this.head.rotation.set(0.05, p.steer * 0.35, p.lean * 0.4)
    for (const l of this.legs) {
      const h = V(hip.x + l.side * 0.1, hip.y, hip.z), ankle = V(l.side * 0.14, 0.17, -0.03), knee = joint(h, ankle, 0.43, 0.42, V(l.side * 0.12, 0.1, 1))
      stretch(l.thigh, knee, h); stretch(l.shin, ankle, knee)
      l.shoe.position.set(l.side * 0.14, 0.1, 0.03); l.shoe.rotation.set(0, 0, 0)
    }
    for (const a of this.arms) {
      const hand = hands[a.side < 0 ? 0 : 1], shoulder = V(chest.x + a.side * 0.18, chest.y - 0.03, chest.z), elbow = joint(shoulder, hand, 0.29, 0.28, V(a.side, -0.4, -0.5))
      stretch(a.upper, elbow, shoulder); stretch(a.lower, hand, elbow)
    }
  }

  private pose(p: BikePhysics, pos: THREE.Vector3, pedalling: boolean, dt: number) {
    this.updateDust(dt)
    if (p.crashed > 0) {
      if (!this.fall) this.startFall(p)
      return this.updateFall(dt)
    }
    if (this.fall) this.endFall()
    const airborne = !p.grounded && (p.airTime > 0.15 || p.clearance > 0.35)
    this.pivot = damp(this.pivot, airborne ? PIVOT : 0, 10, dt)

    // On pivote autour du centre de gravité en l'air, autour des roues au sol.
    this.root.position.copy(pos)
    this.root.position.y += this.pivot
    this.root.rotation.set(-p.pitch, p.yaw + p.revert, -p.lean, 'YXZ')
    this.body.position.y = -this.pivot
    if (p.boat) { const s = this.boat.sway(p.grounded); this.root.position.y += s.y; this.root.rotation.x -= s.pitch; this.root.rotation.z += s.roll }

    const v = p.grounded ? p.speed : Math.hypot(p.vx, p.vz)
    for (const w of this.wheels) w.rotation.x += (v / WHEEL_R) * dt
    this.fork.rotation.y = damp(this.fork.rotation.y, (p.steer * 0.55) / (1 + Math.abs(v) * 0.16), 12, dt)

    if (pedalling && p.grounded) this.crankAngle += Math.min(11, 2.5 + Math.abs(v) * 0.8) * dt
    else {
      // Pédales à l'horizontale en roue libre.
      const rest = Math.round(this.crankAngle / Math.PI) * Math.PI
      this.crankAngle = damp(this.crankAngle, rest, 8, dt)
    }
    this.cranks.rotation.x = this.crankAngle

    this.crouch = damp(this.crouch, Math.min(1, p.preload * 0.9 + p.compress * 0.8 + (airborne ? 0.55 : 0)), 16, dt)
    const c = this.crouch
    if (this.boat.group.visible) return this.sit(p, c, dt)
    if (this.ski.group.visible) return this.slide(p, pedalling, c, dt)
    if (this.legs[0].shoe.rotation.y) for (const l of this.legs) l.shoe.rotation.set(0, 0, 0)
    const bob = pedalling && p.grounded ? Math.sin(this.crankAngle * 2) * 0.018 : 0
    const hip = V(0, 1.1 - c * 0.13 + bob, -0.3 - c * 0.16)
    const chest = V(0, 1.47 - c * 0.24 + bob, 0.06 - c * 0.03)
    stretch(this.torso, hip, chest)
    this.head.position.set(0, chest.y + 0.21, chest.z + 0.11)
    this.head.rotation.set(0.1, p.steer * 0.35, 0)

    for (const l of this.legs) {
      const a = this.crankAngle
      const foot = V(l.side * 0.13, 0.41 - Math.sin(a) * l.side * 0.17, -0.06 + Math.cos(a) * l.side * 0.17)
      const h = V(l.side * 0.09, hip.y, hip.z)
      const ankle = foot.clone().add(V(0, 0.07, -0.05))
      const knee = joint(h, ankle, 0.43, 0.42, V(l.side * 0.35, 0.1, 1))
      stretch(l.thigh, knee, h); stretch(l.shin, ankle, knee)
      l.shoe.position.copy(foot).add(V(0, 0.03, 0.02))
    }
    const steer = this.fork.rotation.y
    for (const a of this.arms) {
      const hand = V(a.side * 0.31, 1.05, -0.045).applyAxisAngle(UP, steer).add(this.fork.position)
      const shoulder = V(a.side * 0.18, chest.y - 0.03, chest.z)
      const elbow = joint(shoulder, hand, 0.29, 0.28, V(a.side, 0.25, -0.35))
      stretch(a.upper, elbow, shoulder); stretch(a.lower, hand, elbow)
    }
  }
}
