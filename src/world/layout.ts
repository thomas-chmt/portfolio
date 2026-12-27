import { roadAt } from './pass'
import { DEN, FLOOR, HATCH, ISLAND, pathAt, SLEEPER } from './island-ground'
import { shadesRoad } from './circuit-ground'
import { type Dir, type Solid } from './solids'
import { BORE, RUN } from './landing'
import { seeded } from './math'
import { cutSlab, doors, MAZE, mazeX, mazeZ } from './maze'
import { subwayClear, subwayWorks } from './subway-ground'
import { CABIN, LIFT, pines, SNOW, YETI } from './snow-ground'
import { HALL, PASS_X, SHAFTS, shaftHeight, terrainHeight, trailAt } from './terrain'

/**
 * Plan de la map (unités = mètres, y = altitude).
 *   z < -60        montagne et piste VTT
 *   -60 < z < -20  place haute (y = 6)
 *   z > -20        ville basse (y = 0) : skatepark à x < 0, rues à x > 0
 */
export const COLORS = {
  concrete: 0x343b5e, slab: 0x2b3150, stair: 0x4a5482, park: 0x3a4270,
  coral: 0x9c2358, teal: 0x0f6f8c, yellow: 0x43309a, wood: 0x5a3590, sidewalk: 0x2e3452,
}
const C = COLORS

export const solids: Solid[] = []

function add(
  kind: Solid['kind'], x: [number, number], z: [number, number], base: number, top: number,
  color: number, dir: Dir = '+x', extra: Partial<Solid> = {},
) {
  solids.push({ kind, x0: x[0], x1: x[1], z0: z[0], z1: z[1], base, top, color, dir, ...extra })
}

// --- Place haute -----------------------------------------------------------
/** Le labyrinthe sous la place : deux bouches dans le mur de soutènement. Le plan est dans maze.ts. */
const mouth = (i: number): [number, number] => [mazeX(i) - MAZE.half, mazeX(i) + MAZE.half]
export const TUNNEL = { a: mouth(MAZE.mouths[0]), b: mouth(MAZE.mouths[1]), z: [mazeZ(0) - MAZE.half, -20], roof: MAZE.roof }
// La dalle : pleine partout, simple plafond au-dessus des couloirs.
for (const { r: [x0, x1, z0, z1], hollow } of cutSlab(-125, 125, -60, -20)) add('box', [x0, x1], [z0, z1], 0, 6, C.concrete, '+x', { plain: true, thick: hollow ? 6 - TUNNEL.roof : undefined })
// Les portes de l'enclos arrêtent les vélos, pas les fantômes
for (const [x0, x1, z0, z1] of doors) add('box', [x0, x1], [(z0 + z1) / 2 - 0.2, (z0 + z1) / 2 + 0.2], 0, 3, 0, '+x', { hidden: true })

// Grand escalier central : deux volées, un palier, un hubba de chaque côté.
add('stairs', [-7, 7], [-20, -13.5], 3, 6, C.stair, '-z', { steps: 12 })
add('box', [-7, 7], [-13.5, -10.5], 0, 3, C.stair)
add('stairs', [-7, 7], [-10.5, -4], 0, 3, C.stair, '-z', { steps: 12 })
add('ramp', [7, 8.4], [-20, -4], 0, 6, C.coral, '-z')
add('ramp', [-8.4, -7], [-20, -4], 0, 6, C.coral, '-z')

// Petit escalier raide côté immeubles.
add('stairs', [59, 64], [-20, -8], 0, 6, C.stair, '-z', { steps: 24 })

// Longue rampe : descente rapide, et le chemin pour remonter.
add('ramp', [-60, -48], [-20, 14], 0, 6, C.slab, '-z')

// Le gros gap : tremplin de la place -> toit -> réception en pente.
add('kick', [27, 33], [-24.5, -20], 6, 7.1, C.yellow, '+z', { pow: 1.6 })
add('box', [22, 38], [-12.5, 6], 0, 5, 0, '+x', { hidden: true }) // la pizzeria, dessinée avec les immeubles
add('ramp', [22, 28], [6, 18], 0, 5, C.wood, '-z')

// Podium avec marches, plan incliné et tremplin.
add('box', [-36, -20], [-52, -38], 6, 7.25, C.stair)
add('stairs', [-34, -22], [-38, -35.5], 6, 7.25, C.stair, '-z', { steps: 5 })
add('ramp', [-20, -15], [-50, -40], 6, 7.25, C.slab, '-x')
add('kick', [-23, -19.5], [-32, -28], 6, 7, C.coral, '+x')
add('ramp', [-14.5, -9.5], [-32, -28], 6, 7, C.wood, '-x')

// --- Skatepark -------------------------------------------------------------
// Deux bowls face à face : on enroule l'un, on traverse, on enroule l'autre, sans jamais s'arrêter.
add('bowl', [-90, -60], [32, 70], 0, 3, C.teal, '-x', { run: 5, round: 7, deck: 2.5, pow: 2.1 })
add('bowl', [-30, -8], [30, 62], 0, 2.4, C.coral, '+x', { run: 4, round: 6, deck: 2.2, pow: 2.1 })
// Le volcan, au milieu du grand bowl : on tourne autour, on saute par-dessus, ou on tombe sur le trampoline du cratère
export const VOLCANO = { x: -72, z: 51, r: 7.2, top: 1.8, crater: 0.7 }
add('mound', [VOLCANO.x - VOLCANO.r, VOLCANO.x + VOLCANO.r], [VOLCANO.z - VOLCANO.r, VOLCANO.z + VOLCANO.r], 0, VOLCANO.top, C.yellow, '+x', { run: 4.4, round: 2.8, crater: VOLCANO.crater })
// La butte centrale, dans l'axe de sortie du looping : elle se prend de tous les côtés
add('mound', [-60, -40], [35.5, 56.5], 0, 1.7, C.park, '+x', { run: 6.5, round: 1.5 })
// Ligne de bosses d'un bowl à l'autre
for (let i = 0; i < 7; i++) add('mound', [-60 + i * 4.3, -55.7 + i * 4.3], [57.2, 62.4], 0, 0.55, i % 2 ? C.coral : C.yellow, '+x', { run: 2.15, pow: 1.4 })
// La ligne haute : rampe d'accès, plateforme du bowl, passerelle au-dessus du parc, et le saut
add('ramp', [-80, -66], [70, 74.5], 0, 3, C.wood, '-x')
add('box', [-86, -80], [70, 74.5], 0, 3, C.slab)
add('box', [-68, -46], [66, 70], 2.6, 3, C.slab, '+x', { thick: 0.4 })
add('kick', [-46, -42], [66, 70], 3, 3.9, C.coral, '+x', { pow: 1.6, thick: 0.4 })
add('ramp', [-36, -20], [64, 72], 0, 3, C.wood, '-x')
// Ledges
add('box', [-73, -61], [78, 79], 0, 0.45, C.stair)
add('box', [-34, -20], [77, 78], 0, 0.45, C.stair)

// --- Méga rampe : on part du toit d'un gratte-ciel, on descend sur des immeubles en terrasses ---
export const MEGA = { x: -98, w: 4.5, top: 45, lip: 10, gap0: 8, gap1: 25 }
const megaHeight = (z: number) => 5 + 40 * ((-8 - z) / 50) ** 1.5
{
  const x: [number, number] = [MEGA.x - MEGA.w, MEGA.x + MEGA.w]
  add('kick', x, [-58, -8], 5, MEGA.top, C.concrete, '-z', { pow: 1.5, thick: 1 })
  add('box', x, [-8, -6], 0, 5, C.concrete)
  add('kick', x, [-6, MEGA.gap0], 5, MEGA.lip, C.concrete, '+z', { pow: 1.8, thick: 0.8 })
  add('ramp', x, [MEGA.gap1, 66], 4.5, MEGA.lip, C.concrete, '-z', { thick: 0.8 })
  add('ramp', x, [RUN.mid, RUN.z1], 0, RUN.low, C.concrete, '-z', { plain: true })
}
// Puis tout droit : le ruban traverse la colline et ressort sur les docks (voir landing.ts)
add('box', [RUN.x0, RUN.x1], [RUN.z1, RUN.end], 0, 0.05, C.concrete, '+x', { plain: true })
for (const z of [BORE.z0, BORE.z1 - 1]) {
  const H = 8.6
  for (const x of [[BORE.x0 - 5, BORE.x0], [BORE.x1, BORE.x1 + 5]] as [number, number][]) add('box', x, [z, z + 1], 0, H, C.concrete, '+x', { plain: true })
  add('box', [BORE.x0, BORE.x1], [z, z + 1], 0, H, C.concrete, '+x', { plain: true, thick: H - BORE.top })
}

// --- Le pont : à plat, de la place au sommet de la colline, au-dessus de la ville ---
export const BRIDGE = { x0: 44.5, x1: 50.5, y: 8, z0: -20, end: 121, pylons: [4, 84], mast: 29 }
{
  const x: [number, number] = [BRIDGE.x0, BRIDGE.x1], slab = { thick: 0.7 }
  add('box', x, [BRIDGE.z0, BRIDGE.end], BRIDGE.y - slab.thick, BRIDGE.y, C.slab, '+z', slab)
  // On y monte depuis la place, puis plus rien que du plat
  add('ramp', x, [BRIDGE.z0 - 14, BRIDGE.z0], 6, BRIDGE.y, C.slab, '+z')
  // La culée : le pont se pose sur la colline
  add('box', [x[0] - 1, x[1] + 1], [BRIDGE.end - 5, BRIDGE.end], 0, BRIDGE.y - 0.02, C.concrete, '+z', { plain: true })
}

// --- Looping, trampolines et bandes d'accélération -------------------------
/** Le vélo entre en roulant vers +z et ressort décalé de `shift` sur le côté. */
export const LOOP = { x: -54, z: 21, r: 4.2, half: 1.7, shift: 3.8 }
export function loopPoint(a: number, x = LOOP.x) {
  const t = a / (Math.PI * 2)
  return { x: x + LOOP.shift * t * t * (3 - 2 * t), y: LOOP.r * (1 - Math.cos(a)), z: LOOP.z + LOOP.r * Math.sin(a) }
}
/** Deux raccourcis sur le mur de soutènement : le toit de la méga rampe et le sommet de la montagne. */
export const PORTALS = { z: -20, gates: [{ x: -41.5, to: { x: -98, z: -70, yaw: 0 } }, { x: 42, to: { x: -4, z: -171, yaw: 1.3 } }] }
export interface Pad { x: number; y: number; z: number; r: number; power: number }
export const pads: Pad[] = [
  { x: -26, y: 0, z: 8, r: 2, power: 14 }, { x: VOLCANO.x, y: VOLCANO.top - VOLCANO.crater, z: VOLCANO.z, r: 1.9, power: 13 }, { x: -76, y: 0, z: 80, r: 2.2, power: 15 },
  { x: 8, y: 0, z: 62, r: 2.2, power: 15 }, { x: -55, y: 6, z: -30, r: 2, power: 13 }, { x: 64, y: 0, z: 8, r: 2, power: 14 },
]
export interface Boost { x0: number; x1: number; z0: number; z1: number; y: number; dir: Dir; speed: number; /** Bande rouge : elle ramène à `speed` au lieu d'y pousser. */ brake?: boolean; /** Ne pousse que si on roule à peu près dans le sens des flèches, mais alors plus fort et en redressant : on peut y faire demi-tour et partir presque de l'arrêt. */ aim?: boolean }
export const boosts: Boost[] = [
  { x0: -56, x1: -52, z0: 6, z1: 13, y: 1, dir: '+z', speed: 17 },
  { x0: -58, x1: -52, z0: 66.4, z1: 69.6, y: 3, dir: '+x', speed: 14 },
  { x0: 28, x1: 32, z0: -44, z1: -38, y: 6, dir: '+z', speed: 18 },
  { x0: 47, x1: 51, z0: 36, z1: 43, y: 0, dir: '+z', speed: 20 },
  // La ligne droite des 88 km/h
  { x0: -74, x1: -62, z0: 24.9, z1: 28.9, y: 0, dir: '+x', speed: 26 },
]

// --- Pâtés de maisons ------------------------------------------------------
export interface Building { x0: number; x1: number; z0: number; z1: number; y: number; h: number; color: number; /** Toit roulable : pas de clim ni de citerne dessus. */ bare?: boolean; /** Volume d'architecture : ni boutique ni halo au sol. */ plain?: boolean; /** Boutique d'un seul côté : l'arrière est pris. */ front?: boolean; /** Étage d'un autre immeuble : pas de néon à son bord. */ part?: boolean }
export const buildings: Building[] = []
const FACADES = [0x3a4066, 0x54345e, 0x24506a, 0x5a2c4c, 0x36365a, 0x2a4a58, 0x4a3a6c]

function building(x0: number, x1: number, z0: number, z1: number, y: number, h: number) {
  buildings.push({ x0, x1, z0, z1, y, h, color: FACADES[buildings.length % FACADES.length] })
  add('box', [x0, x1], [z0, z1], y, y + h, 0, '+x', { hidden: true })
}
function block(x0: number, x1: number, z0: number, z1: number, h1: number, h2: number) {
  add('box', [x0, x1], [z0, z1], 0, 0.16, C.sidewalk)
  const m = (x0 + x1) / 2
  building(x0 + 3.5, m - 1.8, z0 + 3.5, z1 - 3.5, 0.16, h1)
  building(m + 1.8, x1 - 3.5, z0 + 3.5, z1 - 3.5, 0.16, h2)
}
block(14, 42, 32, 56, 10.84, 13.04)
block(56, 88, 32, 56, 13.84, 13.84)
// Au sud, un seul grand immeuble par pâté : on traverse son toit et on saute dans le terrain vague derrière.
for (const [x0, x1, h] of [[14, 42, 6.24], [56, 88, 7.84]]) {
  add('box', [x0, x1], [66, 88], 0, 0.16, C.sidewalk)
  building(x0 + 3.5, x1 - 3.5, 69.5, 84.5, 0.16, h)
}
block(68, 90, -14, 16, 15, 20)

/** Le faux tunnel, peint sur le mur de soutènement. */
export const FAKE = { x: -75, z: -20, half: 3.6 }
/** L'immeuble derrière la pizzeria : le chemin des toits passe par là. */
export const ANNEX = { x0: 28, x1: 37.6, z0: 6, z1: 23, top: 10 }
const ANNEX_WALL = 0x24506a
// --- La ligne des toits ----------------------------------------------------
// On saute de la place sur la pizzeria, on monte sur l'immeuble bâti derrière lui, et de là par-dessus l'avenue jusqu'au premier toit.
// Un second saut, au-dessus du pont, mène aux toits de l'est. Chacun a aussi son tremplin vers le sud.
// On atterrit sur un grand toit au sud, plat, sans rien derrière : on finit par le grand saut.
{
  const [r0, r1, r2, r3, r4, r5] = buildings.map((b) => b.y + b.h)
  for (const b of buildings.slice(0, 6)) b.bare = true
  const deck = (x0: number, x1: number, z0: number, z1: number, ya: number, yb: number) => {
    if (ya === yb) add('box', [x0, x1], [z0, z1], ya - 0.4, ya, C.slab, '+x', { thick: 0.4 })
    else add('ramp', [x0, x1], [z0, z1], Math.min(ya, yb), Math.max(ya, yb), C.slab, yb > ya ? '+x' : '-x', { thick: 0.4 })
  }
  // La pizzeria, la montée, et le tremplin au bord de l'immeuble : la bande donne toujours l'élan qu'il faut
  const { x0, x1, z0, z1, top } = ANNEX
  add('ramp', [x0, x1], [z0 - 5, z0 + 5], 5, top - 1, ANNEX_WALL, '+z')
  add('ramp', [x0, x1], [z0 + 5, z0 + 10], top - 1, top, ANNEX_WALL, '+z')
  add('kick', [x0 + 0.6, x1 - 0.6], [z1 - 4.5, z1], top, top + 1.9, C.coral, '+z', { pow: 1.5 })
  boosts.push({ x0: x0 + 1.4, x1: x1 - 1.4, z0: z0 - 8, z1: z0 - 5, y: 5, dir: '+z', speed: 13 }, { x0: x0 + 1.4, x1: x1 - 1.4, z0: z0 + 10, z1: z1 - 0.2, y: top + 0.8, dir: '+z', speed: 21.5 })
  // Le saut au-dessus du pont
  add('kick', [35.3, 38.5], [39.6, 44.8], r1, r1 + 1.3, C.coral, '+x', { pow: 1.5 })
  boosts.push({ x0: 30.2, x1: 38, z0: 40.2, z1: 44.2, y: r1 + 0.6, dir: '+x', speed: 22, aim: true })
  // Passerelles au-dessus des ruelles
  deck(26.2, 29.8, 36, 44, r0, r1); deck(70.2, 73.8, 37, 42.5, r2, r3)
  buildings.slice(0, 6).forEach((b, i) => {
    const y = b.y + b.h, x: [number, number] = [b.x0 + 1.2, b.x1 - 1.2]
    // Le toit de l'horloge se prend face au sud mais se quitte vers l'est : au bout, une rampe qui freine
    if (i === 1) {
      const at = b.z1 - 6.2; x.splice(0, 2, b.x0, b.x1) // sur toute la largeur : on ne passe pas à côté
      add('kick', x, [at, b.z1 - 0.4], y, y + 2.4, C.coral, '+z', { pow: 1.7 })
      add('box', x, [b.z1 - 0.4, b.z1], y, y + 3.3, C.coral)
      boosts.push({ x0: x[0], x1: x[1], z0: at - 1, z1: b.z1 - 0.4, y: y + 0.8, dir: '-z', speed: 4.5, brake: true })
    } else if (i < 4) {
      add('kick', x, [b.z1 - 3.6, b.z1], y, y + 1.2, C.coral, '+z', { pow: 1.5 })
      boosts.push({ x0: (b.x0 + b.x1) / 2 - 2.2, x1: (b.x0 + b.x1) / 2 + 2.2, z0: b.z1 - 9, z1: b.z1 - 4, y, dir: '+z', speed: 18 })
    }
  })
  // Pièces de puzzle tombées sur les toits : assez basses pour un bunny hop
  const piece = (x: number, z: number, y: number, color: number, cells: [number, number][]) => {
    for (const [i, j] of cells) add('box', [x + i, x + i + 1], [z + j, z + j + 1], y, y + 0.85, color)
  }
  piece(18.3, 36.3, r0, C.teal, [[0, 0], [1, 0], [0, 1], [1, 1]])
  piece(60.3, 45.5, r2, C.coral, [[0, 0], [0, 1], [1, 1], [0, 2]])
  piece(82, 36.6, r3, C.yellow, [[0, 0], [0, 1], [1, 1], [1, 2]])
  piece(26, 71, r4, C.teal, [[0, 0], [1, 0], [2, 0], [2, 1]])
  piece(72, 71, r5, C.wood, [[0, 0], [0, 1], [0, 2], [0, 3]])
}
building(50, 74, -57, -43, 6, 13)
building(82, 108, -56, -34, 6, 17)
building(-90, -66, -57, -42, 6, 11)

// La pizzeria, puis l'immeuble derrière elle : trois étages en escalier, pleins jusque sous la montée et le tremplin
buildings.push({ x0: 22, x1: 38, z0: -12.5, z1: 6, y: 0, h: 5, color: 0x5a2c4c, bare: true, front: true })
building(ANNEX.x0, ANNEX.x1, ANNEX.z0, ANNEX.z0 + 5, 0, 5); building(ANNEX.x0, ANNEX.x1, ANNEX.z0 + 5, ANNEX.z0 + 10, 0, ANNEX.top - 1); building(ANNEX.x0, ANNEX.x1, ANNEX.z0 + 10, ANNEX.z1, 0, ANNEX.top)
buildings.slice(-3).forEach((b, i) => Object.assign(b, { bare: true, plain: true, part: i < 2, color: ANNEX_WALL }))
/** La pizzeria au bord de la place, pour son enseigne. */
export const PIZZERIA = buildings[buildings.length - 4]

// Le quartier de la méga rampe : gratte-ciel de départ, terrasses sous la piste, tours voisines.
{
  const mass = (x0: number, x1: number, z0: number, z1: number, top: number) => {
    building(x0, x1, z0, z1, 0, top)
    Object.assign(buildings[buildings.length - 1], { bare: true, plain: true })
  }
  mass(-107, -89, -82, -58, MEGA.top)
  const cuts = [-58, -51, -44, -37, -30, -23]
  for (let i = 0; i < cuts.length - 1; i++) mass(-103.6 - (i % 2) * 1.8, -92.4 + ((i + 1) % 2) * 1.6, cuts[i], cuts[i + 1], megaHeight(cuts[i + 1]) - 1.3)
  mass(-104, -92, -19.9, -8, 3.6); mass(-103.4, -92.6, -8, 5, 3.9)
  mass(-116, -107.5, -56, -42, 33); mass(-115, -106.5, -39, -27, 21); mass(-114, -105.5, -23, -9, 13)
}
// --- Le port (z > 172) -----------------------------------------------------
export const crates: { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number; color: number }[] = []
export const SHIP = { x0: -10, x1: 48, z0: 272, z1: 290, deck: 4 }
export const CRANES = [{ x: 24, z: 255, h: 27 }, { x: -46, z: 255, h: 23 }]
export const WHEEL = { x: -72, z: 238, r: 14, y: 16.5 }
export const KAIJU = { x: -48, z: 330 }
{
  /** Conteneurs : collision ici, tôle ondulée et liserés dessinés dans harbor.ts. */
  const crate = (x0: number, x1: number, z0: number, z1: number, y0: number, y1: number, color: number) => {
    crates.push({ x0, x1, z0, z1, y0, y1, color }); add('box', [x0, x1], [z0, z1], y0, y1, 0, '+x', { hidden: true })
  }
  const box = (x0: number, x1: number, z0: number, z1: number, base: number, top: number, color: number) => add('box', [x0, x1], [z0, z1], base, top, color)
  // Le labyrinthe : on entre au sud, on en sort à l'est dans une cour, et une rampe monte sur les murs.
  // Là-haut on saute de conteneur en conteneur, vers l'ouest puis retour vers l'est. Un saut manqué, et on retombe dedans.
  /** Un mur : une file de conteneurs d'une dizaine de mètres, sur `n` étages. */
  const wall = (x0: number, x1: number, z0: number, z1: number, color: number, n = 1) => {
    const k = Math.max(1, Math.round((x1 - x0) / 10)), w = (x1 - x0) / k
    for (let i = 0; i < k; i++) crate(x0 + w * i, x0 + w * (i + 1), z0, z1, 0, 2.6 * n, (color + i) % 5)
  }
  // Le tour, avec l'entrée au sud, puis la cour de sortie
  wall(-82.6, -56, 197.8, 200.4, 0); wall(-50.6, -40, 197.8, 200.4, 4); wall(-82.6, -80, 200.4, 205.8, 2)
  wall(-42.6, -40, 200.4, 205.8, 1); wall(-42.6, -40, 211, 219, 2); wall(-76, -32, 229.6, 232.2, 3)
  wall(-40, -34, 213.8, 216.4, 0); wall(-32, -29.4, 215, 232.2, 4)
  // Dedans : deux cloisons hautes, un long mur, et une chicane avant la sortie
  wall(-66.6, -64, 200.4, 205.8, 1, 2); wall(-58.6, -56, 211, 216.4, 3, 2); wall(-74.6, -42.6, 216.4, 219, 1)
  for (const [x, at] of [[-74.6, 219], [-66.6, 221.7], [-58.6, 219], [-50.6, 221.7]]) crate(x, x + 2.6, at, at + 2.7, 0, 2.6, 0)
  // Là-haut, vers l'ouest
  add('ramp', [-48, -40], [224.4, 229.6], 0, 2.6, C.wood, '-x')
  wall(-56, -48, 224.4, 229.6, 2); wall(-70, -61.4, 224.4, 229.6, 0); wall(-80, -76, 224.4, 229.6, 3)
  wall(-92, -80, 205.8, 229.6, 3)
  // Et retour vers l'est, en montant d'un étage
  wall(-74.6, -64, 205.8, 211, 1); wall(-58.6, -48, 205.8, 211, 4); add('ramp', [-56, -48], [205.8, 211], 0, 5.2, C.wood, '+x', { base: 2.6 })
  wall(-43.5, -38.5, 205.8, 211, 2, 2)
  crate(-34, -18, 202, 215, 0, 5.2, 3); add('ramp', [-18, -6], [204.6, 212.4], 0, 5.2, C.wood, '-x')
  // La piste haute, posée sur des piles : elle quitte le quai à 13 m et finit sur une barge au pied de la bête
  add('ramp', [-27, -19], [215, 240], 5.2, 12, C.slab, '+z', { thick: 0.5 })
  add('box', [-27, -19], [240, 250], 11.5, 12, C.slab, '+z', { thick: 0.5 })
  add('kick', [-27, -19], [250, 256], 12, 13.6, C.coral, '+z', { pow: 1.6, thick: 0.5 })
  add('ramp', [-32, -14], [276, 303], 1, 8, C.wood, '-z', { thick: 0.6 })
  box(-32, -14, 303, 313, -4, 1, C.slab)
  // Retour en sautant de barge en barge, derrière le cargo
  for (const [x0, x1] of [[-14, -2], [6, 20], [28, 42]]) {
    box(x0, x1, 304, 312, -4, 1, C.slab); add('kick', [x1 - 4, x1], [304.5, 311.5], 1, 2.1, C.coral, '+x', { pow: 1.6 })
    boosts.push({ x0: x1 - 10, x1: x1 - 5, z0: 306, z1: 310, y: 1, dir: '+x', speed: 15 })
  }
  box(50, 62, 300, 313, -4, 1.4, C.slab)
  // Piles de conteneurs autour, en chicane au sol et sous la piste haute. L'ordre compte : il décide qui porte un logo (harbor.ts)
  for (const [x, zz, n, c] of [
    [-10, 240, 1, 4], [-70, 193, 1, 2], [-84, 193, 2, 1], [-49, 195, 3, 0], [-26, 193, 2, 4],
    [-14, 218, 3, 1], [-29, 224, 2, 2], [-29, 234, 3, 0], [-29, 244, 4, 3], [-12, 228, 2, 2], [58, 196, 2, 3], [79, 196, 2, 1], [79, 214, 3, 0], [79, 230, 2, 4],
  ]) for (let i = 0; i < n; i++) crate(x + (i % 2) * 1.2, x + 12 + (i % 2) * 1.2, zz, zz + 2.6, i * 2.6, (i + 1) * 2.6, (c + i * 2) % 5)
  // Des conteneurs tombés à l'eau : la régate passe entre eux (voir regatta.ts)
  for (const [x, zz, n, c] of [[-12, 340, 2, 1], [-12, 360, 1, 3], [20, 352, 1, 0], [20, 372, 2, 4], [56.5, 355, 2, 2], [43.5, 337, 1, 1], [-32, 380, 1, 2], [4, 334, 1, 4]]) for (let i = 0; i < n; i++) crate(x - 3 + i * 0.5, x + 3 + i * 0.5, zz - 1.3, zz + 1.3, -1.7 + i * 2.6, 0.9 + i * 2.6, (c + i) % 5)
  // Half-pipe
  add('kick', [18, 22.5], [196, 238], 0, 3.4, C.teal, '-x', { pow: 2.1 }); box(12.5, 18, 196, 238, 0, 3.4, C.slab)
  add('kick', [44, 48.5], [196, 238], 0, 3.4, C.teal, '+x', { pow: 2.1 }); box(48.5, 54, 196, 238, 0, 3.4, C.slab)
  // La grosse ligne : une double, puis on quitte le quai pour la barge
  add('kick', [66, 76], [204, 211], 0, 2.4, C.coral, '+z', { pow: 1.6 }); add('ramp', [66, 76], [221, 232], 0, 2.4, C.wood, '-z')
  add('kick', [66, 76], [252, 260], 0, 2.6, C.coral, '+z', { pow: 1.6 })
  box(58, 86, 268, 300, -4, 1.4, C.slab)
  add('ramp', [58, 63], [258, 268], 0, 1.4, C.wood, '+z', { thick: 0.5 })
  // Le cargo : passerelle, pont, et un tremplin à la proue vers la barge
  box(SHIP.x0, SHIP.x1, SHIP.z0, SHIP.z1, -4, SHIP.deck, 0x6a2440)
  add('ramp', [3, 9], [250, SHIP.z0], 0, SHIP.deck, C.wood, '+z', { thick: 0.5 })
  add('kick', [43.5, 48], [277, 285], SHIP.deck, SHIP.deck + 1.2, C.yellow, '+x', { pow: 1.6 })
  crate(16, 28, 286.4, 289, SHIP.deck, SHIP.deck + 2.6, 1); crate(14, 26, 273, 275.6, SHIP.deck, SHIP.deck + 2.6, 2)
  building(SHIP.x0 + 0.5, SHIP.x0 + 9.5, SHIP.z0 + 3, SHIP.z1 - 3, SHIP.deck, 9.5)
  buildings[buildings.length - 1].bare = true
  boosts.push(
    { x0: -84, x1: -74, z0: 178, z1: 184, y: 0, dir: '+x', speed: 26 },
    { x0: 68, x1: 74, z0: 194, z1: 200, y: 0, dir: '+z', speed: 17 }, { x0: 68, x1: 74, z0: 242, z1: 249, y: 0, dir: '+z', speed: 19 },
    { x0: 30, x1: 37, z0: 278.5, z1: 283.5, y: SHIP.deck, dir: '+x', speed: 17 }, { x0: -55.3, x1: -51.3, z0: 188, z1: 196, y: 0, dir: '+z', speed: 11 }, { x0: -88, x1: -82.5, z0: 206.4, z1: 210.4, y: 2.6, dir: '+x', speed: 11 }, { x0: -55.5, x1: -50, z0: 206.4, z1: 210.4, y: 3.6, dir: '+x', speed: 11 },
    { x0: -25.5, x1: -20.5, z0: 241, z1: 248, y: 12, dir: '+z', speed: 18 },
  )
  pads.push({ x: 33, y: 0, z: 217, r: 2.2, power: 15 }, { x: 80, y: 1.4, z: 290, r: 2, power: 14 })
  for (const c of CRANES) for (const x of [c.x - 7, c.x + 7]) for (const dz of [-5, 5]) add('box', [x - 0.5, x + 0.5], [c.z + dz - 0.5, c.z + dz + 0.5], 0, c.h, 0, '+x', { hidden: true })
  for (const s of [-1, 1]) add('box', [WHEEL.x + s * 6.3 - 0.4, WHEEL.x + s * 6.3 + 0.4], [WHEEL.z - 2.8, WHEEL.z + 2.8], 0, 2, 0, '+x', { hidden: true })
}
// --- La salle d'arcade, sous la ville ----------------------------------------
// Son plan a ses propres coordonnées : la rue y va vers +x. `toHall` les tourne d'un quart de tour et les descend au fond.
export const HALL_AT = { x: 38, z: -66 }
export const toHall = (x: number, z: number) => ({ x: HALL_AT.x - z, z: HALL_AT.z + x })
const HALL_DIR: Record<Dir, Dir> = { '+x': '+z', '-x': '-z', '+z': '-x', '-z': '+x' }
function put(kind: Solid['kind'], x: [number, number], z: [number, number], base: number, top: number, color: number, dir: Dir = '+x', extra: Partial<Solid> = {}) {
  const a = toHall(x[0], z[1]), b = toHall(x[1], z[0])
  add(kind, [a.x, b.x], [a.z, b.z], base + HALL.floor, top + HALL.floor, color, HALL_DIR[dir], extra)
}
export const PARK = {
  gate: 112, road: 24,
  /** Abscisse et hauteur de chaque tuyau ; `frame` : ceux qui tiennent l'écran. */
  pipes: { z: -15, list: [[120, 5], [134, 8], [148, 4], [187, 7]] as [number, number][], frame: [158.6, 177.4] },
}
/** Panier : anneau, et plan du panneau. */
export const HOOP = { x: 135, y: 4.9, z: 79, r: 2.5, board: 84 }
export const RACK = { x: 176, z: 93, cell: 1.65, base: 6.2 }
export const SNAKE = {
  y: 4, head: { x: 177, z: 42 }, apple: { x: 177, y: 7, z: 56 },
  pillars: [[145, 37], [153, 17], [153, 34], [165, 13], [179, 13], [175, 34]],
}
{
  // Les deux rampes, au pied du grand escalier et sur le port : un parapet sur trois côtés, et des bandes pour remonter sans effort
  for (const s of SHAFTS) {
    const { x0, x1, top, foot, open } = s, down = foot > top ? 1 : -1, back = open + down * 0.4
    const side: [number, number] = [Math.min(top, back), Math.max(top, back)]
    add('box', [x0 - 0.4, x0], side, 0, 0.9, C.coral); add('box', [x1, x1 + 0.4], side, 0, 0.9, C.coral)
    add('box', [x0, x1], [Math.min(open, back), Math.max(open, back)], 0, 0.9, C.coral)
    const lane: [number, number] = down > 0 ? [x1 - 4.6, x1 - 0.8] : [x0 + 0.8, x0 + 4.6]
    for (let d = 3; d < Math.abs(foot - top) - 5; d += 6) {
      const a = top + down * d, b = a + down * 5
      boosts.push({ x0: lane[0], x1: lane[1], z0: Math.min(a, b), z1: Math.max(a, b), y: shaftHeight(s, (a + b) / 2), dir: down > 0 ? '-z' : '+z', speed: 13 })
    }
  }
  // Le serpent : on monte par la queue, on suit le corps au-dessus de la rue, et la tête saute vers la pomme
  const A = 0x1d7a4e, B = 0x2a9c62, y = SNAKE.y, body = { thick: 0.7 }
  put('ramp', [124, 140], [36, 42], 0, y, A, '+x')
  let n = 0
  const run = (x0: number, x1: number, z0: number, z1: number) => put('box', [x0, x1], [z0, z1], y - 0.7, y, n++ % 2 ? A : B, '+x', body)
  run(140, 146, 36, 42); run(146, 152, 36, 42); run(152, 158, 36, 42)
  for (let z = 30; z >= 12; z -= 6) run(152, 158, z, z + 6)
  for (let x = 158; x < 180; x += 5.5) run(x, x + 5.5, 12, 18)
  for (let z = 18; z < 42; z += 6) run(174, 180, z, z + 6)
  run(172, 182, 42, 46)
  put('kick', [173, 181], [46, 50], y, y + 1.2, C.coral, '+z', { pow: 1.6, thick: 0.7 })
  for (const [x, z] of SNAKE.pillars) put('box', [x - 0.4, x + 0.4], [z - 0.4, z + 0.4], 0, y - 0.7, 0, '+x', { hidden: true })
  // Le panier : élan, tremplin, et le panneau en l'air
  put('kick', [HOOP.x - 3, HOOP.x + 3], [62, 70], 0, 3, C.yellow, '+z', { pow: 1.6 })
  put('box', [HOOP.x - 7.5, HOOP.x + 7.5], [HOOP.board, HOOP.board + 0.6], 4, 12.2, 0, '+x', { hidden: true, thick: 7 })
  for (const s of [-6.5, 6.5]) put('box', [HOOP.x + s - 0.5, HOOP.x + s + 0.5], [HOOP.board + 1.1, HOOP.board + 2.1], 0, 11, 0, '+x', { hidden: true })
  // Une table devant le Puissance 4
  put('ramp', [158, 166], [72, 78], 0, 1.8, C.wood, '+x'); put('box', [166, 176], [72, 78], 0, 1.8, C.park); put('ramp', [176, 188], [72, 78], 0, 1.8, C.wood, '-x')
  const half = RACK.cell * 3.5 + 0.4
  put('box', [RACK.x - half, RACK.x + half], [RACK.z - 0.7, RACK.z + 0.7], 0, 16.3, 0, '+x', { hidden: true })
  for (const s of [-1, 1]) put('box', [PARK.gate - 1.5, PARK.gate + 1.5], [PARK.road + s * 9 - 1, PARK.road + s * 9 + 1], 0, 9, 0, '+x', { hidden: true })
  for (const [x] of PARK.pipes.list) put('box', [x - 1.7, x + 1.7], [PARK.pipes.z - 1.7, PARK.pipes.z + 1.7], 0, 16.5, 0, '+x', { hidden: true })
  put('box', [PARK.pipes.frame[0] - 0.9, PARK.pipes.frame[1] + 0.9], [-13.3, -11.8], 0, 8.4, 0, '+x', { hidden: true })
  // Voler comme l'oiseau, de trampoline en trampoline
  for (const x of [122, 137, 152]) pads.push({ ...toHall(x, -4), y: HALL.floor, r: 2.2, power: 9 })
  const a = toHall(HOOP.x - 2, 61), b = toHall(HOOP.x + 2, 54)
  boosts.push({ x0: a.x, x1: b.x, z0: a.z, z1: b.z, y: HALL.floor, dir: '-x', speed: 17 })
}
// Le métro (voir subway-ground.ts)
subwayWorks(add, boosts, C.coral, C.concrete)
// Piles sous la réception et le pont
export const pillars: { x: number; z: number; top: number }[] = []
for (const z of [28, 38, 48, 58]) for (const x of [MEGA.x - 3.6, MEGA.x + 3.6]) pillars.push({ x, z, top: 10 - ((z - 25) / 41) * 5.5 - 0.8 })
for (const x of [-61, -52]) for (const z of [66.5, 69.5]) pillars.push({ x, z, top: 2.6 })
for (const p of pillars) add('box', [p.x - 0.35, p.x + 0.35], [p.z - 0.35, p.z + 0.35], 0, p.top, 0, '+x', { hidden: true })
for (const z of BRIDGE.pylons) for (const x of [BRIDGE.x0 - 0.9, BRIDGE.x1 + 0.9]) add('box', [x - 0.5, x + 0.5], [z - 0.6, z + 0.6], 0, BRIDGE.mast, 0, '+x', { hidden: true })

// --- Petits obstacles ------------------------------------------------------
export interface Car { x: number; z: number; alongX: boolean; color: number }
export const cars: Car[] = [
  { x: 20, z: 30.7, alongX: true, color: 0x7a1836 }, { x: 34, z: 30.7, alongX: true, color: 0x8a93b8 },
  { x: 72, z: 30.7, alongX: true, color: 0x14506a }, { x: 43.4, z: 46, alongX: false, color: 0xb8a51c },
  { x: 54.6, z: 74, alongX: false, color: 0x3a2a6a }, { x: 24, z: 57.4, alongX: true, color: 0x2c3350 },
]
for (const c of cars) {
  const hx = c.alongX ? 2 : 0.9, hz = c.alongX ? 0.9 : 2
  add('box', [c.x - hx, c.x + hx], [c.z - hz, c.z + hz], 0, 1.25, 0, '+x', { hidden: true })
}

// Bancs et bacs à fleurs de la place : assez bas pour un bunny hop.
export const planters: [number, number][] = [[14, -34], [-42, -30], [42, -34], [14, -48]]
for (const [x, z] of planters) add('box', [x - 2.2, x + 2.2], [z - 1.1, z + 1.1], 6, 6.6, C.stair)

/** Le bloc à champignon (voir mushroom.ts), entre deux briques, caché au fond d'une impasse des conteneurs. `y` : le dessous. */
export const BLOCK = { x: -53.2, z: 213.7, y: 2.35, size: 1.4 }
add('box', [BLOCK.x - BLOCK.size / 2, BLOCK.x + BLOCK.size / 2], [BLOCK.z - BLOCK.size * 1.5, BLOCK.z + BLOCK.size * 1.5], 0, BLOCK.y + BLOCK.size, 0, '+x', { hidden: true, thick: BLOCK.size })

/** Emplacements des clins d'œil (dessinés dans easter.ts) ; `clear` = rayon sans arbres. */
export const SPOTS = {
  monolith: { x: 9, z: -177, clear: 7 },
  llama: { x: -8, z: -107, clear: 7 },
  busStop: { x: 37.5, z: -80, clear: 5 },
  ufo: { x: -58, z: -136, clear: 8 },
  booth: { x: -46, z: -46, clear: 0 },
  billboard: { x: -49, z: 90, clear: 13 },
}
/** La grande porte de la jungle, sur la plage nord. */
export const ISLAND_GATE = { x: 4.3, z: 447 }
function obstacle(x: number, z: number, hx: number, hz: number, h: number) {
  const y = groundBase(x, z)
  add('box', [x - hx, x + hx], [z - hz, z + hz], y, y + h, 0, '+x', { hidden: true })
}
const groundBase = (x: number, z: number) => (z > -60 && z < -20 ? 6 : terrainHeight(x, z))
obstacle(SPOTS.monolith.x, SPOTS.monolith.z, 0.85, 0.25, 4)
obstacle(SPOTS.llama.x, SPOTS.llama.z, 1, 1.2, 3)
obstacle(SPOTS.booth.x, SPOTS.booth.z, 0.65, 0.65, 2.8)
obstacle(SPOTS.busStop.x + 0.3, SPOTS.busStop.z + 1.8, 0.3, 1, 0.6)
for (const dx of [-6, 0, 6]) obstacle(SPOTS.billboard.x + dx, SPOTS.billboard.z + 0.35, 0.25, 0.25, 9)

/** Les tombes des projets jamais finis, au sud du skatepark (même ordre que `graves`). */
export const GRAVES = [{ x: -14, z: 90 }, { x: -20, z: 90 }, { x: -8, z: 90 }, { x: -23, z: 97 }, { x: -17, z: 97 }, { x: -5, z: 97 }, { x: -11, z: 97 }]
for (const g of GRAVES) obstacle(g.x, g.z, 1.1, 0.25, 2.6)

/** Obstacles ronds : troncs et lampadaires. */
export interface Post { x: number; z: number; y: number; r: number; kind: 'tree' | 'lamp' | 'palm' | 'pine' | 'mast'; scale: number }
export const posts: Post[] = []
for (const x of [-42, -10, 12, 40, 78]) posts.push({ x, z: -21.5, y: 6, r: 0.12, kind: 'lamp', scale: 1 })
for (const x of [-70, -30, 20.8, 45, 66]) posts.push({ x, z: 20, y: 0, r: 0.12, kind: 'lamp', scale: 1 })
for (const [x, z] of planters) posts.push({ x, z, y: 6.6, r: 0.2, kind: 'tree', scale: 0.62 })
{
  const rnd = seeded(7)
  for (let n = 0; n < 900 && posts.length < 330; n++) {
    const x = -118 + rnd() * 236, z = -190 + rnd() * 312
    const onMountain = z < -66
    const onRim = z > -15 && (Math.abs(x) > 97 || z > 97)
    if (!onMountain && !onRim) continue
    if (onMountain && trailAt(x, z).dist < 6.5) continue
    if ((x < -89 && z > -74 && z < 76) || (x > 10 && x < 92 && z > 84) || (x < -86 && z < -52 && z > -90)) continue
    if (Object.values(SPOTS).some((s) => Math.hypot(s.x - x, s.z - z) < s.clear)) continue
    if (posts.some((p) => Math.hypot(p.x - x, p.z - z) < 3.4)) continue
    posts.push({ x, z, y: terrainHeight(x, z), r: 0.32, kind: 'tree', scale: 0.8 + rnd() * 0.7 })
  }
}

// Arbres de la crête et des flancs du port, lampadaires du boulevard
for (const x of [-60, -20, 20, 60]) posts.push({ x, z: 188, y: 0, r: 0.12, kind: 'lamp', scale: 1 })
{
  const rnd = seeded(19), max = posts.length + 130
  for (let n = 0; n < 900 && posts.length < max; n++) {
    const x = -118 + rnd() * 236, z = 112 + rnd() * 165
    if (Math.abs(x) < 97 && z > 166) continue
    if (roadAt(x, z).dist < 7 || (x > 36 && x < 60 && z < 150)) continue
    if (posts.some((p) => Math.hypot(p.x - x, p.z - z) < 3.6)) continue
    posts.push({ x, z, y: terrainHeight(x, z), r: 0.32, kind: 'tree', scale: 0.8 + rnd() * 0.7 })
  }
}

// Les géants (dessinés dans giants.ts). Le ver dégage les arbres autour de son cratère.
export const WORM = { x: -86, z: -118 }
export const APE = { x: -111.7, y: 33, z: -49 }
for (let i = posts.length - 1; i >= 0; i--) if (Math.hypot(posts[i].x - WORM.x, posts[i].z - WORM.z) < 11) posts.splice(i, 1)
obstacle(WORM.x, WORM.z, 2.6, 2.6, 1.6)
/** Les clins d'oeil aux outils des projets (dessinés dans stack.ts) : ceux qu'on peut heurter. `lamp` est un lampadaire existant. */
export const STACK = { beacon: { x: 38, z: 258 }, cafe: { x: 34, z: 34.6 }, electric: { x: 58.6, z: 49 }, lamp: { x: 25, z: 20 } }
obstacle(STACK.beacon.x, STACK.beacon.z, 0.7, 0.7, 2)
obstacle(STACK.cafe.x, STACK.cafe.z, 1.1, 0.4, 1.2)
obstacle(STACK.electric.x, STACK.electric.z, 0.3, 0.55, 1.7)
// Pas d'arbres sur les pentes où le catamaran remonte
for (let i = posts.length - 1; i >= 0; i--) if (posts[i].kind === 'tree' && Math.abs(posts[i].x) > 84 && posts[i].z > 252) posts.splice(i, 1)

// Ni sur le virage relevé, ni dans sa sortie
for (let i = posts.length - 1; i >= 0; i--) {
  const { x, z, kind } = posts[i]
  if (kind === 'tree' && x > -110 && x < -86 && z > 20 && z < 262 && (z < BORE.z0 + 2 || z > BORE.z1 - 2)) posts.splice(i, 1)
}

// Ni sur le circuit
for (let i = posts.length - 1; i >= 0; i--) if (posts[i].kind === 'tree' && shadesRoad(posts[i].x, posts[i].z, posts[i].y + 6.2 * posts[i].scale, 1.8 * posts[i].scale)) posts.splice(i, 1)

// Ni devant l'entrée du circuit
for (let i = posts.length - 1; i >= 0; i--) if (posts[i].kind === 'tree' && Math.abs(posts[i].x - 78) < 9 && posts[i].z > -82 && posts[i].z < -58) posts.splice(i, 1)

for (let i = posts.length - 1; i >= 0; i--) if (posts[i].kind === 'tree' && subwayClear(posts[i].x, posts[i].z)) posts.splice(i, 1)

// L'île (dessinée dans island.ts) : le long-cou endormi, la porte, les palmiers
{
  const { x, z0, z1, z2, half, top } = SLEEPER
  // La queue part au ras du sable, plus bas que la jungle : aucune marche
  add('ramp', [x - half, x + half], [z0, z1], Math.min(...[-1, 0, 1].map((s) => terrainHeight(x + s * half, z0))) - 0.02, FLOOR + top, 0, '+z', { hidden: true })
  add('box', [x - half, x + half], [z1, z2], FLOOR - 0.1, FLOOR + top, 0, '+z', { hidden: true })
  for (const s of [-1, 1]) obstacle(ISLAND_GATE.x + s * 4.6, ISLAND_GATE.z, 0.8, 0.8, 9)
  const rnd = seeded(83), open = (px: number, pz: number, r: number, qx: number, qz: number) => Math.hypot(px - qx, pz - qz) < r
  for (let n = 0, made = 0; n < 1500 && made < 150; n++) {
    const px = ISLAND.x0 + 14 + rnd() * 124, pz = ISLAND.z0 + 18 + rnd() * 116, y = terrainHeight(px, pz)
    if (y < 0.5 || y > 9 || (pz < 450 && Math.abs(px - 1) < 14) || pathAt(px, pz).dist < 5 || open(px, pz, 13, DEN.x, DEN.z) || open(px, pz, 7, HATCH.x, HATCH.z)) continue
    if (Math.abs(px - x) < 8 && pz > z0 - 30 && pz < z2 + 20) continue // l'élan, depuis l'eau, et la réception
    if (posts.some((p) => p.kind === 'palm' && open(p.x, p.z, 3.4, px, pz))) continue
    posts.push({ x: px, z: pz, y, r: 0.24, kind: 'palm', scale: 0.8 + rnd() * 0.6 }); made++
  }
}

// Rien devant l'écran au dos du grand immeuble de la place
for (let i = posts.length - 1; i >= 0; i--) if (posts[i].kind === 'tree' && posts[i].x > 52 && posts[i].x < 72 && posts[i].z > -76 && posts[i].z < -57) posts.splice(i, 1)
// Le versant enneigé (dessiné dans snow.ts) : ses sapins remplacent les arbres du sommet nord, et l'entrée du col est dégagée
for (let i = posts.length - 1; i >= 0; i--) {
  const { x, z, kind } = posts[i]
  if (kind === 'tree' && (z < SNOW.line || (z < -171 && x > 20 && x < 40))) posts.splice(i, 1)
}
posts.push(...pines)
for (const k of LIFT.pylons) {
  const x = LIFT.a.x + (LIFT.b.x - LIFT.a.x) * k + LIFT.gap / 2, z = LIFT.a.z + (LIFT.b.z - LIFT.a.z) * k
  posts.push({ x, z, y: terrainHeight(x, z), r: 0.35, kind: 'mast', scale: 1 })
}
obstacle(CABIN.x, CABIN.z, 3.6, 2.8, 4)
obstacle(YETI.x, YETI.z, 1.7, 1.5, 5)

// Lampadaires de la salle d'arcade
for (const [x, z] of [[112, 48], [154, 60], [194, 60], [194, 2], [114, 90], [114, 4]]) posts.push({ ...toHall(x, z), y: HALL.floor, r: 0.12, kind: 'lamp', scale: 1 })

/** `y` : pour arriver sous la ville. */
export interface Spawn { name: string; x: number; z: number; yaw: number; y?: number }
// Dans l'ordre des touches 1 à 9, puis 0
export const spawns: Spawn[] = [
  { name: 'The plaza', x: 0, z: -36, yaw: 0 },
  { name: 'The arcade', x: 14, z: 48, yaw: 0, y: HALL.floor },
  { name: 'The harbour', x: PASS_X, z: 180, yaw: 0 },
  { name: 'The skatepark', x: -34, z: 47, yaw: -Math.PI / 2 },
  { name: 'The mega ramp', x: MEGA.x, z: -65, yaw: 0 },
  { name: 'The bridge', x: 47.5, z: 6, yaw: 0 },
  { name: 'The summit', x: -4, z: -171, yaw: 1.3 },
  { name: 'The maze', x: -16, z: -8, yaw: Math.PI },
  { name: '88', x: -88, z: 26.9, yaw: Math.PI / 2 },
  { name: 'The loop', x: -54, z: -27, yaw: 0 },
  { name: 'The roof gap', x: 30, z: -58, yaw: 0 },
  { name: 'The snow', x: 30, z: -200, yaw: Math.PI },
  { name: 'The subway', x: -65, z: 14, yaw: Math.PI },
  { name: 'Monaco', x: 78, z: -57, yaw: Math.PI },
]
