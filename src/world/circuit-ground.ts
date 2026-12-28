import { clamp, lerp, smoothstep, wrapAngle } from './math'

/**
 * Le circuit de Monaco : son tracé et le relief qui le porte, sans rien d'autre, pour que le terrain, la physique et la course s'en servent.
 * Le vrai plan (bacinger/f1-circuits, licence MIT) à 55 %, tourné de 15° ; seules l'épingle et les trois chicanes du port sont retouchées, pour une route de 12 m et des virages bien secs.
 * Le départ à l'ouest de la baie, la montée entre la ville et l'eau, le casino et l'épingle à l'est, puis le tunnel et le front de port.
 * C'est aussi une route de la ville : les rues qui la rejoignent sont dans streets.ts.
 */
/** Points de contrôle [x, z] d'une B-spline fermée, en décimètres, depuis la ligne de départ. */
const CTRL = [
  -1491,2659, -1484,2610, -1476,2560, -1469,2511, -1460,2461, -1451,2412, -1442,2363, -1431,2314, -1420,2266, -1407,2218, -1393,2169, -1379,2122, -1363,2074, -1347,2027, -1331,1980, -1314,1933, -1295,1886, -1272,1841, -1247,1799, -1219,1757,
  -1191,1715, -1165,1673, -1142,1628, -1127,1580, -1119,1531, -1101,1483, -1055,1456, -1005,1455, -955,1457, -906,1467, -857,1478, -808,1485, -758,1491, -708,1498, -659,1505, -609,1511, -560,1516, -510,1521, -460,1526, -410,1527,
  -360,1526, -310,1525, -260,1523, -210,1522, -160,1520, -110,1518, -60,1517, -11,1516, 39,1515, 89,1515, 139,1516, 189,1519, 239,1524, 289,1530, 338,1537, 387,1548, 436,1556, 486,1557, 536,1550, 586,1543,
  635,1534, 684,1525, 733,1515, 782,1506, 831,1497, 880,1488, 930,1480, 979,1475, 1029,1473, 1079,1475, 1129,1478, 1179,1481, 1229,1486, 1278,1493, 1328,1499, 1378,1505, 1427,1511, 1477,1514, 1527,1513, 1577,1506,
  1625,1494, 1672,1477, 1717,1455, 1760,1428, 1800,1399, 1838,1366, 1870,1327, 1893,1283, 1907,1235, 1915,1185, 1920,1136, 1919,1086, 1914,1036, 1908,986, 1895,937, 1866,896, 1835,857, 1810,814, 1782,772, 1757,729,
  1747,679, 1746,629, 1762,581, 1792,540, 1825,503, 1862,469, 1901,438, 1942,409, 1982,379, 2021,348, 2061,317, 2100,286, 2139,255, 2178,224, 2217,193, 2256,162, 2295,130, 2334,99, 2373,68, 2412,37,
  2451,5, 2490,-26, 2529,-58, 2568,-89, 2607,-120, 2644,-155, 2694,-168, 2742,-149, 2779,-115, 2799,-66, 2783,-17, 2760,27, 2747,76, 2743,126, 2751,176, 2768,223, 2788,269, 2800,317, 2823,363, 2872,384,
  2923,373, 2958,335, 2966,283, 2941,238, 2923,192, 2902,146, 2899,95, 2920,48, 2961,16, 3012,14, 3062,15, 3111,11, 3161,4, 3211,-1, 3261,0, 3310,12, 3345,52, 3348,103, 3336,152, 3323,200,
  3309,248, 3294,296, 3278,343, 3262,390, 3245,437, 3228,484, 3209,531, 3190,577, 3171,623, 3150,668, 3130,714, 3109,759, 3087,804, 3065,849, 3041,893, 3018,937, 2993,981, 2967,1023, 2939,1065, 2910,1106,
  2880,1145, 2847,1183, 2814,1220, 2779,1256, 2743,1291, 2706,1324, 2667,1356, 2628,1387, 2587,1416, 2546,1445, 2505,1474, 2465,1503, 2424,1531, 2382,1558, 2338,1583, 2293,1604, 2246,1622, 2199,1637, 2150,1651, 2102,1664,
  2053,1675, 2005,1687, 1956,1698, 1907,1707, 1858,1716, 1809,1725, 1760,1735, 1711,1744, 1661,1754, 1612,1762, 1563,1771, 1514,1778, 1464,1784, 1414,1789, 1364,1792, 1314,1794, 1264,1795, 1214,1795, 1164,1794, 1114,1793,
  1065,1791, 1015,1788, 965,1785, 915,1780, 865,1775, 827,1772, 788,1769, 750,1767, 728,1768, 708,1776, 691,1790, 663,1820, 634,1850, 606,1880, 582,1897, 554,1903, 526,1898, 484,1882, 443,1867, 402,1851,
  361,1835, 319,1819, 278,1803, 237,1787, 195,1771, 173,1763, 149,1757, 126,1752, 102,1748, 60,1743, 18,1737, -24,1732, -66,1727, -116,1721, -166,1715, -215,1709, -265,1703, -314,1697, -364,1692, -414,1686,
  -463,1681, -513,1677, -563,1672, -613,1666, -662,1661, -712,1655, -762,1647, -810,1663, -846,1699, -879,1737, -911,1776, -942,1814, -973,1854, -1002,1895, -1028,1937, -1052,1981, -1072,2027, -1092,2073, -1109,2120, -1120,2161,
  -1132,2203, -1143,2244, -1154,2285, -1166,2327, -1177,2368, -1179,2397, -1171,2424, -1153,2446, -1124,2470, -1096,2494, -1067,2518, -1051,2537, -1042,2561, -1041,2587, -1047,2627, -1053,2667, -1059,2707, -1064,2748, -1070,2788, -1076,2828,
  -1080,2878, -1085,2928, -1089,2977, -1094,3027, -1095,3067, -1096,3107, -1097,3147, -1098,3187, -1099,3228, -1104,3253, -1117,3275, -1137,3291, -1170,3311, -1203,3330, -1236,3349, -1258,3369, -1271,3396, -1273,3425, -1267,3468, -1262,3511,
  -1256,3553, -1250,3596, -1244,3646, -1235,3695, -1225,3744, -1211,3792, -1195,3840, -1178,3886, -1157,3932, -1134,3976, -1107,4019, -1076,4057, -1039,4091, -1001,4124, -962,4155, -925,4190, -911,4240, -922,4290, -961,4325, -1012,4331,
  -1062,4330, -1112,4329, -1162,4327, -1212,4322, -1261,4314, -1309,4301, -1354,4277, -1384,4233, -1381,4182, -1373,4133, -1376,4083, -1394,4036, -1417,3991, -1437,3946, -1453,3898, -1466,3850, -1482,3802, -1498,3755, -1509,3706, -1514,3656,
  -1517,3607, -1519,3557, -1521,3507, -1523,3457, -1524,3407, -1525,3357, -1526,3307, -1527,3257, -1527,3207, -1528,3157, -1528,3107, -1527,3057, -1526,3007, -1524,2957, -1519,2907, -1513,2858, -1508,2808, -1502,2758, -1497,2709,
]
/** Altitude réelle de la chaussée le long du tour, en mètres (RGE ALTI de l'IGN ; dans le tunnel, une pente régulière) : [mètre, altitude]. */
const PROFILE: [number, number][] = [
  [0, 3.6], [70, 3.8], [104, 5.9], [139, 7.9], [174, 12.4], [210, 17.9], [245, 23.9], [281, 30], [317, 35], [352, 38.6], [387, 39.5], [423, 40.2], [460, 41.8], [499, 42.4], [532, 40.8], [565, 36.3],
  [597, 31.5], [633, 26.2], [678, 21.4], [719, 14.5], [760, 9.5], [799, 7.7], [1028, 7.3], [1087, 6.8], [1124, 4.3], [1160, 2.2], [1299, 2.2], [1365, 1.6], [1397, 1.1], [1593, 1.4], [1625, 2.6], [1654, 3.4], [1725, 3.6],
]
/** La même échelle que le tracé ; le bord du port est presque au ras de l'eau. */
const SCALE = 0.55, LIFT = -0.35
/** La montée garde sa vraie pente jusqu'à dix mètres, puis s'aplatit : le casino est de plain-pied avec les rues hautes, et la descente plonge d'un coup. */
const crest = (y: number) => (y < 10 ? y : 10 + 4.6 * Math.tanh((y - 10) / 4.6))

export interface RoadPoint { x: number; z: number; y: number; /** Direction de la marche. */ yaw: number; /** Courbure (1/rayon), positive à gauche. */ curve: number; slope: number }
/** Un point tous les mètres, en boucle. */
export const road: RoadPoint[] = []
{
  const fine: [number, number, number][] = [], n = CTRL.length / 2
  let s = 0
  for (let i = 0; i <= n; i++) for (let k = 0; k < (i < n ? 12 : 1); k++) {
    const t = k / 12, w = [(1 - t) ** 3, 3 * t ** 3 - 6 * t * t + 4, -3 * t ** 3 + 3 * t * t + 3 * t + 1, t ** 3]
    const [x, z] = [0, 1].map((c) => w.reduce((a, v, j) => a + v * CTRL[((i + j + n - 1) % n) * 2 + c], 0) / 60), last = fine[fine.length - 1]
    if (last) s += Math.hypot(x - last[0], z - last[1])
    fine.push([x, z, s])
  }
  const count = Math.round(s)
  for (let m = 0, i = 0; m < count; m++) {
    const at = (m / count) * s
    while (i < fine.length - 2 && fine[i + 1][2] <= at) i++
    const a = fine[i], b = fine[i + 1], k = clamp((at - a[2]) / (b[2] - a[2] || 1), 0, 1)
    road.push({ x: lerp(a[0], b[0], k), z: lerp(a[1], b[1], k), y: 0, yaw: 0, curve: 0, slope: 0 })
  }
}
/** Longueur du tour, en mètres. */
export const LAP = road.length
/** Ramène une abscisse dans le tour. */
export const wrapS = (s: number) => ((s % LAP) + LAP) % LAP
export const roadPoint = (i: number) => road[wrapS(Math.round(i)) % LAP]
const smooth = (v: number[], r: number) => v.map((_, i) => { let a = 0; for (let k = -r; k <= r; k++) a += v[wrapS(i + k)]; return a / (2 * r + 1) })
{
  const height = smooth(smooth(road.map((_, s) => {
    const i = PROFILE.filter(([at]) => at <= s).length, [a, y0] = PROFILE[i - 1], [b, y1] = PROFILE[i] ?? [LAP, PROFILE[0][1]]
    return crest(LIFT + SCALE * lerp(y0, y1, (s - a) / (b - a)))
  }), 10), 10)
  road.forEach((p, i) => { p.y = height[i] })
  road.forEach((p, i) => { const a = roadPoint(i - 1), b = roadPoint(i + 1); p.yaw = Math.atan2(b.x - a.x, b.z - a.z); p.slope = (b.y - a.y) / 2 })
  const turn = smooth(road.map((_, i) => wrapAngle(roadPoint(i + 2).yaw - roadPoint(i - 2).yaw) / 4), 2)
  road.forEach((p, i) => { p.curve = turn[i] })
}

/** Demi-largeur de la piste (12 m, comme la vraie) et accotement roulable, au même niveau que le sol. */
export const ROAD = { half: 6, side: 8.4, start: 0 }
/** L'abscisse du point de la route le plus proche. */
export const nearestS = (x: number, z: number) => { let best = Infinity, at = 0; road.forEach((p, i) => { const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; at = i } }); return at }
/** Les virages, au mètre de leur corde. */
export const CORNER = { devote: 122, massenet: 431, casino: 502, mirabeau: 616, hairpin: 696, portier: 792, chicane: nearestS(64, 184), tabac: nearestS(-100, 189), pool: nearestS(-111, 248), poolEnd: nearestS(-119, 332), rascasse: nearestS(-92, 428), noghes: nearestS(-135, 427) }
/** Accélérateurs : [début, fin, côté] ; ils ne couvrent que la moitié de la largeur. */
export const BOOSTS: [number, number, number][] = [[LAP - 62, LAP - 50, 1], [905, 917, -1]]
/** Le tunnel [entrée, sortie], sous la colline de l'hôtel. */
export const TUNNEL_S: [number, number] = [838, 1034]
export const inTunnel = (s: number, margin = 0) => s > TUNNEL_S[0] - margin && s < TUNNEL_S[1] + margin
/** Largeur et hauteur du tunnel. */
export const TUBE = { half: 7.7, height: 7 }
/** Les deux bouches : le relief y est percé (voir scene.ts). `depth` : longueur du portique, `slope` : pente vers l'intérieur, `yaw` : vers l'intérieur. */
export const MOUTHS = TUNNEL_S.map((s, i) => {
  const p = roadPoint(s), way = i ? -1 : 1
  return { x: p.x, y: p.y, z: p.z, yaw: p.yaw + (i ? Math.PI : 0), slope: p.slope * way, depth: 6 }
})

/** Le casino, à sa vraie place, et la hauteur de son esplanade. */
export const CASINO = { x: 145, z: 62, y: road[CORNER.casino].y - 0.1, yaw: 1.42 }
/** Le mur de soutènement de la montée, côté mer : le port est juste en dessous. [début, fin] ; il s'efface aux deux bouts. */
export const WALL: [number, number] = [138, 402]
/** Les murets : seulement là où il y a du vide. [début, fin, côté] */
export const RAILS: [number, number, number][] = [[WALL[0] - 4, WALL[1] + 6, -1]]
export const RAIL = { at: 7.1, thick: 0.35, h: 0.95 }

// --- Le port : l'eau touche la piste, à sa gauche, de la chicane à la Rascasse. Le bord de l'accotement est le quai
export const PORT: [number, number] = [CORNER.chicane + 12, CORNER.rascasse - 5]
/** Vrai là où l'accotement est un quai. */
export const onQuay = (s: number, side: number) => side > 0 && s > PORT[0] && s < PORT[1]
/** Largeur roulable à cet endroit, de ce côté. Dans un virage serré, elle s'arrête avant le centre du virage : au-delà, le ruban se replierait. */
export const reach = (s: number, side: number) => {
  if (inTunnel(s, 1)) return TUBE.half
  const wide = RAILS.some(([a, b, k]) => k === side && s > a && s < b) ? RAIL.at + RAIL.thick + 0.15 : ROAD.side, bend = roadPoint(Math.floor(s)).curve * side
  return bend > 0.05 ? Math.min(wide, Math.max(ROAD.half + 1.3, 1 / bend - 0.2)) : wide
}

/** Un point de route sur quatre, rangés par grandes cases : le relief n'en regarde que les plus proches. */
export interface Few { x: number; z: number; y: number; s: number; under: boolean }
export const few: Few[] = road.map((p, s) => ({ x: p.x, z: p.z, y: p.y, s, under: inTunnel(s) })).filter((p) => p.s % 4 === 0)
const BIG = 16, big = new Map<number, Few[] | null>()
/** Portée du circuit sur le relief. */
export const FAR = 70
function around(x: number, z: number) {
  const i = Math.floor(x / BIG), j = Math.floor(z / BIG), k = i * 1000 + j
  let list = big.get(k)
  if (list === undefined) {
    const cx = (i + 0.5) * BIG, cz = (j + 0.5) * BIG, d = few.map((p) => Math.hypot(p.x - cx, p.z - cz)), min = Math.min(...d)
    list = min > FAR + BIG ? null : few.filter((_, n) => d[n] < min + 52)
    big.set(k, list)
  }
  return list
}
/** Distance à la partie du circuit qui est à l'air libre (au-delà de la portée : l'infini). */
export function openDist(x: number, z: number) { let d = Infinity; for (const p of around(x, z) ?? []) if (!p.under) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2); return Math.sqrt(d) }
/** Distance à la route, tunnel compris. */
export function circuitDist(x: number, z: number) { let d = Infinity; for (const p of around(x, z) ?? []) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2); return Math.sqrt(d) }
/** Le point le plus proche entre deux abscisses, et l'écart à gauche. */
export function beside(x: number, z: number, from: number, to: number) {
  let best = Infinity, at = -1
  for (const p of around(x, z) ?? []) { if (p.s < from || p.s > to) continue; const d = (p.x - x) ** 2 + (p.z - z) ** 2; if (d < best) { best = d; at = p.s } }
  if (at < 0) return null
  const p = road[at], dx = x - p.x, dz = z - p.z, along = dx * Math.sin(p.yaw) + dz * Math.cos(p.yaw), side = dx * Math.cos(p.yaw) - dz * Math.sin(p.yaw)
  // À plus de quelques mètres d'un bout, l'écart de côté ne dit plus rien
  return { s: at + clamp(along, -3, 3), d: Math.abs(along) > 4 ? Math.sign(side) * Math.sqrt(best) : side }
}

const heightAt = (s: number) => { const i = Math.floor(s); return lerp(roadPoint(i).y, roadPoint(i + 1).y, s - i) }
/** Entre la montée et la route du bas, à la sortie du tunnel : une seule pente, d'un bord à l'autre, sans creux au pied. Elle se redresse en mur là où les deux routes se rejoignent. */
function bank(x: number, z: number, up: { s: number; d: number } | null) {
  const low = up && up.d < 0 ? beside(x, z, 1030, 1345) : null
  if (!up || !low || low.d > 0) return -Infinity
  const top = Math.max(0, -up.d - 7.9), foot = Math.max(0, -low.d - 8.5), t = foot / (top + foot || 1), on = smoothstep(172, 196, up.s)
  const a = heightAt(low.s) - 0.1, b = heightAt(up.s) - 0.1, bump = 0.5 * Math.sin(x * 0.23 + 1) * Math.cos(z * 0.31 + x * 0.05) * Math.min(1, 5 * t * (1 - t))
  return on > 0 ? lerp(-1, lerp(a, b, lerp(t, smoothstep(0, 1, t), 0.55)) + bump, on) : -Infinity
}

/** Le relief autour de la piste : de plain-pied avec elle, puis il rejoint `y`, le terrain d'origine. */
export function levelRoad(x: number, z: number, y: number) {
  const list = around(x, z)
  if (!list) return y
  // La montée longe le port quinze mètres plus haut : au pied du mur, elle ne compte plus ; au-dessus, c'est le port qui s'efface
  const up = z > 120 && z < 190 && x < 190 ? beside(x, z, 100, 432) : null
  const cliff = up ? smoothstep(WALL[0] - 14, WALL[0] + 6, up.s) * (1 - smoothstep(WALL[1] - 4, WALL[1] + 10, up.s)) : 0, low = up ? smoothstep(-8.6, -9.5, up.d) : 0
  let sum = 0, bed = 0, best = Infinity, all = Infinity, at = 0
  for (const p of list) {
    const dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz
    if (d < all) { all = d; at = p.s }
    if (p.under) continue
    let k = 1
    if (cliff) k = p.s > 100 && p.s < 432 ? 1 - cliff * low : p.s > 1030 && p.s < 1340 ? 1 - cliff * (1 - low) : 1
    if (k <= 0) continue
    const e = d + 4, w = k / (e * e * e)
    sum += w; bed += w * p.y
    if (d < best) best = d
  }
  { // La projection exacte sur la route, pour que la pente soit lisse
    const p = road[at], along = (x - p.x) * Math.sin(p.yaw) + (z - p.z) * Math.cos(p.yaw)
    if (Math.abs(along) < 3) { at = wrapS(at + along); all -= along * along }
  }
  const d = Math.sqrt(best), base = sum > 0 ? bed / sum - 0.1 : y, foot = Math.min(46, 13 + 2.2 * Math.abs(base - y)) // un talus d'autant plus long qu'il est haut
  let h = lerp(base, y, smoothstep(9, foot, d))
  // Au-dessus du tunnel, une colline qui descend jusqu'aux docks. Elle se prolonge un peu devant chaque entrée,
  // de part et d'autre de la route : la colline s'ouvre au lieu d'être coupée net, et le portique cache la marche
  const off = Math.sqrt(Math.max(0, all)), gap = Math.max(TUNNEL_S[0] - at, at - TUNNEL_S[1])
  if (gap < 26) {
    const y0 = road[Math.floor(at)].y, deep = smoothstep(0, 40, Math.min(at - TUNNEL_S[0], TUNNEL_S[1] - at)), wide = 46 + 8 * Math.sin(x * 0.055 + 0.7) + 5 * Math.sin(z * 0.11 + x * 0.03)
    const lump = (1.5 * Math.sin(x * 0.09 + 1) * Math.cos(z * 0.12) + 0.8 * Math.sin(x * 0.21 - z * 0.17)) * smoothstep(0, 14, off + 14 * deep)
    let cover = y0 + 9.5 + 2.5 * deep + lump * deep - (y0 + 14) * smoothstep(10, wide, off)
    if (x < 330 && z > 140) cover = Math.min(cover, Math.max(0, (194 - z) * 1.25)) // le bas de la pente s'arrête au boulevard des docks
    if (gap <= 0) h = Math.max(h, cover)
    else h = lerp(h, Math.max(h, cover), smoothstep(10, 18, off) * (1 - smoothstep(0, 26, gap)))
  }
  h = Math.max(h, bank(x, z, up))
  // Sur la route et ses accotements : exactement à sa hauteur, un peu dessous. Le ruban, lui, est dessiné et roulé à part.
  const u = roadUnder(x, z)
  if (u && !inTunnel(u.s)) h = u.y - (Math.abs(u.d) < ROAD.side - 1.2 || Math.abs(u.d) > ROAD.side + 0.2 ? 0.5 : 0.16)
  return h
}

/** Cases de 8 m : pour chacune, les points de la route qui la touchent. Partout ailleurs, la recherche s'arrête là. */
const CELL = 8, cells = new Map<number, number[]>(), key = (x: number, z: number) => Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)
road.forEach((p, i) => {
  const l = reach(i, 1) + 1.2, r = -reach(i, -1) - 1.2, cx = Math.cos(p.yaw), cz = -Math.sin(p.yaw), at = new Set<number>()
  for (let d = r; ; d = Math.min(l, d + 2)) { at.add(key(p.x + cx * d, p.z + cz * d)); if (d >= l) break }
  for (const k of at) { if (!cells.has(k)) cells.set(k, []); cells.get(k)!.push(i) }
})
export interface OnRoad { /** Mètres depuis l'origine du tour. */ s: number; /** Écart à l'axe, positif à gauche. */ d: number; y: number }
/** Le point de la route à la verticale de (x, z), accotements compris, ou null à côté. */
export function roadUnder(x: number, z: number): OnRoad | null {
  const list = cells.get(key(x, z))
  if (!list) return null
  let best = Infinity, hit: OnRoad | null = null
  for (const i of list) {
    const a = road[i], b = roadPoint(i + 1), ux = b.x - a.x, uz = b.z - a.z, l = ux * ux + uz * uz, k = clamp(((x - a.x) * ux + (z - a.z) * uz) / l, 0, 1)
    const dx = x - a.x - ux * k, dz = z - a.z - uz * k, e = dx * dx + dz * dz
    if (e >= best) continue
    const d = Math.sign(dx * uz - dz * ux) * Math.sqrt(e)
    if (Math.abs(d) > reach(i, Math.sign(d) || 1)) continue // l'autre route, juste à côté, est peut-être la bonne
    best = e
    hit = { s: i + k, d, y: lerp(a.y, b.y, k) }
  }
  if (!hit) return null
  // Passé le bord, l'accotement s'efface dans le sol
  hit.y -= 0.12 * smoothstep(ROAD.side - 0.8, ROAD.side, Math.abs(hit.d)) * (inTunnel(hit.s) || onQuay(hit.s, hit.d) ? 0 : 1)
  return hit
}
/** Vrai dans un muret. */
export function hitsRail(x: number, y: number, z: number) {
  const u = roadUnder(x, z)
  if (!u || Math.abs(Math.abs(u.d) - RAIL.at - RAIL.thick / 2) > RAIL.thick / 2 + 0.25 || y > u.y + RAIL.h || y < u.y - 0.6) return false
  return RAILS.some(([a, b, side]) => u.s > a && u.s < b && u.d * side > 0)
}

/** Vrai si un arbre de rayon `r`, dont la cime est à `top`, gênerait la route. Au-dessus du tunnel, tout pousse. */
export const shadesRoad = (x: number, z: number, top: number, r: number) => (around(x, z) ?? []).some((p) => Math.hypot(p.x - x, p.z - z) < ROAD.side + 2 + r && top > p.y - 1 && !inTunnel(p.s, -6))
