import { inTunnel, levelRoad, roadUnder, TUBE } from './circuit-ground'
import { islandHeight, onIsland } from './island-ground'
import { boreMouth, boreRoof, BORES, boreAt, carve, cover, rampDeck } from './landing'
import { clamp, lerp, smoothstep } from './math'
import { edgeDist, inSea, SEABED, SLIPS, WATER } from './plan'
import { inSubwayPit, subwayHeight, subwayRoof } from './subway-ground'
import { blendSnow, onSnowGrid, snowHeight } from './snow-ground'
import { levelGames } from './games-ground'
import { cityGround, HIGH, levelStreets, paved } from './streets'

/** Terrain naturel : grille de 1 m, échantillonnée par triangle comme le mesh affiché. */
export const TERRAIN = { x0: -230, x1: 380, z0: -200, z1: 480 }
/** Jusqu'où va la montagne telle qu'on la connaît ; au-delà, elle se fond dans le décor lointain. */
export const CORE = 130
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

function peaks(x: number, z: number) {
  const ridge = (v: number) => 1 - Math.abs(Math.sin(v))
  const a = ridge(x * 0.013 + Math.sin(z * 0.011) * 1.4 + 0.4), b = ridge(z * 0.017 + x * 0.006 + 1.1), c = ridge(x * 0.041 - z * 0.029)
  return 42 + 62 * a * (0.45 + 0.55 * b) + 13 * c
}
/** Altitude du décor lointain : une chaîne de montagnes au nord, la ville partout ailleurs. */
export const farHeight = (x: number, z: number) => peaks(x, z) * smoothstep(-150, -300, z) * (1 - 0.75 * smoothstep(300, 520, Math.abs(x)))

/** À l'ouest, la montagne descend le long de la méga rampe : la piste est posée à son flanc, les tours sur sa crête. Elle finit avant le circuit. */
function westHill(x: number, z: number) {
  const u = -x, old = smoothstep(92, 122, u) * 15, k = smoothstep(-72, -26, z)
  if (k <= 0) return old
  const soft = (t: number) => (t = clamp(t, 0, 1), 0.55 * t + 0.45 * t * t * (3 - 2 * t))
  const edge = Math.max(0, Math.min(8.2, rampDeck(z) - 1.5)), fall = 1 - smoothstep(36, 101, z)
  // La crête, en dents : deux sommets, un col entre les deux
  const crest = Math.max(edge, (18.5 + 2.6 * Math.sin(z * 0.115 + 0.6) + 1.4 * Math.sin(z * 0.27 + u * 0.1)) * fall)
  const side = u < 103 ? edge * soft((u - 92.5) / 10.5) : edge + (crest - edge) * soft((u - 103) / 15.5)
  // Des arêtes et des creux qui descendent vers la piste
  const rough = (1 - Math.abs(Math.sin(z * 0.16 + Math.sin(u * 0.3) * 0.5))) * 2.4 - 0.9
  return lerp(old, side + rough * smoothstep(104, 110, u) * (1 - smoothstep(116, 120, u)) * fall, k)
}
/** La montagne au nord ; elle s'efface au niveau de la place. */
function mountain(x: number, z: number) {
  const noise = Math.sin(x * 0.11 + 1.3) * Math.cos(z * 0.09) * 1.3 + Math.sin(x * 0.23 + z * 0.19) * 0.6
  const m = clamp((-62 - z) / 108, 0, 1)
  // Sous la place haute le terrain redescend à 0 : il est caché par la dalle.
  let y = 5.95 * smoothstep(-50, -58, z)
  if (z < -58) y = 5.95 + 34 * smoothstep(0, 1, m) + noise * clamp((-64 - z) / 14, 0, 1)
  // Rebord de chaque côté, pour garder le joueur dans la map sans mur invisible brutal.
  // À l'est de la place, c'est le quartier du casino : il n'y en a qu'au pied de la montagne.
  y += x > 0 ? smoothstep(92, 122, x) * smoothstep(-46, -64, z) * (15 + noise) : westHill(x, z) + smoothstep(92, 122, -x) * smoothstep(-4, -34, z) * noise
  return blendSnow(x, z, y)
}
/** Le terrain d'origine, avant tout ce qu'on y a creusé, partout autour de la map. */
export function landHeight(x: number, z: number) {
  if (z > 0 && x > -92) return 0
  const e = clamp(x, -CORE, CORE), y = z > 0 ? westHill(e, z) : z < TERRAIN.z0 ? snowHeight(e, z) : mountain(e, z)
  return e === x ? y : lerp(y, farHeight(x, z), smoothstep(0, 60, Math.abs(x - e)))
}

/** Le long de la descente aux docks, rien ne dépasse du plateau, puis tout descend avec la rue, sans remblai ; le tunnel du circuit garde sa couverture. */
function docksSide(x: number, z: number) {
  if (x < 226 || z < 96 || z > 194) return Infinity
  const fall = z < 144 ? lerp(0, 0.9, smoothstep(126, 144, z)) : z < 154 ? lerp(0.9, 3.4, (z - 144) / 10) : z < 162 ? lerp(3.4, 6.6, (z - 154) / 8) : z < 174 ? lerp(6.6, 10.2, (z - 162) / 12) : lerp(10.2, 13.9, clamp((z - 174) / 14, 0, 1))
  return HIGH.y + 3 * (1 - smoothstep(96, 112, z)) - fall * smoothstep(254, 268, x + (z - 144) * 0.35) + 0.7 * smoothstep(0, 3, fall)
}

function rawHeight(x: number, z: number) {
  const far = landHeight(x, z)
  let y = z > -90 ? Math.max(far, cityGround(x, z, far)) : far
  y = Math.min(levelRoad(x, z, y), docksSide(x, z))
  y = levelGames(x, z, levelStreets(x, z, y))
  y = carve(x, z, y)
  if (!roadUnder(x, z)) y = cover(x, z, y)
  if (z < 200) return y
  for (const s of SLIPS) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return lerp(Math.max(0, y), SEABED + 1.4, (z - s.z0) / (s.z1 - s.z0))
  // Le long de la piste, le bord du quai est dessiné et roulé à part : le terrain plonge juste dessous
  return inSea(x, z) || (x < -70 && inSea(x + 1.6, z)) ? SEABED : y
}

export const heights = new Float32Array(NX * NZ)
/** Distance à l'axe de la piste (8 = loin, 9 = hors de la map) ; le bord net est calculé au pixel. */
export const trailDist = new Float32Array(NX * NZ).fill(8)
/** Bitume ou herbe : 4 au bord d'une rue, plus dedans, moins dehors ; 0 loin de tout. Le bord, lui aussi, est net au pixel. */
export const asphalt = new Float32Array(NX * NZ)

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
    if (z > -72 && z < 300) asphalt[j * NX + i] = clamp(4 + paved(x, z), 0, 8)
    if (edgeDist(x, z) < -12) trailDist[j * NX + i] = 9
    heights[j * NX + i] = y
  }
}

// Au bord nord, hors de la montagne, la jupe du décor (outskirts.ts) n'a que quelques points : on suit ses droites, sinon on verrait une fente
{
  const RINGS = [0, 3, 7, 13, 21, 31, 44, 60, 80, 105, 136, 175, 225, 290], fix = (x: number, k: number) => {
    const d = Math.abs(x) - CORE, both = [...new Set([...RINGS, TERRAIN.x1 - CORE, -TERRAIN.x0 - CORE, ...RINGS.flatMap((r) => [r + TERRAIN.x1 - CORE, r - TERRAIN.x0 - CORE])])].sort((a, b) => a - b), i = both.findIndex((r) => r > d), a = both[i - 1], b = both[i], s = Math.sign(x)
    heights[k] = lerp(landHeight(s * (CORE + a), TERRAIN.z0), landHeight(s * (CORE + b), TERRAIN.z0), (d - a) / (b - a))
  }
  for (let i = 0; i < NX; i++) { const x = TERRAIN.x0 + i; if (Math.abs(x) > CORE) fix(x, i) }
}

export function terrainHeight(x: number, z: number) {
  if (onIsland(x, z)) return islandHeight(x, z)
  if (onSnowGrid(z)) return Math.abs(x) <= CORE ? snowHeight(x, z) : landHeight(x, z)
  const fx = clamp(x - TERRAIN.x0, 0, NX - 1.001)
  const fz = clamp(z - TERRAIN.z0, 0, NZ - 1.001)
  const i = Math.floor(fx), j = Math.floor(fz)
  const u = fx - i, v = fz - j
  const a = heights[j * NX + i], b = heights[j * NX + i + 1]
  const c = heights[(j + 1) * NX + i], d = heights[(j + 1) * NX + i + 1]
  // Même diagonale que dans le mesh (b-c).
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)
}

/** Le dessous de la dalle sur laquelle la ville est posée : là où elle est creusée, le terrain va de `ROOF` à la surface. */
export const ROOF = -1.2

/** Ce qui est creusé quelque part : son sol, son plafond (`roof`), et s'il est à ciel ouvert. */
export interface Hollow { floor: number; roof: number; open: boolean }
const hollow: Hollow = { floor: 0, roof: 0, open: false }
const dug = (floor: number, roof: number, open: boolean) => { hollow.floor = floor; hollow.roof = roof; hollow.open = open; return hollow }
/**
 * Le creux à la verticale de (x, z), ou `null` là où la terre est pleine. À un endroit où deux se superposent, `y` décide :
 * les tunnels de la colline sont au niveau des rues, le métro bien plus bas. L'objet rendu est réutilisé d'un appel à l'autre.
 */
export function hollowAt(x: number, z: number, y = Infinity): Hollow | null {
  const r = roadUnder(x, z)
  // Deux mètres de plus à chaque bouche : la grille du relief y monte déjà
  if (r && inTunnel(r.s, 2)) return dug(r.y, r.y + TUBE.height, false)
  for (const b of BORES) if (x > b.x0 && x < b.x1 && z > b.from && z < b.to && !(r && z > b.z1)) {
    const floor = b.floor(z), open = z < b.z0 || z > b.z1
    if (y > floor - 3) return dug(floor, open ? Infinity : boreRoof(b, z), open)
  }
  const floor = subwayHeight(x, z)
  return floor === null ? null : dug(floor, subwayRoof(x, z, ROOF) ?? ROOF, inSubwayPit(x, z))
}
/** Les trous du relief dessiné : les rampes à ciel ouvert, et l'entrée des tunnels. */
export function holed(x: number, z: number) {
  const b = boreAt(x, z)
  return b ? boreMouth(b, z) : inSubwayPit(x, z)
}

export const terrainGrid = { NX, NZ }
export { WATER }
