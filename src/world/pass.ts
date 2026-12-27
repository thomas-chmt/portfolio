import { smoothstep } from './math'

/**
 * Le col entre la ville et le port : le haut de la colline est aplani à la hauteur du pont,
 * une route en virages descend vers les docks, une autre monte de la rue.
 */
export const HILLTOP = { x0: 40, x1: 55, z0: 119, z1: 145, y: 6 }
type Stop = [number, number]
const DOWN: Stop[] = [[47.5, 122], [47.5, 136], [51, 146], [60, 152], [69, 157], [72.5, 165], [67, 173], [58, 178], [54, 186]]
const UP: Stop[] = [[38, 98], [34.5, 107], [33, 116], [35, 125], [41, 131.5], [47, 137]]

/** Points [x, z, altitude] : la pente s'installe et s'efface en douceur, de l'abscisse `s0` à `s1` avant la fin. */
function curve(stops: Stop[], y0: number, y1: number, s0: number, s1: number) {
  const out: [number, number, number][] = []
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[Math.max(0, i - 1)], b = stops[i], c = stops[i + 1], d = stops[Math.min(stops.length - 1, i + 2)]
    for (let k = 0; k < 16; k++) { const t = k / 16; const [x, z] = [0, 1].map((n) => 0.5 * (2 * b[n] + (c[n] - a[n]) * t + (2 * a[n] - 5 * b[n] + 4 * c[n] - d[n]) * t * t + (3 * b[n] - a[n] - 3 * c[n] + d[n]) * t ** 3)); out.push([x, z, 0]) }
  }
  out.push([...stops[stops.length - 1], 0])
  const at = [0]
  for (let i = 1; i < out.length; i++) at.push(at[i - 1] + Math.hypot(out[i][0] - out[i - 1][0], out[i][1] - out[i - 1][1]))
  out.forEach((p, i) => { p[2] = y0 + (y1 - y0) * smoothstep(s0, at[at.length - 1] - s1, at[i]) })
  return out
}
export const roads = [curve(DOWN, HILLTOP.y, 0, 12, 10), curve(UP, 0, HILLTOP.y, 0, 9)]

/** Distance à la route la plus proche, et son altitude à cet endroit. */
export function roadAt(x: number, z: number) {
  let best = Infinity, y = 0
  if (z > 90 && z < 200 && x > 20 && x < 90) for (const r of roads) for (const p of r) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < best) { best = d; y = p[2] } }
  return { dist: Math.sqrt(best), y }
}

/** La colline, retaillée pour le plateau et les deux routes. */
export function grade(x: number, z: number, y: number) {
  const { x0, x1, z0, z1, y: top } = HILLTOP, d = Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1))
  y += (top - y) * (1 - smoothstep(0, 9, d))
  const road = roadAt(x, z)
  return y + (road.y - y) * (1 - smoothstep(3.4, 11, road.dist))
}
