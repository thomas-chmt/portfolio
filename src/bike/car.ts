import * as THREE from 'three'
import { glowMat, NEON } from '../world/neon'

const N_FLAMES = 90

/** Au-delà de 88 km/h, le vélo devient une machine à remonter le temps en inox, portes papillon comprises. */
export class TimeCar {
  readonly group = new THREE.Group()
  /** À ajouter à la scène : les flammes restent au sol derrière la voiture. */
  readonly fire = new THREE.Group()
  private wheels: THREE.Object3D[] = []
  private doors: { o: THREE.Object3D; s: number }[] = []
  private open = 0
  private pop = 0
  private flash: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private flames: THREE.InstancedMesh
  private marks = Array.from({ length: N_FLAMES }, () => ({ p: new THREE.Vector3(), life: 0 }))
  private next = 0
  private last = new THREE.Vector3(0, -99, 0)
  private o = new THREE.Object3D()

  constructor() {
    const steel = new THREE.MeshStandardMaterial({ color: 0xaeb8c6, metalness: 0.55, roughness: 0.3, flatShading: true })
    const dark = new THREE.MeshStandardMaterial({ color: 0x0c0f18, roughness: 0.4 }), glass = new THREE.MeshStandardMaterial({ color: 0x0b1424, roughness: 0.05, metalness: 0.6 })
    const cyan = glowMat(NEON.cyan, 2.4), red = glowMat(0xff1c30, 3.5), white = glowMat(0xe8f6ff, 2.6)
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = this.group) => {
      const o = new THREE.Mesh(g, m)
      o.position.set(x, y, z); o.castShadow = true; parent.add(o)
      return o
    }
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
    /** Profil (z, y) extrudé sur la largeur. */
    const slab = (pts: [number, number][], w: number, taper = 1) => {
      const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(z, y)))
      const g = new THREE.ExtrudeGeometry(s, { depth: w, bevelEnabled: false }).translate(0, 0, -w / 2).rotateY(-Math.PI / 2)
      const p = g.attributes.position
      const top = Math.max(...pts.map((q) => q[1])), low = Math.min(...pts.map((q) => q[1]))
      for (let i = 0; i < p.count; i++) p.setX(i, p.getX(i) * (1 - (1 - taper) * ((p.getY(i) - low) / (top - low))))
      g.computeVertexNormals()
      return g
    }
    // Caisse en coin, cabine basse
    add(slab([[-2, 0.3], [2.05, 0.28], [2.1, 0.48], [0.95, 0.72], [-1.2, 0.8], [-2.05, 0.78]], 1.8, 0.94), steel)
    add(slab([[0.98, 0.71], [0.1, 1.12], [-0.75, 1.14], [-1.95, 0.79]], 1.55, 0.76), glass)
    add(box(1.1, 0.035, 0.95), steel, 0, 1.145, -0.32)
    add(box(1.82, 0.1, 3.9), dark, 0, 0.29, 0)
    // Bobines temporelles et réacteurs
    for (const s of [-1, 1]) { add(box(0.03, 0.05, 3.1), cyan, s * 0.915, 0.42, 0); add(box(0.05, 0.05, 1.5), cyan, s * 0.62, 0.9, -1.25).rotation.x = -0.27 }
    for (const s of [-1, 1]) add(box(0.42, 0.3, 0.75), dark, s * 0.45, 0.98, -1.72).rotation.x = 0.16
    for (const s of [-1, 1]) add(box(0.34, 0.2, 0.04), glowMat(NEON.orange, 2.6), s * 0.45, 0.92, -2.12)
    add(new THREE.CylinderGeometry(0.13, 0.16, 0.36, 12), white, 0, 1.08, -1.45)
    // Feux
    for (const s of [-1, 1]) { add(box(0.5, 0.09, 0.05), white, s * 0.56, 0.45, 2.09); add(box(0.6, 0.16, 0.04), red, s * 0.52, 0.62, -2.05) }
    // Portes papillon : elles s'ouvrent en vol
    for (const s of [-1, 1]) {
      const hinge = new THREE.Group(); hinge.position.set(s * 0.5, 1.15, -0.3); this.group.add(hinge)
      const door = new THREE.Group(); door.rotation.z = s * -0.86; hinge.add(door)
      add(box(0.52, 0.035, 0.95), steel, s * 0.26, 0, 0, door); add(box(0.3, 0.045, 0.7), glass, s * 0.3, 0, 0, door)
      this.doors.push({ o: hinge, s })
    }
    for (const x of [-0.82, 0.82]) for (const z of [-1.28, 1.3]) {
      const w = new THREE.Group(); w.position.set(x, 0.34, z); this.group.add(w)
      add(new THREE.CylinderGeometry(0.34, 0.34, 0.26, 20).rotateZ(Math.PI / 2), dark, 0, 0, 0, w)
      add(new THREE.CylinderGeometry(0.2, 0.2, 0.28, 6).rotateZ(Math.PI / 2), steel, 0, 0, 0, w)
      this.wheels.push(w)
    }
    this.flash = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.8, 1.2), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
    this.flash.visible = false
    this.flames = new THREE.InstancedMesh(new THREE.ConeGeometry(0.17, 0.75, 5).translate(0, 0.36, 0), glowMat(0xff6a1a, 3), N_FLAMES)
    this.flames.frustumCulled = false
    this.fire.add(this.flash, this.flames)
    this.group.visible = false
  }

  get active() { return this.group.visible }

  /** Bascule dans un sens ou dans l'autre, avec une onde bleue. */
  toggle(on: boolean) {
    if (on === this.active) return
    this.group.visible = on
    this.pop = 1
    this.open = 0
    this.last.y = -99
  }

  update(at: THREE.Vector3, yaw: number, speed: number, grounded: boolean, dt: number) {
    if (this.active) {
      for (const w of this.wheels) w.rotation.x += (speed / 0.34) * dt
      this.open += ((grounded ? 0 : 1) - this.open) * (1 - Math.exp(-7 * dt))
      for (const d of this.doors) d.o.rotation.z = d.s * this.open * 1.5
      const s = 1 - 0.35 * Math.max(0, this.pop - 0.4)
      this.group.scale.setScalar(s)
      if (grounded && this.last.distanceTo(at) > 0.75) {
        this.last.copy(at)
        for (const side of [-0.78, 0.78]) {
          const m = this.marks[this.next++ % N_FLAMES]
          m.p.set(at.x + Math.cos(yaw) * side - Math.sin(yaw) * 1.4, at.y, at.z - Math.sin(yaw) * side - Math.cos(yaw) * 1.4); m.life = 1
        }
      }
    }
    this.pop = Math.max(0, this.pop - dt * 2.6)
    this.flash.visible = this.pop > 0
    this.flash.position.copy(at).y += 0.6
    this.flash.scale.setScalar(0.8 + (1 - this.pop) * 4.5)
    this.flash.material.opacity = this.pop ** 2 * 0.55
    this.marks.forEach((m, i) => {
      m.life = Math.max(0, m.life - dt / 1.6)
      this.o.position.copy(m.p)
      const k = m.life > 0 ? Math.sqrt(m.life) * (0.8 + 0.3 * Math.sin(i * 2.1 + m.life * 40)) : 0.0001
      this.o.scale.set(k, k * 1.2, k); this.o.updateMatrix(); this.flames.setMatrixAt(i, this.o.matrix)
    })
    this.flames.instanceMatrix.needsUpdate = true
  }
}
