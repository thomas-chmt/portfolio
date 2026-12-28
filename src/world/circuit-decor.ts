import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { BOARD, boards, lamps, PALACE, palms, POOL, ROWS, stands, STEP_DEEP, yachts } from './town'
import { projects } from '../projects'
import { CASINO, LAP, TUNNEL_S } from './circuit-ground'
import { lerp, seeded, smoothstep } from './math'
import { glow, NEON } from './neon'
import { WATER } from './plan'
import { palmTree } from './palm'
import { canvasTexture } from './texture'

/**
 * Monaco autour de la piste : le port et ses yachts, le casino, la piscine,
 * les tribunes, les panneaux et les lampadaires. Où tout cela se trouve, et ce qu'on heurte : voir town.ts.
 */

/** La couleur de la lumière le long du tour : [mètre, couleur]. Le port, la montée, le casino, l'épingle, le tunnel. */
const MOOD: [number, THREE.Color][] = ([[0, 0x2fb4ff], [110, 0x35c8ff], [330, 0x6a8cff], [440, 0xffb45a], [590, 0xffa050], [650, 0xff4fa0], [780, 0xff5a8c], [845, 0xff8428], [1030, 0xff8428], [1070, 0x2fe0e0], [1330, 0x35d0ff], [1480, 0x2fb4ff], [1600, 0x9a6bff], [LAP, 0x2fb4ff]] as [number, number][]).map(([s, c]) => [s, new THREE.Color(c)])
export function toneAt(s: number) {
  const i = Math.max(0, MOOD.findIndex(([at]) => at > s) - 1), [a, x] = MOOD[i], [b, y] = MOOD[i + 1]
  return x.clone().lerp(y, smoothstep(a, b, s))
}
const rgb = (c: THREE.Color) => `vec3(${[c.r, c.g, c.b].map((v) => v.toFixed(3)).join(', ')})`
export const TONE = `vec3 tone(float s){ vec3 c = ${rgb(MOOD[0][1])}; ${MOOD.slice(1).map(([b, c], i) => `c = mix(c, ${rgb(c)}, smoothstep(${MOOD[i][0].toFixed(1)}, ${b.toFixed(1)}, s));`).join(' ')} return c; }
float inside(float s){ return step(${TUNNEL_S[0].toFixed(1)}, s) * step(s, ${TUNNEL_S[1].toFixed(1)}); }`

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

  // --- Les yachts : la proue vers le large, la passerelle au quai
  for (const { x, z, yaw, len, wide, n } of yachts) yacht(frame(x, WATER, z, yaw), len, wide, [0xc9d4ea, 0x20264a, 0xc9d4ea, 0x8f9cc0][n % 4], [NEON.cyan, NEON.pink, 0xffc27a, NEON.violet][(n * 7) % 4])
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
    const { x, z, yaw } = CASINO, y = CASINO.y, m = frame(x, y, z, yaw), { w: W, h: H, d: D } = PALACE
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
    const f = PALACE.court
    put(solid, new THREE.CylinderGeometry(7.6, 7.6, 0.5, 48).translate(0, -0.13, f), 0x3d3a58, m)
    for (const q of [5.6, 7.4]) put(light, new THREE.TorusGeometry(q, 0.05, 4, 64).rotateX(Math.PI / 2).translate(0, 0.14, f), 0xffb84a, m, 1.2)
    put(solid, new THREE.CylinderGeometry(4.4, 4.6, 0.8, 32).translate(0, 0.2, f), 0x6d6a86, m)
    put(light, new THREE.CylinderGeometry(4, 4, 0.05, 32).translate(0, 0.62, f), 0x1aa8c8, m, 0.7)
    put(light, new THREE.TorusGeometry(4.15, 0.06, 5, 40).rotateX(Math.PI / 2).translate(0, 0.66, f), 0xffc878, m, 1.6)
    for (let i = 0; i < 9; i++) { const a = (i / 8) * Math.PI * 2, r = i === 8 ? 0 : 2.3, h = i === 8 ? 3.6 : 1.9; put(light, new THREE.ConeGeometry(0.16, h, 6).translate(Math.cos(a) * r, 0.6 + h / 2, f + Math.sin(a) * r), 0x8fe4ff, m, 0.8) }
  }

  // --- Les tribunes, garnies
  const person = new THREE.CapsuleGeometry(0.19, 0.3, 1, 5), basic = new THREE.MeshBasicMaterial()
  for (const [n, p] of stands.entries()) {
    const len = p.len, m = frame(p.x, p.y, p.z, p.yaw), seats: { x: number; y: number; z: number; yaw: number }[] = []
    const shape = new THREE.Shape(); shape.moveTo(0, -6); shape.lineTo(0, 0.9)
    for (let i = 0; i < ROWS; i++) { shape.lineTo((i + 1) * STEP_DEEP, 0.9 + i * 0.5); shape.lineTo((i + 1) * STEP_DEEP, 0.9 + (i + 1) * 0.5) }
    shape.lineTo(ROWS * STEP_DEEP, -6)
    put(solid, new THREE.ExtrudeGeometry(shape, { depth: len, bevelEnabled: false }).translate(0, 0, -len / 2), 0x343a5e, m)
    put(light, box(0.1, 0.1, len, -0.06, 0.85), [NEON.cyan, NEON.pink, NEON.acid, NEON.violet, 0xffb45a][n % 5], m, 1.7)
    // Le toit : une casquette fine sur des poteaux
    const top = ROWS * 0.5 + 4.2
    put(solid, new THREE.BoxGeometry(ROWS * STEP_DEEP + 1.4, 0.18, len + 1).rotateZ(-0.13).translate(ROWS * 0.42, top, 0), 0x23284a, m)
    put(light, box(0.12, 0.12, len + 1, -0.5, top + 0.52), 0xdfe8ff, m, 1.5)
    for (let k = -1; k <= 1; k += 0.5) put(solid, box(0.2, top + 1, 0.2, ROWS * STEP_DEEP, -1, k * (len / 2 - 0.4)), 0x23284a, m)
    const rnd = seeded(n + 3)
    for (let i = 0; i < ROWS; i++) for (let k = 0.4; k < len; k += 0.62) if (rnd() < 0.86) { const v = new THREE.Vector3((i + 0.55) * STEP_DEEP, 0.9 + i * 0.5 + 0.34, k - len / 2).applyMatrix4(m); seats.push({ x: v.x, y: v.y, z: v.z, yaw: rnd() * 0.6 + p.yaw }) }
    // Une foule par tribune : celles qu'on ne voit pas ne coûtent rien
    const o = new THREE.Object3D(), crowd = new THREE.InstancedMesh(person, basic, seats.length)
    const cloth = [0x6a1a2c, 0x1a3a6a, 0x54586e, 0x6a5518, 0x174a48, 0x43215e].map((c) => new THREE.Color(c)), phone = glow(0xcfe4ff, 2.2)
    seats.forEach((p, i) => { o.position.set(p.x, p.y, p.z); o.rotation.y = p.yaw; o.scale.setScalar(0.9 + rnd() * 0.25); o.updateMatrix(); crowd.setMatrixAt(i, o.matrix); crowd.setColorAt(i, rnd() < 0.045 ? phone : cloth[Math.floor(rnd() * 6)].clone().multiplyScalar(0.55 + rnd() * 0.7)) })
    crowd.computeBoundingSphere(); group.add(crowd)
  }

  // --- La piscine, entre les deux lignes droites
  {
    const m = frame(POOL.x, 0.13, POOL.z, 0), pool = new THREE.ShaderMaterial({
      uniforms: { t: { value: 0 } }, vertexShader: 'varying vec2 u; void main(){ u = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float t; varying vec2 u; void main(){ vec2 q = u * 1.6 + vec2(sin(u.y * 1.3 + t), cos(u.x * 1.7 + t * .8)) * .6; float c = pow(1. - abs(sin(q.x) * cos(q.y)), 6.);
        float lane = step(.94, abs(fract(u.x / 1.5) * 2. - 1.)); gl_FragColor = vec4(vec3(.02, .42, .55) + vec3(.2, .8, .9) * c * .7 + lane * vec3(.3, .1, .05), 1.);
        #include <colorspace_fragment>
      }`,
    })
    const surface = new THREE.Mesh(new THREE.PlaneGeometry(POOL.w, POOL.d).rotateX(-Math.PI / 2), pool)
    surface.applyMatrix4(new THREE.Matrix4().multiplyMatrices(m, at.makeTranslation(0, 0.18, 0))); group.add(surface)
    ticks.push((t) => { pool.uniforms.t.value = t })
    for (const s of [-1, 1]) { put(solid, box(0.5, 0.1, 22, s * 4.25, 0.12), 0xc4cce6, m); put(solid, box(9, 0.1, 0.5, 0, 0.12, s * 10.75), 0xc4cce6, m); put(light, box(0.08, 0.08, 22, s * 4.55, 0.16), 0x4fe8ff, m, 1.8) }
    put(solid, box(1.6, 0.14, 3.4, 0, 2.6, -10.2), 0xd0d8f0, m); put(solid, box(0.4, 3, 0.4, 0, 0, -11.6), 0x5a6390, m)
  }

  // --- Les lampadaires, tous les 30 m, et les palmiers
  for (const p of lamps) {
    const m = frame(p.x, p.y, p.z, p.yaw)
    put(solid, new THREE.CylinderGeometry(0.07, 0.12, 6.6, 7).translate(0, 3.3, 0), 0x2a3056, m)
    put(solid, box(3.4, 0.1, 0.14, -1.6, 6.5), 0x2a3056, m)
    put(light, box(1.5, 0.09, 0.32, -2.5, 6.4), toneAt(p.s), m, 2.6)
  }
  {
    const spots = palms
    const { trunk, crown } = palmTree(), o = new THREE.Object3D(), tints = [0x16a07a, 0x0f8a8f, 0x2fae5a].map((c) => new THREE.Color(c))
    for (const [g, m] of [[trunk, new THREE.MeshStandardMaterial({ color: 0x4a3a58, roughness: 0.9 })], [crown, new THREE.MeshStandardMaterial({ color: 0xffffff, emissive: 0x0f4a44, emissiveIntensity: 0.9, roughness: 0.8, side: THREE.DoubleSide, flatShading: true })]] as const) {
      const mesh = new THREE.InstancedMesh(g, m, spots.length)
      spots.forEach((p, i) => { o.position.set(p.x, p.y, p.z); o.rotation.set(0, (i * 2.4) % 6.28, 0); o.scale.setScalar(p.s); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); if (g === crown) mesh.setColorAt(i, tints[i % 3]) })
      mesh.computeBoundingSphere(); group.add(mesh)
    }
  }

  // --- Les panneaux des sponsors : les projets, dans l'ordre, chacun à sa couleur. Celui du labyrinthe reste une surprise
  {
    const shown = projects.filter((p) => (p.play || p.links?.length) && p.name !== 'GDPR Eraser'), N = shown.length, W = 1024, H = 208, cols = 2, rows = Math.ceil(N / cols)
    const map = canvasTexture(W * cols, H * rows, (c) => shown.forEach((p, i) => {
      c.save(); c.translate((i % cols) * W, Math.floor(i / cols) * H)
      c.fillStyle = '#0a0d1c'; c.fillRect(0, 0, W, H); c.fillStyle = p.accent; c.globalAlpha = 0.16; c.fillRect(0, 0, W, H); c.globalAlpha = 1
      c.fillRect(0, 0, W, 10); c.fillRect(0, H - 10, W, 10)
      c.font = '118px Bungee'; const w = c.measureText(p.name).width; if (w > W - 90) c.font = `${(118 * (W - 90)) / w}px Bungee`
      c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText(p.name, W / 2, H / 2 + 8)
      c.restore()
    }))
    const faces: THREE.BufferGeometry[] = []
    for (const b of boards) {
      const i = b.n % N, g = new THREE.PlaneGeometry(BOARD.w, BOARD.h).translate(0, BOARD.h / 2 + 0.3, 0.13), uv = g.attributes.uv as THREE.BufferAttribute, m = frame(b.x, b.y, b.z, b.yaw)
      for (let k = 0; k < 4; k++) uv.setXY(k, ((i % cols) + uv.getX(k)) / cols, 1 - (Math.floor(i / cols) + 1 - uv.getY(k)) / rows)
      faces.push(g.applyMatrix4(m))
      put(solid, box(BOARD.w + 0.2, BOARD.h + 0.2, 0.2, 0, 0.2), 0x1b1f3a, m)
      for (const s of [-1, 1]) put(solid, box(0.2, 2.2, 0.5, s * (BOARD.w / 2 - 0.4), -1.8, -0.2), 0x1b1f3a, m)
    }
    group.add(new THREE.Mesh(mergeGeometries(faces)!, new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.15, 1.15, 1.15) })))
  }

  // Par quartier (est, ouest), pour que ce qui est hors champ reste ignoré
  const flat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, metalness: 0.1, emissive: 0xffffff, emissiveIntensity: 0 }), bright = new THREE.MeshBasicMaterial({ vertexColors: true })
  for (const [list, m] of [[solid, flat], [light, bright]] as const) for (const east of [true, false]) {
    const some = list.filter((g) => { g.computeBoundingSphere(); return g.boundingSphere!.center.x > 0 === east })
    if (some.length) group.add(new THREE.Mesh(mergeGeometries(some)!, m))
  }
  return { group, tick: (t: number) => { for (const f of ticks) f(t % 1000) } }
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
