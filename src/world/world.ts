import { posts, solids } from './layout'
import { solidHeight, underside, type Solid } from './solids'
import { hitsRail, inTunnel, roadUnder } from './circuit-ground'
import { hollowAt, terrainHeight } from './terrain'
import { inTown, trunks } from './town'

/** Modules et troncs rangés par cases de 16 m : la map peut grandir sans ralentir la physique. */
const CELL = 16, key = (x: number, z: number) => Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)
const NONE: never[] = []
function index<T>(list: T[], reach: (o: T) => [number, number, number, number]) {
  const cells = new Map<number, T[]>()
  for (const o of list) {
    const [x0, x1, z0, z1] = reach(o)
    for (let i = Math.floor(x0 / CELL); i <= Math.floor(x1 / CELL); i++) for (let j = Math.floor(z0 / CELL); j <= Math.floor(z1 / CELL); j++) {
      const k = i * 1000 + j
      if (!cells.has(k)) cells.set(k, [])
      cells.get(k)!.push(o)
    }
  }
  return cells
}
const solidCells = index<Solid>(solids, (s) => [s.x0, s.x1, s.z0, s.z1])
const postCells = index<{ x: number; z: number; y: number; r: number }>([...posts, ...trunks], (p) => [p.x - 1, p.x + 1, p.z - 1, p.z + 1])
const solidsAt = (x: number, z: number): Solid[] => solidCells.get(key(x, z)) ?? NONE

/** Hauteur libre nécessaire pour passer sous un module. */
export const HEAD = 1.7

/**
 * Altitude du sol en un point : la seule source de vérité de la physique.
 * `y` = altitude de celui qui demande : ce qui passe assez haut au-dessus de lui (pont, plafond) est ignoré.
 * Sans `y`, on obtient la surface la plus haute.
 */
export function groundHeight(x: number, z: number, y = Infinity, head = HEAD): number {
  let g = terrainHeight(x, z)
  const h = hollowAt(x, z, y)
  if (h && (h.open || h.roof >= y + (h.roof > 0 ? 0.2 : head))) g = h.floor
  // La piste : une surface à part, posée sur le relief ; on peut être dessous
  const r = roadUnder(x, z)
  if (r && r.y > g && r.y - 0.5 < y + head && !inTunnel(r.s)) g = r.y
  for (const s of solidsAt(x, z)) {
    if (s.top <= g || x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue
    const h = solidHeight(s, x, z)
    if (h > g && underside(s, h) < y + head) g = h
  }
  return g
}

/** Dessous du premier module au-dessus de `y` (Infinity à ciel ouvert). */
export function ceilingHeight(x: number, z: number, y: number): number {
  const h = hollowAt(x, z, y)
  let c = h && !h.open && y < h.roof ? h.roof : Infinity
  for (const s of solidsAt(x, z)) {
    if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue
    const u = underside(s, solidHeight(s, x, z))
    if (u > y && u < c) c = u
  }
  return c
}

/** Vrai si ce point est dans la matière. */
export function insideSolid(x: number, y: number, z: number, margin = 0): boolean {
  const h = hollowAt(x, z, y)
  if (!h) { if (terrainHeight(x, z) > y - margin) return true }
  else if (h.floor > y - margin || (!h.open && y > h.roof - margin && terrainHeight(x, z) > y - margin)) return true
  for (const s of solidsAt(x, z)) {
    if (s.top < y - margin || x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) continue
    const h = solidHeight(s, x, z)
    if (y < h + margin && y > underside(s, h) - margin) return true
  }
  return !!inTown(x, y, z, margin)
}

/** Vrai si un tronc, un lampadaire, un muret du circuit ou un immeuble de sa ville occupe ce point. */
export function hitsPost(x: number, y: number, z: number): boolean {
  if (hitsRail(x, y, z) || inTown(x, y + 0.4, z, 0.2)) return true
  for (const p of postCells.get(key(x, z)) ?? NONE) {
    const r = p.r + 0.22
    if (Math.abs(p.x - x) < r && Math.abs(p.z - z) < r && y < p.y + 4 && y > p.y - 1.5 && (p.x - x) ** 2 + (p.z - z) ** 2 < r * r) return true
  }
  return false
}
