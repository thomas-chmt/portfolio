import * as THREE from 'three'
import { glow } from './neon'

/** Les étincelles d'un choc entre deux voitures. */
export class Sparks {
  readonly mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.035, 0.035, 0.34), new THREE.MeshBasicMaterial({ color: glow(0xffa63a, 3) }), 60)
  private bits = Array.from({ length: 60 }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), floor: 0, life: 0 }))
  private next = 0
  constructor() { this.mesh.frustumCulled = false; this.mesh.visible = false }
  /** `vx`, `vz` : l'allure des voitures, que les étincelles gardent un peu. */
  burst(x: number, y: number, z: number, vx: number, vz: number, force: number) {
    for (let i = 0; i < 6 + force * 2.5 && i < 30; i++) {
      const b = this.bits[(this.next = (this.next + 1) % this.bits.length)], a = Math.random() * Math.PI * 2, k = 2 + Math.random() * (3 + force * 0.6)
      b.p.set(x, y + 0.4, z); b.v.set(vx * 0.65 + Math.sin(a) * k, 1.5 + Math.random() * 4, vz * 0.65 + Math.cos(a) * k); b.floor = y; b.life = 0.35 + Math.random() * 0.45
    }
  }
  update(dt: number) {
    let any = false
    this.bits.forEach((b, i) => {
      o.scale.setScalar(1e-4)
      if (b.life > 0) {
        any = true; b.life -= dt; b.v.y -= 13 * dt; b.p.addScaledVector(b.v, dt)
        if (b.p.y < b.floor + 0.03) { b.p.y = b.floor + 0.03; b.v.y *= -0.4 }
        o.position.copy(b.p); o.lookAt(at.copy(b.p).add(b.v)); o.scale.setScalar(Math.min(1, Math.max(1e-4, b.life * 4)))
      }
      o.updateMatrix(); this.mesh.setMatrixAt(i, o.matrix)
    })
    this.mesh.visible = any
    this.mesh.instanceMatrix.needsUpdate = true
  }
}
const o = new THREE.Object3D(), at = new THREE.Vector3()
