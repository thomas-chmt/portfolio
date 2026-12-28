import { beside, PORT, reach } from './circuit-ground'
import { SNOW_END } from './snow-ground'

/**
 * Le plan d'ensemble, sans aucun dessin : où est la mer, où s'arrête la map, et où sont posés les docks.
 * La ville est au nord, une seule grande baie au sud : le circuit la longe à l'ouest, les docks la ferment à l'est, l'île est au milieu.
 */
/** Niveau de la mer, et fond de la baie. */
export const WATER = -0.8, SEABED = -4
/** Les docks gardent leurs propres coordonnées (layout.ts, harbor.ts) ; tout le quartier est posé ici, d'un bloc. */
export const DOCKS = { x: 257, z: 12 }
/** Bord des quais : le front de port, entre la chicane (`from`) et l'esplanade à l'entrée des docks, les docks eux-mêmes. */
export const SHORE = { from: 58, front: 198, gate: { x: 108, z: 236 }, docks: { x: 158, z: 274 } }
/** Les limites de la baie au large, au pied des immeubles. */
export const BAY = { west: -82, east: 364, south: 452, bend: 160, docks: 438 }

/** Les cales : des pentes douces entre l'eau et la terre, par où le catamaran redevient un vélo. `z0` : en haut, `z1` : au fond. */
export const SLIPS = [{ x0: -52, x1: -36, z0: 178, z1: 205 }, { x0: 138, x1: 156, z0: SHORE.gate.z - 1, z1: SHORE.gate.z + 26 }]

/** Vrai au-dessus de la mer. À l'ouest de la chicane, elle va jusqu'au bord de la piste ; `under` : de combien on passe dessous. */
export function inSea(x: number, z: number, under = 0) {
  const { from, front, gate, docks } = SHORE, slip = SLIPS[0]
  if (z < 160 || (z <= front && x >= from) || (z < slip.z0 && x >= slip.x0 && x <= slip.x1) || x >= BAY.east || z >= (x < BAY.bend ? BAY.south : BAY.docks) || (x >= gate.x && z <= gate.z) || (x >= docks.x && z <= docks.z)) return false
  if (x > -60 && z > front) return true
  if (z > 404 && x < BAY.west) return false
  const q = beside(x, z, PORT[0] - 6, PORT[1] + 8)
  return q ? q.d > reach(q.s, 1) - under : x > -80
}

/** Les immeubles qui ferment la map : des façades continues, à suivre en gardant la map à sa droite ou à sa gauche ; l'extérieur est l'autre côté. */
export const FRONTAGE: { line: [number, number][]; /** 1 : l'extérieur est à gauche en suivant la ligne. */ out: 1 | -1 }[] = [
  // À l'ouest, ils descendent de la montagne, serrés contre la méga rampe, puis suivent la piste, au ras du trottoir
  { out: -1, line: [[-118, -178], [-117.5, -60], [-118, -22], [-120, 4], [-120, 112], [-124, 118], [-124, 146], [-128, 160], [-136, 176], [-145, 194], [-153, 222], [-159, 250], [-163, 282], [-165, 312], [-164, 362], [-158, 390], [-150.5, 409], [-150.5, 421], [-150, 437], [-142, 446], [-84, 446], [-84, 455], [162, 455], [162, 441], [367, 441], [367, 208],
    // À l'est, derrière les docks, la route du casino, Portier et l'épingle
    [352, 200], [331, 192], [316, 185], [306, 171], [304, 148], [307, 125], [317, 104], [331, 84], [342, 60], [349, 34], [352, 12], [352, -13]] },
  // Au nord-est, derrière la corniche et Mirabeau
  { out: 1, line: [[110, -46], [256, -46], [267, -31], [288, -30], [293, -13], [352, -13]] },
]
/** Le contour de la map : les deux lignes bout à bout, et la montagne au nord. */
const OUTLINE: [number, number][] = [
  [-116, SNOW_END], [116, SNOW_END], ...FRONTAGE[1].line, ...[...FRONTAGE[0].line].reverse(),
]
/** Distance au bord de la map, négative dehors. Six mètres de marge : la physique ralentit avant, et une façade arrête bien plus tôt. */
export function edgeDist(x: number, z: number) {
  let best = Infinity, odd = false
  for (let i = 0, j = OUTLINE.length - 1; i < OUTLINE.length; j = i++) {
    const [ax, az] = OUTLINE[j], [bx, bz] = OUTLINE[i], ux = bx - ax, uz = bz - az, l = ux * ux + uz * uz, k = l ? Math.min(1, Math.max(0, ((x - ax) * ux + (z - az) * uz) / l)) : 0, dx = x - ax - ux * k, dz = z - az - uz * k
    best = Math.min(best, dx * dx + dz * dz)
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) odd = !odd
  }
  return (odd ? 1 : -1) * Math.sqrt(best) + 6
}
/** Le point vers lequel on est ramené, tout au bord. */
export const homeOf = (x: number, z: number) => (z > 104 ? { x: x < -100 ? -130 : 60, z: 290 } : x > 116 ? { x: 230, z: 40 } : { x: 0, z: -40 })
