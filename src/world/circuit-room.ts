import { clamp } from './math'
import { inTunnel, LAP, onQuay, RAILS, reach, ROAD, road, roadPoint, roadUnder, wrapS, type OnRoad } from './circuit-ground'
import { groundHeight, insideSolid } from './world'

/**
 * La place autour de la piste, celle que montrent les barrières de lumière : tant qu'on est entre elles, tout est permis.
 * À l'intérieur des virages, la barrière longe le vibreur ; au port, le bord du quai. On glisse le long si on la frôle, on la traverse si on fonce
 * dedans : on est alors sorti. Ailleurs, on peut déborder du bitume jusqu'à `WIDE` mètres de l'axe quand la ville le permet. Seuls les immeubles arrêtent pour de bon.
 */
export const EDGE = ROAD.half + 1
const WIDE = 10.5
/** Un virage, à partir de cette courbure ; sa barrière commence `AHEAD` mètres avant et finit autant après. */
const BEND = 0.009, AHEAD = 9
const SIDES = [1, -1] as const
/** Ce qui borde la piste : rien (au-delà, on est sorti), une barrière de lumière, le bord de l'eau, un vrai mur. */
export const OPEN = 0, LIGHT = 1, WATERSIDE = 2, SOLID = 3

/** Pour chaque côté et chaque mètre : jusqu'où va la voiture (son milieu), et ce qui l'attend là. */
const rooms = SIDES.map((side) => {
  const inner = road.map((_, s) => { for (let k = -AHEAD; k <= AHEAD; k++) if (roadPoint(s + k).curve * side > BEND) return true; return false })
  const wall = new Uint8Array(LAP), raw = road.map((p, s) => {
    if (inTunnel(s, 2) || RAILS.some(([a, b, k]) => k === side && s > a - 2 && s < b + 2)) return EDGE
    if (onQuay(s, side)) { wall[s] = WATERSIDE; return inner[s] ? EDGE : Math.max(EDGE, reach(s, side) - 1) }
    let y = p.y
    for (let d = ROAD.half; d <= WIDE + 1.2; d += 0.3) {
      const x = p.x + Math.cos(p.yaw) * d * side, z = p.z - Math.sin(p.yaw) * d * side, g = groundHeight(x, z, y + 0.6)
      const solid = g - y > 0.35 || insideSolid(x, g + 0.5, z, 0.1) // les lampadaires ne comptent pas : on les évite, ou on cogne
      if (solid && (!inner[s] || d < ROAD.side)) { wall[s] = SOLID; return inner[s] ? EDGE : d - 1.4 }
      if (inner[s] && d >= ROAD.side) break
      if (y - g > 0.35 && !inner[s]) return d - 0.6 // le vide
      y = g
    }
    if (inner[s]) { wall[s] = LIGHT; return EDGE }
    return WIDE
  })
  // La limite s'écarte et se resserre en douceur, sans jamais dépasser la place qu'il y a
  const around = (list: number[], i: number, r: number, f: (a: number, b: number) => number, from: number) => { let v = from; for (let k = -r; k <= r; k++) v = f(v, list[wrapS(i + k)]); return v }
  const tight = raw.map((_, i) => Math.max(EDGE, around(raw, i, 6, Math.min, WIDE)))
  for (let turn = 0; turn < 2; turn++) {
    for (let i = 0; i < LAP; i++) tight[i] = Math.min(tight[i], tight[wrapS(i - 1)] + 0.2)
    for (let i = LAP - 1; i >= 0; i--) tight[i] = Math.min(tight[i], tight[wrapS(i + 1)] + 0.2)
  }
  const at = tight.map((_, i) => around(tight, i, 6, (a, b) => a + b, 0) / 13)
  // Juste avant et après un mur, la limite s'est resserrée : on y glisse aussi
  const kind = wall.map((own, i) => { if (own) return own; for (let k = -16; k <= 16; k++) if (wall[wrapS(i + k)]) return LIGHT; return OPEN })
  return { at, kind }
})
export const roomAt = (s: number, side: number) => { const r = rooms[side > 0 ? 0 : 1], i = Math.floor(wrapS(s)) % LAP; return { limit: r.at[i], kind: r.kind[i] } }

/** Où est la voiture par rapport à la piste, même loin à côté du bitume. `from` : là où elle était, pour ne jamais sauter sur la route voisine. */
export function beside(x: number, z: number, from: number, y: number): OnRoad | null {
  let best = Infinity, s = 0, d = 0
  for (let j = -8; j <= 8; j++) {
    const i = Math.floor(wrapS(from + j)) % LAP, a = road[i], b = roadPoint(i + 1), ux = b.x - a.x, uz = b.z - a.z, k = clamp(((x - a.x) * ux + (z - a.z) * uz) / (ux * ux + uz * uz), 0, 1)
    const dx = x - a.x - ux * k, dz = z - a.z - uz * k, e = dx * dx + dz * dz
    if (e < best) { best = e; s = i + k; d = Math.sign(dx * uz - dz * ux) * Math.sqrt(e) }
  }
  if (best > (WIDE + 3) ** 2) return null
  const on = roadUnder(x, z)
  return on && Math.abs(on.d - d) < 0.5 ? on : { s, d, y: groundHeight(x, z, y + 0.8) }
}
