import * as THREE from 'three'
import { glow, glowMat, NEON } from '../world/neon'

const REAR = glow(0xff1c30, 3)

/** Sur le circuit, le vélo devient une monoplace. */
export class RaceCar {
  readonly group = new THREE.Group()
  private wheels: THREE.Object3D[] = []
  private front: THREE.Object3D[] = []
  private paint = new THREE.MeshStandardMaterial({ color: 0xd81848, metalness: 0.35, roughness: 0.28, flatShading: true })
  private neon = glowMat(NEON.cyan, 2.2)
  private rear = glowMat(0xff1c30, 3)
  private pop = 0
  private last = 0
  /** Freinage, de 0 à 1 : le feu arrière s'allume. */
  private brake = 0

  constructor() {
    const std = (color: number, roughness = 0.5, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness })
    const carbon = std(0x0e111c, 0.45, 0.3), tyre = std(0x15161d, 0.85), rim = std(0xb9c2d0, 0.3, 0.7), visor = std(0x0a1a2c, 0.05, 0.6)
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = this.group) => {
      const o = new THREE.Mesh(g, m)
      o.position.set(x, y, z); o.castShadow = true; parent.add(o)
      return o
    }
    const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
    /** Volume tendu entre deux sections [demi-largeur, bas, haut, z]. */
    const loft = (a: number[], b: number[]) => {
      const g = box(1, 1, 1), p = g.attributes.position
      for (let i = 0; i < p.count; i++) { const [w, lo, hi, z] = p.getZ(i) > 0 ? b : a; p.setXYZ(i, Math.sign(p.getX(i)) * w, p.getY(i) > 0 ? hi : lo, z) }
      g.computeVertexNormals()
      return g
    }
    const { paint } = this
    // Fond plat, coque, museau
    add(box(1.35, 0.06, 3), carbon, 0, 0.13, -0.35)
    add(loft([0.36, 0.16, 0.62, -0.5], [0.3, 0.18, 0.58, 0.9]), paint)
    add(loft([0.3, 0.18, 0.58, 0.9], [0.11, 0.2, 0.33, 2.45]), paint)
    // Pontons, capot moteur, prise d'air
    for (const s of [-1, 1]) {
      const pod = add(loft([0.12, 0.16, 0.34, -1.6], [0.24, 0.18, 0.55, 0.25]), paint, s * 0.52)
      pod.rotation.y = 0
      add(box(0.36, 0.26, 0.05), carbon, s * 0.54, 0.38, 0.27)
      add(box(0.03, 0.04, 1.7), this.neon, s * 0.77, 0.42, -0.6)
    }
    add(loft([0.07, 0.3, 0.42, -2], [0.24, 0.4, 0.98, -0.55]), paint)
    add(box(0.26, 0.2, 0.08), carbon, 0, 0.9, -0.5)
    add(box(0.03, 0.34, 0.95), paint, 0, 0.72, -1.35)
    // Pilote et halo
    add(box(0.42, 0.06, 0.8), carbon, 0, 0.6, 0.05)
    add(new THREE.SphereGeometry(0.17, 18, 14), paint, 0, 0.76, -0.12)
    add(box(0.24, 0.08, 0.12), visor, 0, 0.78, 0.02)
    add(new THREE.TorusGeometry(0.31, 0.03, 8, 20, Math.PI).rotateX(-Math.PI / 2).scale(1, 1, 1.5), carbon, 0, 0.87, -0.05).rotation.y = Math.PI
    add(box(0.05, 0.3, 0.05), carbon, 0, 0.74, 0.44).rotation.x = -0.35
    // Ailerons
    add(box(1.86, 0.04, 0.36), paint, 0, 0.16, 2.42)
    add(box(1.7, 0.035, 0.2), carbon, 0, 0.26, 2.24)
    for (const s of [-1, 1]) { add(box(0.04, 0.26, 0.52), paint, s * 0.93, 0.24, 2.34); add(box(0.04, 0.62, 0.55), paint, s * 0.55, 0.78, -2.08) }
    add(box(1.1, 0.045, 0.34), paint, 0, 1.03, -2.1)
    add(box(1.06, 0.04, 0.22), carbon, 0, 0.88, -2.02)
    add(box(0.9, 0.035, 0.03), this.neon, 0, 1.06, -2.28)
    add(box(0.34, 0.16, 0.05), this.rear, 0, 0.4, -2.12)
    // Roues découvertes, avec un liseré de néon
    for (const z of [-1.55, 1.55]) for (const s of [-1, 1]) {
      const back = z < 0, r = back ? 0.37 : 0.34, w = back ? 0.42 : 0.32, hub = new THREE.Group(), spin = new THREE.Group()
      hub.position.set(s * (back ? 0.8 : 0.82), r, z); this.group.add(hub); hub.add(spin)
      add(new THREE.CylinderGeometry(r, r, w, 24).rotateZ(Math.PI / 2), tyre, 0, 0, 0, spin)
      add(new THREE.CylinderGeometry(r * 0.58, r * 0.58, w + 0.02, 7).rotateZ(Math.PI / 2), rim, 0, 0, 0, spin)
      add(new THREE.TorusGeometry(r * 0.8, 0.014, 6, 28).rotateY(Math.PI / 2), this.neon, s * (w / 2 + 0.004), 0, 0, spin)
      for (const y of [-0.06, 0.08]) { const arm = add(box(0.6, 0.025, 0.05), carbon, s * 0.5, r + y, z - Math.sign(z) * 0.05); arm.rotation.z = s * 0.1 }
      this.wheels.push(spin)
      if (!back) this.front.push(hub)
    }
    this.group.visible = false
  }

  get active() { return this.group.visible }
  tint(color: number) { this.paint.color.set(color).multiplyScalar(0.75); this.neon.color.copy(glow(color, 2.2)) }
  toggle(on: boolean) { this.group.visible = on; this.pop = 1 }

  update(speed: number, steer: number, dt: number) {
    if (!this.active) return
    for (const w of this.wheels) w.rotation.x += (speed / 0.35) * dt
    for (const f of this.front) f.rotation.y = steer * 0.3
    // Vu de l'allure seule : marche aussi pour les voitures des autres
    const slow = dt > 0 ? (this.last - speed) / dt : 0
    this.last = speed
    this.brake += ((slow > 9 && slow < 200 ? 1 : 0) - this.brake) * Math.min(1, dt * 12)
    this.rear.color.copy(REAR).multiplyScalar(0.35 + 2.2 * this.brake)
    this.pop = Math.max(0, this.pop - dt * 2.4)
    this.group.scale.setScalar(1 + 0.35 * this.pop * Math.sin(this.pop * 9))
  }
}
