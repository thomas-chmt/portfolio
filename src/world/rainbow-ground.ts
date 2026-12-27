import { clamp, lerp, wrapAngle } from './math'

/**
 * La route arc-en-ciel : son tracé seul, sans rien d'autre, pour que le relief, les tours et la course s'en servent.
 * Un circuit fermé à l'est de la ville : les stands au pied de la montagne, un tunnel sous la crête, un grand virage
 * entre les gratte-ciel, puis la grotte sous le sommet. Il ne passe jamais deux fois au même endroit.
 */
/** Points de contrôle [x, z, y] d'une B-spline fermée : la courbure change toujours en douceur. */
const CTRL: [number, number, number][] = [
  [80, -78, 8.4], [98, -78, 8.4], [116, -78, 9], [134, -78, 11.5], [150, -78, 14.5], [168, -75, 18], [186, -64, 21], [196, -46, 24], [199, -26, 26], [200, -4, 28], [203, 18, 30],
  [214, 36, 31], [233, 43, 31], [250, 34, 30], [259, 16, 29], [260, -8, 28], [257, -34, 27], [251, -58, 26], [250, -82, 25], [252, -108, 24], [251, -134, 23],
  [243, -158, 22.5], [226, -174, 22], [204, -181, 21.5], [182, -182, 21], [160, -181, 20], [138, -178, 19], [116, -180, 18], [96, -186, 17], [76, -189, 16], [57, -184, 15],
  [43, -171, 14], [37, -154, 13], [37, -136, 12], [36, -118, 11], [37, -102, 9.8], [44, -87, 8.8], [60, -78, 8.4],
]

export interface RoadPoint { x: number; z: number; y: number; /** Direction de la marche. */ yaw: number; /** Courbure (1/rayon), positive à gauche. */ curve: number; /** Dévers (tangente), positif si la gauche est en bas. */ bank: number; slope: number }
/** Un point tous les mètres, en boucle. */
export const road: RoadPoint[] = []
{
  const fine: [number, number, number, number][] = [], n = CTRL.length
  let s = 0
  for (let i = 0; i <= n; i++) for (let k = 0; k < (i < n ? 60 : 1); k++) {
    const t = k / 60, w = [(1 - t) ** 3, 3 * t ** 3 - 6 * t * t + 4, -3 * t ** 3 + 3 * t * t + 3 * t + 1, t ** 3]
    const [x, z, y] = [0, 1, 2].map((c) => w.reduce((a, v, j) => a + v * CTRL[(i + j) % n][c], 0) / 6), last = fine[fine.length - 1]
    if (last) s += Math.hypot(x - last[0], z - last[1])
    fine.push([x, z, y, s])
  }
  const count = Math.round(s)
  for (let m = 0, i = 0; m < count; m++) {
    const at = (m / count) * s
    while (i < fine.length - 2 && fine[i + 1][3] <= at) i++
    const a = fine[i], b = fine[i + 1], k = clamp((at - a[3]) / (b[3] - a[3] || 1), 0, 1)
    road.push({ x: lerp(a[0], b[0], k), z: lerp(a[1], b[1], k), y: lerp(a[2], b[2], k), yaw: 0, curve: 0, bank: 0, slope: 0 })
  }
}
/** Longueur du tour, en mètres. */
export const LAP = road.length
/** Ramène une abscisse dans le tour. */
export const wrapS = (s: number) => ((s % LAP) + LAP) % LAP
export const roadPoint = (i: number) => road[wrapS(Math.round(i)) % LAP]
const smooth = (v: number[], r: number) => v.map((_, i) => { let a = 0; for (let k = -r; k <= r; k++) a += v[wrapS(i + k)]; return a / (2 * r + 1) })
{
  road.forEach((p, i) => { const a = roadPoint(i - 1), b = roadPoint(i + 1); p.yaw = Math.atan2(b.x - a.x, b.z - a.z); p.slope = (b.y - a.y) / 2 })
  const turn = smooth(road.map((_, i) => wrapAngle(roadPoint(i + 2).yaw - roadPoint(i - 2).yaw) / 4), 3)
  // À plat dans les stands et dès la sortie de la grotte, où la route est posée au sol ; le lissage vient après, pour ne laisser aucune marche
  const bank = smooth(road.map((p, i) => p.x < 118 && p.z > -122 ? 0 : clamp(turn[i] * 6, -0.2, 0.2)), 8)
  road.forEach((p, i) => { p.curve = turn[i]; p.bank = bank[i] })
}
const nearest = (x: number, z: number) => { let best = 0, d = Infinity; road.forEach((p, i) => { const e = Math.hypot(p.x - x, p.z - z); if (e < d) { d = e; best = i } }); return best }

export const ROAD = { half: 5, start: nearest(98, -78) }
/** Accélérateurs : [début, fin, côté] ; ils ne couvrent que la moitié de la largeur. */
export const BOOSTS: [number, number, number][] = [[nearest(200, -14), nearest(200, -14) + 12, 1], [nearest(251, -62), nearest(251, -62) + 12, -1], [nearest(140, -178), nearest(140, -178) + 12, 1]]
/** Les deux tunnels [entrée, sortie]. */
export const TUNNELS: [number, number][] = [[nearest(113, -78), nearest(157, -77)], [nearest(168.5, -181), nearest(36.5, -109)]]
export const inTunnel = (s: number, margin = 0) => TUNNELS.some(([a, b]) => s > a - margin && s < b + margin)
/** Largeur et hauteur du tunnel : la grotte s'élargit au milieu. */
export const TUBE = { half: 8, height: 8.5 }
export function tube(s: number) {
  const [a, b] = TUNNELS[1], k = clamp(Math.min(s - a - 25, b - 25 - s) / 30, 0, 1)
  return { half: TUBE.half + 6 * k * k * (3 - 2 * k), height: TUBE.height + 6.5 * k * k * (3 - 2 * k) }
}
/** Les quatre bouches : le relief y est percé (voir scene.ts). `depth` : longueur du portique, `slope` : pente vers l'intérieur, `yaw` : vers l'intérieur. */
export const MOUTHS = TUNNELS.flatMap(([a, b], i) => [[a, 1, i ? 15 : 6], [b, -1, i ? 6 : 15]]).map(([s, way, depth]) => {
  const p = roadPoint(s)
  return { x: p.x, y: p.y, z: p.z, yaw: p.yaw + (way < 0 ? Math.PI : 0), slope: p.slope * way, depth }
})

/** Le relief sous les parties posées au sol : une terrasse sous les stands, une tranchée vers la grotte. */
export function levelRoad(x: number, z: number, y: number) {
  if (x < 14 || z > -58 || z < -135) return y
  let best = Infinity, s = 0
  road.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; s = i } })
  if (inTunnel(s) || best > 900 || road[s].x > 130) return y
  const d = Math.sqrt(best), bed = road[s].y - 0.3
  return Math.min(Math.max(y, bed - Math.max(0, d - 9) * 0.5), bed + Math.max(0, d - 7.5) * 1.5)
}

/** Cases de 8 m : pour chacune, les points de la route qui la touchent. Partout ailleurs, la recherche s'arrête là. */
const CELL = 8, cells = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)
road.forEach((p, i) => {
  const r = ROAD.half + 1.5
  for (const k of new Set([-r, 0, r].flatMap((a) => [-r, 0, r].map((b) => key(p.x + a, p.z + b))))) { if (!cells.has(k)) cells.set(k, []); cells.get(k)!.push(i) }
})
export interface OnRoad { /** Mètres depuis l'origine du tour. */ s: number; /** Écart à l'axe, positif à gauche. */ d: number; y: number }
/** Le point de la route à la verticale de (x, z), ou null à côté. */
export function roadUnder(x: number, z: number): OnRoad | null {
  const list = cells.get(key(x, z))
  if (!list) return null
  let best = Infinity, hit: OnRoad | null = null
  for (const i of list) {
    const a = road[i], b = roadPoint(i + 1), ux = b.x - a.x, uz = b.z - a.z, l = ux * ux + uz * uz, k = clamp(((x - a.x) * ux + (z - a.z) * uz) / l, 0, 1)
    const dx = x - a.x - ux * k, dz = z - a.z - uz * k, e = dx * dx + dz * dz
    if (e >= best) continue
    best = e
    const d = (dx * uz - dz * ux) / Math.sqrt(l)
    hit = { s: i + k, d, y: lerp(a.y, b.y, k) - d * lerp(a.bank, b.bank, k) }
  }
  return hit && best <= (ROAD.half + 0.3) ** 2 ? hit : null
}

/** Vrai si quelque chose de rayon `r`, dont la cime est à `top`, gênerait la route. Au-dessus des tunnels, tout pousse. */
export const shadesRoad = (x: number, z: number, top: number, r: number) => road.some((p, i) => Math.hypot(p.x - x, p.z - z) < ROAD.half + 5 + r && top > p.y - 1 && !inTunnel(i, -6))
