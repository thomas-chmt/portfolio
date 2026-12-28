import { CASINO, inTunnel, LAP, ROAD, roadUnder } from './circuit-ground'
import { clamp, lerp, smoothstep } from './math'

/**
 * Les rues : le quartier du casino, qui prolonge le studio jusqu'au circuit, les routes qui montent à la piste, et la route qui descend aux docks.
 * Rien que des formes, sans Three.js : le relief, la physique et la peinture au sol lisent le même plan.
 */

// --- Le sol du quartier ------------------------------------------------------
/** Les rues hautes sont de plain-pied avec le circuit. La pente monte tout droit de l'avenue des docks (`x0`) jusqu'à `x1`. */
export const HIGH = { y: CASINO.y, x0: 108, x1: 180 }
/** L'esplanade du casino : une seconde place haute, tenue par des murs comme la première. */
export const TERRACE = { x0: 135, x1: 171, z0: 32, z1: 83 }
/** Jusqu'où va la place haute de la ville (y = 6), et où elle rejoint la pente. */
export const PLAZA = { y: 6, x0: 125, x1: 139, z: -20 }
export const climbAt = (x: number) => HIGH.y * clamp((x - HIGH.x0) / (HIGH.x1 - HIGH.x0), 0, 1)

/** Le sol de la ville à l'est de l'avenue, avant la piste et les rues qu'on y taille. `y` : le terrain d'origine. */
export function cityGround(x: number, z: number, y: number) {
  if (x < HIGH.x0 || x > 352 || z > 191 || z < -60) return y
  let h = climbAt(x)
  if (z <= PLAZA.z - 1) h = Math.max(PLAZA.y - 0.6 * (1 - smoothstep(PLAZA.x0 - 5, PLAZA.x0 - 2.5, x)), h) // sous la dalle de la place, le bitume plonge : jamais deux sols à la même hauteur
  if (x >= TERRACE.x0 + 1 && z >= TERRACE.z0 + 1 && z <= TERRACE.z1 - 1) h = HIGH.y
  // Vers l'épingle, le quartier redescend avec la piste, jusqu'à Portier
  h -= 4.4 * smoothstep(243, 284, x) * (1 - smoothstep(57, 70, z)) + 5 * smoothstep(300, 345, x) * (1 - smoothstep(40, 90, z))
  // Au sud, le bord du plateau : un talus jusqu'au boulevard des docks, et le port au pied de la montée
  h = Math.min(h, Math.max(0, (190 - z) * 0.8))
  return h * lerp(1, smoothstep(163, 178, x), smoothstep(150, 156, z))
}

// --- Les rues ----------------------------------------------------------------
export interface StreetPoint { x: number; z: number; y: number }
/** `cut` : la rue taille le relief à sa hauteur ; sinon elle suit le sol. `bare` : juste une jonction, sans peinture. */
export interface Street { half: number; cut: boolean; bare: boolean; pts: StreetPoint[] }
export const streets: Street[] = []
/** Arrivée du pont, de plain-pied avec la ville haute : la rue y grimpe, et un tunnel continue vers le port. */
export const HILLTOP = { x0: 43, x1: 52, z0: 128, z1: 138, y: 8 }

/** Une rue qui passe en douceur par des points [x, z, altitude]. Sans altitude, elle suit le sol. `NaN` : à la hauteur du circuit. */
function street(half: number, stops: [number, number, number?][], bare = false) {
  const cut = stops[0][2] !== undefined, pts: StreetPoint[] = []
  for (let i = 0; i < stops.length - 1; i++) {
    const a = stops[Math.max(0, i - 1)], b = stops[i], c = stops[i + 1], d = stops[Math.min(stops.length - 1, i + 2)], n = Math.max(1, Math.round(Math.hypot(c[0] - b[0], c[1] - b[1]) / 1.5))
    // Catmull-Rom centripète adouci : pas de boucle quand les points sont inégaux
    const l = Math.hypot(c[0] - b[0], c[1] - b[1]), way = (p: number[], q: number[]) => { const m = Math.hypot(q[0] - p[0], q[1] - p[1]) || 1; return [((q[0] - p[0]) / m) * l * 0.9, ((q[1] - p[1]) / m) * l * 0.9] }
    const u = way(a as number[], c as number[]), v = way(b as number[], d as number[])
    for (let k = i ? 1 : 0; k <= n; k++) {
      const t = k / n, t2 = t * t, t3 = t2 * t, h = [2 * t3 - 3 * t2 + 1, t3 - 2 * t2 + t, 3 * t2 - 2 * t3, t3 - t2]
      pts.push({ x: h[0] * b[0] + h[1] * u[0] + h[2] * c[0] + h[3] * v[0], z: h[0] * b[1] + h[1] * u[1] + h[2] * c[1] + h[3] * v[1], y: lerp(b[2] ?? 0, c[2] ?? 0, t) })
    }
  }
  if (cut) {
    // Les cassures de pente sont arrondies, les deux bouts restent à leur hauteur
    const y = pts.map((p) => p.y), last = pts.length - 1
    pts.forEach((p, i) => { const r = Math.min(4, i, last - i); let sum = 0; for (let k = -r; k <= r; k++) sum += y[i + k]; p.y = sum / (2 * r + 1) })
  }
  streets.push({ half, cut, bare, pts })
}
/** La hauteur de la piste à cet endroit : une rue qui y arrive s'y raccorde sans marche. */
const track = (x: number, z: number) => { const r = roadUnder(x, z); if (!r) throw new Error(`pas de piste en ${x}, ${z}`); return r.y - 0.1 }
const H = HIGH.y

// Le quartier du casino. La grand-rue, la rue du sud (elle traverse la piste) et la corniche partent de la ville et montent au circuit
street(5, [[104, 24.5], [150, 24.5], [205, 24.5]])
street(4.5, [[104, 89], [186, 89], [212, 93], [237, 97]])
street(4.5, [[PLAZA.x0, -33], [180, -33], [222, -31], [240, -20], [248, -6]])
street(4, [[147, -33], [147, 24]]); street(4, [[188, -33], [188, 24]])
// De l'autre côté de la piste : du casino à l'épingle, et la rue qui mène au col
street(4.5, [[174, 63], [200, 64], [258, 64], [274, 58], [287, 47]])
street(4.5, [[237, 6], [237, 62], [237, 112]])
/** La route du casino aux docks : elle passe par-dessus le tunnel du circuit, s'enfonce dans le talus et sort aux docks. */
street(4.5, [[237, 110, H], [240, 128, H - 0.2], [250, 144, H - 0.9], [266, 154, H - 3.4], [281, 162, H - 6.6], [289, 174, H - 10.2], [290, 188, 0.7], [290, 201, 0]])
// La ville basse : une rue au sud du skatepark, qui monte à la piste, et celle du pont, qui y monte aussi
street(4, [[94, 99, 0], [62, 98, 0], [30, 98, 0], [0, 102, 0], [-44, 103, 0], [-62, 107, 0.5], [-72, 120, 2.2], [-76, 134, 4.4], [-77, 145, track(-77, 145)]])
street(3.6, [[31, 97, 0], [29, 104, 0.3], [29.5, 112, 2.3], [32, 121, 4.9], [37, 128.5, 7], [43, 133, HILLTOP.y], [47.5, 133.5, HILLTOP.y]])
street(3.6, [[47.5, 131.5, HILLTOP.y], [53, 131.8, 8], [58.5, 133, 8.9], [66, 136.8, 11.6], [71.5, 141.6, track(75, 148) - 0.1], [75, 149, track(75, 148)]])
// Le bas : le port, l'esplanade des docks, et un passage entre les deux lignes droites
street(5, [[115, 176], [115, 198]]); street(4, [[-148, 268], [-108, 268]])
// Là où les trois tunnels rejoignent la piste
street(4.5, [[47.5, 176], [47.5, 186]], true); street(5, [[99, 167.5], [99, 178]], true); street(5, [[-98, 172], [-98, 184]], true)
// Et la cale du catamaran, au bord de la piste
street(7, [[-44, 172], [-44, 179]], true)

/** Recherche rapide : par cases de 8 m, les tronçons à moins de 30 m. */
const CELL = 8, NEAR = 30, cells = new Map<number, [Street, number][]>(), key = (x: number, z: number) => Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)
for (const s of streets) for (let i = 0; i < s.pts.length - 1; i++) {
  const p = s.pts[i], n = Math.ceil(NEAR / CELL)
  for (let a = -n; a <= n; a++) for (let b = -n; b <= n; b++) { const k = key(p.x + a * CELL, p.z + b * CELL); if (!cells.has(k)) cells.set(k, []); cells.get(k)!.push([s, i]) }
}
/** Pour chaque rue proche : la distance à son axe et son altitude à cet endroit. */
function near(x: number, z: number) {
  const found = new Map<Street, { dist: number; y: number }>()
  for (const [s, i] of cells.get(key(x, z)) ?? []) {
    const a = s.pts[i], b = s.pts[i + 1], ux = b.x - a.x, uz = b.z - a.z, k = clamp(((x - a.x) * ux + (z - a.z) * uz) / (ux * ux + uz * uz || 1), 0, 1), dist = Math.hypot(x - a.x - ux * k, z - a.z - uz * k), old = found.get(s)
    if (!old || dist < old.dist) found.set(s, { dist, y: lerp(a.y, b.y, k) })
  }
  return found
}
/** Distance au bord de la rue la plus proche, négative dessus ; l'infini au loin. */
export function streetEdge(x: number, z: number) { let d = Infinity; for (const [s, q] of near(x, z)) d = Math.min(d, q.dist - s.half); return d }

/** Le relief retaillé pour les rues : de plain-pied avec elles, puis un talus d'autant plus raide qu'il est haut. */
export function levelStreets(x: number, z: number, y: number) {
  const list = near(x, z)
  if (!list.size && !(x > 30 && x < 64 && z > 116 && z < 150)) return y
  const track = roadUnder(x, z)
  if (track && !inTunnel(track.s)) return y // la piste a déjà posé le sol à sa hauteur
  const { x0, x1, z0, z1, y: top } = HILLTOP, d = Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1))
  if (z < z1) y += (Math.max(top, y) - y) * (1 - smoothstep(0, 9, d))
  // De la plus lointaine à la plus proche : au croisement, c'est celle où l'on est qui décide
  for (const [s, q] of [...list].sort((a, b) => b[1].dist - b[0].half - a[1].dist + a[0].half)) if (s.cut) y = lerp(q.y, y, smoothstep(s.half + 0.8, s.half + 3.5 + Math.abs(y - q.y) * 0.85, q.dist))
  return y
}

// --- Le quartier, vu du sol ---------------------------------------------------
/** Le contour de la partie bitumée : dedans, c'est la ville ; dehors, la colline. À l'ouest, il se perd dans les rues d'origine. */
const TOWN: [number, number][] = [[60, -56], [262, -56], [294, -36], [350, -20], [350, 8], [286, 12], [300, 30], [296, 52], [274, 72], [270, 116], [254, 134], [240, 144], [222, 150], [180, 158], [172, 146], [160, 134], [140, 117], [110, 110], [60, 105]]
/** Les jardins, au milieu du bitume : [x0, x1, z0, z1]. */
export const GARDENS: [number, number, number, number][] = [[204, 212, 44, 58], [111, 143, -19, -13], [194, 212, 11, 17]]
/** Distance signée à un contour fermé, positive dedans. */
export function inside(poly: [number, number][], x: number, z: number) {
  let best = Infinity, odd = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [ax, az] = poly[j], [bx, bz] = poly[i], ux = bx - ax, uz = bz - az, k = clamp(((x - ax) * ux + (z - az) * uz) / (ux * ux + uz * uz), 0, 1), dx = x - ax - ux * k, dz = z - az - uz * k
    best = Math.min(best, dx * dx + dz * dz)
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd
  }
  return (odd ? 1 : -1) * Math.sqrt(best)
}
/** Ce que la peinture du sol doit savoir : la profondeur dans le bitume, en mètres (négative dans l'herbe). */
export function paved(x: number, z: number) {
  let d = inside(TOWN, x, z)
  for (const [x0, x1, z0, z1] of GARDENS) d = Math.min(d, Math.max(x0 - x, x - x1, z0 - z, z - z1))
  return Math.max(-streetEdge(x, z), d)
}

/** Où les rues touchent la piste : [début, fin, côté]. L'accotement y devient chaussée. */
export const JOINS: [number, number, number][] = []
for (const s of streets) {
  const marks: [number, number, number][] = []
  for (let i = 0; i < s.pts.length - 1; i++) {
    const a = s.pts[i], b = s.pts[i + 1], l = Math.hypot(b.x - a.x, b.z - a.z), nx = (b.z - a.z) / l, nz = -(b.x - a.x) / l
    for (let k = -1; k <= 1; k += 0.25) for (const t of [0, 0.5]) {
      const r = roadUnder(lerp(a.x, b.x, t) + nx * s.half * k, lerp(a.z, b.z, t) + nz * s.half * k)
      if (!r || inTunnel(r.s) || Math.abs(r.d) < ROAD.half || Math.abs(r.d) > ROAD.side) continue
      const side = r.d > 0 ? 1 : -1, m = marks.find((m) => m[2] === side && r.s > m[0] - 25 && r.s < m[1] + 25)
      if (m) { m[0] = Math.min(m[0], r.s); m[1] = Math.max(m[1], r.s) } else marks.push([r.s, r.s, side])
    }
  }
  for (const [a, b, side] of marks) if (b - a > 2) JOINS.push([a - 0.8, b + 0.8, side])
}
/** Vrai si une rue débouche ici, de ce côté de la piste. */
export const joined = (s: number, side: number, margin = 0) => JOINS.some(([a, b, k]) => k === side && [s, s + LAP, s - LAP].some((v) => v > a - margin && v < b + margin))

/** Les pointillés au milieu des rues [x, z, cap], tous les 6 m, sauf sur la piste et dans les croisements. */
export const DASHES: { x: number; z: number; yaw: number }[] = []
for (const s of streets) if (!s.bare) {
  let left = 5
  for (let i = 0; i < s.pts.length - 1; i++) {
    const a = s.pts[i], b = s.pts[i + 1]
    if ((left -= Math.hypot(b.x - a.x, b.z - a.z)) > 0) continue
    left += 6
    if (roadUnder(a.x, a.z) || streets.some((o) => o !== s && !o.bare && (near(a.x, a.z).get(o)?.dist ?? 99) < o.half + 2)) continue
    DASHES.push({ x: a.x, z: a.z, yaw: Math.atan2(b.x - a.x, b.z - a.z) })
  }
}
/** Un passage piéton à chaque raccord avec la piste, un peu en retrait : [x, z, cap de la rue, demi-largeur]. */
export const ZEBRAS: { x: number; z: number; yaw: number; half: number }[] = []
for (const s of streets) if (!s.bare) for (let i = 3; i < s.pts.length - 3; i++) {
  const a = s.pts[i], on = (k: number) => { const q = s.pts[k], r = roadUnder(q.x, q.z); return !!r && !inTunnel(r.s) }
  // Le premier point hors de la piste, dans un sens ou dans l'autre, puis deux mètres de plus
  for (const way of [1, -1]) if (!on(i) && on(i + way)) {
    const q = s.pts[clamp(i - way, 0, s.pts.length - 1)]
    ZEBRAS.push({ x: q.x, z: q.z, yaw: Math.atan2(s.pts[i + 1].x - a.x, s.pts[i + 1].z - a.z), half: s.half })
  }
}
for (let i = DASHES.length - 1; i >= 0; i--) if (ZEBRAS.some((q) => Math.hypot(q.x - DASHES[i].x, q.z - DASHES[i].z) < 4)) DASHES.splice(i, 1)
