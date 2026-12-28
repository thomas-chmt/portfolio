import * as THREE from 'three'
import { seeded, smoothstep } from './math'
import { edgeDist } from './plan'
import { SNOW } from './snow-ground'
import { farHeight, landHeight, TERRAIN, terrainHeight } from './terrain'

/** Tout ce qu'il y a autour de la map, et qu'on ne fait que regarder : la ville continue de tous les côtés, une chaîne de montagnes ferme le nord. */

/** Vrai si une tour peut être plantée là : sur du plat, hors de la map. */
export const buildable = (x: number, z: number, r: number) => edgeDist(x, z) < -r - 74 && farHeight(x, z) < 12

const RINGS = [0, 3, 7, 13, 21, 31, 44, 60, 80, 105, 136, 175, 225, 290, 370, 470, 600]
/** Au nord, le terrain est plus étroit : ses anneaux passent aussi par ceux du sud, pour que les deux jupes se touchent. */
const NORTH = [...new Set([...RINGS, ...RINGS.flatMap((r) => [r + TERRAIN.x1 - SNOW.x1, r + SNOW.x0 - TERRAIN.x0])])].sort((a, b) => a - b)

/** La jupe du terrain : son bord est repris point par point, puis étiré vers l'extérieur. Aucune fente possible. */
export function outskirts(ground: THREE.Material) {
  const grass = new THREE.Color(0x1f3f4c), dry = new THREE.Color(0x3a2a5c), asphalt = new THREE.Color(0x1d2236), snow = new THREE.Color(0x8fa6d8), c = new THREE.Color()
  /** Une portion du tour : [x, z, direction vers l'extérieur], avec ses anneaux. */
  const part = (rim: [number, number, number, number][], rings: number[]) => {
    const n = rim.length, k = rings.length, pos = new Float32Array(n * k * 3), col = new Float32Array(n * k * 3), rnd = seeded(29)
    for (let i = 0; i < n; i++) for (let j = 0; j < k; j++) {
      const [ex, ez, dx, dz] = rim[i], d = rings[j], x = ex + dx * d, z = ez + dz * d, o = (i * k + j) * 3, y = d ? landHeight(x, z) : terrainHeight(ex, ez)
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
    g.setAttribute('trailDist', new THREE.BufferAttribute(new Float32Array(n * k).fill(9), 1))
    g.setAttribute('asphalt', new THREE.BufferAttribute(new Float32Array(n * k), 1))
    g.setIndex(idx)
    g.computeVertexNormals()
    return new THREE.Mesh(g, ground)
  }
  const corner = (x: number, z: number, from: number) => Array.from({ length: 13 }, (_, i): [number, number, number, number] => { const a = from + ((i + 1) / 14) * (Math.PI / 2); return [x, z, Math.cos(a), Math.sin(a)] })
  const run = (a: number, b: number, at: (v: number) => [number, number, number, number]) => Array.from({ length: Math.abs(b - a) + 1 }, (_, i) => at(a + Math.sign(b - a) * i))
  const { x0, x1, z0, z1 } = TERRAIN, s = SNOW
  // Au nord de la grille, la vallée enneigée ; ses deux côtés passent derrière la ville
  const north = [...run(s.z1, s.z0, (z) => [s.x0, z, -1, 0]), ...corner(s.x0, s.z0, Math.PI), ...run(s.x0, s.x1, (x) => [x, s.z0, 0, -1]), ...corner(s.x1, s.z0, -Math.PI / 2), ...run(s.z0, s.z1, (z) => [s.x1, z, 1, 0])]
  const south = [...run(z0, z1, (z) => [x1, z, 1, 0]), ...corner(x1, z1, 0), ...run(x1, x0, (x) => [x, z1, 0, 1]), ...corner(x0, z1, Math.PI / 2), ...run(z1, z0, (z) => [x0, z, -1, 0])]
  return [part(north, NORTH), part(south, RINGS)]
}
