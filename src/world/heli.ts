import * as THREE from 'three'
import type { BikePhysics } from '../bike/physics'
import type { Input } from '../input'
import { along, HELI, LIPS, SUMMIT } from './freeride'
import { clamp, damp, lerp, smoothstep, wrapAngle } from './math'
import { mergeStatic } from './merge'
import { glow, glowMat, NEON, tubes, type Line, type P3 } from './neon'
import { terrainHeight } from './terrain'

/** L'hélicoptère : il attend au-dessus de son aire, on s'accroche à la corde, il monte au sommet du hors-piste et nous y lâche. */
const FLIGHT = 11, BACK = 8, ROPE = 5.6
const HOME = { x: HELI.x, y: terrainHeight(HELI.x, HELI.z), z: HELI.z }, PEAK = { x: SUMMIT.x, y: terrainHeight(SUMMIT.x, SUMMIT.z), z: SUMMIT.z }
const COURSE = Math.atan2(PEAK.x - HOME.x, PEAK.z - HOME.z)
/** Où pend le bout de la corde, `k` allant de 0 (en bas) à 1 (au sommet). Il monte d'abord, puis longe le couloir : on voit la descente avant de la faire. */
function route(k: number) {
  const far = smoothstep(0.1, 0.92, k)
  return { x: lerp(HOME.x, PEAK.x, far), z: lerp(HOME.z, PEAK.z, far), y: lerp(HOME.y, PEAK.y + 9, smoothstep(0, 0.62, k)) - 8.4 * smoothstep(0.82, 1, k) + 0.6 * smoothstep(0, 0.1, k) }
}

export class Heli {
  readonly group = new THREE.Group()
  onEvent: (e: 'board' | 'top') => void = () => {}
  /** Où il est : pour le bruit des pales. */
  readonly at = new THREE.Vector3()
  private k = 0
  private mode: 'wait' | 'up' | 'back' = 'wait'
  private rest = 0
  private free = false
  private last = { x: 0, z: 0 }
  /** Écart avec la corde en s'accrochant ; il se referme vite. */
  private reach = { x: 0, y: 0, z: 0 }
  private ride: ((dt: number, input: Input) => void) | null = null
  private yaw = COURSE
  private tilt = 0
  private body = new THREE.Group()
  private rotor = new THREE.Group()
  private tail = new THREE.Group()
  private time = 0

  get riding() { return !!this.ride }

  constructor() { this.machine(); this.pads(); this.group.add(this.body) }

  update(b: BikePhysics, dt: number) {
    this.time += dt; this.rest = Math.max(0, this.rest - dt)
    if (this.ride && b.rail !== this.ride) { this.ride = null; this.mode = 'back' }
    if (!this.ride) {
      if (this.mode === 'back') { this.k = Math.max(0, this.k - dt / BACK); if (!this.k) this.mode = 'wait' }
      if (this.mode === 'wait' && !this.rest && !b.rail && !b.boat && b.loop < 0 && b.grounded && b.crashed <= 0 && Math.hypot(b.x - HOME.x, b.z - HOME.z) < 3) {
        this.mode = 'up'; this.free = false; this.last = { x: b.x, z: b.z }
        this.reach = { x: b.x - HOME.x, y: b.y - HOME.y, z: b.z - HOME.z }
        b.speed = b.vx = b.vy = b.vz = b.preload = b.slip = b.airTime = b.clearance = 0
        b.rail = this.ride = (step, input) => this.carry(b, step, input)
        this.onEvent('board')
      }
    }
    const p = route(this.k), before = this.at.clone(), t = this.time
    this.at.set(p.x + Math.sin(t * 0.9) * 0.12, p.y + ROPE + Math.sin(t * 1.4) * 0.15, p.z)
    const want = this.mode === 'back' ? COURSE + Math.PI * (1 - smoothstep(0, 0.12, this.k)) : COURSE + wrapAngle(SUMMIT.yaw - COURSE) * smoothstep(0.76, 1, this.k)
    this.yaw += wrapAngle(want - this.yaw) * (1 - Math.exp(-3 * dt))
    if (dt > 0) this.tilt = damp(this.tilt, clamp(Math.hypot(this.at.x - before.x, this.at.z - before.z) / dt / 24, 0, 1) * 0.3, 2.5, dt)
    this.body.position.copy(this.at); this.body.rotation.set(this.tilt, this.yaw, Math.sin(t * 0.8) * 0.02, 'YXZ')
    this.rotor.rotation.y = t * 23; this.tail.rotation.x = t * 31
  }

  private carry(b: BikePhysics, dt: number, input: Input) {
    // Téléporté ou relevé ailleurs : il repart sans nous
    if (Math.hypot(b.x - this.last.x, b.z - this.last.z) > 2.5) return this.leave(b)
    const from = route(this.k); this.k = Math.min(1, this.k + dt / FLIGHT)
    const p = route(this.k), r = this.reach
    for (const a of ['x', 'y', 'z'] as const) r[a] *= Math.exp(-5 * dt)
    b.x = p.x + r.x; b.z = p.z + r.z; b.y = Math.max(p.y + r.y, terrainHeight(b.x, b.z))
    b.yaw += wrapAngle(this.yaw - b.yaw) * (1 - Math.exp(-4 * dt))
    b.pitch = damp(b.pitch, 0, 5, dt); b.steer = damp(b.steer, 0, 9, dt); b.lean = damp(b.lean, Math.sin(this.time * 1.7) * 0.07, 3, dt)
    this.last = { x: b.x, z: b.z }
    if (!input.hop) this.free = true
    if (this.k >= 1) { this.leave(b); b.spawn(b.x, b.z, SUMMIT.yaw, b.y + 2); b.speed = 3; this.onEvent('top') }
    else if (this.free && input.hop && this.k > 0.06) { // on lâche la corde en route
      this.leave(b); b.grounded = false; b.airTime = 0
      b.vx = (p.x - from.x) / dt; b.vz = (p.z - from.z) / dt; b.vy = 1
    }
  }
  private leave(b: BikePhysics) { b.rail = this.ride = null; this.rest = 2; this.mode = 'back' }

  /** Un petit hélicoptère de secours, nez vers +z ; la corde pend au milieu. */
  private machine() {
    const std = (color: number, power: number) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: power, roughness: 0.5, flatShading: true })
    const hull = std(0x8f1f4e, 0.45), dark = std(0x14142c, 0.4), glass = std(0x1b6a8c, 0.7), rope = std(0xc8b8ff, 0.5), still = new THREE.Group()
    const add = (g: THREE.BufferGeometry, m: THREE.Material, [x, y, z]: P3, to: THREE.Object3D = still) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; to.add(o); return o }
    add(new THREE.IcosahedronGeometry(1, 2).scale(1.15, 1.15, 1.9), hull, [0, 0.4, 0.2]); add(new THREE.IcosahedronGeometry(1, 2).scale(0.98, 0.9, 1.15), glass, [0, 0.55, 1.25])
    add(new THREE.CylinderGeometry(0.42, 0.16, 3.8, 8).rotateX(-Math.PI / 2), hull, [0, 0.65, -3.3]); add(new THREE.BoxGeometry(0.12, 1.3, 0.7), hull, [0, 1.2, -5.1]); add(new THREE.BoxGeometry(1.5, 0.08, 0.4), hull, [0, 0.7, -4.6])
    add(new THREE.CylinderGeometry(0.4, 0.55, 0.5, 8), dark, [0, 1.65, -0.1]); add(new THREE.CylinderGeometry(0.09, 0.09, 0.6, 6), dark, [0, 2.1, -0.1])
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.07, 0.07, 3.4, 6).rotateX(Math.PI / 2), dark, [s * 0.95, -1.15, 0.2])
      for (const z of [-0.6, 0.9]) add(new THREE.BoxGeometry(0.08, 0.7, 0.08), dark, [s * 0.88, -0.8, z])
    }
    // La corde et ses échelons, jusqu'au-dessus de la tête du skieur
    for (const s of [-0.16, 0.16]) add(new THREE.CylinderGeometry(0.025, 0.025, 3.1, 4), rope, [s, -2.2, 0.1])
    for (let i = 0; i < 6; i++) add(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 4).rotateZ(Math.PI / 2), glowMat(NEON.acid, 1.3), [0, -1.25 - i * 0.48, 0.1])
    const pink = glow(NEON.pink, 2.2), cyan = glow(NEON.cyan, 2.2), lines: Line[] = []
    for (const s of [-1, 1]) lines.push({ a: [s * 1.13, 0.35, -0.8], b: [s * 1.13, 0.35, 1], color: cyan, w: 0.06 }, { a: [s * 0.3, 0.85, -1.8], b: [s * 0.1, 0.75, -5], color: pink, w: 0.05 }, { a: [s * 0.95, -1.23, -1.4], b: [s * 0.95, -1.23, 1.9], color: cyan, w: 0.05 })
    lines.push({ a: [0.07, 0.6, -5.4], b: [0.07, 1.85, -5.4], color: pink, w: 0.06 })
    this.body.add(mergeStatic(still), tubes(lines))
    this.rotor.position.set(0, 2.4, -0.1); this.tail.position.set(0.16, 1.1, -5.15)
    for (let i = 0; i < 2; i++) {
      add(new THREE.BoxGeometry(9.4, 0.05, 0.28), dark, [0, 0, 0], this.rotor).rotation.y = (i * Math.PI) / 2
      add(new THREE.BoxGeometry(0.04, 1.5, 0.13), dark, [0, 0, 0], this.tail).rotation.x = (i * Math.PI) / 2
    }
    // Le bout des pales trace un cercle de lumière
    const halo = new THREE.Mesh(new THREE.TorusGeometry(4.7, 0.035, 4, 60).rotateX(Math.PI / 2), glowMat(NEON.cyan, 1.4)); this.rotor.add(halo)
    this.body.add(this.rotor, this.tail)
  }

  /** L'aire en bas, avec son H et sa flèche vers le ciel, celle du sommet, et un piquet de chaque côté des lèvres. */
  private pads() {
    const lines: Line[] = [], acid = glow(NEON.acid, 2), cyan = glow(NEON.cyan, 2), pink = glow(NEON.pink, 2.2)
    for (const [c, r, yaw] of [[HOME, 3.6, COURSE], [PEAK, 3.2, SUMMIT.yaw]] as const) {
      const at = (x: number, z: number): P3 => { const px = c.x + Math.cos(yaw) * x + Math.sin(yaw) * z, pz = c.z - Math.sin(yaw) * x + Math.cos(yaw) * z; return [px, terrainHeight(px, pz) + 0.06, pz] }
      for (let i = 0; i < 28; i++) { const a = (i / 28) * Math.PI * 2, e = ((i + 1) / 28) * Math.PI * 2; lines.push({ a: at(Math.cos(a) * r, Math.sin(a) * r), b: at(Math.cos(e) * r, Math.sin(e) * r), color: cyan, w: 0.1 }) }
      for (const s of [-1, 1]) lines.push({ a: at(s * 0.9, -1.5), b: at(s * 0.9, 1.5), color: acid, w: 0.2 })
      lines.push({ a: at(-0.9, 0), b: at(0.9, 0), color: acid, w: 0.2 })
    }
    for (const s of LIPS) for (const side of [-12, 12]) { const { x, z } = along(s, side), y = terrainHeight(x, z); lines.push({ a: [x, y - 0.3, z], b: [x, y + 2.6, z], color: pink, w: 0.12 }) }
    this.group.add(tubes(lines))
  }
}
