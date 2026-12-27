import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BikePhysics } from '../bike/physics'
import { load, save } from '../storage'
import { DEN, FLOOR, HATCH, ISLAND, islandGrid, pathAt, path, PEAK, shore, SLEEPER } from './island-ground'
import { ISLAND_GATE, posts } from './layout'
import { clamp, damp, seeded, smoothstep, wrapAngle } from './math'
import { mergeStatic } from './merge'
import { glow, glowMat, NEON, tubes, type Line } from './neon'
import { terrainHeight, WATER } from './terrain'
import { groundHeight } from './world'

/** Les œufs : [x, z, hauteur au-dessus du sol]. Un dans la tanière, un en plein saut, un au cratère, un près de la trappe, un sur la plage sud. */
const EGGS: [number, number, number][] = [
  [DEN.x - 7, DEN.z - 3, 0.5], [SLEEPER.x, SLEEPER.z2 + 4.5, 3.5], [PEAK.x, PEAK.z + PEAK.rim, 0.5], [HATCH.x - 4, HATCH.z + 4, 0.5], [16, 526, 0.5],
]
type P3 = [number, number, number]

/** L'île mystérieuse : on n'y vient qu'en catamaran. */
export class Island {
  readonly group = new THREE.Group()
  onEvent: (e: 'roar' | 'chomp' | 'erupt' | 'hatch') => void = () => {}
  onEgg: (n: number, total: number) => void = () => {}
  private far = new THREE.Group()
  private ticks: ((t: number, dt: number, b: BikePhysics) => void)[] = []
  private time = 0

  constructor(ground: THREE.Material) {
    this.group.add(this.far)
    const fixed = new THREE.Group()
    this.land(ground); this.jungle(); this.gate(fixed); this.hatch(fixed); this.sleeper(fixed); this.volcano(fixed)
    this.far.add(mergeStatic(fixed))
    this.rex(); this.flyers(); this.eggs()
  }

  update(b: BikePhysics, dt: number) {
    this.time += dt
    // Au-delà, la brume cache tout : autant ne rien dessiner
    this.far.visible = Math.hypot(b.x - ISLAND.x, b.z - ISLAND.z) < 430
    for (const f of this.ticks) f(this.time, dt, b)
  }

  private std(color: number, power = 0.25, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
    return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: power, roughness: 0.8, flatShading: true, ...extra })
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material, [x, y, z]: P3, parent: THREE.Object3D) {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o
  }
  private blob(size: P3, m: THREE.Material, at: P3, parent: THREE.Object3D, detail = 2) { return this.add(new THREE.IcosahedronGeometry(1, detail).scale(...size), m, at, parent) }
  /** Un membre qui s'affine le long d'une courbe. */
  private limb(pts: P3[], r0: number, r1: number, m: THREE.Material, parent: THREE.Object3D, n = 18) {
    const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), g = new THREE.TubeGeometry(c, n, 1, 9), pos = g.attributes.position, v = new THREE.Vector3(), o = new THREE.Vector3()
    for (let i = 0; i < pos.count; i++) {
      const u = Math.floor(i / 10) / n
      c.getPointAt(u, o); v.fromBufferAttribute(pos, i).sub(o).multiplyScalar(r0 + (r1 - r0) * u).add(o); pos.setXYZ(i, v.x, v.y, v.z)
    }
    g.computeVertexNormals()
    return this.add(g, m, [0, 0, 0], parent)
  }

  private land(ground: THREE.Material) {
    const { NX, NZ, heights, trail } = islandGrid, pos = new Float32Array(NX * NZ * 3), col = new Float32Array(NX * NZ * 3), idx: number[] = []
    const sand = new THREE.Color(0x8a6a86), moss = new THREE.Color(0x17544a), dark = new THREE.Color(0x123a4a), rock = new THREE.Color(0x2c2140), c = new THREE.Color(), rnd = seeded(71)
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, x = ISLAND.x0 + i, z = ISLAND.z0 + j, y = heights[k]
      pos.set([x, y, z], k * 3)
      c.copy(moss).lerp(dark, 0.5 + 0.5 * Math.sin(x * 0.21) * Math.cos(z * 0.18)).lerp(sand, 1 - smoothstep(0.7, 1.5, y)).lerp(rock, smoothstep(6, 11, y)).multiplyScalar(0.88 + rnd() * 0.22)
      col.set([c.r, c.g, c.b], k * 3)
      if (i < NX - 1 && j < NZ - 1 && Math.max(y, heights[k + 1], heights[k + NX], heights[k + NX + 1]) > -3.9) idx.push(k, k + NX, k + 1, k + 1, k + NX, k + NX + 1)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('trailDist', new THREE.BufferAttribute(trail, 1))
    g.setIndex(idx); g.computeVertexNormals()
    const m = new THREE.Mesh(g, ground); m.receiveShadow = true; this.far.add(m)
    // L'écume : une ligne claire là où l'eau touche le sable
    const pts: P3[] = []
    for (let i = 0; i < 160; i++) {
      const a = (i / 160) * Math.PI * 2
      let r = shore(a) + 6; while (r > 20 && terrainHeight(ISLAND.x + Math.cos(a) * r, ISLAND.z + Math.sin(a) * r) < WATER) r -= 0.1
      pts.push([ISLAND.x + Math.cos(a) * r, WATER + 0.05, ISLAND.z + Math.sin(a) * r])
    }
    this.far.add(tubes(pts.map((p, i): Line => ({ a: p, b: pts[(i + 1) % 160], color: glow(NEON.cyan, 1.3), w: 0.16 }))))
  }

  private jungle() {
    const palms = posts.filter((p) => p.kind === 'palm'), o = new THREE.Object3D(), rnd = seeded(91)
    const curve = new THREE.CatmullRomCurve3([[0, -0.4, 0], [0.12, 1.8, 0], [0.42, 3.7, 0], [0.95, 5.5, 0]].map((p) => new THREE.Vector3(...(p as P3))))
    const trunk = new THREE.TubeGeometry(curve, 8, 0.17, 6)
    const leaf = (a: number, len: number, up: number) => {
      const v: number[] = [], n = 5, at = (k: number, s: number): P3 => {
        const r = k * len, y = up * k - 2.5 * k * k, w = Math.sin(Math.PI * Math.min(1, k * 0.86 + 0.12)) * 0.5
        return [0.95 + Math.cos(a) * r - Math.sin(a) * w * s, 5.5 + y - Math.abs(s) * 0.22, Math.sin(a) * r + Math.cos(a) * w * s]
      }
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) { const A = at(i / n, 0), B = at((i + 1) / n, 0), C = at(i / n, s), D = at((i + 1) / n, s); v.push(...A, ...B, ...C, ...B, ...D, ...C) }
      const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); g.computeVertexNormals(); return g
    }
    const crown = mergeGeometries([...Array.from({ length: 8 }, (_, i) => leaf((i / 8) * Math.PI * 2, 2.9, 1.1)), ...Array.from({ length: 4 }, (_, i) => leaf((i / 4) * Math.PI * 2 + 0.4, 2, 2))])!
    const inst = (g: THREE.BufferGeometry, m: THREE.Material, list: { x: number; y: number; z: number; s: number }[], tint?: number[], shadow = true) => {
      const mesh = new THREE.InstancedMesh(g, m, list.length)
      list.forEach((p, i) => { o.position.set(p.x, p.y, p.z); o.rotation.set(0, (p.x * 7.3 + p.z * 3.1) % 6.28, 0); o.scale.setScalar(p.s); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); if (tint) mesh.setColorAt(i, new THREE.Color(tint[i % tint.length])) })
      mesh.castShadow = shadow; mesh.computeBoundingSphere(); this.far.add(mesh)
    }
    const at = palms.map((p) => ({ x: p.x, y: p.y, z: p.z, s: p.scale }))
    inst(trunk, this.std(0x3a2a4a, 0.3), at)
    inst(crown, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x0f4a44, emissiveIntensity: 0.7, roughness: 0.8, side: THREE.DoubleSide, flatShading: true }), at, [0x16a07a, 0x0f8a8f, 0x2fae5a, 0x7a3aa0])
    // Fougères : la même feuille, au ras du sol
    const fern = mergeGeometries(Array.from({ length: 6 }, (_, i) => leaf((i / 6) * Math.PI * 2, 1.5, 2.1).translate(-0.95, -5.5, 0)))!, ferns: { x: number; y: number; z: number; s: number }[] = []
    for (let n = 0; n < 3000 && ferns.length < 420; n++) {
      const x = ISLAND.x + (rnd() - 0.5) * 112, z = ISLAND.z + (rnd() - 0.5) * 112, y = terrainHeight(x, z)
      if (y < 0.9 || y > 11 || pathAt(x, z).dist < 3 || (Math.abs(x - SLEEPER.x) < 3.4 && z > SLEEPER.z0 - 9 && z < SLEEPER.z2 + 12) || Math.hypot(x - HATCH.x, z - HATCH.z) < 3) continue
      ferns.push({ x, y, z, s: 0.35 + rnd() * 0.45 })
    }
    inst(fern, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x0d3f4a, emissiveIntensity: 0.6, roughness: 0.9, side: THREE.DoubleSide, flatShading: true }), ferns, [0x1fa37a, 0x1680a0, 0xa03a90, 0x35b060], false)
  }

  /** Jurassic Park : la grande porte de bois, entrouverte, et ses torches. */
  private gate(fixed: THREE.Group) {
    const { x, z } = ISLAND_GATE, y = terrainHeight(x, z), wood = this.std(0x4a3040, 0.3), pale = this.std(0x7a5560, 0.3)
    for (const s of [-1, 1]) {
      this.add(new THREE.CylinderGeometry(0.75, 1.15, 9.5, 7), wood, [x + s * 4.6, y + 4.6, z], fixed)
      for (const h of [2, 4.4, 6.8]) this.add(new THREE.TorusGeometry(0.98 - h * 0.03, 0.1, 6, 14).rotateX(Math.PI / 2), pale, [x + s * 4.6, y + h, z], fixed)
      this.add(new THREE.CylinderGeometry(0.42, 0.22, 0.6, 7), pale, [x + s * 4.6, y + 9.7, z], fixed)
      const door = new THREE.Group(); door.position.set(x + s * 3.8, y, z); door.rotation.y = s * 1.25; fixed.add(door)
      for (let i = 0; i < 5; i++) this.add(new THREE.CylinderGeometry(0.29, 0.31, 6 - i * 0.12, 6), wood, [-s * (0.3 + i * 0.6), 3, 0], door)
      for (const h of [1.3, 4.6]) this.add(new THREE.BoxGeometry(3.1, 0.35, 0.5), pale, [-s * 1.5, h, 0], door)
      const fire = new THREE.Mesh(new THREE.ConeGeometry(0.42, 1.5, 7).translate(0, 0.75, 0), glowMat(0xff8a1a, 2.6)), core = new THREE.Mesh(new THREE.ConeGeometry(0.22, 0.9, 7).translate(0, 0.45, 0), glowMat(0xffe27a, 3))
      fire.position.set(x + s * 4.6, y + 9.95, z); fire.add(core); this.far.add(fire)
      this.ticks.push((t) => { fire.scale.set(1 + Math.sin(t * 11 + s) * 0.12, 1 + Math.sin(t * 8.3 + s * 2) * 0.2, 1 + Math.cos(t * 9 + s) * 0.12); fire.rotation.y = t * 2 })
    }
    this.add(new THREE.BoxGeometry(12.4, 1, 1.1), wood, [x, y + 8, z], fixed)
    this.add(new THREE.BoxGeometry(10, 0.4, 0.8), pale, [x, y + 6.9, z], fixed)
    // Un crâne sur le linteau, plutôt qu'un nom
    const bone = this.std(0xe8dcc8, 0.45), hole = this.std(0x120a18, 0)
    this.blob([1, 0.75, 0.75], bone, [x, y + 9.1, z - 0.2], fixed); this.blob([0.62, 0.42, 0.9], bone, [x, y + 8.75, z - 1], fixed)
    for (const s of [-1, 1]) { this.blob([0.24, 0.26, 0.2], hole, [x + s * 0.42, y + 9.25, z - 0.82], fixed); this.add(new THREE.ConeGeometry(0.14, 0.9, 6), bone, [x + s * 0.75, y + 9.9, z - 0.1], fixed).rotation.z = -s * 0.5 }
  }

  /** Lost : une trappe dans la jungle, et la lumière qui s'en échappe. */
  private hatch(fixed: THREE.Group) {
    const { x, z } = HATCH, y = terrainHeight(x, z), steel = this.std(0x3d4660, 0.2, { metalness: 0.6, roughness: 0.4 })
    this.add(new THREE.CylinderGeometry(1.7, 1.9, 0.18, 8), steel, [x, y + 0.06, z], fixed)
    this.add(new THREE.CylinderGeometry(1.15, 1.15, 0.05, 24), glowMat(0xdff6ff, 2.2), [x, y + 0.17, z], fixed)
    for (let i = 0; i < 4; i++) this.add(new THREE.BoxGeometry(2.4, 0.07, 0.12), steel, [x, y + 0.22, z], fixed).rotation.y = (i * Math.PI) / 4
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(2.4, 1.1, 34, 20, 1, true).translate(0, 17, 0), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } },
      vertexShader: 'varying float h; void main(){ h = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'varying float h; uniform float t; void main(){ gl_FragColor = vec4(vec3(.55, .85, 1.) * (.34 + .05 * sin(t * 2.3)) * pow(1. - h, 1.6), 1.); }',
    }))
    beam.position.set(x, y + 0.2, z); this.far.add(beam)
    this.ticks.push((t) => { (beam.material as THREE.ShaderMaterial).uniforms.t.value = t })
  }

  /** Le long-cou endormi : on monte par la queue, on saute depuis les épaules. */
  private sleeper(fixed: THREE.Group) {
    const { x, z0, z1, z2, top } = SLEEPER, y = FLOOR, skin = this.std(0x2f7f8f, 0.3), belly = this.std(0x57b0a8, 0.3), T = y + top
    const foot = Math.min(...[-1, 0, 1].map((s) => terrainHeight(x + s * SLEEPER.half, z0))) - 0.02, ride = (z: number) => foot + ((T - foot) * (z - z0)) / (z1 - z0)
    // Le dessus de la queue suit la rampe exactement
    const tail = new THREE.BufferGeometry(), v: number[] = [], sec: P3[][] = []
    for (let i = 0; i <= 14; i++) {
      const k = i / 14, z = z0 - 3 + (z1 - z0 + 3) * k, h = Math.max(ride(z), terrainHeight(x, z) + 0.05), low = terrainHeight(x, z) - 0.3, w = 0.35 + 1.95 * smoothstep(0, 0.45, k), out = w + 0.15 + k * 0.7
      sec.push([[x - out, low, z], [x - w, h - 0.02, z], [x, h + 0.02, z], [x + w, h - 0.02, z], [x + out, low, z]])
    }
    for (let i = 0; i < 14; i++) for (let j = 0; j < 4; j++) { const [a, b, c, d] = [sec[i][j], sec[i][j + 1], sec[i + 1][j], sec[i + 1][j + 1]]; v.push(...a, ...c, ...b, ...b, ...c, ...d) }
    tail.setAttribute('position', new THREE.Float32BufferAttribute(v, 3)); tail.computeVertexNormals(); tail.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((v.length / 3) * 2), 2))
    this.add(tail, skin, [0, 0, 0], fixed)
    this.add(new THREE.CapsuleGeometry(1.75, z2 - z1 - 1.6, 6, 14).rotateX(Math.PI / 2).scale(1.65, 1, 1.12), skin, [x, T - 1.78, (z1 + z2) / 2], fixed)
    this.blob([3.1, 1.2, 4], belly, [x, y + 0.7, (z1 + z2) / 2], fixed)
    for (const s of [-1, 1]) for (const z of [z1 + 0.6, z2 - 0.8]) { this.blob([0.95, 1.5, 1.2], skin, [x + s * 2.8, y + 1, z], fixed); this.blob([0.62, 0.35, 1.1], belly, [x + s * 3.3, y + 0.25, z + 0.9], fixed) }
    // Le cou part sur le côté et repose au sol : devant, la piste d'envol est libre
    this.limb([[x + 0.6, y + 1.7, z2 - 0.4], [x + 2.6, y + 1.7, z2 + 1.8], [x + 5.2, y + 0.9, z2 + 2.4], [x + 7.4, y + 0.6, z2 + 0.4], [x + 7.8, y + 0.6, z2 - 2.4]], 1.15, 0.5, skin, fixed, 26)
    this.blob([0.65, 0.55, 1], skin, [x + 7.8, y + 0.55, z2 - 3.2], fixed); this.blob([0.52, 0.36, 0.6], belly, [x + 7.8, y + 0.42, z2 - 4], fixed)
    // Deux torches sur la plage encadrent l'élan : on les voit du bateau
    for (const s of [-1, 1]) {
      const px = x + s * 4.2, pz = z0 - 8, h = terrainHeight(px, pz)
      this.add(new THREE.CylinderGeometry(0.09, 0.14, 3, 6), this.std(0x4a3040, 0.3), [px, h + 1.4, pz], fixed); this.add(new THREE.OctahedronGeometry(0.4).scale(1, 1.7, 1), glowMat(0xff9a2a, 2.4), [px, h + 3.3, pz], fixed)
    }
    // Des plaques lumineuses montrent le chemin, de la plage à son dos
    const lines: Line[] = []
    for (let i = -3; i < 6; i++) { const z = z0 + 2 + i * 2.2, on = i >= 0, h = on ? ride(z) + 0.05 : terrainHeight(x, z) + 0.08, u = on ? (T - foot) / (z1 - z0) : 0.1; for (const s of [-1, 1]) lines.push({ a: [x + s * 0.75, h, z], b: [x, h + u * 0.7, z + 0.7], color: glow(NEON.acid, 1.8), w: 0.12 }) }
    this.far.add(tubes(lines))
    // Il dort : des bulles de sommeil montent de sa tête
    const zz = Array.from({ length: 3 }, () => { const m = new THREE.Mesh(new THREE.TorusGeometry(0.2, 0.04, 6, 16), glowMat(NEON.cyan, 1.6)); this.far.add(m); return m })
    this.ticks.push((t) => zz.forEach((m, i) => { const k = (t * 0.28 + i / 3) % 1; m.position.set(x + 7.8 + Math.sin(k * 6) * 0.4, y + 1.3 + k * 3.2, z2 - 4); m.scale.setScalar(0.4 + k * 1.4 * (1 - k * 0.5)); m.rotation.y = t }))
  }

  /** Le volcan : sa lave se voit du port, et renvoie en l'air ceux qui tombent dedans. */
  private volcano(fixed: THREE.Group) {
    const lava = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 }, heat: { value: 0 } },
      vertexShader: 'varying vec2 p; void main(){ p = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `varying vec2 p; uniform float t, heat;
        void main(){ vec2 q = p + vec2(sin(p.y * 1.3 + t * .6), cos(p.x * 1.1 - t * .5)) * .6; float n = abs(sin(q.x * 1.7 + t * .3) * sin(q.y * 1.9 - t * .2));
          vec3 c = mix(vec3(2.6, 1.1, .12), vec3(.75, .05, .03), smoothstep(.05, .45, n)); gl_FragColor = vec4(c * (1. + heat), 1.);
          #include <colorspace_fragment>
        }`,
    })
    const y = terrainHeight(PEAK.x, PEAK.z) + 0.35, pool = new THREE.Mesh(new THREE.CircleGeometry(PEAK.lava + 0.9, 32).rotateX(-Math.PI / 2), lava)
    pool.position.set(PEAK.x, y, PEAK.z); this.far.add(pool)
    // Des coulées descendent les flancs, entre deux tours de piste
    const lines: Line[] = []
    for (const a0 of [0.5, 2.3, 3.6, 5.2]) {
      let last: P3 | null = null
      for (let r = PEAK.rim; r < PEAK.r - 4; r += 0.8) {
        const a = a0 + Math.sin(r * 0.55 + a0) * 0.09, x = PEAK.x + Math.cos(a) * r, z = PEAK.z + Math.sin(a) * r, p: P3 | null = pathAt(x, z).dist < 2.7 ? null : [x, terrainHeight(x, z) + 0.06, z]
        if (p && last) lines.push({ a: last, b: p, color: glow(0xff5a14, 2), w: 0.34 * (1 - (r - PEAK.rim) / 30) })
        last = p
      }
    }
    this.far.add(tubes(lines))
    // La piste est balisée de petites torches
    const pole = this.std(0x4a3040, 0.3), flame = glowMat(0xff9a2a, 2.2)
    for (let i = 24, side = 1; i < path.length - 4; i += 13, side = -side) {
      const [x, z] = path[i], [nx, nz] = path[i + 1], l = Math.hypot(nx - x, nz - z), px = x - ((nz - z) / l) * 3.1 * side, pz = z + ((nx - x) / l) * 3.1 * side, h = terrainHeight(px, pz)
      this.add(new THREE.CylinderGeometry(0.05, 0.08, 1.5, 5), pole, [px, h + 0.7, pz], fixed); this.add(new THREE.OctahedronGeometry(0.17).scale(1, 1.6, 1), flame, [px, h + 1.6, pz], fixed)
    }
    const N = 46, sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.16), glowMat(0xff7a1a, 2.6), N), o = new THREE.Object3D(); sparks.frustumCulled = false; this.far.add(sparks)
    const smoke = Array.from({ length: 7 }, () => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0x5a2a5c, transparent: true, depthWrite: false })); this.far.add(m); return m })
    let heat = 0
    this.ticks.push((t, dt, b) => {
      if (!b.boat && b.grounded && Math.hypot(b.x - PEAK.x, b.z - PEAK.z) < PEAK.lava && b.launch(11)) { heat = 1; this.onEvent('erupt') }
      heat = Math.max(0, heat - dt * 0.4)
      lava.uniforms.t.value = t; lava.uniforms.heat.value = heat * 1.5
      for (let i = 0; i < N; i++) {
        const k = (t * (0.32 + (i % 5) * 0.04) + i * 0.618) % 1, a = i * 2.4, r = 0.6 + k * (3 + heat * 5), up = (5 + (i % 4) * 1.6) * (1 + heat * 1.6)
        o.position.set(PEAK.x + Math.cos(a) * r, y + 4 * up * k * (1 - k) + k * 1.5, PEAK.z + Math.sin(a) * r); o.rotation.set(t * 3 + i, t * 2, 0); o.scale.setScalar((1 - k * 0.7) * (1 + heat)); o.updateMatrix(); sparks.setMatrixAt(i, o.matrix)
      }
      sparks.instanceMatrix.needsUpdate = true
      smoke.forEach((m, i) => { const k = (t * 0.06 + i / 7) % 1; m.position.set(PEAK.x + k * 12 + Math.sin(i * 3) * 1.5, y + 4 + k * 30, PEAK.z + Math.cos(i * 5) * 1.5); m.scale.setScalar(2 + k * 7); (m.material as THREE.MeshBasicMaterial).opacity = 0.2 * Math.sin(k * Math.PI) })
    })
  }

  /** Le tyrannosaure garde sa tanière : il court moins vite qu'un sprint, et s'arrête au bord de l'eau. */
  private rex() {
    const skin = this.std(0x7a2f5c, 0.35), belly = this.std(0xc77a86, 0.35), tooth = this.std(0xfff2d8, 0.7), claw = this.std(0x1a1020, 0), eye = glowMat(NEON.acid, 3), glowing = glowMat(NEON.pink, 2)
    const root = new THREE.Group(); root.scale.setScalar(1.25); this.far.add(root)
    const body = new THREE.Group(); body.position.y = 3; root.add(body)
    this.blob([1, 1.15, 1.75], skin, [0, 0, 0], body); this.blob([0.8, 0.85, 1.5], belly, [0, -0.38, 0.35], body)
    const neck = new THREE.Group(); neck.position.set(0, 0.55, 1.3); body.add(neck)
    this.limb([[0, -0.2, -0.3], [0, 0.55, 0.45], [0, 1.25, 0.85]], 0.85, 0.6, skin, neck, 10)
    const head = new THREE.Group(); head.position.set(0, 1.45, 0.95); neck.add(head)
    this.blob([0.68, 0.62, 0.8], skin, [0, 0.12, 0.05], head); this.blob([0.52, 0.4, 0.98], skin, [0, 0.05, 1], head)
    const jaw = new THREE.Group(); jaw.position.set(0, -0.2, 0.05); head.add(jaw); this.blob([0.45, 0.2, 1], belly, [0, -0.12, 0.85], jaw)
    for (const s of [-1, 1]) {
      this.blob([0.16, 0.13, 0.3], skin, [s * 0.45, 0.62, 0.42], head); this.blob([0.13, 0.13, 0.13], eye, [s * 0.52, 0.42, 0.55], head, 1)
      for (let i = 0; i < 6; i++) { this.add(new THREE.ConeGeometry(0.06, 0.26, 5).rotateX(Math.PI), tooth, [s * (0.42 - i * 0.045), -0.22, 0.75 + i * 0.2], head); this.add(new THREE.ConeGeometry(0.05, 0.2, 5), tooth, [s * (0.36 - i * 0.04), 0.1, 0.7 + i * 0.2], jaw) }
      const arm = this.limb([[s * 0.7, -0.1, 1.2], [s * 0.95, -0.55, 1.45], [s * 0.8, -0.6, 1.85]], 0.2, 0.09, skin, body, 8); arm.castShadow = false
    }
    const tail: THREE.Group[] = []
    for (let i = 0; i < 6; i++) { const g = new THREE.Group(); g.position.z = i ? -0.85 : -1.2; (tail[i - 1] ?? body).add(g); tail.push(g); const r = 0.85 * (1 - i / 6.4); this.blob([r * 0.8, r, 0.75], skin, [0, 0, -0.35], g, 1) }
    for (let i = 0; i < 6; i++) this.add(new THREE.ConeGeometry(0.13, 0.5, 4), glowing, [0, 1.15 - Math.abs(i - 2) * 0.05, 1 - i * 0.5], body)
    const legs = [-1, 1].map((s) => {
      const hip = new THREE.Group(); hip.position.set(s * 0.78, 2.9, -0.15); root.add(hip); this.blob([0.52, 1, 0.75], skin, [0, -0.55, 0.05], hip)
      const knee = new THREE.Group(); knee.position.set(0, -1.35, 0.35); hip.add(knee); this.limb([[0, 0.1, 0], [0, -0.7, -0.4], [0, -1.35, -0.2]], 0.36, 0.2, skin, knee, 8)
      this.blob([0.34, 0.16, 0.55], skin, [0, -1.42, 0.12], knee, 1); for (const e of [-1, 0, 1]) this.add(new THREE.ConeGeometry(0.08, 0.3, 5).rotateX(Math.PI / 2), claw, [e * 0.2, -1.46, 0.7], knee)
      return { hip, knee, s }
    })
    // Des os autour de la tanière
    const bones = new THREE.Group(), bone = this.std(0xe8dcc8, 0.4), rnd = seeded(5); this.far.add(bones)
    for (let i = 0; i < 9; i++) {
      const a = rnd() * 6.28, r = 4 + rnd() * 6, x = DEN.x + Math.cos(a) * r, z = DEN.z + Math.sin(a) * r, g = new THREE.Group(); g.position.set(x, terrainHeight(x, z) + 0.1, z); g.rotation.y = rnd() * 6; bones.add(g)
      this.add(new THREE.CylinderGeometry(0.07, 0.07, 1, 6).rotateZ(Math.PI / 2), bone, [0, 0, 0], g); for (const s of [-1, 1]) for (const e of [-1, 1]) this.blob([0.11, 0.11, 0.11], bone, [s * 0.52, 0, e * 0.08], g, 1)
    }
    mergeStatic(bones)
    let x = DEN.x, z = DEN.z, yaw = 0.6, speed = 0, step = 0, hunting = false, full = 0, rage = 0, bite = 0
    this.ticks.push((t, dt, b) => {
      const d = Math.hypot(b.x - x, b.z - z), home = Math.hypot(x - DEN.x, z - DEN.z)
      full = Math.max(0, full - dt); bite = Math.max(0, bite - dt * 1.6)
      const prey = full <= 0 && !b.boat && b.crashed <= 0 && terrainHeight(b.x, b.z) > -0.2 && Math.abs(b.z - ISLAND.z) < 70 && b.y < terrainHeight(b.x, b.z) + 5
      const was = hunting
      hunting = prey && (hunting ? d < 34 && home < 42 : d < 20 && home < 30)
      if (hunting && !was) this.onEvent('roar')
      const goal = hunting ? b : { x: DEN.x + Math.sin(t * 0.13) * 6, z: DEN.z + Math.cos(t * 0.17) * 6 }, far = Math.hypot(goal.x - x, goal.z - z)
      // Il rugit un instant avant de se lancer : on a le temps de le voir venir
      rage = hunting ? rage + dt : 0
      speed = damp(speed, hunting ? (rage < 0.9 ? 0 : 9.4) : far > 3 ? 2.6 : 0, 2.5, dt)
      if (far > 0.5) yaw += clamp(wrapAngle(Math.atan2(goal.x - x, goal.z - z) - yaw), -1, 1) * (1 - Math.exp(-3 * dt))
      let nx = x + Math.sin(yaw) * speed * dt, nz = z + Math.cos(yaw) * speed * dt
      for (const p of posts) if (p.kind === 'palm') { const px = nx - p.x, pz = nz - p.z, l = Math.hypot(px, pz); if (l < 1.5 && l > 0) { nx += (px / l) * (1.5 - l); nz += (pz / l) * (1.5 - l) } }
      if (terrainHeight(nx, nz) > 0.1) { x = nx; z = nz } else speed = 0
      if (hunting && rage > 0.9 && d < 3.1 && b.y < terrainHeight(x, z) + 3.5 && b.knock()) { full = 7; bite = 1; this.onEvent('chomp') }
      step += speed * dt * 1.15
      root.position.set(x, terrainHeight(x, z) - 0.05, z); root.rotation.y = yaw
      const run = clamp(speed / 9, 0, 1), roar = rage > 0 && rage < 0.9 ? Math.sin((rage / 0.9) * Math.PI) : 0
      for (const { hip, knee, s } of legs) { const a = step + (s > 0 ? Math.PI : 0); hip.rotation.x = Math.sin(a) * (0.25 + run * 0.45) * Math.min(1, speed); knee.rotation.x = Math.max(0, Math.cos(a)) * (0.3 + run * 0.6) * Math.min(1, speed) }
      body.position.y = 3 + Math.abs(Math.sin(step)) * 0.18 * run + Math.sin(t * 1.5) * 0.04; body.rotation.x = 0.08 * run - roar * 0.2
      neck.rotation.set(0.12 * run - roar * 0.25 + bite * 0.6, Math.sin(t * 0.6) * 0.25 * (1 - run), 0)
      jaw.rotation.x = 0.08 + roar * 0.65 + (hunting ? 0.28 + Math.sin(t * 9) * 0.1 : 0) - bite * 0.2
      tail.forEach((g, i) => { g.rotation.y = Math.sin(t * (1.4 + run * 4) - i * 0.7) * (0.12 + run * 0.06); g.rotation.x = i ? 0.02 : -0.1 })
    })
  }

  private flyers() {
    const skin = this.std(0x8a3a6a, 0.5, { side: THREE.DoubleSide })
    for (let i = 0; i < 4; i++) {
      const g = new THREE.Group(); g.scale.setScalar(1.3 + i * 0.12); this.far.add(g)
      this.blob([0.24, 0.24, 0.75], skin, [0, 0, 0], g, 1); this.add(new THREE.ConeGeometry(0.16, 1.1, 5).rotateX(Math.PI / 2), skin, [0, 0.12, 1.2], g); this.add(new THREE.ConeGeometry(0.1, 0.8, 4).rotateX(-Math.PI / 2 - 0.4), skin, [0, 0.32, 0.45], g)
      const wings = [-1, 1].map((s) => { const w = new THREE.Group(), f = new THREE.BufferGeometry(); f.setAttribute('position', new THREE.Float32BufferAttribute([0, 0, 0.5, s * 1.5, 0.1, 0.6, 0, 0, -0.6, s * 1.5, 0.1, 0.6, s * 3, 0, -0.3, 0, 0, -0.6], 3)); f.computeVertexNormals(); w.add(new THREE.Mesh(f, skin)); g.add(w); return { w, s } })
      const r = 17 + i * 6, h = 25 + i * 4, v = 0.32 - i * 0.03
      this.ticks.push((t) => {
        const a = t * v + i * 1.7, flap = Math.sin(t * 5 + i) * (Math.sin(t * 0.7 + i * 2) > -0.2 ? 0.45 : 0.08)
        g.position.set(PEAK.x + Math.cos(a) * r, h + Math.sin(t * 0.6 + i) * 2, PEAK.z - 6 + Math.sin(a) * r); g.rotation.set(0, -a, -0.25)
        for (const { w, s } of wings) w.rotation.z = s * flap
      })
    }
  }

  /** Cinq œufs à trouver. Au dernier, un petit sort de sa coquille et ne quitte plus le vélo. */
  private eggs() {
    const got = new Set(load<number[]>('eggs', []).filter((i) => EGGS[i])), shell = this.std(0xf3e6cf, 0.55, { flatShading: false }), spot = [NEON.cyan, NEON.pink, NEON.acid, NEON.violet, NEON.orange]
    const nests = EGGS.map(([x, z, up], i) => {
      const y = (up > 2 ? FLOOR : terrainHeight(x, z)) + up, g = new THREE.Group(); g.position.set(x, y, z); this.far.add(g)
      const p = new THREE.SphereGeometry(0.52, 20, 16), a = p.attributes.position
      for (let k = 0; k < a.count; k++) { const h = a.getY(k); a.setXYZ(k, a.getX(k) * (1 - h * 0.28), h * 1.32, a.getZ(k) * (1 - h * 0.28)) }
      p.computeVertexNormals(); this.add(p, shell, [0, 0.3, 0], g)
      for (let k = 0; k < 9; k++) { const u = k * 2.4, h = -0.3 + k * 0.085, r = 0.52 * Math.sqrt(Math.max(0, 1 - (h / 0.52) ** 2)) * (1 - h * 0.28); this.blob([0.1, 0.12, 0.1], glowMat(spot[i], 1.5), [Math.cos(u) * r * 0.93, 0.3 + h * 1.32, Math.sin(u) * r * 0.93], g, 1) }
      if (up < 2) { const nest = new THREE.Mesh(new THREE.TorusGeometry(0.75, 0.26, 6, 14).rotateX(Math.PI / 2), this.std(0x4a3040, 0.3)); nest.position.set(x, y - 0.35, z); this.far.add(nest) }
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.04, 6, 32).rotateX(Math.PI / 2), glowMat(spot[i], 2)); g.add(ring)
      return { g, ring, x, y, z }
    })

    const baby = new THREE.Group(), skin = this.std(0x3fd0a0, 0.4), pale = this.std(0xd8ffe0, 0.4), black = this.std(0x0a0a14, 0), hat = this.std(0xf3e6cf, 0.55, { side: THREE.DoubleSide }); this.group.add(baby)
    this.blob([0.24, 0.26, 0.34], skin, [0, 0.42, 0], baby); this.blob([0.19, 0.2, 0.26], pale, [0, 0.37, 0.07], baby); this.limb([[0, 0.42, -0.2], [0, 0.42, -0.5], [0, 0.55, -0.8]], 0.17, 0.03, skin, baby, 8)
    const head = new THREE.Group(); head.position.set(0, 0.78, 0.24); baby.add(head); this.blob([0.26, 0.24, 0.27], skin, [0, 0, 0], head); this.blob([0.19, 0.13, 0.2], pale, [0, -0.06, 0.2], head)
    for (const s of [-1, 1]) { this.blob([0.075, 0.09, 0.05], black, [s * 0.14, 0.06, 0.22], head, 1); this.blob([0.025, 0.03, 0.02], glowMat(0xffffff, 1.5), [s * 0.12, 0.1, 0.265], head, 1) }
    // Il a gardé un bout de coquille sur la tête
    this.add(new THREE.SphereGeometry(0.24, 9, 5, 0, Math.PI * 2, 0, 1.25), hat, [0, 0.1, -0.02], head)
    const feet = [-1, 1].map((s) => { const f = new THREE.Group(); f.position.set(s * 0.13, 0.3, 0); baby.add(f); this.blob([0.08, 0.17, 0.09], skin, [0, -0.1, 0], f, 1); this.blob([0.08, 0.05, 0.13], skin, [0, -0.25, 0.05], f, 1); return { f, s } })
    let x = 0, y = 0, z = 0, vy = 0, yaw = 0, run = 0, here = false, born = 1

    this.ticks.push((t, dt, b) => {
      nests.forEach((n, i) => {
        n.g.visible = !got.has(i)
        if (!n.g.visible) return
        n.ring.position.y = 0.3 + Math.sin(t * 2 + i) * 0.45; n.g.rotation.y = t * 0.7
        if (b.boat || b.crashed > 0 || Math.hypot(b.x - n.x, b.y + 0.6 - n.y, b.z - n.z) > 1.9) return
        got.add(i); save('eggs', [...got])
        if (got.size === EGGS.length) { x = n.x; z = n.z; y = groundHeight(x, z, b.y + 1); vy = 5; here = true; born = 0; this.onEvent('hatch') } else this.onEgg(got.size, EGGS.length)
      })
      // Dans le labyrinthe et sous les roues d'un looping, il attend dehors
      baby.visible = got.size === EGGS.length && !b.rail && b.loop < 0
      if (!baby.visible) { here = false; return }
      born = Math.min(1, born + dt * 1.2); baby.scale.setScalar(1.25 * Math.max(0.05, born))
      const sx = Math.sin(b.yaw), sz = Math.cos(b.yaw)
      if (b.boat) { // passager : assis sur le trampoline, à l'avant du mât
        x = b.x + sx * 1.5; z = b.z + sz * 1.5; y = b.y + 0.75; yaw = b.yaw; here = true; run = 0; vy = 0
      } else {
        const gx = b.x - sx * 2.6 + sz * 1.1, gz = b.z - sz * 2.6 - sx * 1.1, d = Math.hypot(gx - x, gz - z)
        if (!here || d > 24) { x = gx; z = gz; y = groundHeight(x, z, b.y + 1.2); here = true; vy = 0 }
        const k = d > 0.35 ? 1 - Math.exp(-4.5 * dt) : 0, mx = (gx - x) * k, mz = (gz - z) * k
        x += mx; z += mz; run = damp(run, dt > 0 ? Math.hypot(mx, mz) / dt : 0, 8, dt)
        const g = groundHeight(x, z, Math.max(y, b.grounded ? b.y : y) + 1.2)
        vy -= 16 * dt; y += vy * dt
        if (y <= g) { y = g; vy = run > 1 ? 1.7 : Math.sin(t * 0.9) > 0.985 ? 3 : 0 }
        yaw += wrapAngle((run > 0.6 ? Math.atan2(mx, mz) : Math.atan2(b.x - x, b.z - z)) - yaw) * (1 - Math.exp(-9 * dt))
      }
      baby.position.set(x, y, z); baby.rotation.y = yaw
      head.rotation.set(Math.sin(t * 1.7) * 0.08, Math.sin(t * 0.9) * 0.35 * (run > 1 ? 0.2 : 1), Math.sin(t * 1.3) * 0.12)
      for (const { f, s } of feet) f.rotation.x = Math.sin(t * 17 + (s > 0 ? Math.PI : 0)) * Math.min(0.9, run * 0.25)
    })
  }
}
