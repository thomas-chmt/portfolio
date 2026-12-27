import * as THREE from 'three'
import { clamp, lerp, seeded, smoothstep } from './math'
import { shadesRoad } from './rainbow-ground'
import { SNOW } from './snow-ground'
import { TERRAIN, terrainHeight } from './terrain'

/**
 * Tout ce qu'il y a autour de la map, et qu'on ne fait que regarder : la ville continue à l'ouest et à l'est,
 * une chaîne de montagnes ferme le nord, et au sud la côte s'écarte pour laisser la mer filer à l'horizon.
 */
const EDGE = { x: 130, sea: 402 }

/** Distance à l'intérieur des terres (négatif : au large). */
const inland = (x: number, z: number) => (z < 262 ? 60 : Math.abs(x) - 114 - Math.max(0, z - EDGE.sea) * 1.15)

function peaks(x: number, z: number) {
  const ridge = (v: number) => 1 - Math.abs(Math.sin(v))
  const a = ridge(x * 0.013 + Math.sin(z * 0.011) * 1.4 + 0.4), b = ridge(z * 0.017 + x * 0.006 + 1.1), c = ridge(x * 0.041 - z * 0.029)
  return 42 + 62 * a * (0.45 + 0.55 * b) + 13 * c
}

/** Altitude du décor lointain. */
export function farHeight(x: number, z: number) {
  const north = smoothstep(-150, -300, z) * (1 - 0.75 * smoothstep(300, 520, Math.abs(x)))
  const land = lerp(0, peaks(x, z), north)
  return lerp(-7, land, smoothstep(-8, 6, inland(x, z)))
}

/** Vrai si une tour peut être plantée là : sur du plat, hors de la map et au sec. */
export const buildable = (x: number, z: number, r: number) =>
  (Math.abs(x) > 150 + r || z < TERRAIN.z0) && inland(x, z) > r + 4 && farHeight(x, z) < 12 && !shadesRoad(x, z, 1e3, 27)

const RINGS = [0, 3, 7, 13, 21, 31, 44, 60, 80, 105, 136, 175, 225, 290, 370, 470, 600]

/** La jupe du terrain : son bord est repris point par point, puis étiré vers l'extérieur. Aucune fente possible. */
export function outskirts(ground: THREE.Material) {
  const { x0, x1, z1 } = TERRAIN, z0 = SNOW.z0
  // Le tour du terrain : [x, z, direction vers l'extérieur]
  const rim: [number, number, number, number][] = []
  const corner = (x: number, z: number, from: number) => { for (let i = 1; i < 14; i++) { const a = from + (i / 14) * (Math.PI / 2); rim.push([x, z, Math.cos(a), Math.sin(a)]) } }
  for (let x = x0; x <= x1; x++) rim.push([x, z0, 0, -1])
  corner(x1, z0, -Math.PI / 2)
  for (let z = z0; z <= z1; z++) rim.push([x1, z, 1, 0])
  corner(x1, z1, 0)
  for (let x = x1; x >= x0; x--) rim.push([x, z1, 0, 1])
  corner(x0, z1, Math.PI / 2)
  for (let z = z1; z >= z0; z--) rim.push([x0, z, -1, 0])
  corner(x0, z0, Math.PI)
  rim.push(rim[0])

  const n = rim.length, k = RINGS.length, pos = new Float32Array(n * k * 3), col = new Float32Array(n * k * 3)
  const grass = new THREE.Color(0x1f3f4c), dry = new THREE.Color(0x3a2a5c), asphalt = new THREE.Color(0x1d2236), snow = new THREE.Color(0x8fa6d8), c = new THREE.Color(), rnd = seeded(29)
  for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
    const [ex, ez, dx, dz] = rim[i], d = RINGS[j], x = ex + dx * d, z = ez + dz * d, o = (i * k + j) * 3
    const y = lerp(terrainHeight(clamp(ex, x0, x1), clamp(ez, z0, z1)), farHeight(x, z), smoothstep(0, 60, d))
    pos.set([x, y, z], o)
    c.copy(grass).lerp(dry, 0.5 + 0.5 * Math.sin(x * 0.13) * Math.cos(z * 0.17)).lerp(asphalt, 1 - smoothstep(0.5, 5, y)).lerp(snow, smoothstep(58, 82, y)).multiplyScalar(0.9 + rnd() * 0.18)
    col.set([c.r, c.g, c.b], o)
  }
  const idx: number[] = []
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < k - 1; j++) {
    const a = i * k + j, b = a + 1, e = a + k, f = e + 1
    idx.push(a, e, b, b, e, f)
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setAttribute('trailDist', new THREE.BufferAttribute(new Float32Array(n * k).fill(8), 1))
  g.setIndex(idx)
  g.computeVertexNormals()
  const m = new THREE.Mesh(g, ground)
  m.frustumCulled = false
  return m
}
