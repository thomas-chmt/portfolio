import * as THREE from 'three'
import { clamp, lerp, seeded, smoothstep } from './math'
import { circuitDist, LAND, levelRoad, nearCircuit } from './circuit-ground'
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
  (Math.abs(x) > 150 + r || z < TERRAIN.z0) && inland(x, z) > r + 4 && farHeight(x, z) < 12 && !(nearCircuit(x, z) && circuitDist(x, z) < 46 + r)

/** Le sol à l'est et à l'ouest de la map, tel que la jupe le dessine. */
export const landHeight = (x: number, z: number) => {
  const e = clamp(x, TERRAIN.x0, TERRAIN.x1), y = terrainHeight(e, z)
  return e === x ? y : levelRoad(x, z, lerp(y, farHeight(x, z), smoothstep(0, 60, Math.abs(x - e))))
}

const RINGS = [0, 3, 7, 13, 21, 31, 44, 60, 80, 105, 136, 175, 225, 290, 370, 470, 600]
/** Autour du circuit : une maille de 2 m jusqu'au bout des terrains retaillés, puis les mêmes anneaux qu'ailleurs. */
const dense = (reach: number) => [...Array.from({ length: Math.ceil(reach / 2) }, (_, i) => i * 2), ...RINGS.filter((r) => r >= reach)]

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

  const grass = new THREE.Color(0x1f3f4c), dry = new THREE.Color(0x3a2a5c), asphalt = new THREE.Color(0x1d2236), snow = new THREE.Color(0x8fa6d8), c = new THREE.Color()
  const height = ([ex, ez, dx, dz]: number[], d: number) => {
    const x = ex + dx * d, z = ez + dz * d
    return levelRoad(x, z, lerp(terrainHeight(clamp(ex, x0, x1), clamp(ez, z0, z1)), farHeight(x, z), smoothstep(0, 60, d)))
  }
  /** Une portion du tour, avec ses anneaux. Aux deux bouts d'une portion fine, on suit la maille large : les bords se touchent. */
  const part = (from: number, to: number, rings: number[]) => {
    const n = to - from + 1, k = rings.length, pos = new Float32Array(n * k * 3), col = new Float32Array(n * k * 3), rnd = seeded(29)
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
      const at = rim[from + i], d = rings[j], x = at[0] + at[2] * d, z = at[1] + at[3] * d, o = (i * k + j) * 3
      let y: number
      if (rings !== RINGS && (i === 0 || i === n - 1)) {
        const r = RINGS.filter((r) => r <= d).length - 1, a = RINGS[r], b = RINGS[r + 1] ?? a + 1
        y = d === a ? height(at, a) : lerp(height(at, a), height(at, b), (d - a) / (b - a))
      } else y = height(at, d)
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
    if (rings === RINGS) m.frustumCulled = false
    return m
  }
  const at = (x: number, z: number) => rim.findIndex((r) => r[0] === x && r[1] === z && r[3] === 0), [w, e] = LAND
  const cuts = [at(x1, e.z0), at(x1, e.z1), at(x0, w.z1), at(x0, w.z0)], [a, b, c2, d] = cuts
  return [part(0, a, RINGS), part(a, b, dense(e.x1 - x1 + 4)), part(b, c2, RINGS), part(c2, d, dense(x0 - w.x0 + 4)), part(d, rim.length - 1, RINGS)]
}
