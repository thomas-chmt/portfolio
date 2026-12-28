import { clamp } from './math'
import { inTunnel, LAP, RAILS, ROAD, road, roadPoint, roadUnder, wrapS, type OnRoad } from './circuit-ground'
import { groundHeight, insideSolid } from './world'

/**
 * La place autour de la piste. En monoplace, on peut déborder du bitume jusqu'à `WIDE` mètres de l'axe, partout où la ville le permet :
 * contre un immeuble on frotte, au-delà de la limite on est sorti.
 */
export const EDGE = ROAD.half + 1
const WIDE = 10.5
const SIDES = [1, -1] as const

/** Pour chaque côté et chaque mètre : jusqu'où va la voiture (son milieu), et si c'est un mur qui l'arrête. */
const rooms = SIDES.map((side) => {
  const wall = new Uint8Array(LAP), raw = road.map((p, s) => {
    if (inTunnel(s, 2) || RAILS.some(([a, b, k]) => k === side && s > a - 2 && s < b + 2)) return EDGE
    // Dans un virage serré, on s'arrête avant le centre : au-delà, on serait déjà plus loin sur la piste
    let bend = 0; for (let k = -6; k <= 6; k++) bend = Math.max(bend, roadPoint(s + k).curve * side)
    const most = Math.min(WIDE, bend > 0.02 ? 1 / bend - 1 : WIDE)
    let y = p.y
    for (let d = ROAD.half; d <= most + 1.2; d += 0.3) {
      const x = p.x + Math.cos(p.yaw) * d * side, z = p.z - Math.sin(p.yaw) * d * side, g = groundHeight(x, z, y + 0.6)
      const solid = g - y > 0.35 || insideSolid(x, g + 0.5, z, 0.1) // les lampadaires ne comptent pas : on les évite, ou on cogne
      if (solid) { wall[s] = 1; return d - 1.4 }
      if (y - g > 0.35) return d - 0.6 // le vide, ou l'eau
      y = g
    }
    return most
  })
  // La limite s'écarte et se resserre en douceur : jamais une marche dans laquelle taper
  const at = raw.map((v) => Math.max(EDGE, v))
  for (let turn = 0; turn < 2; turn++) {
    for (let i = 0; i < LAP; i++) at[i] = Math.min(at[i], at[wrapS(i - 1)] + 0.2)
    for (let i = LAP - 1; i >= 0; i--) at[i] = Math.min(at[i], at[wrapS(i + 1)] + 0.2)
  }
  const hard = wall.map((_, i) => { for (let k = -8; k <= 8; k++) if (wall[wrapS(i + k)]) return 1; return 0 })
  return { at, hard }
})
export const roomAt = (s: number, side: number) => { const r = rooms[side > 0 ? 0 : 1], i = Math.floor(wrapS(s)) % LAP; return { limit: r.at[i], hard: !!r.hard[i] } }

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
