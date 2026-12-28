import { clamp, lerp, smoothstep } from './math'

/**
 * L'île au sud de la baie : son relief seul, sans rien d'autre, pour que le terrain et la physique s'en servent.
 * Une plage tout autour, la jungle, et un volcan qu'on monte par une piste en spirale.
 */
/** Le milieu de l'île : tout le reste s'y rapporte. */
const X = 14, Z = 326
export const ISLAND = { x: X, z: Z, x0: X - 76, x1: X + 76, z0: Z - 76, z1: Z + 76, sea: 112 }
export const PEAK = { x: X + 6, z: Z + 16, r: 30, h: 16.5, rim: 7.5, lava: 3.4 }
/** Le long-cou endormi : sa queue est une rampe, son dos un tremplin. */
export const SLEEPER = { x: X + 34, z0: Z - 25, z1: Z - 12, z2: Z - 5, half: 2.2, top: 3.4 }
/** Le plat de la jungle. */
export const FLOOR = 1.9
export const DEN = { x: X - 27, z: Z - 10 }
export const HATCH = { x: X - 29, z: Z + 22 }

/** Rayon de l'île dans la direction `a`. */
export const shore = (a: number) => 53 + 4.5 * Math.sin(3 * a + 0.6) + 2.5 * Math.sin(5 * a + 2)

const cone = (r: number) => PEAK.h * smoothstep(0, 1, 1 - r / PEAK.r)
/** La piste : de la plage nord au pied du volcan, puis en spirale jusqu'au bord du cratère. */
export const path: [number, number][] = []
{
  const N = 30
  for (let i = 0; i < N; i++) { const k = i / N; path.push([lerp(X, PEAK.x, k) + Math.sin(k * Math.PI) * 2, lerp(Z - 53, PEAK.z - PEAK.r - 0.5, k)]) }
  const M = 220, TURNS = 1.55
  for (let i = 0; i <= M; i++) {
    const k = i / M, a = -Math.PI / 2 + k * TURNS * Math.PI * 2, r = lerp(PEAK.r + 0.5, PEAK.rim, k)
    path.push([PEAK.x + Math.cos(a) * r, PEAK.z + Math.sin(a) * r])
  }
}
/** Distance à la piste, et le point le plus proche. */
export function pathAt(x: number, z: number) {
  let best = Infinity, at = path[0]
  for (const p of path) { const d = (p[0] - x) ** 2 + (p[1] - z) ** 2; if (d < best) { best = d; at = p } }
  return { dist: Math.sqrt(best), at }
}

function shape(x: number, z: number) {
  const dx = x - ISLAND.x, dz = z - ISLAND.z, d = Math.hypot(dx, dz) / shore(Math.atan2(dz, dx))
  const land = 1 - smoothstep(0.62, 0.82, d)
  const beach = lerp(FLOOR, -0.8, clamp((d - 0.8) / 0.2, 0, 1)) - 3.2 * smoothstep(1, 1.2, d)
  const r = Math.hypot(x - PEAK.x, z - PEAK.z)
  let y = Math.max(-4, beach) + land * 0.45 * (Math.sin(x * 0.19 + 1) * Math.cos(z * 0.16) + 0.5 * Math.sin(x * 0.31 - z * 0.27))
  // Le tapis sous le long-cou est plat
  const pad = smoothstep(9, 4, Math.abs(x - SLEEPER.x)) * smoothstep(8, 2, Math.max(SLEEPER.z0 - z, z - SLEEPER.z2 - 12))
  y = lerp(y, FLOOR, clamp(pad, 0, 1) * (d < 0.86 ? 1 : smoothstep(1, 0.86, d)))
  y += cone(r)
  // La piste : à plat en travers, à la hauteur du flanc sous son axe
  const { dist, at } = pathAt(x, z), w = 1 - smoothstep(2.4, 5, dist)
  if (w > 0 && at[1] > Z - 42) y = lerp(y, FLOOR + cone(Math.hypot(at[0] - PEAK.x, at[1] - PEAK.z)), w)
  // Le cratère
  return y - 3 * (1 - smoothstep(PEAK.lava - 0.4, PEAK.rim - 1.6, r))
}

const NX = ISLAND.x1 - ISLAND.x0 + 1, NZ = ISLAND.z1 - ISLAND.z0 + 1
export const islandGrid = { NX, NZ, heights: new Float32Array(NX * NZ), trail: new Float32Array(NX * NZ).fill(8) }
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
  const x = ISLAND.x0 + i, z = ISLAND.z0 + j, k = j * NX + i
  islandGrid.heights[k] = shape(x, z)
  if (z > Z - 52) islandGrid.trail[k] = Math.min(8, pathAt(x, z).dist)
}

/** Vrai dans le carré de mer qui contient l'île. */
export const onIsland = (x: number, z: number) => z > ISLAND.z0 && z < ISLAND.z1 && x > ISLAND.x0 && x < ISLAND.x1

export function islandHeight(x: number, z: number) {
  const fx = clamp(x - ISLAND.x0, 0, NX - 1.001), fz = clamp(z - ISLAND.z0, 0, NZ - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, h = islandGrid.heights
  const a = h[j * NX + i], b = h[j * NX + i + 1], c = h[(j + 1) * NX + i], d = h[(j + 1) * NX + i + 1]
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)
}
