import * as THREE from 'three'
import { damp, smoothstep } from '../world/math'
import { glow, glowMat, NEON, tubes, type Line, type P3 } from '../world/neon'
import { canvasTexture } from '../world/texture'
import { mergeStatic } from '../world/merge'

const STERN = new THREE.Vector3(0, 0.52, -1.5), BOOM = new THREE.Vector3(), DIR = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0)
/** Étire un cylindre de longueur 1 entre deux points. */
function span(m: THREE.Mesh, a: THREE.Vector3, b: THREE.Vector3) {
  const l = DIR.subVectors(b, a).length()
  m.position.copy(a).addScaledVector(DIR, 0.5); m.scale.y = l
  m.quaternion.setFromUnitVectors(UP, DIR.divideScalar(l || 1))
}

/** Le catamaran : ce que devient le vélo quand il tombe à l'eau. Le pilote s'assied du côté opposé à la voile (BikeModel.sit). */
export class Catamaran {
  readonly group = new THREE.Group()
  private rig = new THREE.Group()
  private seat: THREE.Mesh
  private tiller: THREE.Mesh
  private sheet: THREE.Mesh
  /** Bord où est assis le pilote : -1 à 1. */
  private side = 0
  private wakes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = []
  private time = 0
  private grow = 0

  constructor() {
    const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.4, metalness: 0.2, ...extra })
    const fixed = new THREE.Group(), lines: Line[] = []
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = fixed) => {
      const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o
    }
    const line = (a: P3, b: P3, color: number, w = 0.04, power = 2.2) => lines.push({ a, b, color: glow(color, power), w })
    const white = std(0xe6ecff, { emissive: 0x2a3560, emissiveIntensity: 0.6 }), dark = std(0x171b33, { roughness: 0.7 }), steel = std(0xb9c4e0, { metalness: 0.7, roughness: 0.3 })

    // Deux flotteurs effilés, la pointe relevée
    for (const [s, color] of [[-1, NEON.cyan], [1, NEON.pink]]) {
      const hull = new THREE.CylinderGeometry(0.3, 0.3, 5.2, 12, 12).rotateX(Math.PI / 2), p = hull.attributes.position as THREE.BufferAttribute
      for (let i = 0; i < p.count; i++) {
        const u = (p.getZ(i) + 2.6) / 5.2, bow = Math.max(0, (u - 0.55) / 0.45), k = (1 - bow ** 2.2) * (0.72 + 0.28 * Math.min(1, u * 4))
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * (0.35 + 0.65 * k) + bow ** 2 * 0.42, p.getZ(i))
      }
      hull.computeVertexNormals()
      add(hull, white, s * 1.15, 0.12, 0.2)
      line([s * 1.46, 0.2, -2.2], [s * 1.46, 0.2, 1], color, 0.05); line([s * 1.46, 0.2, 1], [s * 1.17, 0.52, 2.72], color, 0.05)
      add(new THREE.BoxGeometry(0.06, 0.7, 0.34), dark, s * 1.15, -0.05, -2.45)
    }
    // Traverses, trampoline, siège et barre à la place du guidon
    for (const z of [-1.5, 1.25]) add(new THREE.CylinderGeometry(0.07, 0.07, 2.5, 8).rotateZ(Math.PI / 2), steel, 0, 0.36, z)
    add(new THREE.BoxGeometry(2, 0.05, 2.7), dark, 0, 0.34, -0.12)
    for (let x = -0.8; x <= 0.81; x += 0.4) line([x, 0.375, -1.45], [x, 0.375, 1.2], NEON.violet, 0.018, 1.2)
    // Le siège glisse d'un bord à l'autre avec le pilote ; la barre et l'écoute le suivent
    this.seat = add(new THREE.BoxGeometry(0.52, 0.16, 0.5), white, 0, 0.45, -0.72, this.group)
    this.tiller = add(new THREE.CylinderGeometry(0.028, 0.034, 1, 8), steel, 0, 0, 0, this.group)
    this.sheet = add(new THREE.CylinderGeometry(0.012, 0.012, 1, 6), new THREE.MeshBasicMaterial({ color: glow(NEON.acid, 1.4) }), 0, 0, 0, this.group)

    // Mât et voiles : la grand-voile passe au-dessus du pilote
    add(new THREE.CylinderGeometry(0.045, 0.07, 6.9, 8), steel, 0, 3.75, 1.2)
    line([0, 7.2, 1.2], [0, 0.5, 2.7], NEON.cyan, 0.015, 1); for (const s of [-1, 1]) line([0, 6.6, 1.2], [s * 1.15, 0.4, 0.5], NEON.cyan, 0.012, 0.8)
    add(new THREE.CylinderGeometry(0.05, 0.05, 2.5, 8).rotateZ(Math.PI / 2), steel, 0, 0.5, 2.3)
    const cloth = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide, transparent: true, opacity: 0.86, map: canvasTexture(256, 512, (c) => {
      const g = c.createLinearGradient(0, 0, 0, 512); g.addColorStop(0, '#ff2e74'); g.addColorStop(0.5, '#8a4dff'); g.addColorStop(1, '#19e0ff')
      c.fillStyle = g; c.fillRect(0, 0, 256, 512)
      c.fillStyle = 'rgba(8,10,28,0.55)'; for (let y = 34; y < 512; y += 68) c.fillRect(0, y, 256, 7)
    }) })
    cloth.color.setScalar(0.95)
    /** Voile triangulaire bombée : guindant de (0, y0) à (0, y1), pointe à `foot` en z. */
    const sail = (y0: number, y1: number, foot: number, lean: number) => {
      const N = 10, pos: number[] = [], uv: number[] = [], idx: number[] = []
      for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) {
        const v = j / N, u = i / N, w = (1 - v) ** 0.8
        pos.push(Math.sin(u * Math.PI) * 0.34 * (1 - v), y0 + (y1 - y0) * v, foot * u * w + lean * v); uv.push(u, v)
        if (i < N && j < N) { const a = j * (N + 1) + i; idx.push(a, a + 1, a + N + 1, a + 1, a + N + 2, a + N + 1) }
      }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.setIndex(idx); g.computeVertexNormals()
      return g
    }
    this.rig.position.set(0, 0, 1.2)
    add(sail(2.35, 7, -2.9, 0), cloth, 0, 0, -0.06, this.rig); add(new THREE.CylinderGeometry(0.035, 0.035, 2.9, 8).rotateX(Math.PI / 2), steel, 0, 2.28, -1.5, this.rig)
    this.rig.add(tubes([{ a: [0, 7, -0.05], b: [0, 2.35, -2.95], color: glow(NEON.acid, 2), w: 0.03 }]))
    add(sail(0.75, 6, -1.35, -1.4), cloth, 0, 0, 2.62)

    // Sillages en V, plus longs avec la vitesse
    for (const s of [-1, 1]) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0, s * 0.5, 0, 0, s * 1.9, 0, -9, s * 1.1, 0, -9], 3)); g.setAttribute('color', new THREE.Float32BufferAttribute([1, 1, 1, 1, 1, 1, 0, 0, 0, 0, 0, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3])
      const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: glow(NEON.cyan, 1.6), vertexColors: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
      m.position.set(s * 1.05, 0.1, -2.2); this.wakes.push(m); this.group.add(m)
    }
    const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.09, 10, 8), glowMat(NEON.acid, 3)); lamp.position.set(0, 7.3, 1.2)
    this.group.add(mergeStatic(fixed), tubes(lines), this.rig, lamp)
    this.group.visible = false
  }

  /** Fait glisser le siège à l'opposé de la voile (elle part vers -x quand son angle est positif). */
  sit(dt: number) {
    const a = this.rig.rotation.y, want = Math.sign(a) * smoothstep(0.08, 0.38, Math.abs(a))
    this.side = damp(this.side, want, 5, dt)
    this.seat.position.x = this.side * 0.9; this.seat.rotation.y = -this.side * 0.85
    return this.side
  }
  /** La barre va du tableau arrière à une main, l'écoute de l'autre main à la bôme. */
  hold(helm: THREE.Vector3, sheet: THREE.Vector3) {
    const a = this.rig.rotation.y
    span(this.tiller, STERN, helm)
    span(this.sheet, sheet, BOOM.set(-Math.sin(a) * 1.9, 2.26, 1.2 - Math.cos(a) * 1.9))
  }

  toggle(on: boolean) { this.group.visible = on; this.grow = 0 }

  /** Petit balancement sur les vagues, à ajouter à la pose du modèle. */
  sway(afloat: boolean) { return afloat ? { y: Math.sin(this.time * 1.9) * 0.07, pitch: Math.sin(this.time * 1.5) * 0.025, roll: Math.sin(this.time * 1.1) * 0.03 } : { y: 0, pitch: 0, roll: 0 } }

  update(speed: number, steer: number, afloat: boolean, dt: number) {
    this.time += dt
    if (!this.group.visible) return
    // Il se déplie en sortant de l'eau, avec un léger rebond
    this.grow = Math.min(1, this.grow + dt * 2.4)
    const k = this.grow, s = 1 + 2.7 * (k - 1) ** 3 + 1.7 * (k - 1) ** 2
    this.group.scale.set(1, Math.max(0.02, s), 1)
    this.rig.rotation.y = damp(this.rig.rotation.y, steer * 0.7 + Math.sin(this.time * 0.8) * 0.04, 3, dt)
    for (const w of this.wakes) { w.visible = afloat; w.scale.z = 0.15 + Math.abs(speed) / 14; w.material.opacity = Math.min(0.75, Math.abs(speed) / 12) }
  }
}
