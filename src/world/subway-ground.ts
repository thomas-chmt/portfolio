import type { Dir, Solid } from './solids'

/**
 * Le métro : une ligne droite nord-sud, du port au lac gelé, avec un arrêt sous la place. Trois stations à quai, et entre elles
 * un tunnel à voie unique : on peut y rouler, au ralenti, avec des niches pour laisser passer la rame.
 * Rien que des formes, sans Three.js : le terrain, la physique et le dessin lisent le même plan.
 * Le quai est au niveau de la salle d'arcade ; la voie est à peine plus basse, on en sort en roulant.
 */
export const SUB = { floor: -18, bed: -18.28, roof: -10.5, clear: 7.5, x0: -86, track: -81, axis: -83.5, z0: -476, z1: 136, tube: 70 }

export type Style = 'lake' | 'city' | 'line' | 'port' | 'way'
interface Room { x0: number; x1: number; z0: number; z1: number; style: Style }
/** Les salles, bord à bord. La dernière est le passage vers la salle d'arcade. */
export const ROOMS: Room[] = [
  { x0: -86, x1: -67, z0: -476, z1: -440, style: 'lake' },
  { x0: -67, x1: -54, z0: -476, z1: -450, style: 'lake' },
  { x0: -86, x1: -81, z0: -440, z1: -84, style: 'line' },
  { x0: -86, x1: -61, z0: -84, z1: -44, style: 'city' },
  { x0: -86, x1: -81, z0: -44, z1: 104, style: 'line' },
  { x0: -86, x1: -67, z0: 104, z1: 136, style: 'port' },
  { x0: -67, x1: -66, z0: 120, z1: 132, style: 'port' },
]
/** Les stations, du nord au sud. */
export const STATIONS = ROOMS.filter((r) => r.x0 === SUB.x0 && r.style !== 'line')
/** Les niches du tunnel : on s'y range quand la rame arrive. */
export const NICHES = [-420, -380, -340, -300, -260, -220, -180, -140, -20, 20, 60].map((z0) => ({ x0: -81, x1: -78, z0, z1: z0 + 6, style: 'line' as Style }))
ROOMS.push(...NICHES)
/** L'ouverture dans le mur de la salle d'arcade, depuis la station du port. */
export const DOOR = { z0: 120, z1: 132 }
/** Les trois rampes : `top` à la surface (altitude `y`), `foot` sur le quai, à ciel ouvert de `top` à `open`. Alignées sur la grille de 1 m. */
export interface Way { x0: number; x1: number; top: number; foot: number; open: number; y: number }
export const WAYS: Way[] = [{ x0: -69, x1: -61, top: 2, foot: -44, open: -13, y: 0 }, { x0: -74, x1: -67, top: 174, foot: 136, open: 160, y: 0 }, { x0: -62, x1: -54, top: -398, foot: -450, open: -416, y: 3 }]

const inside = (r: { x0: number; x1: number }, a: number, b: number, x: number, z: number) => x >= r.x0 && x <= r.x1 && z >= Math.min(a, b) && z <= Math.max(a, b)
const near = (x: number, z: number) => x >= -86 && x <= -54 && z >= -476 && z <= 174
const room = (x: number, z: number) => ROOMS.find((r) => inside(r, r.z0, r.z1, x, z))
const way = (x: number, z: number) => WAYS.find((w) => inside(w, w.top, w.foot, x, z))
export const wayHeight = (w: Way, z: number) => w.y + ((SUB.floor - w.y) * (z - w.top)) / (w.foot - w.top)

export const inSubwayPit = (x: number, z: number) => near(x, z) && WAYS.some((w) => inside(w, w.top, w.open, x, z))
export const inSubway = (x: number, z: number) => near(x, z) && !!(room(x, z) ?? way(x, z))
/** Entre deux stations, sur la voie. */
export const inTube = (x: number, z: number) => x >= SUB.x0 && x < SUB.track && z > SUB.z0 && z < SUB.z1 && !STATIONS.some((r) => z >= r.z0 && z <= r.z1)
/** Altitude du sol du métro, ou `null` en dehors. */
export function subwayHeight(x: number, z: number): number | null {
  if (!near(x, z)) return null
  if (room(x, z)) return x < SUB.track ? SUB.bed : SUB.floor
  const w = way(x, z)
  return w ? wayHeight(w, z) : null
}
/** Plafond : plat dans les salles, parallèle à la pente dans les rampes, jamais plus haut que `lid`. `null` en dehors. */
export function subwayRoof(x: number, z: number, lid: number): number | null {
  if (!near(x, z)) return null
  if (room(x, z)) return SUB.roof
  const w = way(x, z)
  return w ? Math.min(lid, wayHeight(w, z) + SUB.clear) : null
}

/** Les marquises : la dalle au-dessus de chaque bouche. */
export const CANOPY = [
  { x0: -70.2, x1: -60.2, z0: -13.6, z1: -7.6, y: 5.2, posts: [[-69.7, -8.2], [-60.7, -8.2], [-69.7, -13], [-60.7, -13]] },
  { x0: -75, x1: -66, z0: 159, z1: 165.4, y: 6.2, posts: [] as number[][] },
  { x0: -63.2, x1: -52.8, z0: -416.6, z1: -410.6, y: 8.2, posts: [[-62.7, -411.2], [-53.3, -411.2], [-62.7, -416], [-53.3, -416]] },
]
/** Bancs et tourniquets : [x0, x1, z0, z1, hauteur]. Tous contre un mur, sauf les tourniquets qui laissent un large passage. */
export const BENCHES: [number, number, number, number, number][] = [
  [-68.1, -67.3, 109, 113, 0.5], [-68.1, -67.3, -447, -443, 0.5],
  [-62.1, -61.3, -76, -72, 0.5], [-62.1, -61.3, -67, -63, 0.5],
]
export const GATES: [number, number, number, number, number][] = [0.9, 3.1, 8.5, 10.7].map((d) => DOOR.z0 + d).map((z) => [-69.6, -68, z, z + 0.4, 1.05])

/** Appelé par layout.ts : ce qu'on peut heurter, et les bandes qui aident à remonter. */
export function subwayWorks(
  add: (kind: Solid['kind'], x: [number, number], z: [number, number], base: number, top: number, color: number, dir?: Dir, extra?: Partial<Solid>) => void,
  boosts: { x0: number; x1: number; z0: number; z1: number; y: number; dir: Dir; speed: number }[], coral: number, concrete: number,
) {
  const [city, port, lake] = WAYS
  // Côté ville : un parapet sur trois côtés
  add('box', [city.x0 - 0.4, city.x0], [city.open - 0.4, city.top], 0, 0.9, coral)
  add('box', [city.x1, city.x1 + 1], [city.open - 0.4, city.top], 0, 0.9, coral)
  add('box', [city.x0, city.x1], [city.open - 0.4, city.open], 0, 0.9, coral)
  // Côté port : la bouche est taillée dans la colline, entre deux murs qui descendent avec elle
  for (const x of [[port.x0 - 1, port.x0], [port.x1, port.x1 + 1]] as [number, number][]) {
    add('box', x, [port.open, port.top], 0, 0.9, concrete, '+x', { plain: true })
    add('ramp', x, [port.open, port.top], 0.9, 6.2, concrete, '-z')
  }
  add('box', [port.x0 - 1, port.x1 + 1], [port.open - 1, port.open], 0, 6.2, concrete, '+x', { plain: true })
  // Au lac : le même parapet, posé sur la neige
  add('box', [lake.x0 - 0.4, lake.x0], [lake.open - 0.4, lake.top], lake.y - 0.6, lake.y + 0.9, concrete)
  add('box', [lake.x1, lake.x1 + 0.4], [lake.open - 0.4, lake.top], lake.y - 0.6, lake.y + 0.9, concrete)
  add('box', [lake.x0, lake.x1], [lake.open - 0.4, lake.open], lake.y - 0.6, lake.y + 0.9, concrete)
  for (const c of CANOPY) {
    add('box', [c.x0, c.x1], [c.z0, c.z1], c.y, c.y + 0.4, 0, '+x', { hidden: true, thick: 0.4 })
    for (const [x, z] of c.posts) add('box', [x - 0.2, x + 0.2], [z - 0.2, z + 0.2], 0, c.y, 0, '+x', { hidden: true })
  }
  for (const [x0, x1, z0, z1, h] of [...BENCHES, ...GATES]) add('box', [x0, x1], [z0, z1], SUB.floor, SUB.floor + h, 0, '+x', { hidden: true })
  for (const w of WAYS) {
    const from = Math.min(w.top, w.foot)
    for (let z = from + 4; z + 5 < from + Math.abs(w.top - w.foot) - 2; z += 6) boosts.push({ x0: w.x1 - 4.2, x1: w.x1 - 0.8, z0: z, z1: z + 5, y: wayHeight(w, z + 2.5), dir: '+z', speed: 13 })
  }
}
/** Pas d'arbre dans la bouche du port, ni de sapin devant celle du lac. */
export const LAKE_WAY = { x0: -66, x1: -50, z0: -418, z1: -384 }
export const subwayClear = (x: number, z: number) => x > -78 && x < -63 && z > 156 && z < 180
