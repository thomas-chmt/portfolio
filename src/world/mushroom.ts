import * as THREE from 'three'
import type { BikePhysics } from '../bike/physics'
import { BLOCK } from './layout'
import { clamp, damp } from './math'
import { NEON, glowMat } from './neon'
import { canvasTexture } from './texture'
import { groundHeight, HEAD } from './world'

const BIG = 22, REFILL = 4, SIZE = 2.2

/** Le bloc à frapper d'un coup de casque : il en sort un champignon, et le manger rend géant un moment. */
export class PowerBlock {
  readonly group = new THREE.Group()
  /** Taille du vélo et du rider (1 = normale). */
  size = 1
  onEvent: (e: 'bump' | 'grow' | 'shrink') => void = () => {}

  private time = 0
  private left = 0
  private refill = 0
  private knock = 0
  private growing = 1
  private block: THREE.Mesh
  private full: THREE.Material[]
  private empty = new THREE.MeshStandardMaterial({ color: 0x9a6a48, emissive: 0x9a6a48, emissiveIntensity: 0.15, roughness: 0.8 })
  private cap = new THREE.Group()
  private life = 0
  private rise = 0
  private vy = 0
  private dir = 0

  constructor() {
    const S = BLOCK.size, pixels = (rows: string[], colors: Record<string, string>) => canvasTexture(160, 160, (c) => rows.forEach((r, j) => [...r].forEach((k, i) => { c.fillStyle = colors[k]; c.fillRect(i * 10, j * 10, 10, 10) })), )
    const rows = ['dddddddddddddddd', 'dyyyyyyyyyyyyyyd', 'dydyyyyyyyyyydyd', 'dyyyywwwwwwyyyyd', 'dyyywwyyyywwyyyd', 'dyyywwyyyywwyyyd', 'dyyyyyyyyywwyyyd', 'dyyyyyyyywwyyyyd', 'dyyyyyyywwyyyyyd', 'dyyyyyyywwyyyyyd', 'dyyyyyyyyyyyyyyd', 'dyyyyyyywwyyyyyd', 'dydyyyyywwyyydyd', 'dyyyyyyyyyyyyyyd', 'dyyyyyyyyyyyyyyd', 'dddddddddddddddd']
    const map = pixels(rows, { d: '#8a4a08', y: '#f5a81c', w: '#fff6d8' }); map.magFilter = THREE.NearestFilter
    const lit = new THREE.MeshStandardMaterial({ map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.75, roughness: 0.5 })
    this.full = [lit, lit, lit, lit, lit, lit]
    this.block = new THREE.Mesh(new THREE.BoxGeometry(S, S, S), this.full)
    const brick = pixels(Array.from({ length: 16 }, (_, j) => Array.from({ length: 16 }, (_, i) => (j % 4 === 3 || (i + (Math.floor(j / 4) % 2) * 4) % 8 === 7 ? 'd' : 'b')).join('')), { d: '#2a0f12', b: '#b4502c' }); brick.magFilter = THREE.NearestFilter
    const wall = new THREE.MeshStandardMaterial({ map: brick, emissive: 0xffffff, emissiveMap: brick, emissiveIntensity: 0.35, roughness: 0.9 })
    for (const s of [-1, 1]) { const m = new THREE.Mesh(new THREE.BoxGeometry(S, S, S), wall); m.position.set(BLOCK.x, BLOCK.y + S / 2, BLOCK.z + s * S); this.group.add(m) }
    this.block.position.set(BLOCK.x, BLOCK.y + S / 2, BLOCK.z)

    // Le champignon : chapeau à pois, pied clair, deux yeux
    const red = new THREE.MeshStandardMaterial({ color: 0xe0182c, emissive: 0xe0182c, emissiveIntensity: 0.45, roughness: 0.35 }), pale = new THREE.MeshStandardMaterial({ color: 0xfff0d8, emissive: 0xfff0d8, emissiveIntensity: 0.4, roughness: 0.6 })
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => { const o = new THREE.Mesh(g, m); o.position.set(x, y, z); this.cap.add(o); return o }
    add(new THREE.SphereGeometry(0.72, 24, 14, 0, Math.PI * 2, 0, Math.PI * 0.56).scale(1, 0.95, 1), red, 0, 0.55, 0)
    add(new THREE.CylinderGeometry(0.36, 0.42, 0.55, 18), pale, 0, 0.28, 0)
    for (let k = 0; k < 5; k++) { const a = (k / 5) * Math.PI * 2 + 0.6, n = new THREE.Vector3(Math.sin(a) * 0.86, 0.5, Math.cos(a) * 0.86).normalize(); const o = add(new THREE.SphereGeometry(0.19, 14, 10).scale(1, 1, 0.3), pale, n.x * 0.69, 0.55 + n.y * 0.67, n.z * 0.69); o.lookAt(n.x * 9, 0.55 + n.y * 9, n.z * 9) }
    add(new THREE.SphereGeometry(0.2, 14, 10).scale(1, 0.3, 1), pale, 0, 1.22, 0)
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.055, 8, 6).scale(1, 2.1, 0.6), new THREE.MeshBasicMaterial({ color: 0x120810 }), s * 0.13, 0.34, 0.4)
    const pool = add(new THREE.CircleGeometry(1.2, 28).rotateX(-Math.PI / 2), glowMat(NEON.pink, 0.5), 0, 0.03, 0); (pool.material as THREE.Material).transparent = true; (pool.material as THREE.Material).opacity = 0.35
    this.cap.visible = false
    this.group.add(this.block, this.cap)
  }

  update(b: BikePhysics, dt: number) {
    this.time += dt
    const S = BLOCK.size, ready = this.left <= 0 && this.life <= 0 && this.refill <= 0
    if (this.refill > 0) this.refill -= dt
    this.block.material = ready ? this.full : this.empty
    if (ready && !b.grounded && b.crashed <= 0 && Math.abs(b.x - BLOCK.x) < S / 2 + 0.7 && Math.abs(b.z - BLOCK.z) < S / 2 + 0.25 && b.y + HEAD > BLOCK.y - 0.22 && b.y < BLOCK.y) {
      this.knock = 1; this.life = 16; this.rise = 0; this.vy = 0; this.dir = b.yaw
      this.cap.position.set(BLOCK.x, BLOCK.y + S * 0.3, BLOCK.z); this.cap.rotation.y = b.yaw
      this.onEvent('bump')
    }
    this.knock = Math.max(0, this.knock - dt * 4)
    this.block.position.y = BLOCK.y + S / 2 + Math.sin(this.knock * Math.PI) * 0.45

    if (this.life > 0) {
      this.life -= dt
      const c = this.cap.position
      if (this.rise < 1) { this.rise = Math.min(1, this.rise + dt * 1.6); c.y = BLOCK.y + S * (0.3 + 0.7 * this.rise) } else {
        // Il file droit devant, tombe du bloc et rebondit sur ce qui dépasse
        const nx = c.x + Math.sin(this.dir) * 3.4 * dt, nz = c.z + Math.cos(this.dir) * 3.4 * dt
        if (groundHeight(nx, nz, c.y) > c.y + 0.4) this.dir += Math.PI
        else { c.x = nx; c.z = nz }
        this.vy -= 16 * dt; c.y += this.vy * dt
        const g = groundHeight(c.x, c.z, c.y)
        if (c.y < g) { c.y = g; this.vy = 0 }
        this.cap.rotation.y = damp(this.cap.rotation.y, this.dir, 10, dt)
      }
      this.cap.scale.set(1, 1 + Math.sin(this.time * 9) * 0.05, 1)
      this.cap.visible = this.life > 3 || Math.sin(this.time * 22) > 0
      if (this.rise >= 1 && b.crashed <= 0 && Math.hypot(c.x - b.x, c.y - b.y, c.z - b.z) < 1.7) { this.life = 0; this.left = BIG; this.growing = 0; this.onEvent('grow') }
      if (this.life <= 0) { this.cap.visible = false; if (this.left <= 0) this.refill = REFILL }
    }

    // Une chute, l'eau ou le labyrinthe : on redevient petit
    if (this.left > 0) { this.left -= dt; if (this.left <= 0 || b.crashed > 0 || b.boat || b.rail) { this.left = 0; this.growing = 0; this.refill = REFILL; this.onEvent('shrink') } }
    this.growing = Math.min(1, this.growing + dt / 0.9)
    const to = this.left > 0 ? SIZE : 1, from = this.left > 0 ? 1 : SIZE
    // Par à-coups entre les deux tailles, comme il se doit
    if (this.growing < 1) this.size = Math.floor(this.growing * 8) % 2 ? to : from + (to - from) * clamp(this.growing, 0, 1) * 0.6
    else this.size = to
    b.power = this.left > 0 ? 1.45 : 1
  }
}
