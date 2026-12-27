import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BASIN, basinSide, CASINO, inTunnel, LAP, openDist, roadPoint, wrapS } from './circuit-ground'
import { seaMaterial } from './harbor'
import { lerp, seeded, smoothstep } from './math'
import { glow, NEON } from './neon'
import { landHeight } from './outskirts'
import { palmTree } from './palm'
import { canvasTexture } from './texture'

/**
 * Monaco autour de la piste : le port et ses yachts, le casino, l'hôtel posé sur le tunnel, la piscine,
 * les tribunes, les immeubles et les lampadaires. Rien ici ne touche à la conduite.
 */

/** La couleur de la lumière le long du tour : [mètre, couleur]. Le port, la montée, le casino, l'épingle, le tunnel. */
const MOOD: [number, THREE.Color][] = [[0, 0x2fb4ff], [150, 0x35c8ff], [380, 0x35c8ff], [450, 0xffb45a], [600, 0xffa050], [670, 0xff4fa0], [800, 0xff5a8c], [850, 0xff8428], [1270, 0xff8428], [1310, 0x2fe0e0], [1560, 0x2fb4ff], [1640, 0x9a6bff], [LAP, 0x2fb4ff]].map(([s, c]) => [s, new THREE.Color(c)])
export function toneAt(s: number) {
  const i = Math.max(0, MOOD.findIndex(([at]) => at > s) - 1), [a, x] = MOOD[i], [b, y] = MOOD[i + 1]
  return x.clone().lerp(y, smoothstep(a, b, s))
}
const rgb = (c: THREE.Color) => `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(3)).join(', ')})`
export const TONE = `vec3 tone(float s){ vec3 c = ${rgb(MOOD[0][1])}; ${MOOD.slice(1).map(([b, c], i) => `c = mix(c, ${rgb(c)}, smoothstep(${MOOD[i][0].toFixed(1)}, ${b.toFixed(1)}, s));`).join(' ')} return c; }
float inside(float s){ return step(137., s) * step(s, 402.) + step(846., s) * step(s, 1285.); }`

/** Le point à `d` mètres à gauche de la route, tourné comme elle. */
const beside = (s: number, d: number) => { const p = roadPoint(s); return { x: p.x + Math.cos(p.yaw) * d, z: p.z - Math.sin(p.yaw) * d, y: p.y, yaw: p.yaw } }
const paint = (g: THREE.BufferGeometry, c: THREE.Color) => {
  const n = g.attributes.position.count, v = new Float32Array(n * 3)
  for (let i = 0; i < n; i++) v.set([c.r, c.g, c.b], i * 3)
  g.setAttribute('color', new THREE.BufferAttribute(v, 3))
  if (g.attributes.uv) g.deleteAttribute('uv')
  return g.index ? g.toNonIndexed() : g
}

export function circuitDecor() {
  const group = new THREE.Group(), solid: THREE.BufferGeometry[] = [], light: THREE.BufferGeometry[] = [], at = new THREE.Matrix4()
  const ticks: ((t: number) => void)[] = []
  /** Tout ce qui est fixe finit dans deux maillages : l'un éclairé, l'autre lumineux. */
  const put = (list: THREE.BufferGeometry[], g: THREE.BufferGeometry, color: THREE.ColorRepresentation, m: THREE.Matrix4, power = 1) => { list.push(paint(g, glow(color, power)).applyMatrix4(m)) }
  const frame = (x: number, y: number, z: number, yaw: number) => new THREE.Matrix4().makeRotationY(yaw).setPosition(x, y, z)
  const box = (w: number, h: number, d: number, x = 0, y = 0, z = 0) => new THREE.BoxGeometry(w, h, d).translate(x, y + h / 2, z)

  // --- Le port
  const sea = seaMaterial(-999), water = new THREE.Mesh(new THREE.PlaneGeometry(74, 186).rotateX(-Math.PI / 2), sea)
  water.position.set(-159, BASIN.water, -1)
  group.add(water)
  ticks.push((t) => { sea.uniforms.t.value = t })
  {
    const rnd = seeded(44), taken: [number, number, number][] = []
    for (let s = 1316; s < 1548; s += 4) {
      const len = 11 + rnd() * 9, wide = len * 0.27, p = beside(s, BASIN.quay + 2.6 + len / 2), tip = beside(s, BASIN.quay + 5 + len), r = len * 0.36
      if (basinSide(tip.x, tip.z) < 2 || basinSide(p.x, p.z) < wide || taken.some(([x, z, q]) => Math.hypot(p.x - x, p.z - z) < r + q)) continue
      taken.push([p.x, p.z, r])
      // La proue vers le large, la passerelle au quai
      yacht(frame(p.x, BASIN.water, p.z, p.yaw + Math.PI / 2 + (rnd() - 0.5) * 0.08), len, wide, [0xc9d4ea, 0x20264a, 0xc9d4ea, 0x8f9cc0][taken.length % 4], [NEON.cyan, NEON.pink, 0xffc27a, NEON.violet][Math.floor(rnd() * 4)])
    }
  }
  function yacht(m: THREE.Matrix4, len: number, wide: number, hull: number, neon: number) {
    const h = len * 0.115, half = len / 2, w = wide / 2
    /** Coque : l'arrière carré, l'étrave en pointe. Pont supérieur : pareil, en retrait. */
    const loft = (z0: number, z1: number, w: number, y0: number, y1: number, nose: number, rake: number) => {
      const s = new THREE.Shape([[-w * 0.92, z0], [w * 0.92, z0], [w, lerp(z0, z1, 0.45)], [w * 0.62, lerp(z0, z1, nose)], [0, z1], [-w * 0.62, lerp(z0, z1, nose)], [-w, lerp(z0, z1, 0.45)]].map(([x, z]) => new THREE.Vector2(x, z)))
      const g = new THREE.ExtrudeGeometry(s, { depth: y1 - y0, bevelEnabled: false }).applyMatrix4(at.makeBasis(new THREE.Vector3(1, 0, 0), new THREE.Vector3(0, 0, 1), new THREE.Vector3(0, 1, 0))).translate(0, y0, 0)
      const p = g.attributes.position
      for (let i = 0; i < p.count; i++) if (p.getY(i) < y0 + 0.01) p.setXYZ(i, p.getX(i) * 0.82, y0, p.getZ(i) - rake * smoothstep(0, z1, p.getZ(i)))
      g.computeVertexNormals()
      return g
    }
    put(solid, loft(-half, half, w, -0.5, h, 0.8, len * 0.09), hull, m)
    put(solid, loft(-half * 0.72, half * 0.42, w * 0.8, h, h * 1.75, 0.82, -0.3), 0xd8e0f2, m)
    put(solid, loft(-half * 0.5, half * 0.16, w * 0.62, h * 1.75, h * 2.4, 0.8, -0.2), 0xd8e0f2, m)
    put(solid, box(w * 0.9, h * 0.1, len * 0.2, 0, h * 2.75, -len * 0.09), 0x9aa6c8, m)
    for (const s of [-1, 1]) put(solid, box(0.1, h * 0.4, 0.14, s * w * 0.4, h * 2.4, -len * 0.08), 0x9aa6c8, m)
    // Bandeaux vitrés, éclairés de l'intérieur
    put(light, loft(-half * 0.68, half * 0.4, w * 0.815, h * 1.18, h * 1.5, 0.82, 0), 0xffb266, m, 0.8)
    put(light, loft(-half * 0.46, half * 0.15, w * 0.635, h * 1.95, h * 2.2, 0.8, 0), 0xffc888, m, 0.9)
    // Un liseré au ras de l'eau
    put(light, loft(-half * 1.006, half * 0.8, w * 0.87, 0.05, 0.14, 0.8, len * 0.05), neon, m, 1.3)
    put(light, new THREE.SphereGeometry(0.09, 6, 5).translate(0, h * 3.4, -len * 0.09), 0xffffff, m, 2.5)
    put(solid, new THREE.CylinderGeometry(0.03, 0.05, h * 0.7, 5).translate(0, h * 3.05, -len * 0.09), 0x9aa6c8, m)
  }

  // --- Le casino : la façade Belle Époque, ses deux clochers et la place avec sa fontaine
  {
    const { x, z, yaw } = CASINO, y = CASINO.y, m = frame(x, y, z, yaw), W = 36, H = 12, D = 15
    const front = casinoFront(), skin = new THREE.MeshBasicMaterial({ map: front }), side = new THREE.MeshBasicMaterial({ map: front.clone(), color: 0x9a8f8a })
    side.map!.repeat.set(0.42, 1); side.map!.needsUpdate = true
    const roof = new THREE.MeshStandardMaterial({ color: 0x24504e, roughness: 0.6 }), body = new THREE.Mesh(new THREE.BoxGeometry(W, H, D), [side, side, roof, roof, skin, skin])
    body.applyMatrix4(new THREE.Matrix4().multiplyMatrices(m, at.makeTranslation(0, H / 2 - 0.4, 0)))
    group.add(body)
    const copper = 0x2f8f80, stone = 0xb7a48c
    put(solid, box(W + 1.2, 0.6, D + 1.2, 0, H - 0.5), stone, m)
    put(solid, new THREE.CylinderGeometry(5.4, 7.6, 3.2, 4, 1).rotateY(Math.PI / 4).scale(1.9, 1, 0.8).translate(0, H + 1.7, -1), copper, m)
    for (const s of [-1, 1]) {
      const tx = s * 10.4
      put(light, box(4.6, H + 5.4, 4.6, tx, 0, D / 2 - 1.6), 0xa57c50, m, 0.5)
      put(solid, box(5.4, 0.5, 5.4, tx, H + 5.2, D / 2 - 1.6), 0xd6c4a6, m)
      put(solid, new THREE.SphereGeometry(2.45, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 1.25, 1).translate(tx, H + 5.7, D / 2 - 1.6), copper, m)
      put(solid, new THREE.CylinderGeometry(0.05, 0.4, 3, 8).translate(tx, H + 10.1, D / 2 - 1.6), 0xd6b25a, m)
      put(light, new THREE.SphereGeometry(0.22, 8, 6).translate(tx, H + 11.7, D / 2 - 1.6), 0xffd27a, m, 2.4)
      // Les ouvertures des clochers, éclairées
      for (const [ox, oz, r] of [[0, 2.33, 0], [2.33, 0, 1], [-2.33, 0, 1]]) put(light, new THREE.PlaneGeometry(1.7, 3).rotateY(r * Math.PI / 2 * Math.sign(ox || 1)).translate(tx + ox, H + 3, D / 2 - 1.6 + oz), 0xffb45a, m, 1.3)
    }
    // Le fronton et son horloge
    put(solid, new THREE.CylinderGeometry(4.2, 4.2, 1.6, 24, 1, false, 0, Math.PI).rotateX(-Math.PI / 2).rotateZ(-Math.PI / 2).rotateZ(Math.PI).translate(0, H + 0.1, D / 2 - 0.2), stone, m)
    put(light, new THREE.CircleGeometry(1.25, 24).translate(0, H + 1.9, D / 2 + 0.65), 0xfff0c8, m, 1.2)
    put(solid, box(0.12, 1, 0.05, 0, H + 1.9, D / 2 + 0.7), 0x1a1420, m)
    put(solid, box(0.7, 0.12, 0.05, 0.3, H + 1.85, D / 2 + 0.7), 0x1a1420, m)
    // Le perron et la marquise
    for (let i = 0; i < 4; i++) put(solid, box(16 - i * 1.2, 0.2, 5 - i, 0, i * 0.2 - 0.3, D / 2 + 2.4 - i * 0.5), 0x8d8296, m)
    put(solid, box(11, 0.25, 4, 0, 4.1, D / 2 + 1.9), 0x4a3524, m)
    put(light, box(11.1, 0.12, 4.1, 0, 4, D / 2 + 1.9), 0xffc878, m, 1.7)
    for (const e of [[W / 2 + 0.62, 0, 0.12, D + 1.2], [-W / 2 - 0.62, 0, 0.12, D + 1.2], [0, D / 2 + 0.62, W + 1.2, 0.12]]) put(light, box(e[2], 0.12, e[3], e[0], H + 0.12, e[1]), 0xffb84a, m, 1.6)
    // La fontaine, au milieu de la place
    const f = D / 2 + 13
    put(solid, new THREE.CylinderGeometry(12.5, 12.5, 0.5, 48).translate(0, -0.02, f), 0x3d3a58, m)
    for (const q of [6.6, 12.3]) put(light, new THREE.TorusGeometry(q, 0.05, 4, 64).rotateX(Math.PI / 2).translate(0, 0.25, f), 0xffb84a, m, 1.2)
    put(solid, new THREE.CylinderGeometry(4.4, 4.6, 0.8, 32).translate(0, 0.2, f), 0x6d6a86, m)
    put(light, new THREE.CylinderGeometry(4, 4, 0.05, 32).translate(0, 0.62, f), 0x1aa8c8, m, 0.7)
    put(light, new THREE.TorusGeometry(4.15, 0.06, 5, 40).rotateX(Math.PI / 2).translate(0, 0.66, f), 0xffc878, m, 1.6)
    for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI * 2, r = i === 8 ? 0 : 2.3, h = i === 8 ? 3.6 : 1.9; put(light, new THREE.ConeGeometry(0.16, h, 6).translate(Math.cos(a) * r, 0.6 + h / 2, f + Math.sin(a) * r), 0x8fe4ff, m, 0.8) }
  }

  // --- L'hôtel, posé sur la colline du tunnel comme le vrai
  const blocks: { x: number; z: number; y: number; yaw: number; w: number; d: number; h: number; tint: THREE.Color }[] = [], disks: [number, number, number][] = [[CASINO.x, CASINO.z, 25], [CASINO.x + Math.sin(CASINO.yaw) * 20, CASINO.z + Math.cos(CASINO.yaw) * 20, 16]]
  const claim = (x: number, z: number, r: number) => disks.every(([a, b, q]) => Math.hypot(a - x, b - z) > r + q) && !!disks.push([x, z, r])
  for (const [s, h] of [[872, 15], [890, 19], [908, 15]]) { const p = beside(s, 2), y = landHeight(p.x, p.z); blocks.push({ x: p.x, z: p.z, y: y - 6, yaw: p.yaw, w: 15, d: 19, h: h + 6, tint: glow(NEON.pink) }); disks.push([p.x, p.z, 13]) }

  // --- Les tribunes, garnies
  const seats: { x: number; y: number; z: number; yaw: number }[] = [], ROWS = 9
  for (const [s, side, len] of [[LAP - 44, -1, 54], [52, -1, 42], [1338, -1, 30], [LAP - 118, -1, 34], [566, 1, 40]] as const) {
    const p = beside(s, side * 8), y = Math.min(landHeight(p.x, p.z), p.y), m = frame(p.x, y, p.z, p.yaw + (side < 0 ? Math.PI : 0))
    const shape = new THREE.Shape(); shape.moveTo(0, -1.5); shape.lineTo(0, 0.9)
    for (let i = 0; i < ROWS; i++) { shape.lineTo((i + 1) * 0.85, 0.9 + i * 0.5); shape.lineTo((i + 1) * 0.85, 0.9 + (i + 1) * 0.5) }
    shape.lineTo(ROWS * 0.85, -1.5)
    put(solid, new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false }).translate(0, 0, -len / 2), 0x343a5e, m)
    put(light, box(0.1, 0.1, len, -0.06, 0.85), [NEON.cyan, NEON.pink, NEON.acid, NEON.violet, 0xffb45a][disks.length % 5], m, 1.7)
    // Le toit : une casquette fine sur des poteaux
    const top = ROWS * 0.5 + 4.2
    put(solid, new THREE.BoxGeometry(ROWS * 0.85 + 1.4, 0.18, len + 1).rotateZ(-0.13).translate(ROWS * 0.42, top, 0), 0x23284a, m)
    put(light, box(0.12, 0.12, len + 1, -0.5, top + 0.52), 0xdfe8ff, m, 1.5)
    for (let k = -1; k <= 1; k += 0.5) put(solid, box(0.2, top + 1, 0.2, ROWS * 0.85, -1, k * (len / 2 - 0.4)), 0x23284a, m)
    const rnd = seeded(s)
    for (let i = 0; i < ROWS; i++) for (let k = 0.4; k < len; k += 0.62) if (rnd() < 0.86) { const v = new THREE.Vector3((i + 0.55) * 0.85, 0.9 + i * 0.5 + 0.34, k - len / 2).applyMatrix4(m); seats.push({ x: v.x, y: v.y, z: v.z, yaw: rnd() * 0.6 + p.yaw }) }
    for (let k = -1; k <= 1; k++) { const c = new THREE.Vector3(4, 0, (k * len) / 3).applyMatrix4(m); disks.push([c.x, c.z, 8]) }
  }
  {
    const o = new THREE.Object3D(), rnd = seeded(8), crowd = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.19, 0.3, 2, 5), new THREE.MeshBasicMaterial(), seats.length)
    const cloth = [0x6a1a2c, 0x1a3a6a, 0x54586e, 0x6a5518, 0x174a48, 0x43215e].map((c) => new THREE.Color(c)), phone = glow(0xcfe4ff, 2.2)
    seats.forEach((p, i) => { o.position.set(p.x, p.y, p.z); o.rotation.y = p.yaw; o.scale.setScalar(0.9 + rnd() * 0.25); o.updateMatrix(); crowd.setMatrixAt(i, o.matrix); crowd.setColorAt(i, rnd() < 0.045 ? phone : cloth[Math.floor(rnd() * 6)].clone().multiplyScalar(0.55 + rnd() * 0.7)) })
    crowd.computeBoundingSphere(); group.add(crowd)
  }

  // --- La piscine, entre les deux lignes droites
  {
    const p = beside(1418, -13), y = landHeight(p.x, p.z) + 0.15, m = frame(p.x, y, p.z, p.yaw), pool = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float t; varying vec2 u; void main(){ vec2 q = u * 1.6 + vec2(sin(u.y * 1.3 + t), cos(u.x * 1.7 + t * .8)) * .6; float c = pow(1. - abs(sin(q.x) * cos(q.y)), 6.);
        float lane = step(.94, abs(fract(u.x / 1.5) * 2. - 1.)); gl_FragColor = vec4(vec3(.02, .42, .55) + vec3(.2, .8, .9) * c * .7 + lane * vec3(.3, .1, .05), 1.);
        #include <colorspace_fragment>
      }`,
    })
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 21).rotateX(-Math.PI / 2), pool)
    surface.applyMatrix4(new THREE.Matrix4().multiplyMatrices(m, at.makeTranslation(0, 0.18, 0))); group.add(surface)
    ticks.push((t) => { pool.uniforms.t.value = t })
    put(solid, box(10, 0.6, 24, 0, -0.5), 0x8890b4, m)
    for (const s of [-1, 1]) { put(solid, box(0.5, 0.16, 22, s * 3.95, 0.1), 0xc4cce6, m); put(solid, box(8.4, 0.16, 0.5, 0, 0.1, s * 10.75), 0xc4cce6, m); put(light, box(0.08, 0.08, 22, s * 4.25, 0.12), 0x4fe8ff, m, 1.8) }
    put(solid, box(1.6, 0.14, 3.4, 0, 2.6, -10.2), 0xd0d8f0, m); put(solid, box(0.4, 3, 0.4, 0, 0, -11.6), 0x5a6390, m)
    disks.push([p.x, p.z, 10])
  }

  // --- Les immeubles : des rues serrées, les façades vers la piste, un second rang plus haut
  {
    const rnd = seeded(97)
    for (let row = 0; row < 3; row++) for (const side of [1, -1]) for (let s = 0; s < LAP; s += 5) {
      const w = 11 + rnd() * 6, d = 9 + rnd() * 4, off = 8.6 + d / 2 + row * 14 + rnd() * (row ? 6 : 1.5), h = 11 + rnd() * 9 + row * (6 + rnd() * 9), pick = rnd()
      if (inTunnel(s, 8) || (s > 1280 && s < 1640) || (side < 0 && (s < 137 || s > 1280))) continue // le port et l'intérieur restent dégagés
      // Du côté de la mer, quelques immeubles bas seulement : la vue sur la ville reste ouverte
      const inner = s > 402 && s < 846 && side < 0
      if (inner && (row || s < 600 || pick > 0.4)) continue
      const p = beside(s, side * off)
      if (Math.abs(p.x) < 133) continue
      const corners = [[-w / 2, -d / 2], [w / 2, -d / 2], [w / 2, d / 2], [-w / 2, d / 2], [0, 0]].map(([a, b]) => ({ x: p.x + Math.sin(p.yaw) * a + Math.cos(p.yaw) * b, z: p.z + Math.cos(p.yaw) * a - Math.sin(p.yaw) * b }))
      if (corners.some((c) => openDist(c.x, c.z) < 8.2 || basinSide(c.x, c.z) > -3)) continue
      const g = corners.map((c) => landHeight(c.x, c.z)), low = Math.min(...g), high = Math.max(...g)
      if (high - low > 13 || high > p.y + 16 || !claim(p.x, p.z, Math.hypot(w, d) * 0.4)) continue
      blocks.push({ x: p.x, z: p.z, y: low - 1, yaw: p.yaw + Math.PI / 2, w, d, h: high - low + 1 + (inner ? h * 0.6 : h), tint: toneAt(s).multiplyScalar(pick < 0.5 ? 1 : 0).add(new THREE.Color([NEON.pink, NEON.cyan, NEON.violet, 0xffb45a][Math.floor(pick * 4)]).multiplyScalar(pick < 0.5 ? 0 : 1)) })
    }
    const o = new THREE.Object3D(), mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), facade(), blocks.length), roofs = blocks.filter((_, i) => i % 3 === 0)
    // `w` suit la façade : l'axe x de la boîte
    blocks.forEach((b, i) => { o.position.set(b.x, b.y, b.z); o.rotation.set(0, b.yaw + (i < 3 ? Math.PI / 2 : 0), 0); o.scale.set(b.w, b.h, b.d); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, b.tint) })
    mesh.computeBoundingSphere(); group.add(mesh)
    for (const b of roofs) { const m = frame(b.x, b.y + b.h, b.z, b.yaw); put(solid, box(3, 2.2, 2.6, b.w * 0.2, 0, 0), 0x2a2f52, m); put(solid, new THREE.CylinderGeometry(0.05, 0.08, 4, 5).translate(-b.w * 0.25, 2, 0), 0x2a2f52, m); put(light, new THREE.SphereGeometry(0.14, 6, 5).translate(-b.w * 0.25, 4.1, 0), 0xff1c30, m, 2.5) }
  }

  // --- Les lampadaires, tous les 30 m, et les palmiers
  for (let s = 15; s < LAP; s += 30) {
    if (inTunnel(s, 4)) continue
    const p = roadPoint(s), side = p.curve > 0.01 ? -1 : 1, q = beside(s, side * 5.5), m = frame(q.x, p.y, q.z, p.yaw + (side < 0 ? Math.PI : 0))
    put(solid, new THREE.CylinderGeometry(0.07, 0.12, 6.6, 7).translate(0, 3.3, 0), 0x2a3056, m)
    put(solid, box(2.4, 0.1, 0.14, -1.1, 6.5), 0x2a3056, m)
    put(light, box(1.5, 0.09, 0.32, -1.6, 6.4), toneAt(s), m, 2.6)
  }
  {
    const spots: { x: number; y: number; z: number; s: number }[] = [], rnd = seeded(12)
    const plant = (x: number, z: number, s: number) => { if (openDist(x, z) > 5.9) spots.push({ x, y: landHeight(x, z) - 0.1, z, s }) }
    // Tout autour de la place du casino, puis en ligne le long du port et du départ
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2, x = CASINO.x + Math.sin(CASINO.yaw) * 20.5, z = CASINO.z + Math.cos(CASINO.yaw) * 20.5; if (Math.cos(a - CASINO.yaw) > -0.75) plant(x + Math.sin(a) * 9.5, z + Math.cos(a) * 9.5, 1.05 + rnd() * 0.3) }
    for (let s = 1300; s < 1640; s += 13) { const p = beside(s, -6.7); plant(p.x, p.z, 0.95 + rnd() * 0.35) }
    for (let s = 1306; s < 1545; s += 26) { const p = beside(s, 8.6); plant(p.x, p.z, 0.9 + rnd() * 0.3) }
    for (let s = LAP - 130; s < LAP + 125; s += 17) { const p = beside(wrapS(s), 6.6); plant(p.x, p.z, 1 + rnd() * 0.35) }
    const { trunk, crown } = palmTree(), o = new THREE.Object3D(), tints = [0x16a07a, 0x0f8a8f, 0x2fae5a].map((c) => new THREE.Color(c))
    for (const [g, m] of [[trunk, new THREE.MeshStandardMaterial({ color: 0x4a3a58, roughness: 0.9 })], [crown, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x0f4a44, emissiveIntensity: 0.9, roughness: 0.8, side: THREE.DoubleSide, flatShading: true })]] as const) {
      const mesh = new THREE.InstancedMesh(g, m, spots.length)
      spots.forEach((p, i) => { o.position.set(p.x, p.y, p.z); o.rotation.set(0, (i * 2.4) % 6.28, 0); o.scale.setScalar(p.s); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); if (g === crown) mesh.setColorAt(i, tints[i % 3]) })
      mesh.computeBoundingSphere(); group.add(mesh)
    }
  }

  // Par quartier (est, ouest), pour que ce qui est hors champ reste ignoré
  const flat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, emissive: 0xffffff, emissiveIntensity: 0 }), bright = new THREE.MeshBasicMaterial({ vertexColors: true })
  for (const [list, m] of [[solid, flat], [light, bright]] as const) for (const east of [true, false]) {
    const some = list.filter((g) => { g.computeBoundingSphere(); return g.boundingSphere!.center.x > 0 === east })
    if (some.length) group.add(new THREE.Mesh(mergeGeometries(some)!, m))
  }
  return { group, tick: (t: number) => { for (const f of ticks) f(t % 1000) } }
}

/** Façades de la Riviera, la nuit : des étages à balcons, des fenêtres allumées au hasard, des boutiques au rez-de-chaussée. */
function facade() {
  return new THREE.ShaderMaterial({
    vertexShader: `varying vec3 p, n, tint; varying vec2 wide; varying float top, seed, dist;
      void main(){ vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        p = position * s; n = normal; tint = instanceColor; top = s.y; wide = s.xz; seed = floor(fract(instanceMatrix[3].x * .137 + instanceMatrix[3].z * .311) * 97.);
        vec4 v = modelViewMatrix * instanceMatrix * vec4(position, 1.); dist = length(v.xyz); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec3 p, n, tint; varying vec2 wide; varying float top, seed, dist;
      float hash(vec2 v){ return fract(sin(dot(v, vec2(12.9898, 78.233)) + floor(seed + .5)) * 43758.5453); }
      void main(){
        bool sideways = abs(n.x) > .5; float u = sideways ? p.z : p.x, h = top - p.y;
        vec2 g = vec2(u / 2.6 + .5, h / 3.1), id = floor(g), f = fract(g), e = fwidth(g);
        float warm = hash(vec2(1., 3.)), sign_ = hash(vec2(5., 9.));
        vec3 wall = mix(vec3(.115, .085, .09), vec3(.07, .075, .12), step(.5, warm)) * (sideways ? .7 : 1.);
        vec3 c = wall * (.55 + .45 * smoothstep(top, 0., h));
        // Fenêtre haute, dalle de balcon qui accroche la lumière, garde-corps
        float win = smoothstep(.24, .24 + e.x, f.x) * smoothstep(.76, .76 - e.x, f.x) * smoothstep(.2, .2 + e.y, f.y) * smoothstep(.86, .86 - e.y, f.y);
        float on = step(.5, hash(id)), dim = .3 + .9 * hash(id + 3.);
        vec3 glowing = mix(vec3(1., .58, .24), mix(vec3(.55, .75, 1.), tint, .5), step(.62, hash(id + 7.)));
        c = mix(c, mix(vec3(.012, .014, .035), glowing * dim, on), win);
        c += wall * .9 * smoothstep(.93, .95, f.y); c *= 1. - .45 * step(.62, f.y) * step(f.y, .93) * step(.5, fract(u * 3.5)) * smoothstep(70., 25., dist);
        // L'arête du toit, et pour un immeuble sur trois ses angles, en néon
        float edge = (sideways ? wide.y : wide.x) * .5 - abs(u), thin = max(.12, dist * .0016);
        c = mix(c, tint * 1.5, max(smoothstep(thin * 2.6, thin * 2.2, h) * step(.06, h), step(edge, thin) * step(.66, sign_)));
        c *= step(abs(n.y), .5); c += vec3(.02, .022, .045) * step(.5, n.y);
        c = mix(c, vec3(.05, .03, .1), smoothstep(90., 480., dist) * .8);
        gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }`,
  })
}

/** La façade du casino : des arches, des colonnes et des corniches, éclairées par en dessous. */
function casinoFront() {
  const W = 1440, H = 480
  const t = canvasTexture(W, H, (c) => {
    const base = c.createLinearGradient(0, 0, 0, H); base.addColorStop(0, '#4a3830'); base.addColorStop(0.55, '#8a6a4a'); base.addColorStop(1, '#caa06a')
    c.fillStyle = base; c.fillRect(0, 0, W, H)
    const bays = 12, w = W / bays
    const arch = (x: number, y: number, a: number, h: number) => { c.beginPath(); c.moveTo(x - a, y); c.lineTo(x - a, y - h + a); c.arc(x, y - h + a, a, Math.PI, 0); c.lineTo(x + a, y); c.closePath() }
    for (let i = 0; i < bays; i++) {
      const x = (i + 0.5) * w
      for (const [y, a, h] of [[H - 26, w * 0.3, 190], [H - 262, w * 0.24, 128]]) {
        const lit = c.createLinearGradient(0, y - h, 0, y); lit.addColorStop(0, '#ffb04a'); lit.addColorStop(1, '#fff0c0')
        arch(x, y, a + 9, h + 9); c.fillStyle = '#e0bd8a'; c.fill()
        arch(x, y, a, h); c.fillStyle = lit; c.fill()
        c.strokeStyle = 'rgba(70,40,20,.85)'; c.lineWidth = 4
        c.beginPath(); c.moveTo(x, y); c.lineTo(x, y - h); for (const k of [0.33, 0.6]) { c.moveTo(x - a, y - h * k); c.lineTo(x + a, y - h * k) } c.stroke()
      }
      // Colonne entre deux travées, avec sa lumière au pied
      const g = c.createLinearGradient(0, H, 0, 0); g.addColorStop(0, '#fff0cc'); g.addColorStop(0.45, '#c79a66'); g.addColorStop(1, '#6a4c3a')
      c.fillStyle = g; c.fillRect(i * w - 8, 30, 16, H - 30)
    }
    for (const [y, h] of [[0, 26], [H - 246, 16], [H - 10, 10]]) { c.fillStyle = '#e6c796'; c.fillRect(0, y, W, h); c.fillStyle = 'rgba(40,20,10,.5)'; c.fillRect(0, y + h, W, 5) }
    c.fillStyle = '#caa273'; for (let x = 6; x < W; x += 16) c.fillRect(x, 32, 7, 20)
  })
  t.wrapS = THREE.RepeatWrapping
  return t
}
