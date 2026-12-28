import { clamp, lerp, smoothstep } from './math'
import { HIGH } from './streets'

/**
 * Le quartier arcade, entre le casino et le tunnel : mes premiers jeux, chacun posé dans la ville.
 * Rien que des formes, sans Three.js : le relief, la physique et le dessin (park.ts) lisent le même plan.
 */
const G = HIGH.y

/** La borne géante dont on traverse le socle, dans la rue qui quitte la piste. `half` : de l'axe à chaque pied. */
export const GATE = { x: 201.7, z: 91.2, half: 7.3, h: 9 }

/** Flappy : la rue suivante. Les tuyaux du bas sortent de la chaussée, ceux du haut des immeubles, et on vole de trampoline en trampoline. `wall` : la façade d'où vient le tuyau. */
export const PIPES = {
  r: 1.6, gap: 5.6, /** Rayon du coude. */ bend: 1.9,
  list: [{ x: 207.6, z: 92.3, h: 1.5, wall: 82 }, { x: 216.4, z: 93.7, h: 2.4, wall: 104.5 }, { x: 225.2, z: 95.1, h: 2, wall: 82 }],
  /** Un trampoline entre chaque tuyau : chacun envoie pile sur le suivant. Les deux bouts sont les points de chute. */
  hops: [[194.4, 90], [203.2, 91.5], [212, 93], [220.8, 94.4], [229.6, 95.8], [237.4, 97.1]] as [number, number][], power: 9.5,
}
/** La hauteur, au-dessus de la rue, où le tuyau du haut part à l'horizontale. */
export const pipeTop = (h: number) => h + PIPES.gap + 1.6 + PIPES.bend

/** SUS Ball : le terrain de basket, au bord de la rue. On y joue vers l'est. `y` : au-dessus du sol. */
export const COURT = { x0: 243, x1: 278, z0: 70, z1: 86 }
export const HOOP = { x: 270, y: 4.9, z: 78, r: 2.5, board: 275 }

/** Puissance 4 : contre l'immeuble qui ferme la rue des tuyaux, face à elle. */
export const RACK = { x: 244.9, z: 101, cell: 1.65, base: 6.2 }

/** Le serpent, sur le tunnel du circuit : la queue part de la route des docks, le corps zigzague, le cou passe par-dessus la sortie. */
export interface Piece { x0: number; x1: number; z0: number; z1: number; /** Altitudes à l'ouest et à l'est. */ west: number; east: number }
const TOP = G + 4, LIP = G + 0.55, HEAD = 12.4
export const SNAKE = {
  body: [] as Piece[], head: { x0: 150, x1: 158, z0: 171, z1: 181, y: HEAD },
  apple: { x: 142, y: 11.3, z: 176 },
  pillars: [[222, 140], [210, 140], [210, 152], [228, 152], [228, 164], [216, 164], [204, 164], [204, 176], [189, 176]] as [number, number][],
  /** L'écran, au pied de la queue, face à ceux qui descendent aux docks. */
  screen: { x: 230.3, z: 136.6, w: 11.6, h: 4.8, y: 4.6 },
}
{
  const cell = (x0: number, z0: number, west = TOP, east = west, w = 6, d = 6) => SNAKE.body.push({ x0, x1: x0 + w, z0, z1: z0 + d, west, east })
  cell(225, 137, TOP, G - 0.85, 15)
  for (const x of [219, 213, 207]) cell(x, 137)
  cell(207, 143)
  for (const x of [207, 213, 219, 225]) cell(x, 149)
  cell(225, 155)
  for (const x of [225, 219, 213, 207, 201]) cell(x, 161)
  cell(201, 167); cell(201, 173)
  // Il redescend au-dessus de la bouche du tunnel, puis plonge : la tête est assez basse pour qu'on en saute sans tomber
  const at = (x: number) => (x > 170 ? lerp(LIP, TOP, (x - 170) / 31) : lerp(HEAD, LIP, (x - 158) / 12))
  for (const x of [194.8, 188.6, 182.4, 176.2, 170]) cell(x, 173, at(x), at(x + 6.2), 6.2)
  for (const x of [164, 158]) cell(x, 173, at(x), at(x + 6))
}
/** Le haut d'une patte : juste sous le corps à cet endroit, même là où il descend. */
export function legTop(x: number, z: number) {
  const p = SNAKE.body.find((p) => x >= p.x0 && x <= p.x1 && z >= p.z0 && z <= p.z1)!, at = (v: number) => lerp(p.west, p.east, clamp((v - p.x0) / (p.x1 - p.x0), 0, 1))
  return Math.min(at(x - 0.4), at(x + 0.4)) - 0.65
}

const off = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => Math.hypot(Math.max(0, r.x0 - x, x - r.x1), Math.max(0, r.z0 - z, z - r.z1))
/** Sous le serpent, les bosses de la colline s'aplanissent : on voit qu'il est posé sur ses pattes, et on passe dessous. */
export function levelGames(x: number, z: number, y: number) {
  if (y <= G || x < 180 || x > 246 || z < 131 || z > 185) return y
  let d = Infinity
  for (const p of SNAKE.body) if (p.x1 > 182) d = Math.min(d, off(p, x, z))
  return lerp(G, y, smoothstep(4, 11, d))
}
/** Vrai à moins de `r` mètres d'un jeu : ni arbre ni lampadaire. */
export function onGames(x: number, z: number, r = 0) {
  if (x < 140 || x > 285 || z < 60 || z > 190) return false
  const { screen: s } = SNAKE
  return off(COURT, x, z) <= r || SNAKE.body.some((p) => off(p, x, z) <= r + 1) || off(SNAKE.head, x, z) <= r
    || off({ x0: 199, x1: 232, z0: 83, z1: 99.5 }, x, z) <= r || off({ x0: 241.5, x1: 246, z0: 93, z1: 109 }, x, z) <= r
    || off({ x0: s.x - s.w / 2, x1: s.x + s.w / 2, z0: s.z - 14, z1: s.z }, x, z) <= r
}
/** Le quartier lui-même : y entrer affiche un petit mot. */
export const inArcade = (x: number, z: number, y: number) => y > 11 && ((x > 201 && x < 280 && z > 68 && z < 118) || (x > 200 && x < 242 && z >= 118 && z < 182))
