import * as THREE from 'three'
import { ceilingHeight, groundHeight, hitsPost } from '../world/world'

const DT = 1 / 120
const GRAVITY = 13

interface Point { p: THREE.Vector3; prev: THREE.Vector3; r: number }
interface Link { a: number; b: number; len: number; /** Distance minimale seulement (évite que le corps se replie sur lui-même). */ min: boolean }

/** Petit solveur de Verlet : des points, des distances à respecter, et le sol de la map. */
export class Ragdoll {
  readonly points: Point[] = []
  private links: Link[] = []
  private acc = 0
  /** Appelé quand un point tape fort, avec la vitesse d'impact. */
  onHit: (at: THREE.Vector3, speed: number) => void = () => {}

  constructor(private friction: number, private bounce: number) {}

  add(p: THREE.Vector3, v: THREE.Vector3, r: number) {
    this.points.push({ p: p.clone(), prev: p.clone().addScaledVector(v, -DT), r })
    return this.points.length - 1
  }
  link(a: number, b: number, len = this.points[a].p.distanceTo(this.points[b].p)) {
    this.links.push({ a, b, len, min: false })
  }
  keepApart(a: number, b: number, len: number) {
    this.links.push({ a, b, len, min: true })
  }

  update(dt: number) {
    this.acc += dt
    while (this.acc >= DT) { this.acc -= DT; this.step() }
  }

  private step() {
    const v = new THREE.Vector3(), d = new THREE.Vector3()
    for (const q of this.points) {
      v.subVectors(q.p, q.prev).multiplyScalar(0.9992)
      q.prev.copy(q.p)
      q.p.add(v)
      q.p.y -= GRAVITY * DT * DT
    }
    for (let k = 0; k < 8; k++) for (const l of this.links) {
      const a = this.points[l.a].p, b = this.points[l.b].p
      d.subVectors(b, a)
      const len = d.length() || 1e-4
      if (l.min && len > l.len) continue
      d.multiplyScalar(((len - l.len) / len) * 0.5)
      a.add(d); b.sub(d)
    }
    for (const q of this.points) this.collide(q)
  }

  private collide(q: Point) {
    const { p, prev, r } = q
    const roof = ceilingHeight(prev.x, prev.z, prev.y)
    if (p.y + r > roof) { p.y = roof - r; prev.y = p.y }
    let ground = groundHeight(p.x, p.z, p.y, 0.02)
    const wasOutside = groundHeight(prev.x, prev.z, prev.y, 0.02) < prev.y + 0.3
    if ((ground > prev.y - r + 0.35 && wasOutside) || hitsPost(p.x, p.y, p.z)) {
      // Mur, voiture ou tronc : on s'arrête contre et on rebondit un peu.
      const vx = p.x - prev.x, vz = p.z - prev.z
      const speed = Math.hypot(vx, vz) / DT
      if (speed > 3) this.onHit(p, speed)
      p.x = prev.x; p.z = prev.z
      prev.x = p.x + vx * this.bounce; prev.z = p.z + vz * this.bounce
      ground = groundHeight(p.x, p.z, p.y, 0.02)
    }
    if (p.y - r < ground) {
      const vx = p.x - prev.x, vy = p.y - prev.y, vz = p.z - prev.z
      if (-vy / DT > 3) this.onHit(p, -vy / DT)
      p.y = ground + r
      prev.y = p.y + Math.min(0, vy) * this.bounce
      prev.x = p.x - vx * (1 - this.friction); prev.z = p.z - vz * (1 - this.friction)
    }
  }
}
