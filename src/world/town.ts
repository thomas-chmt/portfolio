import { CASINO, CORNER, inTunnel, LAP, onQuay, openDist, PORT, reach, road, roadPoint, wrapS } from './circuit-ground'
import { BORES } from './landing'
import { solids } from './layout'
import { seeded } from './math'
import { streetEdge } from './streets'
import { DOCKS, edgeDist, FRONTAGE, inSea, SHORE, SLIPS, WATER } from './plan'
import { WAYS } from './subway-ground'
import { landHeight, terrainHeight } from './terrain'

/**
 * Ce qui n'est pas aligné sur la grille : les tours qui ferment la map, puis le casino, les tribunes, les yachts, les panneaux et les palmiers du circuit. Des volumes tournés, sans aucun dessin :
 * la physique s'y cogne, et circuit-decor.ts les habille. Rien n'est jamais posé sur la piste ni sur ses accotements.
 */
/** Une boîte tournée de `yaw`, de `w` sur son axe x et `d` sur son axe z, entre deux altitudes. */
export interface Block { x: number; z: number; yaw: number; w: number; d: number; y0: number; y1: number }
export const walls: Block[] = []
/** Les troncs et les poteaux. */
export const trunks: { x: number; z: number; y: number; r: number }[] = []

/** Le point à `d` mètres à gauche de la route, tourné comme elle. */
export const aside = (s: number, d: number) => { const p = roadPoint(s); return { x: p.x + Math.cos(p.yaw) * d, z: p.z - Math.sin(p.yaw) * d, y: p.y, yaw: p.yaw } }
const at = (b: { x: number; z: number; yaw: number }, u: number, v: number): [number, number] => [b.x + Math.cos(b.yaw) * u + Math.sin(b.yaw) * v, b.z - Math.sin(b.yaw) * u + Math.cos(b.yaw) * v]
/** Une grille de points qui couvre la boîte. */
function* spread(b: Block, more = 0) {
  const nu = Math.ceil(b.w / 3), nv = Math.ceil(b.d / 3)
  for (let i = 0; i <= nu; i++) for (let j = 0; j <= nv; j++) yield at(b, (i / nu - 0.5) * (b.w + more * 2), (j / nv - 0.5) * (b.d + more * 2))
}
const hits = (b: Block, x: number, z: number, margin = 0) => { const dx = x - b.x, dz = z - b.z, c = Math.cos(b.yaw), s = Math.sin(b.yaw); return Math.abs(dx * c - dz * s) < b.w / 2 + margin && Math.abs(dx * s + dz * c) < b.d / 2 + margin }

/** Les endroits qui restent dégagés : la ville d'origine, les passages, les docks et leur esplanade, les bouches du métro. [x0, x1, z0, z1] */
const KEEP: number[][] = [
  [-126, 107.5, -70, 104], [92, 106, 0, 200], [104, 172, 184, 240], [DOCKS.x - 100, 372, SHORE.gate.z - 46, 480], [56, 108, 180, 200], [-56, -32, 172, 210], [92, 130, 158, 200],
  ...BORES.map((b) => [b.x0 - 5, b.x1 + 5, b.from - 6, b.to + 14]), ...WAYS.map((w) => [w.x0 - 3, w.x1 + 3, w.z0 - 3, w.z1 + 16]),
]
/** Vrai si la boîte ne gêne rien ; `gap` : mètres libres au-delà des accotements. */
function free(b: Block, gap = 1) {
  for (const [x, z] of spread(b, 0.5)) {
    if (openDist(x, z) < 8.4 + gap || inSea(x, z) || edgeDist(x, z) < 0 || streetEdge(x, z) < 2.5) return false
    if (KEEP.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1)) return false
    if (walls.some((o) => hits(o, x, z, 0.6)) || solids.some((o) => o.top > 0.3 && x > o.x0 - 1 && x < o.x1 + 1 && z > o.z0 - 1 && z < o.z1 + 1)) return false
  }
  return true
}
/** Altitudes du sol sous la boîte : la plus basse, la plus haute. */
function feet(b: Block) { let low = Infinity, high = -Infinity; for (const [x, z] of spread(b)) { const y = terrainHeight(x, z); low = Math.min(low, y); high = Math.max(high, y) } return [low, high] }

// --- Les tours qui ferment la map
/** Des parcelles côte à côte le long du bord, `back` mètres derrière lui. `w` : leur profondeur, `d` : leur façade. */
export function frontage(rnd: () => number, back: number, step: number, deep: number) {
  const list: Block[] = []
  for (const { line, out } of FRONTAGE) for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1], l = Math.hypot(bx - ax, bz - az), yaw = Math.atan2(bx - ax, bz - az), more = back * 0.45, n = Math.max(1, Math.round((l + more * 2) / 25)), lot = (l + more * 2) / n
    for (let k = 0; k < n; k++) {
      const u = lot * (k + 0.5) - more, w = deep + rnd() * 8, off = out * (back + Math.floor(rnd() * 3) * step + w / 2), x = ax + Math.sin(yaw) * u + Math.cos(yaw) * off, z = az + Math.cos(yaw) * u - Math.sin(yaw) * off
      list.push({ x, z, yaw, w, d: lot - (back ? 0.4 : 0.05), y0: -8, y1: 0 })
    }
  }
  return list
}
export const TOWERS = frontage(seeded(61), 0, 0.5, 17)
{ const rnd = seeded(67); for (const o of TOWERS) { o.y1 = (o.x < -100 && o.z < 110 ? landHeight(-118, o.z) : 0) + 28 + 46 * rnd() * (0.6 + 0.4 * Math.sin((o.x + o.z) * 0.021)); walls.push(o) } }

// --- La ville derrière les montagnes du ski : on ne fait que la voir
/** D'où on regarde, dans la vallée : le lac, la pente, le col, le refuge, le télésiège. */
const VIEWS = [[4, -405], [15, -300], [30, -215], [-35, -385], [45, -380]].map(([x, z]) => ({ x, z, y: terrainHeight(x, z) + 4 }))
/** L'altitude à partir de laquelle une tour dépasse des crêtes, pour presque tous ces points de vue. */
function overRidge(x: number, z: number) {
  const tops = VIEWS.map((e) => {
    const l = Math.hypot(x - e.x, z - e.z)
    let up = -1
    for (let d = 6; d < l; d += 5) up = Math.max(up, ((Math.abs(e.x + ((x - e.x) * d) / l) < 130 ? terrainHeight : landHeight)(e.x + ((x - e.x) * d) / l, e.z + ((z - e.z) * d) / l) - e.y) / d)
    return e.y + up * l
  }).sort((a, b) => a - b)
  return tops[3]
}
export const HINTER: Block[] = []
{
  const rnd = seeded(83), line = [[-184, -206], [-186, -430], [-128, -556], [128, -556], [186, -430], [184, -206]]
  for (const row of [0, 1]) for (let i = 0; i < line.length - 1; i++) {
    const [ax, az] = line[i], [bx, bz] = line[i + 1], l = Math.hypot(bx - ax, bz - az), n = Math.round(l / 31), yaw = Math.atan2(bx - ax, bz - az)
    for (let k = 0; k < n; k++) {
      const u = ((k + 0.25 + row * 0.5 + (rnd() - 0.5) * 0.3) * l) / n, off = row * 46 + rnd() * 16, x = ax + Math.sin(yaw) * u + Math.cos(yaw) * off, z = az + Math.cos(yaw) * u - Math.sin(yaw) * off
      // Des groupes de tours et des creux : la crête reste lisible
      const crowd = 0.5 + 0.5 * Math.sin((ax + bx) * 0.7 + u * 0.045 + i * 2)
      HINTER.push({ x, z, yaw: yaw + (rnd() - 0.5) * 0.3, w: 18 + rnd() * 12, d: 18 + rnd() * 14, y0: -30, y1: overRidge(x, z) + 6 + row * 14 + crowd * 34 + rnd() * 34 })
    }
  }
}

// --- Le casino et sa fontaine
export const PALACE = { w: 36, h: 12, d: 15, court: 15.5 }
walls.push({ x: CASINO.x, z: CASINO.z, yaw: CASINO.yaw, w: PALACE.w + 1, d: PALACE.d + 1, y0: CASINO.y - 3, y1: CASINO.y + 18 })
export const FOUNTAIN = { x: CASINO.x + Math.sin(CASINO.yaw) * PALACE.court, z: CASINO.z + Math.cos(CASINO.yaw) * PALACE.court }
for (const turn of [0, Math.PI / 4]) walls.push({ ...FOUNTAIN, yaw: CASINO.yaw + turn, w: 8, d: 8, y0: CASINO.y - 1, y1: CASINO.y + 1 })

// --- Les tribunes : le premier rang au bord de la piste, puis neuf gradins
export const ROWS = 9, STEP_DEEP = 0.85
export interface Stand { x: number; y: number; z: number; /** Vers où montent les gradins, à droite de ce cap. */ yaw: number; len: number }
export const stands: Stand[] = []
for (const [s, side, len] of [[LAP - 48, 1, 54], [48, 1, 40], [CORNER.tabac + 4, -1, 26], [CORNER.pool - 32, -1, 34], [CORNER.portier + 22, 1, 22], [CORNER.rascasse + 4, 1, 20]] as const) {
  const deep = ROWS * STEP_DEEP + 0.6, p = aside(s, side * (9.4 + deep / 2)), b: Block = { x: p.x, z: p.z, yaw: p.yaw, w: deep, d: len, y0: 0, y1: 0 }
  // On la recule un peu si la piste tourne devant elle
  let back = 0; while (back < 5 && !free(b, 0.5)) { back += 0.5; Object.assign(b, (({ x, z }) => ({ x, z }))(aside(s, side * (9.4 + deep / 2 + back)))) }
  const [low, high] = feet(b)
  if (back >= 5 || high - low > 6) continue
  const front = aside(s, side * (9.4 + back))
  b.y0 = low - 1; b.y1 = high + 9; walls.push(b)
  stands.push({ x: front.x, y: high, z: front.z, yaw: p.yaw + (side < 0 ? Math.PI : 0), len })
}

// --- Les panneaux au bord de la piste, comme des sponsors : à l'extérieur des virages et le long des lignes droites
export interface Board { x: number; y: number; z: number; yaw: number; n: number }
export const boards: Board[] = [], BOARD = { w: 7.4, h: 1.5 }
{
  let n = 0
  for (let s = 30; s < LAP; s += 34) for (const side of [1, -1]) {
    if (inTunnel(s, 14)) continue
    const c = road[s].curve, want = Math.abs(c) > 0.012 ? -Math.sign(c) : s % 68 < 34 ? 1 : -1 // courbure > 0 : on tourne à gauche, l'extérieur est à droite
    if (side !== want) continue
    const p = aside(s, side * (reach(s, side) + 0.9)), b: Block = { x: p.x, z: p.z, yaw: p.yaw, w: 0.4, d: BOARD.w, y0: p.y - 1.5, y1: p.y + BOARD.h + 0.3 }
    const [low, high] = feet(b)
    if (!free(b, 0.1) || low < p.y - 2.5 || high > p.y + 0.6) continue
    walls.push(b); boards.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw - (side * Math.PI) / 2, n: n++ })
  }
}

// --- La piscine, entre les deux lignes droites (son bord est dans layout.ts)
export const POOL = { x: -134, z: 311, w: 8, d: 21 }
// --- Les yachts, la poupe contre la piste de la chicane à la Rascasse, puis quelques-uns devant l'entrée des docks
export interface Yacht { x: number; z: number; yaw: number; len: number; wide: number; n: number }
export const yachts: Yacht[] = []
{
  const rnd = seeded(44)
  const moor = (x: number, z: number, yaw: number, len: number) => {
    const wide = len * 0.27, b: Block = { x, z, yaw, w: wide, d: len, y0: WATER - 2, y1: WATER + len * 0.32 }
    for (const [px, pz] of spread(b, 0.2)) if (!inSea(px, pz)) return
    for (const [px, pz] of spread(b, 0.8)) if (walls.some((o) => hits(o, px, pz, 0.8)) || SLIPS.some((o) => px > o.x0 - 2 && px < o.x1 + 2 && pz < o.z1 + 8)) return
    walls.push(b); yachts.push({ x, z, yaw, len, wide, n: yachts.length })
  }
  for (let s = PORT[0]; s < CORNER.rascasse - 8; s += 1) {
    const len = 12 + rnd() * 12, p = aside(s, reach(s, 1) + 0.5 + len / 2)
    moor(p.x, p.z, p.yaw + Math.PI / 2 + (rnd() - 0.5) * 0.08, len)
  }
  for (let x = SHORE.from + 5; x < 100; x += 5) { const len = 13 + rnd() * 11; moor(x, SHORE.front + 1.8 + len / 2, (rnd() - 0.5) * 0.08, len) }
}

// --- Lampadaires et palmiers
export const lamps: { x: number; y: number; z: number; yaw: number; s: number }[] = [], palms: { x: number; y: number; z: number; s: number }[] = []
{
  const rnd = seeded(12), blocked = (x: number, z: number, gap: number) => openDist(x, z) < 8.5 || inSea(x, z) || streetEdge(x, z) < 0.6 || solids.some((o) => o.top > terrainHeight(x, z) + 0.4 && x > o.x0 - 0.5 && x < o.x1 + 0.5 && z > o.z0 - 0.5 && z < o.z1 + 0.5) || walls.some((o) => o.y1 > o.y0 && hits(o, x, z, gap)) || BORES.some((b) => x > b.x0 - 1.5 && x < b.x1 + 1.5 && z > b.from && z < b.to + 4) || WAYS.some((w) => x > w.x0 - 1 && x < w.x1 + 1 && z > w.z0 - 1 && z < w.z1 + 6)
  for (let s = 15; s < LAP; s += 30) {
    if (inTunnel(s, 4)) continue
    const c = road[s].curve, first = c > 0.01 ? -1 : 1
    for (const side of [first, -first]) {
      const p = aside(s, side * (reach(s, side) + 0.5)), quay = onQuay(s, side)
      if (!quay && (blocked(p.x, p.z, 0.3) || Math.abs(terrainHeight(p.x, p.z) - p.y) > 1.5)) continue
      if (quay) continue
      lamps.push({ x: p.x, y: p.y, z: p.z, yaw: p.yaw + (side < 0 ? Math.PI : 0), s }); trunks.push({ x: p.x, z: p.z, y: p.y, r: 0.1 })
      break
    }
  }
  const plant = (x: number, z: number, scale: number) => { if (blocked(x, z, 0.8) || trunks.some((t) => Math.hypot(t.x - x, t.z - z) < 3)) return; const y = terrainHeight(x, z); palms.push({ x, y: y - 0.1, z, s: scale }); trunks.push({ x, z, y, r: 0.2 }) }
  for (let i = 0; i < 14; i++) { const a = (i / 14) * Math.PI * 2; if (Math.cos(a - CASINO.yaw) > -0.75) plant(FOUNTAIN.x + Math.sin(a) * 11.5, FOUNTAIN.z + Math.cos(a) * 11.5, 1.05 + rnd() * 0.3) }
  for (let s = CORNER.chicane + 10; s < CORNER.noghes; s += 13) { const p = aside(s, -10); plant(p.x, p.z, 0.95 + rnd() * 0.35) }
  for (let s = LAP - 130; s < LAP + 110; s += 17) for (const side of [1, -1]) { const p = aside(wrapS(s), side * 10); plant(p.x, p.z, 1 + rnd() * 0.35) }
  for (let x = 66; x < 104; x += 12) plant(x, 196, 0.95 + rnd() * 0.3)
  for (const z of [192, 212, 222, 232]) plant(110.5, z, 1.1)
}

// --- Recherche rapide, par cases de 16 m
const CELL = 16, cells = new Map<number, Block[]>(), key = (x: number, z: number) => Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)
for (const b of walls) {
  const r = Math.hypot(b.w, b.d) / 2 + 1
  for (let i = Math.floor((b.x - r) / CELL); i <= Math.floor((b.x + r) / CELL); i++) for (let j = Math.floor((b.z - r) / CELL); j <= Math.floor((b.z + r) / CELL); j++) { const k = i * 1000 + j; if (!cells.has(k)) cells.set(k, []); cells.get(k)!.push(b) }
}
/** Le volume qui occupe ce point, s'il y en a un. */
export function inTown(x: number, y: number, z: number, margin = 0) {
  for (const b of cells.get(key(x, z)) ?? []) if (y > b.y0 - margin && y < b.y1 + margin && hits(b, x, z, margin)) return b
  return null
}
