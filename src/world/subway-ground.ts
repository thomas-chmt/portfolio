import { levelRoad } from './circuit-ground'
import { clamp, wrapAngle } from './math'
import type { Dir, Solid } from './solids'

/**
 * Le métro : du lac gelé au nord jusqu'aux docks, par le centre-ville et le départ du circuit. Quatre stations sur des lignes droites,
 * et entre elles un tunnel à voie unique qui tourne sous la baie : on peut y rouler, au ralenti, avec des niches pour laisser passer la rame.
 * Rien que des formes, sans Three.js : le terrain, la physique et le dessin lisent le même plan.
 * Le quai est au niveau de la salle d'arcade ; la voie est à peine plus basse, on en sort en roulant.
 */
export const SUB = { floor: -18, bed: -18.28, roof: -10.5, clear: 7.5, half: 2.5 }

// --- La ligne : des segments droits, raccordés par des arcs de cercle [x, z, rayon]
const CORNERS: [number, number, number][] = [[-83.5, -566, 0], [-83.5, 120, 50], [-130, 175, 50], [-130, 330, 62], [-10, 330, 50], [35, 227, 50], [252, 227, 0]]
export interface LinePoint { x: number; z: number; yaw: number }
/** Un point tous les mètres. */
export const line: LinePoint[] = []
{
  const fine: [number, number][] = []
  CORNERS.forEach(([x, z, r], i) => {
    const a = CORNERS[i - 1], b = CORNERS[i + 1]
    if (!a || !b) { fine.push([x, z]); return }
    const l0 = Math.hypot(x - a[0], z - a[1]), l1 = Math.hypot(b[0] - x, b[1] - z), u = [(x - a[0]) / l0, (z - a[1]) / l0], v = [(b[0] - x) / l1, (b[1] - z) / l1]
    const turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]), side = Math.sign(turn), t = r * Math.tan(Math.abs(turn) / 2)
    const cx = x - u[0] * t - u[1] * side * r, cz = z - u[1] * t + u[0] * side * r, from = Math.atan2(z - u[1] * t - cz, x - u[0] * t - cx)
    for (let k = 0; k <= 60; k++) { const p = from + (turn * k) / 60; fine.push([cx + Math.cos(p) * r, cz + Math.sin(p) * r]) }
  })
  let left = 0
  for (let i = 0; i < fine.length - 1; i++) {
    const [ax, az] = fine[i], [bx, bz] = fine[i + 1], l = Math.hypot(bx - ax, bz - az)
    while (left < l) { line.push({ x: ax + ((bx - ax) * left) / l, z: az + ((bz - az) * left) / l, yaw: 0 }); left++ }
    left -= l
  }
  line.forEach((p, i) => { const a = line[Math.max(0, i - 1)], b = line[Math.min(line.length - 1, i + 1)]; p.yaw = Math.atan2(b.x - a.x, b.z - a.z) })
}
export const LINE = line.length - 1
/** Un point de la ligne, à `d` mètres à gauche de l'axe. Passé un bout, elle continue tout droit. */
export function lineAt(s: number, d = 0) {
  const i = clamp(Math.floor(s), 0, LINE - 1), k = s - i, a = line[i], b = line[i + 1], yaw = a.yaw + wrapAngle(b.yaw - a.yaw) * clamp(k, 0, 1)
  return { x: a.x + (b.x - a.x) * k + Math.cos(yaw) * d, z: a.z + (b.z - a.z) * k - Math.sin(yaw) * d, yaw }
}

// --- Les stations : la voie à droite, le quai à gauche. `s0`, `s1` : leur étendue le long de la ligne
export type Style = 'lake' | 'city' | 'start' | 'docks'
export interface Station { style: Style; name: string; s0: number; s1: number; /** Largeur du quai. */ wide: number }
/** Abscisse du point de la ligne le plus proche. */
const sOf = (x: number, z: number) => { let best = 0, d = Infinity; line.forEach((p, i) => { const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < d) { d = e; best = i } }); return best }
const station = (style: Style, name: string, a: [number, number], b: [number, number], wide: number): Station => ({ style, name, s0: sOf(...a), s1: sOf(...b), wide })
export const STATIONS: Station[] = [
  station('lake', 'the ice lake', [-83.5, -476], [-83.5, -440], 14), station('city', 'the city', [-83.5, -84], [-83.5, -44], 20),
  station('start', 'the circuit', [-130, 206], [-130, 246], 14), station('docks', 'the docks', [72, 227], [112, 227], 14),
]
interface Rect { x0: number; x1: number; z0: number; z1: number }
/** Le rectangle au sol entre deux abscisses et deux écarts, sur une ligne droite. */
export function rectOf(s0: number, s1: number, d0: number, d1: number): Rect {
  const a = lineAt(s0, d0), b = lineAt(s1, d1), r = (v: number) => Math.round(v * 2) / 2
  return { x0: r(Math.min(a.x, b.x)), x1: r(Math.max(a.x, b.x)), z0: r(Math.min(a.z, b.z)), z1: r(Math.max(a.z, b.z)) }
}
export const roomOf = (t: Station) => rectOf(t.s0, t.s1, -SUB.half, SUB.half + t.wide)
const HALLS = STATIONS.map(roomOf)
/** Le fond du hall du lac, au pied de sa rampe. */
export const LAKE_HALL: Rect = { x0: -67, x1: -54, z0: -476, z1: -450 }
/** Les niches du tunnel [début, fin], côté quai : on s'y range quand la rame arrive. */
export const NICHE = { deep: 3, long: 6 }
export const NICHES: [number, number][] = []
for (let s = 130; s < LINE - 90; s += 42) {
  const straight = Math.abs(wrapAngle(line[s].yaw - line[s + NICHE.long].yaw)) < 0.001
  if (straight && !STATIONS.some((t) => s > t.s0 - 14 && s < t.s1 + 8)) NICHES.push([s, s + NICHE.long])
}

/** Les rampes : `top` à la surface (altitude `y`), `foot` sur le quai, à ciel ouvert de `top` à `open`, le long de `axis`. Alignées sur la grille de 1 m. */
export interface Way extends Rect { axis: 'x' | 'z'; top: number; foot: number; open: number; y: number }
const way = (axis: 'x' | 'z', a0: number, a1: number, top: number, foot: number, open: number, y: number): Way =>
  axis === 'z' ? { axis, x0: a0, x1: a1, z0: Math.min(top, foot), z1: Math.max(top, foot), top, foot, open, y } : { axis, z0: a0, z1: a1, x0: Math.min(top, foot), x1: Math.max(top, foot), top, foot, open, y }
/** Dans l'ordre des stations. */
export const WAYS: Way[] = [
  way('z', -62, -54, -398, -450, -416, 3), way('z', -69, -61, 2, -44, -13, 0),
  way('z', -127, -119, 294, 246, 278, levelRoad(-123, 294, 0)), way('x', 214, 222, 160, 112, 144, 0),
]
export const wayHeight = (w: Way, x: number, z: number) => w.y + ((SUB.floor - w.y) * ((w.axis === 'z' ? z : x) - w.top)) / (w.foot - w.top)

// --- Recherche rapide : des cases de 8 m, avec les points de la ligne qui les touchent
const CELL = 8, cells = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)
const mark = (x: number, z: number) => { const k = key(x, z); if (!cells.has(k)) cells.set(k, []); return cells.get(k)! }
for (const r of [...HALLS, LAKE_HALL, ...WAYS]) for (let x = r.x0; ; x = Math.min(r.x1, x + 4)) { for (let z = r.z0; ; z = Math.min(r.z1, z + 4)) { mark(x, z); if (z >= r.z1) break } if (x >= r.x1) break }
line.forEach((_, i) => { for (const d of [-3, 0, 3, 6]) { const p = lineAt(i, d), at = mark(p.x, p.z); if (at[at.length - 1] !== i) at.push(i) } })
const inside = (r: Rect, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1
/** Où l'on est par rapport à la voie : l'abscisse, et l'écart à gauche de l'axe. */
export function onLine(x: number, z: number): { s: number; d: number } | null {
  const st = HALLS.findIndex((r) => inside(r, x, z))
  if (st >= 0) { const t = STATIONS[st], a = lineAt(t.s0), sx = Math.sin(a.yaw), cz = Math.cos(a.yaw), dx = x - a.x, dz = z - a.z; return { s: t.s0 + dx * sx + dz * cz, d: dx * cz - dz * sx } }
  let best = 49, at = -1
  for (const i of cells.get(key(x, z)) ?? []) { const p = line[i], e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < best) { best = e; at = i } }
  if (at < 0) return null
  const p = line[at], dx = x - p.x, dz = z - p.z
  return { s: at + dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw), d: dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw) }
}
/** La station où l'on se trouve, ou -1. */
export const stationAt = (x: number, z: number) => (cells.has(key(x, z)) ? HALLS.findIndex((r) => inside(r, x, z)) : -1)
/** La rampe à cet endroit. */
export const wayAt = (x: number, z: number) => WAYS.find((w) => inside(w, x, z))
/** Altitude du sol du métro, ou `null` en dehors. */
export function subwayHeight(x: number, z: number): number | null {
  if (!cells.has(key(x, z))) return null
  if (HALLS.some((r) => inside(r, x, z))) return Math.abs(onLine(x, z)!.d) <= SUB.half ? SUB.bed : SUB.floor
  if (inside(LAKE_HALL, x, z)) return SUB.floor
  const w = wayAt(x, z)
  if (w) return wayHeight(w, x, z)
  const q = onLine(x, z)
  if (!q || q.d < -SUB.half || q.s < 0 || q.s > LINE) return null
  if (q.d <= SUB.half) return SUB.bed
  return q.d <= SUB.half + NICHE.deep && NICHES.some(([a, b]) => q.s >= a && q.s <= b) ? SUB.floor : null
}
export const inSubway = (x: number, z: number) => subwayHeight(x, z) !== null
export const inSubwayPit = (x: number, z: number) => cells.has(key(x, z)) && WAYS.some((w) => inside(w, x, z) && (w.axis === 'z' ? z : x) >= Math.min(w.top, w.open) && (w.axis === 'z' ? z : x) <= Math.max(w.top, w.open))
/** Plafond : plat dans les salles, parallèle à la pente dans les rampes, jamais plus haut que `lid`. `null` en dehors. */
export function subwayRoof(x: number, z: number, lid: number): number | null {
  if (!cells.has(key(x, z))) return null
  if (HALLS.some((r) => inside(r, x, z)) || inside(LAKE_HALL, x, z)) return SUB.roof
  const w = wayAt(x, z)
  return w ? Math.min(lid, wayHeight(w, x, z) + SUB.clear) : SUB.roof
}

/** Les marquises : une dalle sur quatre poteaux, au-dessus du fond de chaque bouche. */
export const CANOPY = WAYS.map((w) => {
  const a = w.open - 0.6, b = w.open + 5.4, [c, d] = w.axis === 'z' ? [w.x0 - 1.2, w.x1 + 0.9] : [w.z0 - 1.2, w.z1 + 0.9]
  const r = w.axis === 'z' ? { x0: c, x1: d, z0: a, z1: b } : { x0: a, x1: b, z0: c, z1: d }
  return { ...r, y: w.y + 5.2, base: w.y - 1, posts: [[r.x0 + 0.5, r.z0 + 0.6], [r.x1 - 0.5, r.z0 + 0.6], [r.x0 + 0.5, r.z1 - 0.6], [r.x1 - 0.5, r.z1 - 0.6]] }
})
/** Bancs, contre le mur du fond de chaque quai : [x0, x1, z0, z1, hauteur]. */
export const BENCHES = STATIONS.flatMap((t) => [0.18, 0.34].map((k) => {
  const s = t.s0 + (t.s1 - t.s0) * k, r = rectOf(s, s + 4, SUB.half + t.wide - 1.1, SUB.half + t.wide - 0.3)
  return [r.x0, r.x1, r.z0, r.z1, 0.5] as [number, number, number, number, number]
}))

/** Appelé par layout.ts : ce qu'on peut heurter, et les bandes qui aident à remonter. */
export function subwayWorks(
  add: (kind: Solid['kind'], x: [number, number], z: [number, number], base: number, top: number, color: number, dir?: Dir, extra?: Partial<Solid>) => void,
  boosts: { x0: number; x1: number; z0: number; z1: number; y: number; dir: Dir; speed: number }[], coral: number, concrete: number,
) {
  for (const [i, w] of WAYS.entries()) {
    // Un parapet sur trois côtés
    const lo = w.y - 0.8, hi = w.y + 0.9, c = i ? coral : concrete, a: [number, number] = [w.open - 0.4, w.top]
    for (const side of w.axis === 'z' ? [[w.x0 - 0.4, w.x0], [w.x1, w.x1 + 0.4]] : [[w.z0 - 0.4, w.z0], [w.z1, w.z1 + 0.4]]) {
      if (w.axis === 'z') add('box', side as [number, number], a, lo, hi, c); else add('box', a, side as [number, number], lo, hi, c)
    }
    if (w.axis === 'z') add('box', [w.x0, w.x1], [w.open - 0.4, w.open], lo, hi, c); else add('box', [w.open - 0.4, w.open], [w.z0, w.z1], lo, hi, c)
    for (let t = w.foot + 4; t + 5 < w.top - 2; t += 6) {
      const [x, z] = w.axis === 'z' ? [[w.x1 - 4.2, w.x1 - 0.8], [t, t + 5]] : [[t, t + 5], [w.z0 + 0.8, w.z0 + 4.2]]
      boosts.push({ x0: x[0], x1: x[1], z0: z[0], z1: z[1], y: wayHeight(w, x[0] + 1.7, z[0] + 2.5), dir: w.axis === 'z' ? '+z' : '+x', speed: 13 })
    }
  }
  for (const c of CANOPY) {
    add('box', [c.x0, c.x1], [c.z0, c.z1], c.y, c.y + 0.4, 0, '+x', { hidden: true, thick: 0.4 })
    for (const [x, z] of c.posts) add('box', [x - 0.2, x + 0.2], [z - 0.2, z + 0.2], c.base, c.y, 0, '+x', { hidden: true })
  }
  for (const [x0, x1, z0, z1, h] of BENCHES) add('box', [x0, x1], [z0, z1], SUB.floor, SUB.floor + h, 0, '+x', { hidden: true })
}
/** Pas de sapin devant la bouche du lac. */
export const LAKE_WAY = { x0: -66, x1: -50, z0: -418, z1: -384 }
