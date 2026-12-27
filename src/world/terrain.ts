import { islandHeight, onIsland } from './island-ground'
import { boreMouth, BORE, carve, inBore } from './landing'
import { clamp, lerp, smoothstep } from './math'
import { grade, roadAt } from './pass'
import { levelRoad } from './rainbow-ground'
import { inSubwayPit, subwayHeight, subwayRoof } from './subway-ground'
import { blendSnow, onSnowGrid, snowHeight } from './snow-ground'

/** Terrain naturel : grille de 1 m, échantillonnée par triangle comme le mesh affiché. */
export const TERRAIN = { x0: -130, x1: 130, z0: -200, z1: 330 }
/** Bord du quai, niveau de la mer. */
export const QUAY = 262, WATER = -0.8
/** La baie où navigue le catamaran, fermée par des tours. */
export const BAY = { x: 108, z1: 402 }
/** Le front de mer : des parcelles de `lot` mètres, chacune plus ou moins avancée dans l'eau. Les façades sont dans neon.ts. */
export const SHORE = { lot: 26, side: 116, south: 604 }
/** Retrait de la parcelle `i` d'un côté du port (0 : ouest, 1 : est, 2 : sud). */
export const setback = (side: number, i: number) => [0, 9, 3, 12, 6, 1, 11, 4][(i * 5 + side * 3 + ((i * i) >> 1)) & 7]
/** Là où le catamaran peut aller : la baie, puis le large autour de l'île, jusqu'au pied des immeubles. */
export const inSea = (x: number, z: number) => {
  if (z <= BAY.z1) return Math.abs(x) <= BAY.x
  const { lot, side, south } = SHORE, near = (s: number, v: number) => Math.min(setback(s, Math.floor((v - 5) / lot)), setback(s, Math.floor((v + 5) / lot)))
  return Math.abs(x) < side - 5 + near(x < 0 ? 0 : 1, z) && z < south - 5 + near(2, x + 520)
}
/** Le col : la route qui relie le pont au port, par-dessus la crête. */
export const PASS_X = 47.5
const NX = TERRAIN.x1 - TERRAIN.x0 + 1
const NZ = TERRAIN.z1 - TERRAIN.z0 + 1

export const SUMMIT_Y = 40

/** Tracé de la descente VTT, du sommet jusqu'à la place haute. */
const TRAIL_CTRL: [number, number][] = [
  [-8, -172], [14, -166], [40, -154], [44, -138], [20, -128], [-22, -124],
  [-46, -112], [-40, -96], [-10, -91], [22, -88], [30, -76], [14, -66], [4, -56],
]

export interface TrailPoint { x: number; z: number; s: number }

function catmull(p0: number, p1: number, p2: number, p3: number, t: number) {
  return 0.5 * (2 * p1 + (p2 - p0) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (3 * p1 - p0 - 3 * p2 + p3) * t ** 3)
}

export const trail: TrailPoint[] = []
{
  const c = TRAIL_CTRL
  let s = 0
  for (let i = 0; i < c.length - 1; i++) {
    const a = c[Math.max(0, i - 1)], b = c[i], d = c[i + 1], e = c[Math.min(c.length - 1, i + 2)]
    for (let k = 0; k < 40; k++) {
      const x = catmull(a[0], b[0], d[0], e[0], k / 40)
      const z = catmull(a[1], b[1], d[1], e[1], k / 40)
      const last = trail[trail.length - 1]
      if (last) s += Math.hypot(x - last.x, z - last.z)
      trail.push({ x, z, s })
    }
  }
}
export const TRAIL_LENGTH = trail[trail.length - 1].s

/** Bosses et tables : [abscisse de départ en m, type]. Uniquement dans les lignes droites (9-42, 84-150, 199-238 m). */
const TRAIL_FEATURES: [number, 'table' | 'rollers'][] = [[12, 'table'], [86, 'rollers'], [118, 'table'], [204, 'table']]

function trailHeight(s: number) {
  let y = lerp(SUMMIT_Y, 6, clamp(s / (TRAIL_LENGTH - 8), 0, 1))
  for (const [f, type] of TRAIL_FEATURES) {
    const d = s - f
    if (type === 'table' && d > 0 && d < 21) {
      y += 1.7 * (d < 8 ? (d / 8) ** 1.6 : d < 13 ? 1 : 1 - smoothstep(13, 21, d))
    } else if (type === 'rollers' && d > 0 && d < 28) {
      y += 0.8 * Math.sin((Math.PI * d) / 7) ** 2
    }
  }
  return y
}

/** Distance à la piste et abscisse du point le plus proche. */
export function trailAt(x: number, z: number) {
  let best = Infinity, s = 0
  for (const p of trail) {
    const d = (p.x - x) ** 2 + (p.z - z) ** 2
    if (d < best) { best = d; s = p.s }
  }
  return { dist: Math.sqrt(best), s }
}

function rawHeight(x: number, z: number) {
  const noise = Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09) * 1.3 + Math.sin(x * 0.23 + z * 0.19) * 0.6
  const m = clamp((-62 - z) / 108, 0, 1)
  // Sous la place haute le terrain redescend à 0 : il est caché par la dalle.
  let y = 5.95 * smoothstep(-50, -58, z)
  if (z < -58) y = 5.95 + 34 * smoothstep(0, 1, m) + noise * clamp((-64 - z) / 14, 0, 1)
  // Rebord tout autour, pour garder le joueur dans la map sans mur invisible brutal.
  const rim = smoothstep(92, 122, Math.abs(x)) * (1 - smoothstep(280, 326, z))
  // Crête entre la ville et le port, creusée par le col.
  const ridge = smoothstep(108, 138, z) * (1 - smoothstep(142, 174, z)) * (0.72 - 0.4 * Math.exp(-(((x - PASS_X) / 13) ** 2)))
  y += Math.max(rim, ridge) * (15 + noise)
  if (z > 90 && z < 200 && x > 20 && x < 90) y = grade(x, z, y)
  // La colline est taillée au bord de la réception de la méga rampe
  if (x < -60 && z > 20) y = Math.min(y, carve(x, z))
  y = blendSnow(x, z, y)
  y = levelRoad(x, z, y)
  // De chaque côté de la baie, la colline descend en pente douce jusque dans l'eau : c'est la cale du catamaran.
  // À l'est elle va plus loin, pour dépasser la plateforme.
  const slip = smoothstep(86, 94, Math.abs(x)) * (1 - (x > 0 ? smoothstep(322, 330, z) : smoothstep(278, 298, z)))
  return z > QUAY ? y - 4 * (1 - slip) : y
}

export const heights = new Float32Array(NX * NZ)
/** Distance à l'axe de la piste (8 = loin) ; le bord net est calculé au pixel. */
export const trailDist = new Float32Array(NX * NZ).fill(8)

for (let j = 0; j < NZ; j++) {
  for (let i = 0; i < NX; i++) {
    const x = TERRAIN.x0 + i, z = TERRAIN.z0 + j
    let y = rawHeight(x, z)
    if (z < -57 && x > -62 && x < 62) {
      const { dist, s } = trailAt(x, z)
      const w = 1 - smoothstep(2.6, 10, dist)
      if (w > 0) y = lerp(y, trailHeight(s) - 0.05, w)
      trailDist[j * NX + i] = Math.min(8, dist)
    }
    if (z > 90 && z < 200) trailDist[j * NX + i] = Math.min(8, roadAt(x, z).dist * 0.8)
    heights[j * NX + i] = y
  }
}

export function terrainHeight(x: number, z: number) {
  if (onIsland(x, z)) return islandHeight(x, z)
  if (onSnowGrid(z)) return snowHeight(x, z)
  const fx = clamp(x - TERRAIN.x0, 0, NX - 1.001)
  const fz = clamp(z - TERRAIN.z0, 0, NZ - 1.001)
  const i = Math.floor(fx), j = Math.floor(fz)
  const u = fx - i, v = fz - j
  const a = heights[j * NX + i], b = heights[j * NX + i + 1]
  const c = heights[(j + 1) * NX + i], d = heights[(j + 1) * NX + i + 1]
  // Même diagonale que dans le mesh (b-c).
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)
}

/**
 * Sous la ville : la salle d'arcade (`HALL`) et ses deux rampes (`SHAFTS`), côté place et côté port.
 * Chacune descend de `top` à `foot` (en z), à ciel ouvert de `top` à `open`.
 * Le terrain devient alors une dalle entre `ROOF` et la surface. Les trous sont alignés sur la grille de 1 m.
 */
export const HALL = { x0: -66, x1: 56, z0: 44, z1: 134, floor: -18 }
export interface Shaft { x0: number; x1: number; top: number; foot: number; open: number }
export const SHAFTS: Shaft[] = [{ x0: 8, x1: 20, top: 4, foot: 45, open: 18 }, { x0: -2, x1: 10, top: 202, foot: 133, open: 187 }]
/** Altitude de la rampe `s` en z. */
export const shaftHeight = (s: Shaft, z: number) => (HALL.floor * (z - s.top)) / (s.foot - s.top)
const within = (z: number, a: number, b: number) => (a < b ? z > a && z < b : z > b && z < a)
export const ROOF = -1.2
/** Plafond de ce qui passe sous terre à cet endroit : le tunnel des docks est au niveau de la rue, l'arcade bien plus bas. */
export const roofAt = (x: number, z: number) => (inBore(x, z) ? BORE.top : subwayRoof(x, z, ROOF) ?? ROOF)
export const inPit = (x: number, z: number) => boreMouth(x, z) || SHAFTS.some((s) => x > s.x0 && x < s.x1 && within(z, s.top, s.open)) || inSubwayPit(x, z)
/** Altitude du sol souterrain, ou `null` là où la terre est pleine. */
export function undergroundHeight(x: number, z: number): number | null {
  if (inBore(x, z)) return 0
  for (const s of SHAFTS) if (x > s.x0 && x < s.x1 && within(z, s.top, s.foot)) return shaftHeight(s, z)
  return x > HALL.x0 && x < HALL.x1 && z > HALL.z0 && z < HALL.z1 ? HALL.floor : subwayHeight(x, z)
}

export const terrainGrid = { NX, NZ }
