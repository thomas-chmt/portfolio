import { roadUnder } from './circuit-ground'
import { clamp, lerp, smoothstep } from './math'

/** Le ruban de la réception de la méga rampe : bords en x, début, cassure et fin de pente (en z), hauteurs. Il file ensuite à plat jusqu'à `end`, puis passe sous la montée. */
export const RUN = { x0: -102.5, x1: -93.5, z0: 25, mid: 66, z1: 88, end: 100, high: 10, low: 4.5 }

/** La hauteur de la méga rampe le long de z (`MEGA` dans layout.ts, puis le ruban) : la montagne vient se poser juste dessous. */
export const rampDeck = (z: number) => (z < -8 ? 5 + 40 * clamp((-8 - z) / 50, 0, 1) ** 1.5 : z < 8 ? 5 + 5 * clamp((z + 6) / 14, 0, 1) ** 1.8 : z < RUN.mid ? lerp(RUN.high, RUN.low, clamp((z - RUN.z0) / (RUN.mid - RUN.z0), 0, 1)) : lerp(RUN.low, 0, clamp((z - RUN.mid) / (RUN.z1 - RUN.mid), 0, 1)))

/**
 * Les trois passages sous la montée du circuit, de la ville au front de port. Alignés sur la grille de 1 m ;
 * leur première et leur dernière rangée sont des trous dans la colline.
 * `floor` : l'altitude du sol, le long de z ; le ruban va de `from` à `to`, à ciel ouvert hors du tunnel.
 */
export interface Bore { x0: number; x1: number; z0: number; z1: number; from: number; to: number; clear: number; floor: (z: number) => number }
const down = (a: number, b: number, z0: number, z1: number) => (z: number) => lerp(a, b, smoothstep(z0, z1, z))
/** Sous la méga rampe : une cuvette, et on ressort au Tabac dans le sens de la course. */
export const MEGA_BORE: Bore = { x0: -103, x1: -93, z0: 133, z1: 156, from: 100, to: 178, clear: 5, floor: (z) => (z < 144 ? down(0, -2, 100, 134)(z) : down(-2, 0.75, 144, 178)(z)) }
/** Au bout du pont : on descend jusqu'au front de port. */
export const BRIDGE_BORE: Bore = { x0: 43, x1: 52, z0: 137, z1: 171, from: 129, to: 178, clear: 5, floor: down(8, 0.95, 127, 176) }
/** L'avenue des docks : large, droite, depuis la grand-rue. */
export const DOCK_BORE: Bore = { x0: 94, x1: 104, z0: 117, z1: 162, from: 96, to: 171, clear: 5.6, floor: down(0, 2.6, 100, 171) }
export const BORES = [MEGA_BORE, BRIDGE_BORE, DOCK_BORE]

/** Le passage à cet endroit, ou null. */
export const boreAt = (x: number, z: number) => { for (const b of BORES) if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1) return b; return null }
export const boreRoof = (b: Bore, z: number) => b.floor(z) + b.clear
export const boreMouth = (b: Bore, z: number) => z < b.z0 + 1 || z > b.z1 - 1

/** Hauteur maximale du terrain au-dessus des tranchées qui mènent aux tunnels : juste sous le ruban, un accotement à fleur, puis un talus net. */
export function carve(x: number, z: number, y: number) {
  for (const b of BORES) {
    if (z < b.from - 3 || z > b.to + 1 || (z > b.z0 && z < b.z1) || roadUnder(x, z)) continue
    const d = Math.max(b.x0 - x, x - b.x1)
    if (d > 26) continue
    const floor = b.floor(clamp(z, b.from, b.to))
    y = Math.min(y, d < 0 ? floor - 0.3 : floor - 0.06 + Math.max(0, d - 1.2) * 1.5)
  }
  return y
}
/** À l'inverse, par-dessus un tunnel, la colline ne descend jamais plus bas que son plafond : sinon elle le traverserait. */
export function cover(x: number, z: number, y: number) {
  for (const b of BORES) {
    if (z < b.z0 + 0.5 || z > b.z1 - 0.5) continue
    const d = Math.max(b.x0 - x, x - b.x1)
    if (d < 5) y = Math.max(y, boreRoof(b, z) + 0.4 - Math.max(0, d - 1) * 2.2)
  }
  return y
}
