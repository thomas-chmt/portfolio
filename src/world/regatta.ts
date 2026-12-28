import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp } from './math'
import { glow, NEON } from './neon'
import { DOCKS, WATER } from './plan'

/**
 * Le parcours du catamaran, [x, z, demi-largeur, et la direction de passage là où deux coques l'imposent] : une boucle entre les barges, le long du cargo, autour du monstre,
 * puis entre les conteneurs flottants (`RAFTS`). On part de n'importe quelle porte, dans n'importe quel sens.
 */
const COURSE: [number, number, number, number?, number?][] = [
  [46, 308, 3.8, 0, -1], [24, 297, 6.5, -1, 0], [2, 308, 3.8, 0, 1], [-20, 323, 6.5], [-42, 305, 6.5], [-62, 288, 6.5], [-84, 310, 6.5],
  [-78, 344, 6.5], [-48, 362, 6.5], [-12, 350, 6.5], [20, 362, 6.5], [50, 346, 6.5], [72, 326, 6.5],
]
/** Porte de départ du quai, dans le chenal à l'est du cargo : elle mène à la première porte, prise à l'envers. */
const QUAY_START = { x: 53, z: 281, half: 4.4 }
/** Au-delà, la course est abandonnée. */
const LIMIT = 150

interface Gate { x: number; z: number; half: number; nx: number; nz: number; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }

/** Plus on va vite, plus ça rapporte : environ 5 000 points pour un tour parfait en 35 s. */
export const racePoints = (time: number) => clamp(Math.round((95 - time) * 8) * 10, 500, 6000)

export class Regatta {
  readonly group = new THREE.Group()
  /** Prochaine porte à passer ; -1 quand on ne court pas. */
  next = -1
  time = 0
  readonly total = COURSE.length
  /** Portes déjà passées. */
  passed = 0
  private start = 0
  private sense = 1
  onGate: (n: number) => void = () => {}
  onFinish: (time: number) => void = () => {}
  private gates: Gate[] = []
  private quay: Gate
  private arrow: THREE.Mesh
  /** Une flèche devant l'étrave, qui montre toujours la prochaine porte. */
  private guide: THREE.Mesh
  private last = { x: 0, z: 0 }

  constructor() {
    // Une porte : deux bouées, deux mâts lumineux, une ligne au ras de l'eau et une banderole
    const shape = (half: number) => {
      const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(half * 2, 0.05, 0.3).translate(0, 0.1, 0), new THREE.BoxGeometry(half * 2, 0.3, 0.1).translate(0, 7, 0)]
      for (const s of [-1, 1]) parts.push(
        new THREE.CylinderGeometry(0.75, 0.95, 0.7, 14).translate(s * half, 0.2, 0),
        new THREE.CylinderGeometry(0.1, 0.1, 6.6, 8).translate(s * half, 3.7, 0),
        new THREE.SphereGeometry(0.34, 12, 8).translate(s * half, 7.1, 0),
      )
      return mergeGeometries(parts)!
    }
    COURSE.forEach(([x, z, half, fx, fz], i) => {
      const [ax, az] = COURSE[(i + COURSE.length - 1) % COURSE.length], [bx, bz] = COURSE[(i + 1) % COURSE.length]
      // Dans le sens de la marche : la moyenne entre l'arrivée et la sortie
      const l1 = Math.hypot(x - ax, z - az), l2 = Math.hypot(bx - x, bz - z)
      let nx = (x - ax) / l1 + (bx - x) / l2, nz = (z - az) / l1 + (bz - z) / l2
      if (fx !== undefined && fz !== undefined) { nx = fx; nz = fz }
      const l = Math.hypot(nx, nz); nx /= l; nz /= l
      const mesh = new THREE.Mesh(shape(half), new THREE.MeshBasicMaterial())
      mesh.position.set(x, WATER, z); mesh.rotation.y = Math.atan2(nx, nz)
      this.group.add(mesh); this.gates.push({ x, z, half, nx, nz, mesh })
    })
    const mesh = new THREE.Mesh(shape(QUAY_START.half), new THREE.MeshBasicMaterial())
    mesh.position.set(QUAY_START.x, WATER, QUAY_START.z); this.group.add(mesh)
    this.quay = { ...QUAY_START, nx: 0, nz: 1, mesh }
    // Une flèche au-dessus de la prochaine porte, plus haute que le mât
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.6, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: glow(NEON.acid, 1.8) }))
    const chevron = new THREE.Shape([[0, 1.3], [1, -0.7], [0, -0.15], [-1, -0.7]].map(([x, y]) => new THREE.Vector2(x, y)))
    this.guide = new THREE.Mesh(new THREE.ShapeGeometry(chevron).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: glow(NEON.acid, 2), side: THREE.DoubleSide }))
    this.guide.visible = false
    this.group.add(this.arrow, this.guide)
    this.group.position.set(DOCKS.x, 0, DOCKS.z)
    this.paint()
  }

  private at(k: number) { return (this.start + this.sense * k + this.total * 2) % this.total }
  private paint() {
    this.quay.mesh.material.color.copy(glow(this.next < 0 ? NEON.acid : NEON.cyan, this.next < 0 ? 1.5 : 0.3))
    this.gates.forEach(({ mesh }, i) => {
      const n = this.next, after = n < 0 ? -1 : (n + this.sense + this.total) % this.total
      // Au repos toutes les portes sont allumées : chacune est un départ
      mesh.material.color.copy(n < 0 ? glow(NEON.acid, 1.5) : i === n ? glow(NEON.acid, 2.4) : i === after ? glow(NEON.pink, 1.6) : glow(NEON.cyan, 0.3))
    })
  }
  private stop() { if (this.next < 0) return; this.next = -1; this.passed = 0; this.paint() }

  /** Le parcours est donné en coordonnées des docks (voir plan.ts). */
  update(boat: boolean, wx: number, wz: number, t: number, dt: number) {
    const x = wx - DOCKS.x, z = wz - DOCKS.z
    const { x: ox, z: oz } = this.last
    this.last = { x, z }
    // Entre le quai et le cargo, la porte la plus proche est derrière la coque : on montre d'abord la sortie
    const near = (): { x: number; z: number } => (z < 291 && x > -12 && x < 58 ? (x > 6 ? (z < 280 ? this.quay : { x: 52, z: 298 }) : { x: -30, z: 267 })
      : this.gates.reduce((a, g) => (Math.hypot(g.x - x, g.z - z) < Math.hypot(a.x - x, a.z - z) ? g : a)))
    const target = this.next < 0 ? near() : this.gates[this.next]
    this.arrow.position.set(target.x, WATER + 11 + Math.sin(t * 3) * 0.5, target.z)
    this.arrow.rotation.y = t * 1.5
    const far = Math.hypot(target.x - x, target.z - z)
    this.guide.visible = boat && far > 9 && (this.next >= 0 || x > -112) // vers l'île ou le circuit, la course se tait
    if (this.guide.visible) {
      const a = Math.atan2(target.x - x, target.z - z)
      this.guide.position.set(x + Math.sin(a) * 6, WATER + 0.9 + Math.sin(t * 5) * 0.15, z + Math.cos(a) * 6); this.guide.rotation.y = a
    }
    if (!boat || Math.hypot(x - ox, z - oz) > 10) return this.stop() // à terre, ou téléporté
    if (this.next >= 0 && (this.time += dt) > LIMIT) return this.stop()

    /** Franchie entre les deux dernières positions : 1 dans le sens du parcours, -1 à l'envers, 0 sinon. */
    const crossed = (g: Gate) => {
      const a = (ox - g.x) * g.nx + (oz - g.z) * g.nz, b = (x - g.x) * g.nx + (z - g.z) * g.nz
      if (a < 0 === b < 0) return 0
      const k = a / (a - b), px = ox + (x - ox) * k - g.x, pz = oz + (z - oz) * k - g.z
      return Math.abs(px * g.nz - pz * g.nx) < g.half ? (b > a ? 1 : -1) : 0
    }
    if (this.next >= 0) {
      if (crossed(this.gates[this.next]) !== this.sense) return
      const time = this.time
      this.passed++
      if (this.passed > this.total) { // la boucle est bouclée ; on peut enchaîner un autre tour
        this.passed = 1; this.time = 0
        this.next = this.at(1); this.paint()
        return this.onFinish(time)
      }
      this.next = this.at(this.passed)
      this.paint(); this.onGate(this.passed)
      return
    }
    if (crossed(this.quay) > 0) {
      this.start = this.next = 0; this.sense = -1; this.passed = 0; this.time = 0
      this.paint(); this.onGate(1)
      return
    }
    for (const [i, g] of this.gates.entries()) {
      const way = crossed(g)
      if (!way) continue
      this.start = i; this.sense = way; this.passed = 1; this.time = 0
      this.next = this.at(1); this.paint(); this.onGate(1)
      return
    }
  }
}
