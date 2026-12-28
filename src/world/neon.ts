import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { buildings, cars, pads, posts, solids, type Building } from './layout'
import { drawIcon, type Icon } from './icons'
import { seeded } from './math'
import { contour, isRound, profilePoints, solidHeight, type Solid } from './solids'
import { canvasTexture } from './texture'
import { buildable } from './outskirts'
import { edgeDist } from './plan'
import { terrainHeight } from './terrain'
import { frontage, HINTER, TOWERS } from './town'
import { groundHeight } from './world'

/** Palette néon. `glow()` pousse une couleur au-dessus de 1 pour que le bloom l'attrape. */
export const NEON = { pink: 0xff2e74, cyan: 0x19e0ff, acid: 0xf4e52e, violet: 0x8a4dff, orange: 0xff7a1a }
export const HAZE = 0x2a1a4a
const PINK_CSS = '#ff2e74', CYAN_CSS = '#19e0ff', ACID_CSS = '#f4e52e', NIGHT = '#080a14'

export const glow = (color: THREE.ColorRepresentation, power = 2) => new THREE.Color(color).multiplyScalar(power)
export const glowMat = (color: THREE.ColorRepresentation, power = 2) => new THREE.MeshBasicMaterial({ color: glow(color, power) })

/** Environnement réfléchi par le sol mouillé et les carrosseries : quelques bandes de néon dans le noir. */
export function neonEnvironment(renderer: THREE.WebGLRenderer) {
  const s = new THREE.Scene()
  s.background = new THREE.Color(0x0b0b1c)
  const rnd = seeded(41), colors = [NEON.pink, NEON.cyan, NEON.violet, NEON.orange, NEON.cyan]
  for (let i = 0; i < 26; i++) {
    const a = (i / 26) * Math.PI * 2, h = 2 + rnd() * 7
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.5 + rnd(), h, 0.4), glowMat(colors[i % 5], 2 + rnd() * 5))
    m.position.set(Math.cos(a) * 14, h / 2 - 1, Math.sin(a) * 14); m.lookAt(0, m.position.y, 0)
    s.add(m)
  }
  const gen = new THREE.PMREMGenerator(renderer), t = gen.fromScene(s, 0.03).texture
  gen.dispose()
  return t
}

export type P3 = [number, number, number]
export type Line = { a: P3; b: P3; color: THREE.Color; w: number }

/** Tous les tubes néon de la map en un seul appel de rendu. */
export function tubes(lines: Line[]) {
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial(), lines.length)
  const o = new THREE.Object3D(), a = new THREE.Vector3(), b = new THREE.Vector3()
  lines.forEach((l, i) => {
    a.set(...l.a); b.set(...l.b)
    const len = a.distanceTo(b)
    o.position.copy(a).add(b).multiplyScalar(0.5)
    o.up.set(0, 1, 0)
    if (Math.abs(b.y - a.y) > len * 0.99) o.up.set(1, 0, 0)
    o.lookAt(b)
    o.scale.set(l.w, l.w, len + l.w * 0.5); o.updateMatrix()
    mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, l.color)
  })
  mesh.computeBoundingSphere()
  return mesh
}

/** Arêtes lumineuses : elles dessinent les lignes à rouler, donc elles servent aussi à lire la map de nuit. */
function edges() {
  const lines: Line[] = []
  const at = (s: Solid, t: number, y: number, side: 0 | 1): P3 => {
    const k = s.dir[0] === '-' ? 1 - t : t
    return s.dir.endsWith('x') ? [s.x0 + (s.x1 - s.x0) * k, y, side ? s.z1 : s.z0] : [side ? s.x1 : s.x0, y, s.z0 + (s.z1 - s.z0) * k]
  }
  for (const s of solids) {
    if (s.hidden || s.plain) continue
    const h = s.top - s.base
    if (isRound(s)) {
      const run = s.run ?? 1, bowl = s.kind === 'bowl'
      const x = (v: number) => Math.min(s.x1, Math.max(s.x0, v))
      /** Un trait posé sur la surface, coupé à la bouche du bowl. */
      const trace = ([ax, az]: number[], [bx, bz]: number[], color: THREE.Color, w: number) => {
        ax = x(ax); bx = x(bx)
        const len = Math.hypot(bx - ax, bz - az), n = Math.ceil(len / 0.8)
        const q = (t: number): P3 => { const px = ax + (bx - ax) * t, pz = az + (bz - az) * t; return [px, solidHeight(s, px, pz) + 0.01, pz] }
        if (len > 0.01) for (let k = 0; k < n; k++) lines.push({ a: q(k / n), b: q((k + 1) / n), color, w })
      }
      // La lèvre bien visible, et une ou deux courbes de niveau pour lire la pente
      const levels: [number, number, number, number][] = bowl ? [[run, NEON.pink, 2.2, 0.09], [run * 0.72, NEON.cyan, 1.2, 0.04], [run * 0.4, NEON.violet, 1, 0.04]] : h < 1 ? [[run * 0.3, NEON.acid, 1.4, 0.04]] : [[0, NEON.acid, 2, 0.07], [run * 0.5, NEON.cyan, 1, 0.04], [run * 0.9, NEON.violet, 0.8, 0.05]]
      for (const [d, color, power, w] of levels) {
        const p = contour(s, d)
        for (let i = 0; i < p.length - 1; i++) if (Math.min(p[i][0], p[i + 1][0]) < s.x1 && Math.max(p[i][0], p[i + 1][0]) > s.x0) trace(p[i], p[i + 1], glow(color, power), w)
      }
      if (bowl) {
        const c = glow(NEON.cyan, 1.7), back = s.dir === '-x' ? s.x0 : s.x1
        for (const z of [s.z0, s.z1]) trace([s.x0, z], [s.x1, z], c, 0.06)
        trace([back, s.z0], [back, s.z1], c, 0.06)
      }
      continue
    }
    if (s.kind === 'stairs') {
      const n = s.steps ?? 8, c = glow(NEON.cyan, 0.75)
      for (let i = 0; i < n; i++) { const y = s.base + (h * (i + 1)) / n; lines.push({ a: at(s, i / n, y, 0), b: at(s, i / n, y, 1), color: c, w: 0.035 }) }
      continue
    }
    if (s.curb) {
      const c = glow(NEON.violet, 0.9), p = [at(s, 0, s.kind === 'box' ? s.top : s.base, 0), at(s, 1, s.top, 0), at(s, 1, s.top, 1), at(s, 0, s.kind === 'box' ? s.top : s.base, 1)]
      // D'un tronçon à l'autre, pas de trait en travers
      p.forEach((q, i) => { if (i % 2 === 0) lines.push({ a: q, b: p[(i + 1) % 4], color: c, w: 0.04 }) })
      continue
    }
    if (s.kind === 'box') {
      const curb = h < 0.2, c = curb ? glow(NEON.violet, 0.9) : glow(h < 1 ? NEON.acid : NEON.cyan, 1.7), w = curb ? 0.04 : 0.06
      const p: P3[] = [[s.x0, s.top, s.z0], [s.x1, s.top, s.z0], [s.x1, s.top, s.z1], [s.x0, s.top, s.z1]]
      p.forEach((q, i) => {
        lines.push({ a: q, b: p[(i + 1) % 4], color: c, w })
        if (h > 4) lines.push({ a: [q[0], s.base, q[2]], b: q, color: c, w })
      })
      continue
    }
    const big = h > 15, color = glow(s.kind === 'kick' ? NEON.pink : s.kind === 'ramp' ? NEON.cyan : NEON.acid, 2)
    const pts = profilePoints(s), w = big ? 0.16 : 0.06
    for (const side of [0, 1] as const) for (let i = 0; i < pts.length - 1; i++) lines.push({ a: at(s, ...pts[i], side), b: at(s, ...pts[i + 1], side), color, w })
    // La méga rampe porte des barreaux lumineux : on sent la vitesse en descendant.
    if (big) for (let i = 1; i < pts.length; i++) lines.push({ a: at(s, ...pts[i], 0), b: at(s, ...pts[i], 1), color: glow(NEON.violet, 1.5), w: 0.07 })
  }
  // Toits et angles d'immeubles
  const cycle = [NEON.pink, NEON.cyan, NEON.violet, NEON.orange]
  buildings.forEach((b, i) => {
    if (b.part) return
    const y = b.y + b.h + (b.bare ? 0.03 : 0.36), e = b.bare ? 0.02 : 0.2, c = glow(cycle[i % 4], 2)
    const p: P3[] = [[b.x0 - e, y, b.z0 - e], [b.x1 + e, y, b.z0 - e], [b.x1 + e, y, b.z1 + e], [b.x0 - e, y, b.z1 + e]]
    p.forEach((q, k) => {
      lines.push({ a: q, b: p[(k + 1) % 4], color: c, w: 0.1 })
      if ((k + i) % 2) lines.push({ a: [q[0], b.y + 5, q[2]], b: q, color: c, w: 0.08 })
    })
  })
  // Voitures : filets sous la caisse, phares et feux
  for (const [i, c] of cars.entries()) {
    const l = (dx: number, dz: number, ex: number, ez: number, y: number, color: THREE.Color, w: number) => {
      const r = (x: number, z: number): P3 => (c.alongX ? [c.x + z, y, c.z - x] : [c.x + x, y, c.z + z])
      lines.push({ a: r(dx, dz), b: r(ex, ez), color, w })
    }
    const under = glow(cycle[i % 4], 2.4)
    l(-0.86, -1.9, -0.86, 1.9, 0.3, under, 0.05); l(0.86, -1.9, 0.86, 1.9, 0.3, under, 0.05)
    l(-0.7, 2.01, 0.7, 2.01, 0.62, glow(0xdff6ff, 2.5), 0.07); l(-0.75, -2.01, 0.75, -2.01, 0.66, glow(0xff1c30, 4), 0.07)
  }
  return tubes(lines)
}

/** Halos au sol : ils remplacent des dizaines de vraies lumières. */
function pools() {
  const list: { x: number; y: number; z: number; w: number; d: number; c: THREE.Color; /** Pentes du sol, le long de x et de z. */ sx: number; sz: number }[] = []
  const add = (x: number, z: number, y: number, w: number, d: number, color: number, p: number, sx = 0, sz = 0) => list.push({ x, y: y + 0.045, z, w, d, c: glow(color, p), sx, sz })
  const cycle = [NEON.pink, NEON.cyan, NEON.violet, NEON.orange]
  // Ceux de la place sont tout au bord : leur halo recule. Dans les rues en pente, il suit la pente
  posts.filter((p) => p.kind === 'lamp').forEach((p, i) => {
    const plaza = p.y === 6 && p.z > -22, hill = !plaza && p.y > 0.3, sx = hill ? (terrainHeight(p.x + 3, p.z) - terrainHeight(p.x - 3, p.z)) / 6 : 0, sz = hill ? (terrainHeight(p.x, p.z + 3) - terrainHeight(p.x, p.z - 3)) / 6 : 0
    add(p.x, plaza ? p.z - 3 : p.z, p.y + (hill ? 0.06 : 0), 11, plaza ? 8.8 : 11, i % 2 ? NEON.pink : NEON.cyan, 0.5, sx, sz)
  })
  cars.forEach((c, i) => add(c.x, c.z, 0, c.alongX ? 6.5 : 4, c.alongX ? 4 : 6.5, cycle[i % 4], 0.8))
  pads.forEach((p) => add(p.x, p.z, groundHeight(p.x, p.z, p.y), p.r * 4.4, p.r * 4.4, NEON.cyan, 0.4))
  buildings.forEach((b, i) => {
    if ((b.y > 1 && b.rise === undefined) || b.plain) return
    const rise = b.rise ?? 0, y = b.rise === undefined ? 0.16 : b.y + Math.abs(rise) / 2
    for (const z of b.front ? [b.z0 - 1.6] : [b.z0 - 1.6, b.z1 + 1.6]) add((b.x0 + b.x1) / 2, z, y, b.x1 - b.x0 + 2, 6, cycle[i % 4], 0.45, rise / (b.x1 - b.x0))
    if (b.west) add(b.x0 - 1.6, (b.z0 + b.z1) / 2, b.y - 0.3, 6, b.z1 - b.z0 + 2, cycle[i % 4], 0.45, rise / (b.x1 - b.x0))
  })
  const spot = canvasTexture(128, 128, (c) => {
    const g = c.createRadialGradient(64, 64, 0, 64, 64, 64)
    g.addColorStop(0, '#fff'); g.addColorStop(0.35, '#666'); g.addColorStop(1, '#000')
    c.fillStyle = g; c.fillRect(0, 0, 128, 128)
  })
  const mesh = new THREE.InstancedMesh(
    new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: spot, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, fog: false }), list.length,
  )
  const o = new THREE.Object3D()
  list.forEach((p, i) => { o.position.set(p.x, p.y, p.z); o.rotation.set(-Math.atan(p.sz), 0, Math.atan(p.sx)); o.scale.set(p.w, 1, p.d); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, p.c) })
  mesh.computeBoundingSphere()
  return mesh
}

/** Mégatours à l'horizon : fenêtres calculées dans le shader, une seule géométrie. */
function skyline() {
  const N = 230, rnd = seeded(23), wall = seeded(61)
  // Les immeubles qui ferment la map (`TOWERS`), puis deux rangs derrière, de plus en plus hauts.
  // Chaque rang bouche les rues du précédent : on ne voit jamais l'horizon.
  const city: { x: number; z: number; yaw: number; w: number; d: number; h: number }[] = []
  /** Un immeuble, parfois avec un étage en retrait ou une aile plus basse. */
  const put = (x: number, z: number, yaw: number, w: number, d: number, h: number) => {
    city.push({ x, z, yaw, w, d, h })
    const kind = wall()
    if (kind < 0.34) city.push({ x: x + (wall() - 0.5) * w * 0.2, z: z + (wall() - 0.5) * w * 0.2, yaw, w: w * (0.45 + wall() * 0.2), d: d * (0.45 + wall() * 0.2), h: h * (1.14 + wall() * 0.25) })
    else if (kind < 0.5) city.push({ x, z, yaw, w: w * 0.3, d: d * 0.3, h: h + 12 + wall() * 16 })
  }
  /** Des quartiers d'affaires et des quartiers bas : la ligne des toits monte et descend. */
  const district = (v: number) => 0.55 + 0.45 * Math.sin(v * 0.021 + 1.2) * Math.cos(v * 0.0083 + 0.4)
  for (const o of TOWERS) put(o.x, o.z, o.yaw, o.w, o.d, o.y1 + 30)
  for (const o of HINTER) put(o.x, o.z, o.yaw, o.w, o.d, o.y1 + 30)
  for (const row of [1, 2]) for (const o of frontage(wall, row * 30, 1, 20 + row * 3)) {
    // Pas dans la map : au coin de deux rues, le bord d'à côté prend le relais
    const c = Math.cos(o.yaw), s = Math.sin(o.yaw)
    if ([[1, 1], [1, -1], [-1, 1], [-1, -1]].some(([i, j]) => edgeDist(o.x + (c * o.w * i + s * o.d * j) / 2, o.z + (c * o.d * j - s * o.w * i) / 2) > -16)) continue
    put(o.x, o.z, o.yaw, o.w, o.d, 30 + [62, 104][row - 1] + [84, 110][row - 1] * district(o.x + o.z + row * 90) * (0.35 + wall() * 0.8))
  }
  const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0), new THREE.ShaderMaterial({
    uniforms: { haze: { value: new THREE.Color(HAZE) } },
    vertexShader: `varying vec3 p; varying vec3 n; varying vec3 tint; varying float dist; varying float seed; varying float top;
      void main(){ vec3 s = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
        p = position * s; n = normal; tint = instanceColor; top = s.y; seed = instanceMatrix[3].x * .137 + instanceMatrix[3].z * .311;
        vec4 v = modelViewMatrix * instanceMatrix * vec4(position, 1.); dist = length(v.xyz); gl_Position = projectionMatrix * v; }`,
    fragmentShader: `varying vec3 p; varying vec3 n; varying vec3 tint; varying float dist; varying float seed; varying float top; uniform vec3 haze;
      float hash(vec2 v){ return fract(sin(dot(v, vec2(12.9898, 78.233)) + floor(seed)) * 43758.5453); }
      void main(){
        float u = abs(n.x) > .5 ? p.z : p.x; vec2 g = vec2(u / 4.5, p.y / 5.); vec2 id = floor(g), f = fract(g);
        float lit = step(.62, hash(id)) * step(.18, f.x) * step(f.x, .82) * step(.3, f.y) * step(f.y, .75);
        vec3 warm = mix(vec3(1., .62, .28), tint, step(.55, hash(id + 7.)));
        vec3 c = vec3(.012, .013, .035) + warm * lit * (.35 + .8 * hash(id + 3.));
        float band = step(.86, hash(vec2(floor(p.y / 30.), 1.))) * step(.88, fract(p.y / 30.));
        c += tint * (band * 1.6 + smoothstep(top - 3., top - 2., p.y) * 1.5) * step(abs(n.y), .5);
        c *= step(abs(n.y), .5);
        float fog = clamp((dist - 130.) / 560., 0., .8) + .35 * smoothstep(70., -20., p.y);
        gl_FragColor = vec4(mix(c, haze, clamp(fog, 0., .92)), 1.);
        #include <colorspace_fragment>
      }`,
  }), N + city.length)
  const o = new THREE.Object3D(), colors = [NEON.pink, NEON.cyan, NEON.violet, NEON.cyan, NEON.orange].map((c) => new THREE.Color(c))
  for (let i = 0; i < N; i++) {
    const near = i < 90, w = 18 + rnd() * 30
    // Une rue bordée de tours de chaque côté, puis la ville qui s'éloigne le long de la côte
    let x = 0, z = 0
    do { x = near ? -330 + rnd() * 850 : -560 + rnd() * 1300; z = -190 + rnd() * (near ? 760 : 1000) } while (!buildable(x, z, w / 2))
    o.position.set(x, -30, z)
    o.scale.set(w, (near ? 60 : 90) + rnd() ** 2 * 190, 18 + rnd() * 30)
    o.updateMatrix(); mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, colors[i % 5])
  }
  // Ils sortent droit de l'eau
  city.forEach(({ x, z, yaw, w, d, h }, i) => {
    o.position.set(x, -30, z); o.rotation.set(0, yaw, 0); o.scale.set(w, h, d)
    o.updateMatrix(); mesh.setMatrixAt(N + i, o.matrix); mesh.setColorAt(N + i, colors[(i * 7 + (i >> 2)) % 5])
  })
  mesh.frustumCulled = false
  const group = new THREE.Group()
  group.add(mesh)
  return group
}

/** Files de voitures volantes entre les tours. */
function traffic() {
  const group = new THREE.Group(), N = 110, rnd = seeded(77)
  const front = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.35, 0.5).translate(0, 0, 2), glowMat(0xe8f6ff, 3), N)
  const back = new THREE.InstancedMesh(new THREE.BoxGeometry(1.9, 0.3, 0.5).translate(0, 0, -2), glowMat(0xff1c30, 4), N)
  const hull = new THREE.InstancedMesh(new THREE.BoxGeometry(2.1, 0.8, 3.8), new THREE.MeshStandardMaterial({ color: 0x1a2036, roughness: 0.3, metalness: 0.6 }), N)
  for (const m of [front, back, hull]) { m.frustumCulled = false; group.add(m) }
  const list = Array.from({ length: N }, (_, i) => ({ lane: i % 5, s: rnd(), v: 0.9 + rnd() * 0.2, dy: rnd() * 3 }))
  const o = new THREE.Object3D()
  const tick = (t: number) => {
    list.forEach((c, i) => {
      if (c.lane < 3) {
        const r = [292, 318, 372][c.lane], dir = c.lane % 2 ? -1 : 1, a = c.s * Math.PI * 2 + (dir * t * 24 * c.v) / r
        o.position.set(90 + Math.cos(a) * r, [84, 100, 124][c.lane] + c.dy, 200 + Math.sin(a) * r)
        o.rotation.set(0, dir > 0 ? -a : Math.PI - a, 0)
      } else {
        const dir = c.lane === 3 ? 1 : -1, u = ((((c.s * 700 + t * 30 * c.v) % 700) + 700) % 700 - 350) * dir
        o.position.set(u, 58 + c.dy + (dir > 0 ? 6 : 0), dir > 0 ? 25 : 31); o.rotation.set(0, (dir * Math.PI) / 2, 0)
      }
      o.updateMatrix()
      for (const m of [front, back, hull]) m.setMatrixAt(i, o.matrix)
    })
    for (const m of [front, back, hull]) m.instanceMatrix.needsUpdate = true
  }
  return { group, tick }
}

/** Carpe hologramme géante qui nage au-dessus de la ville. */
function koi() {
  const body = new THREE.SphereGeometry(1, 40, 28).rotateX(Math.PI / 2), pos = body.attributes.position
  for (let i = 0; i < pos.count; i++) {
    const z = pos.getZ(i), k = z > 0 ? 1 : 1 - 0.55 * z * z
    pos.setXYZ(i, pos.getX(i) * 3.4 * k, pos.getY(i) * 4 * k, z * 15)
  }
  body.deleteAttribute('uv'); body.deleteAttribute('normal')
  const fin = (pts: P3[]) => {
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3))
    g.setIndex(Array.from({ length: pts.length - 2 }, (_, i) => [0, i + 1, i + 2]).flat())
    return g
  }
  const g = mergeGeometries([
    body,
    fin([[0, 0, -13], [0, 6.5, -23], [0, 3, -20.5], [0, 0, -19], [0, -3, -20.5], [0, -6, -22]]),
    fin([[0, 3.4, 5], [0, 7, 0], [0, 6, -4], [0, 3, -6]]),
    fin([[3, -1, 7], [9, -3, 2], [7.5, -3, 0], [2.8, -1.5, 4]]), fin([[-3, -1, 7], [-9, -3, 2], [-7.5, -3, 0], [-2.8, -1.5, 4]]),
  ])!
  g.computeVertexNormals()
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, a: { value: new THREE.Color(NEON.cyan) }, b: { value: new THREE.Color(NEON.pink) } },
    vertexShader: `uniform float t; varying vec3 q; varying vec3 n; varying vec3 v;
      void main(){ q = position; vec3 p = position; float k = (12. - p.z) / 34.; p.x += sin(t * 1.8 + p.z * .16) * 4.2 * k * k;
        vec4 mv = modelViewMatrix * vec4(p, 1.); n = normalMatrix * normal; v = -mv.xyz; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `uniform float t; uniform vec3 a, b; varying vec3 q; varying vec3 n; varying vec3 v;
      void main(){ float rim = pow(1. - abs(dot(normalize(n), normalize(v))), 1.6);
        float spots = smoothstep(.25, .4, sin(q.z * .45 + 1.) * sin(q.x * .8 + q.z * .21) + .35 * sin(q.y * 1.2));
        vec2 s = vec2(q.z * 1.1, q.y * 1.3 + step(1., mod(q.z * 1.1, 2.)) * .5); float scale = smoothstep(.38, .5, length(fract(s) - .5));
        float scan = .65 + .35 * sin(q.y * 9. - t * 7.);
        float eye = step(length(vec2(q.z - 11.5, q.y - .9)), .55);
        vec3 c = mix(a, b, spots) * (.16 + rim * .85 + scale * .14) * scan + vec3(1.5) * eye;
        gl_FragColor = vec4(c, .8);
        #include <colorspace_fragment>
      }`,
  })
  const fish = new THREE.Mesh(g, m)
  fish.frustumCulled = false
  const tick = (t: number) => {
    const a = t * 0.07 + 0.9
    m.uniforms.t.value = t
    fish.position.set(Math.cos(a) * 62, 44 + Math.sin(t * 0.3) * 4, 30 + Math.sin(a) * 58)
    fish.rotation.set(0, -a, Math.sin(t * 0.4) * 0.1)
  }
  return { fish, tick }
}

/** Pluie : des traits enroulés autour de la caméra, tout est calculé sur la carte graphique. */
function rain() {
  const N = 1500, rnd = seeded(5), base = new Float32Array(N * 6), end = new Float32Array(N * 2)
  for (let i = 0; i < N; i++) {
    const p = [rnd() * 50, rnd() * 30, rnd() * 50]
    base.set([...p, ...p], i * 6); end[i * 2 + 1] = 1
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(base, 3)); g.setAttribute('end', new THREE.BufferAttribute(end, 1))
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 } },
    vertexShader: `attribute float end; uniform float t; varying float a; const vec3 B = vec3(50., 30., 50.);
      void main(){ vec3 p = position + vec3(t * 2.5, -t * 26., 0.);
        p = mod(p - cameraPosition, B) - B * .5 + cameraPosition; p += end * vec3(-.07, .75, 0.);
        vec4 v = viewMatrix * vec4(p, 1.); a = smoothstep(2., 7., -v.z) * .2; gl_Position = projectionMatrix * v; }`,
    fragmentShader: 'varying float a; void main(){ gl_FragColor = vec4(vec3(.55, .75, 1.) * a, 1.); }',
  })
  const lines = new THREE.LineSegments(g, m)
  lines.frustumCulled = false
  return { lines, tick: (t: number) => { m.uniforms.t.value = t % 600 } }
}

/** Enseignes verticales sur les façades. Les écrans géants sont dans projects.ts. */
function signs() {
  const group = new THREE.Group(), b = buildings
  // Enseignes verticales, en drapeau, bien au-dessus de la rue
  const flag = (q: Building, side: 0 | 1, name: Icon, n: number, color: string, neon: number) => {
    const h = n * 1.5 + 0.3, x = side ? q.x1 - 0.8 : q.x0 + 0.8, z = q.z0 - 1, y = q.y + 5.4 + h / 2
    const tex = canvasTexture(100, Math.round(h * 70), (c) => { c.fillStyle = NIGHT; c.fillRect(0, 0, 100, h * 70); for (let i = 0; i < n; i++) drawIcon(c, name, 50, (i * 1.5 + 0.9) * 70, 40, color) })
    const face = new THREE.MeshBasicMaterial({ map: tex, color: new THREE.Color(1.6, 1.6, 1.6) }), rim = glowMat(neon, 2)
    const m = new THREE.Mesh(new THREE.BoxGeometry(0.22, h, 1.45), [face, face, rim, rim, rim, rim])
    m.position.set(x, y, z); group.add(m)
  }
  flag(b[0], 0, 'cup', 3, CYAN_CSS, NEON.pink); flag(b[1], 0, 'heart', 4, PINK_CSS, NEON.cyan); flag(b[2], 1, 'fish', 4, ACID_CSS, NEON.violet)
  flag(b[3], 1, 'hand', 3, CYAN_CSS, NEON.pink); flag(b[6], 0, 'bike', 5, ACID_CSS, NEON.pink); flag(b[7], 1, 'eye', 6, PINK_CSS, NEON.cyan)
  return group
}

export function neonCity() {
  const group = new THREE.Group()
  const cars = traffic(), fish = koi(), drops = rain()
  group.add(edges(), pools(), skyline(), cars.group, fish.fish, drops.lines, signs())
  return { group, tick(t: number, open: boolean) { drops.lines.visible = open; cars.tick(t); fish.tick(t); drops.tick(t) } }
}
