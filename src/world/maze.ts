/** Le labyrinthe sous la place haute : un plan de croisements, symétrique comme sur la borne. */
export const MAZE = { cols: 16, rows: 4, x: -38.4, z: -45.9, dx: 7.5, dz: 7, half: 2.45, roof: 4.1, wrap: 11, mouths: [3, 12], tunnelRow: 2, pen: [[7, 1], [8, 1]] } as const
export const mazeX = (i: number) => MAZE.x + i * MAZE.dx
export const mazeZ = (j: number) => MAZE.z + j * MAZE.dz
// Couloirs de la moitié ouest ; l'autre moitié est son miroir. Aucune impasse.
const ACROSS = [[0, 1, 2, 4, 5, 6, 7], [0, 1, 3, 4, 5], [0, 1, 3, 4, 5, 6, 7], [0, 1, 2, 3, 5, 6, 7]]
const DOWN = [[0, 2, 3, 4, 6], [1, 2, 3, 5, 6], [0, 2, 4, 5, 7]]
const last = MAZE.cols - 1

export type Cell = readonly [number, number]
export const cellId = (i: number, j: number) => j * MAZE.cols + i
/** Couloirs [de, vers], sans l'enclos des fantômes ni le passage qui relie les deux bords. */
export const corridors: [Cell, Cell][] = []
ACROSS.forEach((row, j) => { for (const i of row) { corridors.push([[i, j], [i + 1, j]]); if (i !== 7) corridors.push([[last - 1 - i, j], [last - i, j]]) } })
DOWN.forEach((row, j) => { for (const i of row) for (const k of [i, last - i]) corridors.push([[k, j], [k, j + 1]]) })

/** Voisins de chaque croisement. */
export const links = new Map<number, Cell[]>()
const link = (a: Cell, b: Cell) => { const k = cellId(a[0], a[1]); links.set(k, [...(links.get(k) ?? []), b]) }
for (const [a, b] of corridors) { link(a, b); link(b, a) }
link([0, MAZE.tunnelRow], [last, MAZE.tunnelRow]); link([last, MAZE.tunnelRow], [0, MAZE.tunnelRow])

type Rect = [x0: number, x1: number, z0: number, z1: number]
const h = MAZE.half
/** Tout ce qui est creux. */
export const rooms: Rect[] = []
for (let j = 0; j < MAZE.rows; j++) for (let i = 0; i < MAZE.cols; i++) rooms.push([mazeX(i) - h, mazeX(i) + h, mazeZ(j) - h, mazeZ(j) + h])
for (const [a, b] of [...corridors, [MAZE.pen[0], MAZE.pen[1]] as [Cell, Cell]]) rooms.push([mazeX(a[0]) - h, mazeX(b[0]) + h, mazeZ(a[1]) - h, mazeZ(b[1]) + h])
/** Les portes de l'enclos : les fantômes passent, pas le joueur. */
export const doors: Rect[] = MAZE.pen.map(([i, j]) => [mazeX(i) - h, mazeX(i) + h, mazeZ(j - 1) + h, mazeZ(j) - h])
rooms.push(...doors)
for (const i of MAZE.mouths) rooms.push([mazeX(i) - h, mazeX(i) + h, mazeZ(3), -20])
rooms.push([mazeX(0) - h - MAZE.wrap, mazeX(0), mazeZ(MAZE.tunnelRow) - h, mazeZ(MAZE.tunnelRow) + h], [mazeX(last), mazeX(last) + h + MAZE.wrap, mazeZ(MAZE.tunnelRow) - h, mazeZ(MAZE.tunnelRow) + h])
const hollow = (x: number, z: number) => rooms.some(([x0, x1, z0, z1]) => x > x0 && x < x1 && z > z0 && z < z1)

/** Découpe la dalle [x0, x1] x [z0, z1] en rectangles pleins ou creux, les plus grands possible. */
export function cutSlab(x0: number, x1: number, z0: number, z1: number) {
  const cuts = (a: number, b: number, k: 0 | 2) => [...new Set([a, b, ...rooms.flatMap((r) => [r[k], r[k + 1]])].map((v) => Math.round(v * 1000) / 1000))].filter((v) => v >= a && v <= b).sort((p, q) => p - q)
  const xs = cuts(x0, x1, 0), zs = cuts(z0, z1, 2), out: { r: Rect; hollow: boolean }[] = []
  let above: { r: Rect; hollow: boolean }[] = []
  for (let j = 0; j < zs.length - 1; j++) {
    const row: { r: Rect; hollow: boolean }[] = []
    for (let i = 0; i < xs.length - 1; i++) {
      const v = hollow((xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2), p = row[row.length - 1]
      if (p && p.hollow === v) p.r[1] = xs[i + 1]
      else row.push({ r: [xs[i], xs[i + 1], zs[j], zs[j + 1]], hollow: v })
    }
    above = row.map((t) => {
      const up = above.find((u) => u.hollow === t.hollow && u.r[0] === t.r[0] && u.r[1] === t.r[1])
      if (up) { up.r[3] = t.r[3]; return up }
      out.push(t)
      return t
    })
  }
  return out
}

/** Contour des murs : segments [x, z, x, z], pour les néons et la mini-carte. */
export const outline: [number, number, number, number][] = []
{
  const round = (v: number) => Math.round(v * 1000) / 1000, e = 0.01
  const xs = [...new Set(rooms.flatMap((r) => [round(r[0]), round(r[1])]))].sort((a, b) => a - b), zs = [...new Set(rooms.flatMap((r) => [round(r[2]), round(r[3])]))].sort((a, b) => a - b)
  const push = (s: [number, number, number, number]) => {
    const p = outline[outline.length - 1]
    if (p && p[2] === s[0] && p[3] === s[1] && (p[0] === s[2] || p[1] === s[3])) { p[2] = s[2]; p[3] = s[3] } else outline.push(s)
  }
  for (const side of [-e, e]) {
    for (const z of zs) for (let i = 0; i < xs.length - 1; i++) { const m = (xs[i] + xs[i + 1]) / 2; if (z < -20 && hollow(m, z + side) && !hollow(m, z - side)) push([xs[i], z, xs[i + 1], z]) }
    for (const x of xs) for (let j = 0; j < zs.length - 1; j++) { const m = (zs[j] + zs[j + 1]) / 2; if (hollow(x + side, m) && !hollow(x - side, m) && Math.abs(x - mazeX(0) + h + MAZE.wrap) > 0.1 && Math.abs(x - mazeX(last) - h - MAZE.wrap) > 0.1) push([x, zs[j], x, zs[j + 1]]) }
  }
}
