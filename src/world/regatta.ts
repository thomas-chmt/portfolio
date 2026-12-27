import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { clamp } from './math'
import { glow, NEON } from './neon'
import { WATER } from './terrain'

/** Le parcours du catamaran : une boucle autour du monstre. La première porte est le départ et l'arrivée. */
const COURSE: [number, number][] = [
  [84, 348], [62, 326], [28, 334], [-4, 324], [-30, 342], [-62, 348],
  [-80, 326], [-58, 306], [-28, 322], [0, 350], [28, 376], [62, 374],
]
/** Demi-largeur d'une porte, en mètres. */
const HALF = 6.5
/** Au-delà, la course est abandonnée. */
const LIMIT = 150

interface Gate { x: number; z: number; nx: number; nz: number; mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> }

/** Plus on va vite, plus ça rapporte : environ 5 000 points pour un tour parfait en 25 s. */
export const racePoints = (time: number) => clamp(Math.round((70 - time) * 11) * 10, 500, 6000)

export class Regatta {
  readonly group = new THREE.Group()
  /** Prochaine porte à passer ; -1 quand on ne court pas. */
  next = -1
  time = 0
  readonly total = COURSE.length
  onGate: (n: number) => void = () => {}
  onFinish: (time: number) => void = () => {}
  private gates: Gate[] = []
  private arrow: THREE.Mesh
  private last = { x: 0, z: 0 }

  constructor() {
    // Une porte : deux bouées, deux mâts lumineux et une ligne au ras de l'eau
    const parts: THREE.BufferGeometry[] = [new THREE.BoxGeometry(HALF * 2, 0.05, 0.22).translate(0, 0.1, 0)]
    for (const s of [-1, 1]) parts.push(
      new THREE.CylinderGeometry(0.75, 0.95, 0.7, 14).translate(s * HALF, 0.2, 0),
      new THREE.CylinderGeometry(0.09, 0.09, 4.4, 8).translate(s * HALF, 2.6, 0),
      new THREE.SphereGeometry(0.34, 12, 8).translate(s * HALF, 4.9, 0),
    )
    const shape = mergeGeometries(parts)!
    COURSE.forEach(([x, z], i) => {
      const [ax, az] = COURSE[(i + COURSE.length - 1) % COURSE.length], [bx, bz] = COURSE[(i + 1) % COURSE.length]
      // Dans le sens de la marche : la moyenne entre l'arrivée et la sortie
      const l1 = Math.hypot(x - ax, z - az), l2 = Math.hypot(bx - x, bz - z)
      let nx = (x - ax) / l1 + (bx - x) / l2, nz = (z - az) / l1 + (bz - z) / l2
      const l = Math.hypot(nx, nz); nx /= l; nz /= l
      const mesh = new THREE.Mesh(shape, new THREE.MeshBasicMaterial())
      mesh.position.set(x, WATER, z); mesh.rotation.y = Math.atan2(nx, nz)
      this.group.add(mesh); this.gates.push({ x, z, nx, nz, mesh })
    })
    // Une flèche au-dessus de la prochaine porte, plus haute que le mât
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(1.5, 2.6, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: glow(NEON.acid, 1.8) }))
    this.group.add(this.arrow)
    this.paint()
  }

  private paint() {
    this.gates.forEach(({ mesh }, i) => {
      const n = this.next, now = n < 0 ? i === 0 : i === n, then = n >= 0 && i === (n + 1) % this.total
      mesh.material.color.copy(now ? glow(NEON.acid, 2.2) : then ? glow(NEON.pink, 1.6) : glow(NEON.cyan, 0.3))
    })
  }
  private stop() { if (this.next < 0) return; this.next = -1; this.paint() }

  update(boat: boolean, x: number, z: number, t: number, dt: number) {
    const target = this.gates[Math.max(0, this.next)]
    this.arrow.position.set(target.x, WATER + 11 + Math.sin(t * 3) * 0.5, target.z)
    this.arrow.rotation.y = t * 1.5
    const { x: ox, z: oz } = this.last
    this.last = { x, z }
    if (!boat || Math.hypot(x - ox, z - oz) > 10) return this.stop() // à terre, ou téléporté
    if (this.next >= 0 && (this.time += dt) > LIMIT) return this.stop()

    /** Franchie entre les deux dernières positions, dans le bon sens. */
    const crossed = (g: Gate) => {
      const a = (ox - g.x) * g.nx + (oz - g.z) * g.nz, b = (x - g.x) * g.nx + (z - g.z) * g.nz
      if (a >= 0 || b < 0) return false
      const k = a / (a - b), px = ox + (x - ox) * k - g.x, pz = oz + (z - oz) * k - g.z
      return Math.abs(px * g.nz - pz * g.nx) < HALF
    }
    if (this.next > 0 && crossed(target)) {
      this.next = (this.next + 1) % this.total
      this.paint(); this.onGate(this.next || this.total)
    } else if (crossed(this.gates[0])) {
      const done = this.next === 0, time = this.time
      this.next = 1; this.time = 0 // on peut enchaîner un autre tour, ou repartir de zéro
      this.paint()
      if (done) this.onFinish(time)
      else this.onGate(1)
    }
  }
}
