import * as THREE from 'three'

/** Un véhicule vu par ses pneus. */
interface Rolling { x: number; y: number; z: number; yaw: number; vx: number; vz: number }

/** Ce que les pneus d'une voiture laissent derrière eux : des traces de gomme, et de la fumée quand elle glisse. */
export class Tyres {
  readonly group = new THREE.Group()
  private marks: THREE.BufferAttribute
  private at = 0
  private last: number[] | null = null
  private smoke: THREE.InstancedMesh
  private puffs = Array.from({ length: 44 }, () => ({ x: 0, y: -99, z: 0, vx: 0, vz: 0, life: 0, size: 1 }))
  private next = 0
  private wait = 0

  /** `half`, `rear` : où sont les roues arrière, à côté et derrière le milieu. */
  constructor(private half = 0.8, private rear = 1.55) {
    const N = 900, g = new THREE.BufferGeometry(), idx: number[] = []
    this.marks = new THREE.BufferAttribute(new Float32Array(N * 12), 3).setUsage(THREE.DynamicDrawUsage)
    for (let i = 0; i < N; i++) { const k = i * 4; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) }
    g.setAttribute('position', this.marks); g.setIndex(idx)
    const rubber = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x020206, transparent: true, opacity: 0.6, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }))
    this.smoke = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), new THREE.MeshStandardMaterial({ color: 0xc4c8dc, emissive: 0x3c3f58, roughness: 1, transparent: true, opacity: 0.2, depthWrite: false }), this.puffs.length)
    rubber.frustumCulled = this.smoke.frustumCulled = false
    this.group.add(rubber, this.smoke)
  }

  /** `slide` : à quel point elle glisse, de 0 à 1 ; 0 quand les pneus tiennent. */
  update(b: Rolling, slide: number, dt: number) {
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw), W = 0.17
    if (slide <= 0) this.last = null
    else {
      // Les deux roues arrière, chacune ses deux bords
      const now = [-1, 1].flatMap((k) => [-W, W].flatMap((e) => { const d = k * this.half + e; return [b.x - s * this.rear + c * d, b.y + 0.03, b.z - c * this.rear - s * d] })), was = this.last
      const far = was ? Math.hypot(now[0] - was[0], now[2] - was[2]) : 0
      if (was && far > 0.5 && far < 5) {
        for (const k of [0, 6]) { this.marks.array.set([...was.slice(k, k + 6), ...now.slice(k, k + 6)], this.at * 12); this.at = (this.at + 1) % (this.marks.count / 4) }
        this.marks.needsUpdate = true
      }
      if (!was || far > 0.5) this.last = now
      if ((this.wait -= dt) <= 0) {
        this.wait = 0.05 - 0.02 * slide
        const k = Math.random() < 0.5 ? -this.half : this.half, p = this.puffs[(this.next = (this.next + 1) % this.puffs.length)]
        Object.assign(p, { x: b.x - s * 1.6 + c * k, y: b.y + 0.2, z: b.z - c * 1.6 - s * k, vx: b.vx * 0.22 + Math.random() - 0.5, vz: b.vz * 0.22 + Math.random() - 0.5, life: 1, size: 0.2 + 0.4 * slide * (0.6 + Math.random() * 0.7) })
      }
    }
    this.puffs.forEach((p, i) => {
      if (p.life > 0) { p.life -= dt * 1.25; p.x += p.vx * dt; p.z += p.vz * dt; p.y += dt * 0.9 }
      const k = p.life > 0 ? p.size * (1.5 - p.life) * Math.min(1, p.life * 2.5) : 0
      o.position.set(p.x, p.y, p.z); o.scale.setScalar(k + 1e-4); o.rotation.y = i; o.updateMatrix(); this.smoke.setMatrixAt(i, o.matrix)
    })
    this.smoke.instanceMatrix.needsUpdate = true
  }
}
const o = new THREE.Object3D()
