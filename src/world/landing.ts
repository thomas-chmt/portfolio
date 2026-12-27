import { clamp, lerp } from './math'

/** Le ruban de la réception de la méga rampe : bords en x, début, cassure et fin de pente (en z), hauteurs. Il file ensuite à plat jusqu'à `end`. */
export const RUN = { x0: -102.5, x1: -93.5, z0: 25, mid: 66, z1: 88, end: 176, high: 10, low: 4.5 }
/** Le tunnel sous la crête, jusqu'aux docks. Aligné sur la grille de 1 m ; sa première et sa dernière rangée sont des trous dans la colline. */
export const BORE = { x0: -103, x1: -93, z0: 125, z1: 156, top: 5.4 }
export const inBore = (x: number, z: number) => x > BORE.x0 && x < BORE.x1 && z > BORE.z0 && z < BORE.z1
export const boreMouth = (x: number, z: number) => inBore(x, z) && (z < BORE.z0 + 1 || z > BORE.z1 - 1)

/** Hauteur maximale de la colline : juste sous le ruban, un accotement à fleur, puis un talus net. Le tunnel, lui, passe dessous. */
export function carve(x: number, z: number) {
  if (z < RUN.z0 - 4 || (z > BORE.z0 && z < BORE.z1) || z > 230) return Infinity
  let top = 0
  if (z < RUN.mid) top = lerp(RUN.high, RUN.low, clamp((z - RUN.z0) / (RUN.mid - RUN.z0), 0, 1)) - 0.8 * clamp((RUN.mid - z) / 4, 0, 1)
  else if (z < RUN.z1) top = (RUN.low * (RUN.z1 - z)) / (RUN.z1 - RUN.mid)
  else if (z > RUN.end) top = (z - RUN.end) * 0.12 // la colline reprend sa place en douceur
  const d = Math.max(RUN.x0 - x, x - RUN.x1)
  return Math.max(0, d < 0 ? top - 0.3 : top - 0.06 + Math.max(0, d - 1.4) * 1.6)
}
