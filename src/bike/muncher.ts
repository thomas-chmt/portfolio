import * as THREE from 'three'
import { glowMat, NEON } from '../world/neon'

/** Direction d'une miette, dans le plan face à la caméra (dont `x` est la normale). */
const around = (x: THREE.Vector3, a: number) => new THREE.Vector3(-x.z * Math.cos(a), Math.sin(a), x.x * Math.cos(a))

/**
 * Dans le tunnel, une boule jaune qui croque prend la place du torse et de la tête du rider :
 * elle garde ses bras, ses jambes et son vélo, et porte le casque. On la reconnaît même de dos.
 */
export class Muncher {
  readonly group = new THREE.Group()
  private top = new THREE.Group()
  private low = new THREE.Group()
  private t = 0
  /** Corps de la scène de mort : une sphère qui s'efface en éventail à partir de la gueule. */
  private corpse = new THREE.Group()
  private wedge = { value: 0 }
  private caps: THREE.Mesh[] = []
  private crosses: THREE.Object3D[] = []
  private ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private crumbs: { o: THREE.Mesh; v: THREE.Vector3 }[] = []
  private loose: { o: THREE.Object3D; home: THREE.Object3D; p: THREE.Vector3; q: THREE.Quaternion; v: THREE.Vector3; spin: THREE.Vector3 }[] = []
  private from = new THREE.Vector3()
  private turn = new THREE.Quaternion()
  private burst = false
  private gulp = 0

  constructor() {
    const R = 0.62
    const skin = new THREE.MeshStandardMaterial({ color: 0xffd21a, emissive: 0xffb000, emissiveIntensity: 0.6, roughness: 0.32, side: THREE.DoubleSide })
    const inside = new THREE.MeshStandardMaterial({ color: 0x7a0f3c, emissive: 0x8a0f48, emissiveIntensity: 0.8, roughness: 0.6, side: THREE.DoubleSide })
    const shell = new THREE.MeshStandardMaterial({ color: 0x10131f, roughness: 0.15, metalness: 0.4, side: THREE.DoubleSide })
    const pink = glowMat(NEON.pink, 2.4), cyan = glowMat(NEON.cyan, 2.4)
    const add = (g: THREE.BufferGeometry, m: THREE.Material, parent: THREE.Object3D, x = 0, y = 0, z = 0) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o)
      return o
    }
    const half = (r: number, a = Math.PI / 2) => new THREE.SphereGeometry(r, 36, 18, 0, Math.PI * 2, 0, a)
    // La charnière est un peu en arrière du centre : la gueule s'ouvre grand devant.
    for (const [jaw, s] of [[this.top, 1], [this.low, -1]] as const) {
      this.group.add(jaw)
      const shape = new THREE.Group(); shape.scale.y = s; jaw.add(shape)
      add(half(R), skin, shape); add(new THREE.CircleGeometry(R * 0.985, 36).rotateX(-Math.PI / 2), inside, shape, 0, 0.004)
    }
    // Casque sur l'arrière du crâne, crête et visière lumineuses
    const helmet = new THREE.Group(); helmet.rotation.x = -0.12; this.top.add(helmet)
    add(half(R + 0.045, Math.PI * 0.24), shell, helmet)
    add(new THREE.TorusGeometry((R + 0.045) * Math.sin(Math.PI * 0.24), 0.018, 6, 48).rotateX(Math.PI / 2), cyan, helmet, 0, (R + 0.045) * Math.cos(Math.PI * 0.24))
    const crest = new THREE.Shape(); crest.absarc(0, 0, R + 0.19, 0.95, 2.35, false); crest.absarc(0, 0, R + 0.02, 2.5, 0.8, true)
    add(new THREE.ExtrudeGeometry(crest, { depth: 0.05, bevelEnabled: false }).translate(0, 0, -0.025).rotateY(Math.PI / 2), pink, helmet)
    const cans: THREE.Object3D[] = []
    // Yeux ronds sur les côtés, visibles de trois quarts
    for (const s of [-1, 1]) {
      const dir = new THREE.Vector3(s * 0.62, 0.52, 0.6).normalize(), eye = add(new THREE.CylinderGeometry(0.1, 0.1, 0.03, 20), shell, this.top)
      eye.position.copy(dir).multiplyScalar(R + 0.002); eye.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir)
      add(new THREE.CylinderGeometry(0.045, 0.045, 0.045, 14), glowMat(0xffffff, 2), eye, 0.025, 0, 0.02)
      // Casque audio : deux disques qui débordent, lisibles de dos
      const can = add(new THREE.CylinderGeometry(0.17, 0.17, 0.12, 24).rotateZ(Math.PI / 2), shell, this.top, s * (R + 0.03), 0.06, -0.1)
      add(new THREE.TorusGeometry(0.12, 0.018, 6, 28).rotateY(Math.PI / 2), pink, can, s * 0.07)
      cans.push(can)
    }
    // Pièces qui s'envolent quand il se fait croquer
    for (const o of [helmet, ...cans]) this.loose.push({ o, home: this.top, p: o.position.clone(), q: o.quaternion.clone(), v: new THREE.Vector3(), spin: new THREE.Vector3() })

    const fading = skin.clone()
    fading.onBeforeCompile = (s) => {
      s.uniforms.wedge = this.wedge
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvAt = position;')
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vAt; uniform float wedge;').replace('void main() {', 'void main() {\nif (abs(atan(vAt.y, vAt.z)) < wedge) discard;')
    }
    const ball = add(new THREE.SphereGeometry(R, 40, 28), fading, this.corpse); ball.castShadow = false
    for (let i = 0; i < 2; i++) this.caps.push(add(new THREE.CircleGeometry(R * 0.985, 36, Math.PI, Math.PI).rotateX(-Math.PI / 2), inside, this.corpse))
    for (const s of [-1, 1]) {
      const dir = new THREE.Vector3(s * 0.84, 0.5, -0.16).normalize(), x = new THREE.Group()
      x.position.copy(dir).multiplyScalar(R + 0.01); x.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)
      for (const a of [-1, 1]) add(new THREE.BoxGeometry(0.055, 0.3, 0.03), shell, x).rotation.z = a * Math.PI / 4
      this.corpse.add(x); this.crosses.push(x)
    }
    this.corpse.visible = false
    this.group.add(this.corpse)
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.035, 6, 56), new THREE.MeshBasicMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }))
    const crumb = new THREE.SphereGeometry(0.075, 10, 8), gold = glowMat(0xffd21a, 2)
    for (let i = 0; i < 18; i++) this.crumbs.push({ o: new THREE.Mesh(crumb, gold), v: new THREE.Vector3() })
    this.home()
    this.group.visible = false
  }

  private home() {
    this.group.position.set(0, 1.42, -0.08)
    this.group.quaternion.identity(); this.group.scale.setScalar(1)
  }

  /** Croqué : la boule quitte le vélo et vit sa vie dans la scène. */
  die(scene: THREE.Object3D) {
    scene.attach(this.group)
    this.from.copy(this.group.position); this.turn.copy(this.group.quaternion)
    this.burst = false
    for (const l of this.loose) {
      const side = l.o.position.x
      scene.attach(l.o)
      l.v.set(side * 2 + (Math.random() - 0.5) * 2, 4.4 + Math.random() * 1.6, (Math.random() - 0.5) * 2.4)
      l.spin.set(Math.random() * 9 - 4.5, Math.random() * 6 - 3, Math.random() * 9 - 4.5)
    }
    this.top.visible = this.low.visible = false
    this.corpse.visible = true
    this.wedge.value = 0
  }

  /** `t` : secondes depuis la morsure. */
  updateDeath(t: number, dt: number, eye: THREE.Vector3, floor: number) {
    const ease = (a: number, b: number) => { const k = Math.min(1, Math.max(0, (t - a) / (b - a))); return k * k * (3 - 2 * k) }
    // 1. Le choc : il tremble, écrasé. 2. Il s'élève, de profil et gueule au ciel. 3. Il se replie jusqu'à disparaître.
    const shock = 1 - ease(0.2, 0.42), rise = ease(0.38, 0.95), fold = ease(0.85, 1.75)
    const g = this.group
    g.position.set(this.from.x + Math.sin(t * 90) * 0.06 * shock, this.from.y + rise * 0.75, this.from.z)
    const x = new THREE.Vector3(eye.x - g.position.x, 0, eye.z - g.position.z).normalize(), z = new THREE.Vector3(0, 1, 0)
    const want = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, z.clone().cross(x), z))
    g.quaternion.copy(this.turn).slerp(want, rise)
    g.scale.set(1 + shock * 0.22, 1 - shock * 0.3, 1 + shock * 0.22)
    if (fold > 0.55) g.position.x += Math.sin(t * 70) * 0.015
    const m = 0.12 + shock * 0.5 + rise * 0.35 + fold * (Math.PI - 0.47)
    this.wedge.value = m
    this.caps[0].rotation.x = -m; this.caps[1].rotation.x = m
    this.corpse.visible = m < Math.PI - 0.03
    for (const c of this.crosses) c.visible = m < 1.6

    for (const l of this.loose) {
      if (t < 0.3) continue
      l.v.y -= 11 * dt; l.o.position.addScaledVector(l.v, dt)
      l.o.rotation.x += l.spin.x * dt; l.o.rotation.y += l.spin.y * dt; l.o.rotation.z += l.spin.z * dt
      if (l.o.position.y < floor + 0.2 && l.v.y < 0) { l.o.position.y = floor + 0.2; l.v.multiplyScalar(0.5).setY(-l.v.y); l.spin.multiplyScalar(0.5) }
    }

    // 4. Plop : un anneau et des miettes de lumière.
    if (!this.burst && t > 1.78) {
      this.burst = true
      g.parent!.add(this.ring); this.ring.position.copy(g.position)
      this.crumbs.forEach((c, i) => {
        const a = (i / this.crumbs.length) * Math.PI * 2
        g.parent!.add(c.o); c.o.position.copy(g.position)
        c.v.copy(around(x, a)).multiplyScalar(i % 2 ? 4.6 : 2.8)
      })
    }
    if (this.burst) {
      const k = Math.min(1, (t - 1.78) / 0.5)
      this.ring.lookAt(eye); this.ring.scale.setScalar(0.1 + k * 1.7)
      this.ring.material.color.setRGB(2.4, 1.7, 0.2); this.ring.material.opacity = 1 - k
      for (const c of this.crumbs) { c.o.position.addScaledVector(c.v, dt); c.v.multiplyScalar(Math.exp(-3 * dt)); c.o.scale.setScalar(Math.max(0.001, 1 - k)) }
    }
  }

  /** Tout remonter pour la prochaine fois. */
  revive(body: THREE.Object3D) {
    body.add(this.group); this.home()
    for (const l of this.loose) { l.home.add(l.o); l.o.position.copy(l.p); l.o.quaternion.copy(l.q); l.o.scale.setScalar(1) }
    this.ring.removeFromParent()
    for (const c of this.crumbs) c.o.removeFromParent()
    this.corpse.visible = false
    this.top.visible = this.low.visible = true
  }

  /** Grosse bouchée : la boule gonfle un instant. */
  bite(big: boolean) { this.gulp = big ? 1 : Math.max(this.gulp, 0.35) }

  update(speed: number, dt: number) {
    this.t += dt * (7 + Math.min(12, speed))
    this.gulp = Math.max(0, this.gulp - dt * 2.4)
    const open = 0.05 + 0.75 * Math.abs(Math.sin(this.t * 0.7))
    this.top.rotation.x = -open * 0.95; this.low.rotation.x = open * 0.6
    this.group.scale.setScalar(1 + this.gulp * 0.28)
  }
}
