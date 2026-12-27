import * as THREE from 'three'

const N = 48
/** Traînée du feu arrière, plus longue et plus vive avec la vitesse. */
export class Streak {
  readonly mesh: THREE.Mesh
  private pts: { p: THREE.Vector3; age: number; k: number }[] = []
  private pos = new Float32Array(N * 6)
  private col = new Float32Array(N * 6)
  private rgb = [5, 0.25, 0.9]

  constructor() {
    const g = new THREE.BufferGeometry(), idx: number[] = []
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(this.col, 3))
    for (let i = 0; i < N - 1; i++) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2)
    g.setIndex(idx)
    this.mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false }))
    this.mesh.frustumCulled = false
  }

  tint(color: number) { const c = new THREE.Color(color); this.rgb = [c.r * 4, c.g * 4, c.b * 4] }

  update(at: THREE.Vector3, speed: number, dt: number) {
    const head = this.pts[0]
    if (head && head.p.distanceTo(at) > 4) this.pts.length = 0 // téléporté
    for (const q of this.pts) q.age += dt
    if (!this.pts[0] || this.pts[0].p.distanceTo(at) > 0.22) this.pts.unshift({ p: at.clone(), age: 0, k: Math.min(1, Math.max(0, speed - 3) / 9) })
    if (this.pts.length > N) this.pts.length = N
    let sx = 1, sz = 0
    for (let i = 0; i < N; i++) {
      const q = this.pts[Math.min(i, this.pts.length - 1)]
      const f = i < this.pts.length ? Math.max(0, 1 - q.age / 0.75) * q.k : 0, h = 0.02 + 0.05 * f
      const p = i ? q.p : at
      // Ruban en biais : visible de derrière comme de côté.
      const o = this.pts[Math.min(i + 1, this.pts.length - 1)].p, dx = p.x - o.x, dz = p.z - o.z, l = Math.hypot(dx, dz)
      if (l > 0.01) { sx = dz / l; sz = -dx / l }
      this.pos.set([p.x - sx * h, p.y - h, p.z - sz * h, p.x + sx * h, p.y + h, p.z + sz * h], i * 6)
      const c = f * f, [r, g, b] = this.rgb
      this.col.set([r * c, g * c, b * c, r * c, g * c, b * c], i * 6)
    }
    this.mesh.geometry.attributes.position.needsUpdate = this.mesh.geometry.attributes.color.needsUpdate = true
  }
}
