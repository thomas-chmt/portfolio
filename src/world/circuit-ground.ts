import { clamp, lerp, smoothstep, wrapAngle } from './math'

/**
 * Le circuit de Monaco : son tracé seul, sans rien d'autre, pour que le relief, les tours et la course s'en servent.
 * Le vrai plan (bacinger/f1-circuits, licence MIT) à 55 %, tourné de 22° : seuls l'épingle et la Rascasse sont un peu ouvertes.
 * Le départ et le port à l'ouest, le casino et l'épingle à l'est ; entre les deux, la montée et le tunnel traversent la montagne.
 */
/** Points de contrôle [x, z] d'une B-spline fermée, en décimètres, depuis la ligne de départ. */
const CTRL = [
  -1913,-550, -1898,-607, -1881,-663, -1863,-720, -1846,-777, -1828,-833, -1808,-889, -1786,-944, -1764,-998, -1740,-1053, -1715,-1106, -1689,-1160, -1662,-1212, -1633,-1264, -1600,-1313,
  -1565,-1361, -1527,-1407, -1490,-1453, -1457,-1502, -1430,-1554, -1405,-1608, -1363,-1649, -1306,-1663, -1247,-1655, -1190,-1640, -1133,-1623, -1076,-1607, -1019,-1592, -962,-1577, -905,-1562,
  -847,-1549, -789,-1536, -731,-1527, -672,-1520, -613,-1514, -554,-1508, -495,-1502, -436,-1496, -377,-1490, -318,-1484, -260,-1477, -201,-1469, -142,-1460, -85,-1447, -27,-1434,
  30,-1419, 87,-1403, 145,-1390, 204,-1385, 263,-1385, 322,-1387, 382,-1390, 441,-1394, 500,-1397, 559,-1400, 618,-1401, 677,-1399, 736,-1394, 795,-1385, 853,-1374,
  911,-1362, 969,-1349, 1026,-1335, 1084,-1321, 1142,-1310, 1201,-1302, 1260,-1302, 1318,-1309, 1376,-1324, 1431,-1345, 1484,-1371, 1533,-1404, 1576,-1445, 1609,-1494, 1631,-1549,
  1646,-1606, 1655,-1665, 1657,-1724, 1653,-1783, 1638,-1840, 1613,-1894, 1587,-1947, 1563,-2001, 1546,-2058, 1544,-2117, 1561,-2173, 1595,-2221, 1639,-2262, 1687,-2296, 1737,-2327,
  1788,-2357, 1839,-2387, 1890,-2418, 1940,-2449, 1991,-2480, 2041,-2511, 2092,-2542, 2142,-2573, 2193,-2604, 2243,-2635, 2293,-2666, 2344,-2697, 2394,-2728, 2445,-2758, 2503,-2768,
  2558,-2748, 2598,-2705, 2623,-2651, 2631,-2593, 2629,-2534, 2623,-2475, 2619,-2416, 2617,-2356, 2616,-2297, 2631,-2240, 2672,-2199, 2730,-2188, 2784,-2209, 2818,-2257, 2825,-2315,
  2824,-2375, 2819,-2434, 2818,-2493, 2838,-2548, 2882,-2586, 2940,-2599, 2999,-2601, 3058,-2601, 3115,-2585, 3156,-2544, 3170,-2487, 3159,-2429, 3139,-2373, 3119,-2317, 3099,-2262,
  3076,-2207, 3051,-2154, 3023,-2101, 2994,-2050, 2964,-1999, 2933,-1948, 2903,-1897, 2873,-1846, 2841,-1796, 2807,-1748, 2773,-1700, 2738,-1652, 2701,-1605, 2662,-1561, 2621,-1518,
  2579,-1477, 2534,-1438, 2487,-1402, 2440,-1366, 2392,-1332, 2341,-1301, 2290,-1271, 2238,-1242, 2186,-1216, 2132,-1190, 2079,-1164, 2025,-1140, 1969,-1120, 1912,-1106, 1853,-1096,
  1795,-1087, 1736,-1077, 1678,-1069, 1619,-1063, 1560,-1058, 1501,-1054, 1442,-1051, 1383,-1048, 1323,-1045, 1264,-1042, 1205,-1039, 1146,-1038, 1087,-1040, 1028,-1043, 969,-1047,
  910,-1053, 851,-1062, 793,-1070, 734,-1079, 676,-1089, 617,-1100, 560,-1112, 502,-1126, 444,-1139, 385,-1147, 328,-1134, 281,-1098, 226,-1078, 169,-1088, 120,-1121,
  70,-1154, 15,-1174, -42,-1189, -100,-1204, -157,-1219, -214,-1234, -272,-1249, -329,-1264, -386,-1279, -444,-1293, -501,-1308, -559,-1322, -616,-1336, -674,-1350, -731,-1364,
  -789,-1378, -846,-1391, -904,-1405, -962,-1418, -1020,-1431, -1078,-1435, -1134,-1417, -1182,-1383, -1226,-1343, -1269,-1302, -1310,-1260, -1349,-1215, -1385,-1168, -1417,-1118, -1447,-1067,
  -1474,-1014, -1497,-960, -1520,-905, -1542,-850, -1557,-793, -1556,-734, -1535,-679, -1508,-626, -1488,-571, -1485,-512, -1495,-454, -1508,-396, -1521,-338, -1533,-280, -1546,-222,
  -1558,-164, -1571,-107, -1583,-49, -1594,10, -1606,68, -1635,118, -1686,147, -1739,173, -1774,220, -1787,278, -1791,337, -1794,396, -1794,455, -1792,514, -1787,573,
  -1777,632, -1757,687, -1730,740, -1703,793, -1677,846, -1649,898, -1616,947, -1580,994, -1555,1048, -1561,1106, -1597,1152, -1652,1172, -1711,1176, -1771,1178, -1830,1177,
  -1888,1167, -1939,1137, -1968,1086, -1977,1028, -1982,969, -1987,910, -1997,852, -2011,794, -2025,737, -2037,679, -2048,621, -2057,562, -2062,503, -2061,444, -2059,385,
  -2054,326, -2048,267, -2042,208, -2036,149, -2030,90, -2024,31, -2018,-28, -2011,-86, -2003,-145, -1994,-204, -1982,-262, -1970,-319, -1956,-377, -1942,-435, -1928,-492,
]
/** Altitude réelle de la chaussée le long du tour, en mètres (RGE ALTI de l'IGN ; dans le tunnel, une pente régulière) : [mètre, altitude]. */
const PROFILE: [number, number][] = [
  [0, 3.6], [71, 3.8], [106, 5.9], [141, 7.9], [176, 12.4], [212, 17.9], [247, 23.9], [282, 30], [318, 35], [353, 38.6], [388, 39.5], [424, 40.2], [459, 41.8], [494, 42.4], [530, 40.8], [565, 36.3],
  [600, 31.5], [635, 26.2], [671, 21.4], [706, 14.5], [741, 9.5], [776, 7.7], [1000, 7.3], [1058, 6.8], [1094, 4.3], [1129, 2.2], [1270, 2.2], [1341, 1.6], [1376, 1.1], [1552, 1.4], [1588, 2.6], [1623, 3.4], [1693, 3.6],
]
/** La même échelle que le tracé ; le bord du port reste au-dessus de l'eau. */
const SCALE = 0.55, LIFT = 2

export interface RoadPoint { x: number; z: number; y: number; /** Direction de la marche. */ yaw: number; /** Courbure (1/rayon), positive à gauche. */ curve: number; /** Dévers (tangente), positif si la gauche est en bas. */ bank: number; slope: number }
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
    road.push({ x: lerp(a[0], b[0], k), z: lerp(a[1], b[1], k), y: 0, yaw: 0, curve: 0, bank: 0, slope: 0 })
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
    return LIFT + SCALE * lerp(y0, y1, (s - a) / (b - a))
  }), 10), 10)
  road.forEach((p, i) => { p.y = height[i] })
  road.forEach((p, i) => { const a = roadPoint(i - 1), b = roadPoint(i + 1); p.yaw = Math.atan2(b.x - a.x, b.z - a.z); p.slope = (b.y - a.y) / 2 })
  const turn = smooth(road.map((_, i) => wrapAngle(roadPoint(i + 2).yaw - roadPoint(i - 2).yaw) / 4), 3)
  // Des rues : presque aucun dévers
  const bank = smooth(turn.map((c) => clamp(c * 1.4, -0.07, 0.07)), 8)
  road.forEach((p, i) => { p.curve = turn[i]; p.bank = bank[i] })
}

export const ROAD = { half: 4, start: 0 }
/** Les virages, au mètre de leur corde. */
export const CORNER = { devote: 124, massenet: 432, casino: 497, mirabeau: 621, hairpin: 686, portier: 769, chicane: 1141, tabac: 1295, pool: 1372, poolEnd: 1455, rascasse: 1567, noghes: 1614 }
/** Accélérateurs : [début, fin, côté] ; ils ne couvrent que la moitié de la largeur. */
export const BOOSTS: [number, number, number][] = [[LAP - 62, LAP - 50, 1], [930, 942, -1]]
/** Les deux tunnels [entrée, sortie] : la montée sous le sommet, puis de Portier au Tabac. */
export const TUNNELS: [number, number][] = [[137, 402], [846, 1285]]
export const inTunnel = (s: number, margin = 0) => TUNNELS.some(([a, b]) => s > a - margin && s < b + margin)
/** Largeur et hauteur du tunnel : il s'élargit autour de la chicane du port. */
export const TUBE = { half: 6.4, height: 6.4 }
export function tube(s: number) {
  const k = smoothstep(62, 30, Math.abs(s - CORNER.chicane))
  return { half: TUBE.half + 4.6 * k, height: TUBE.height + 2.6 * k }
}
/** Les quatre bouches : le relief y est percé (voir scene.ts). `depth` : longueur du portique, `slope` : pente vers l'intérieur, `yaw` : vers l'intérieur. */
export const MOUTHS = TUNNELS.flatMap(([a, b]) => [[a, 1], [b, -1]]).map(([s, way]) => {
  const p = roadPoint(s)
  return { x: p.x, y: p.y, z: p.z, yaw: p.yaw + (way < 0 ? Math.PI : 0), slope: p.slope * way, depth: 6 }
})

// --- Le relief autour : tout est hors de portée du vélo, on peut donc retailler la montagne librement
/** Le port Hercule : le quai longe la piscine, l'eau va jusqu'au pied de la colline. */
export const BASIN = { x1: -124, z0: -90, z1: 88, water: 0.9, quay: 9.5, bed: -3 }
/** Le casino, à sa vraie place, et la hauteur de son esplanade. */
export const CASINO = { x: 194, z: -179, y: 24.1, yaw: -1.36 }
const few = road.map((p, s) => ({ x: p.x, z: p.z, y: p.y, s, under: inTunnel(s) })).filter((p) => p.s % 4 === 0)
/** Le rectangle de relief que le circuit retouche, de chaque côté. */
export const LAND = [{ x0: -250, x1: -106, z0: -240, z1: 190 }, { x0: 76, x1: 390, z0: -340, z1: -40 }]
export const nearCircuit = (x: number, z: number) => LAND.some((l) => x > l.x0 && x < l.x1 && z > l.z0 && z < l.z1)
/** Distance à la partie du circuit qui est à l'air libre. */
export function openDist(x: number, z: number) { let d = Infinity; for (const p of few) if (!p.under) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2); return Math.sqrt(d) }
/** Distance à la route, tunnels compris. */
export function circuitDist(x: number, z: number) { let d = Infinity; for (const p of few) d = Math.min(d, (p.x - x) ** 2 + (p.z - z) ** 2); return Math.sqrt(d) }

export function levelRoad(x: number, z: number, y: number) {
  if (!nearCircuit(x, z)) return y
  // Chaque portion de route tire le sol à sa hauteur, d'autant plus fort qu'elle est proche
  let sum = 0, bed = 0, best = Infinity, all = Infinity, at = 0
  for (let i = 0; i < few.length; i++) {
    const p = few[i], dx = p.x - x, dz = p.z - z, d = dx * dx + dz * dz
    if (d < all) { all = d; at = p.s }
    if (p.under) continue
    const e = d + 4, w = 1 / (e * e * e)
    sum += w; bed += w * p.y
    if (d < best) best = d
  }
  { // La projection exacte sur la route, pour que la pente soit lisse
    const p = road[at], along = (x - p.x) * Math.sin(p.yaw) + (z - p.z) * Math.cos(p.yaw)
    if (Math.abs(along) < 3) { at = wrapS(at + along); all -= along * along }
  }
  const d = Math.sqrt(best), west = x < 0
  const l = LAND[west ? 0 : 1], rim = smoothstep(0, 24, Math.min(x - l.x0, l.x1 - x, z - l.z0, l.z1 - z) + (west && l.x1 - x < 24 ? l.x1 - x : 0))
  let h = lerp(bed / sum - 0.4, y, smoothstep(west ? 11 : 13, west ? 38 : lerp(30, 64, smoothstep(112, 150, x)), d))
  // Au-dessus des tunnels, un large versant qui descend jusqu'à la plaine. Il se prolonge un peu devant chaque entrée,
  // de part et d'autre de la route : la colline s'ouvre au lieu d'être coupée net, et le portique cache la marche
  const off = Math.sqrt(Math.max(0, all)), [gap, a, b] = TUNNELS.map(([a, b]) => [Math.max(a - at, at - b), a, b]).sort((p, q) => p[0] - q[0])[0]
  if (gap < 34) {
    const y0 = roadPoint(Math.floor(at)).y, deep = smoothstep(0, 40, Math.min(at - a, b - at)), wide = 50 + 9 * Math.sin(x * 0.055 + 0.7) + 6 * Math.sin(z * 0.11 + x * 0.03)
    const lump = (1.5 * Math.sin(x * 0.09 + 1) * Math.cos(z * 0.12) + 0.8 * Math.sin(x * 0.21 - z * 0.17)) * smoothstep(0, 14, off + 14 * deep)
    const cover = y0 + 9 + 3 * deep + lump * deep - (y0 + 16) * smoothstep(9, wide, off)
    if (gap <= 0) h = Math.max(h, cover)
    else h = lerp(h, Math.max(h, cover), smoothstep(9, 17, off) * (1 - smoothstep(0, 34, gap)))
  }
  if (!west) h = lerp(CASINO.y, h, smoothstep(25, 44, Math.hypot(x - CASINO.x + 9, z - CASINO.z)))
  if (gap > 0 && d < 7) {
    // Tout près de la route : exactement à sa hauteur
    const u = roadUnder(x, z)
    if (u) h = Math.min(h, u.y - 0.4)
  }
  if (west) {
    const side = basinSide(x, z)
    if (side > -1.5) h = lerp(h, Math.min(h, BASIN.bed), smoothstep(-1.5, 2, side))
  }
  return lerp(y, h, rim)
}
/** Distance vers l'intérieur du port (négatif : sur la terre). */
export function basinSide(x: number, z: number) {
  if (x < -190 || x > BASIN.x1 + 3 || z < BASIN.z0 - 3 || z > BASIN.z1 + 3) return -9
  let best = Infinity, d = 0
  for (const p of few) if (p.s > 1290 && p.s < 1600) { const e = (p.x - x) ** 2 + (p.z - z) ** 2; if (e < best) { best = e; d = p.x < x ? 1 : -1 } }
  return Math.min(d * Math.sqrt(best) - BASIN.quay, BASIN.x1 - x + Math.sin(z * 0.3) * 0.8, z - BASIN.z0, BASIN.z1 - z)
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

/** Vrai si un arbre de rayon `r`, dont la cime est à `top`, gênerait la route. Au-dessus des tunnels, tout pousse. */
export const shadesRoad = (x: number, z: number, top: number, r: number) => few.some((p) => Math.hypot(p.x - x, p.z - z) < ROAD.half + 6 + r && top > p.y - 1 && !inTunnel(p.s, -6))
