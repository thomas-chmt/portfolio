import * as THREE from 'three'
import { glow, glowMat, NEON } from '../world/neon'

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z), UP = V(0, 1, 0), dir = V(0, 0, 0)
const POLE = 1.12

/** Les skis et les bâtons : dès qu'on attaque la descente enneigée, le vélo reste au col. Le rider est posé dans model.ts. */
export class Skis {
  readonly group = new THREE.Group()
  private poles: THREE.Group[] = []
  private edge = glowMat(NEON.pink, 2.4)
  /** De 0 à 1 : droit, puis en boule pour aller plus vite. */
  private tuck = 0
  /** Le temps des poussées de bâtons, au départ et sur le plat. */
  private stride = 0

  constructor() {
    const top = new THREE.MeshStandardMaterial({ color: 0x10131f, roughness: 0.25, metalness: 0.3 }), metal = new THREE.MeshStandardMaterial({ color: 0xb9bec4, roughness: 0.35, metalness: 0.8 }), cyan = glowMat(NEON.cyan, 2.2)
    // Un ski : une planche fine, cintrée, la spatule relevée, plus étroite sous le pied
    const LONG = 1.86, plank = new THREE.BoxGeometry(0.1, 0.018, LONG, 1, 1, 22), p = plank.attributes.position
    const bend = (z: number) => (z > 0.62 ? 0.62 * (z - 0.62) ** 2 * 2.6 : z < -0.72 ? 0.5 * (z + 0.72) ** 2 : 0)
    for (let i = 0; i < p.count; i++) { const z = p.getZ(i) + 0.1; p.setXYZ(i, p.getX(i) * (0.76 + 0.42 * z * z) * (z > 0.9 ? 0.72 : 1), p.getY(i) + bend(z), z) }
    plank.computeVertexNormals()
    const wire = (x: number) => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 12 }, (_, i) => { const z = -0.8 + (i / 11) * 1.72; return V(x * (0.76 + 0.42 * z * z), bend(z) + 0.012, z) })), 24, 0.008, 5)
    for (const s of [-1, 1]) {
      const ski = new THREE.Group(); ski.position.set(s * 0.14, 0.02, 0)
      const board = new THREE.Mesh(plank, top); board.castShadow = true
      const plate = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.035, 0.36), metal); plate.position.set(0, 0.026, 0.01)
      ski.add(board, plate, new THREE.Mesh(wire(0.05), s < 0 ? cyan : this.edge), new THREE.Mesh(wire(-0.05), s < 0 ? cyan : this.edge))
      this.group.add(ski)
      // Le bâton pend sous la main : la poignée est à l'origine
      const pole = new THREE.Group(), shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.009, 0.007, POLE, 6).translate(0, -POLE / 2, 0), metal)
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.13, 8), top), ring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.008, 5, 14).rotateX(Math.PI / 2).translate(0, 0.07 - POLE, 0), s < 0 ? cyan : this.edge)
      shaft.castShadow = true; pole.add(shaft, grip, ring)
      this.poles.push(pole); this.group.add(pole)
    }
    this.group.visible = false
  }
  tint(color: number) { this.edge.color.copy(glow(color, 2.4)) }

  /** Où sont les hanches, la poitrine et les mains, dans le repère du rider. */
  stance(speed: number, forward: boolean, grounded: boolean, crouch: number, lean: number, dt: number) {
    const push = grounded && forward && speed < 6
    this.tuck += ((forward && grounded && speed > 9 ? 1 : 0) - this.tuck) * (1 - Math.exp(-5 * dt))
    this.stride = push ? this.stride + dt * 5.2 : 0
    const k = this.tuck, swing = push ? 0.5 + 0.5 * Math.cos(this.stride) : 0, low = crouch * (1 - k * 0.6), dip = push ? (1 - swing) * 0.1 : 0
    // Les skis prennent la carre avec le corps ; le buste, lui, reste plus droit
    const hip = V(lean * 0.06, 0.86 - k * 0.2 - low * 0.2 - dip * 0.5, -0.2 - k * 0.12 - low * 0.05), chest = V(-lean * 0.12, hip.y + 0.4 - k * 0.2 - dip, 0.1 + k * 0.14 + low * 0.04)
    const hands = [-1, 1].map((s) => {
      const free = V(s * 0.4, hip.y + 0.16 + low * 0.1, 0.3), egg = V(s * 0.1, chest.y - 0.1, 0.52), work = V(s * 0.3, hip.y + 0.06 + swing * 0.34, -0.06 + swing * 0.56)
      return (push ? work : free).lerp(egg, k)
    })
    this.poles.forEach((pole, i) => {
      const s = i ? 1 : -1, free = V(s * 0.12, -1, -0.62), egg = V(s * 0.2, -0.22, -1), work = V(s * 0.06, -1, swing > 0.5 ? 0.05 : -0.75)
      dir.copy((push ? work : free).lerp(egg, k)).normalize().negate()
      pole.position.copy(hands[i]); pole.quaternion.setFromUnitVectors(UP, dir)
    })
    return { hip, chest, hands }
  }
}
