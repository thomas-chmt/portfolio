import { along, carveFreeride, HELI, LEDGE, onCrest, onFreeride } from './freeride'
import { LAKE_WAY } from './subway-ground'
import { clamp, lerp, seeded, smoothstep } from './math'

/**
 * Le versant nord, sous la neige : son relief et son plan, sans Three.js, pour que le terrain et la physique s'en servent.
 * Un col à côté du sommet, une grande pente ouverte, un lac gelé au fond, et des pics tout autour.
 * Entre `line` et le bord de la grille du terrain, `blendSnow` retouche le relief existant ; plus au nord, la grille est ici.
 */
export const SNOW = { x0: -130, x1: 130, z0: -500, z1: -200, line: -178 }
/** Le vélo ne dépasse jamais cette ligne : la pente l'a déjà renvoyé. */
export const SNOW_END = -478
/** Au-delà, on est vraiment descendu dans la vallée. */
export const SNOW_ZONE = -300
export const LAKE = { x: 4, z: -421, rx: 36, rz: 20, y: 2.2 }
export const CABIN = { x: -40, z: -392 }
/** Le yéti, sur son replat au milieu du hors-piste. */
export const YETI = { x: LEDGE.x, z: LEDGE.z }
/** Le bonhomme de neige, seul au milieu du lac. */
export const SNOWMAN = { x: 9, z: -424 }

const onLine = (a: { x: number; z: number }, b: { x: number; z: number }, z: number) => lerp(a.x, b.x, (z - a.z) / (b.z - a.z))
/** Le slalom : une ligne droite vers le bas, les portes alternent de part et d'autre. */
export const SLALOM = { a: { x: 27, z: -216 }, b: { x: 10, z: -370 }, gates: 8, swing: 5, half: 3.4 }
export const slalomX = (z: number) => onLine(SLALOM.a, SLALOM.b, z)
/** La ligne des sauts, toute droite elle aussi : [distance de la lèvre au départ, hauteur]. */
export const JUMPS = { a: { x: 14, z: -222 }, b: { x: -26, z: -356 }, lips: [[46, 1.9], [103, 2.3]] as [number, number][], half: 5 }
/** Le télésiège : on monte en bas, il dépose au col. `gap` : écart entre les deux câbles. */
export const LIFT = { a: { x: 50, z: -386 }, b: { x: 40, z: -196 }, gap: 5, pylons: [0, 0.15, 0.38, 0.62, 0.85, 1] }

/** Profil de la pente : adouci en haut et en bas, régulier entre les deux. */
const TOP = 42, FOOT = 3, FROM = 20, RUN = 185
function drop(t: number) {
  const e = 0.18, k = 1 - e
  t = clamp(t, 0, 1)
  return t < e ? (t * t) / (2 * e * k) : t < 1 - e ? (t - e / 2) / k : 1 - (1 - t) ** 2 / (2 * e * k)
}
/** Milieu et demi-largeur de la vallée, `v` mètres au nord de la ligne de neige. */
const middle = (v: number) => lerp(30, 4, smoothstep(30, 190, v))
const width = (v: number) => lerp(18, 62, smoothstep(15, 130, v))
const CLOSED = 270

/** Distance au bord de la vallée (négatif : dedans). */
export function wallDist(x: number, z: number) {
  const v = SNOW.line - z, side = Math.abs(x - middle(v)) - width(v), end = v - CLOSED
  return side > 0 && end > 0 ? Math.hypot(side, end) : Math.max(side, end)
}
const smin = (a: number, b: number, k: number) => { const h = clamp(0.5 + (b - a) / (2 * k), 0, 1); return lerp(b, a, h) - k * h * (1 - h) }
const ridge = (v: number) => 1 - Math.abs(Math.sin(v))

/** Une bosse de neige soufflée par le vent : on monte en douceur, la lèvre est nette. */
function jumps(x: number, z: number) {
  const { a, b, lips, half } = JUMPS, l = Math.hypot(b.x - a.x, b.z - a.z), dx = (b.x - a.x) / l, dz = (b.z - a.z) / l
  const s = (x - a.x) * dx + (z - a.z) * dz, off = Math.abs((x - a.x) * dz - (z - a.z) * dx)
  let y = 0
  if (off < half + 5) for (const [lip, h] of lips) {
    const d = s - lip + 11
    if (d > 0 && d < 15) y += h * (d < 11 ? (d / 11) ** 1.7 : 1 - smoothstep(11, 15, d)) * (1 - smoothstep(half, half + 5, off))
  }
  return y
}

const carved = (x: number, z: number, base: number) => carveFreeride(x, z, slopes(x, z, base))
/** Au bord ouest du hors-piste, la neige se relève : sinon la pente plaque les skieurs contre la limite de la map, et ils n'en repartent pas. */
const RIM = { x: -104, rise: 0.034 }
function shape(x: number, z: number, base: number) {
  const y = carved(x, z, base), k = x < RIM.x ? smoothstep(-194, -206, z) * (1 - smoothstep(-352, -376, z)) : 0
  if (!k) return y
  const lip = carved(RIM.x, z, base) + RIM.rise * (RIM.x - x) ** 2
  return y > lip ? y : lerp(y, lip, k)
}
function slopes(x: number, z: number, base: number) {
  const v = SNOW.line - z, d = wallDist(x, z)
  let y = TOP - (TOP - FOOT) * drop((v - FROM) / RUN)
  // De larges ondulations dans la pente, des congères à peine marquées
  y += 1.1 * Math.sin((v - 20) * 0.1) * smoothstep(24, 60, v) * (1 - smoothstep(165, 200, v))
  y += 0.22 * Math.sin(x * 0.21 + z * 0.06) * Math.cos(z * 0.13 - x * 0.04) + jumps(x, z)
  // Le refuge est à plat, le lac aussi
  for (const [p, r] of [[CABIN, 8], [HELI, HELI.r]] as const) y = lerp(y, FOOT + (p === HELI ? 0.6 : 0), 1 - smoothstep(r, r + 9, Math.hypot(x - p.x, z - p.z)))
  y = lerp(LAKE.y, y, smoothstep(1, 1.5, Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz)))
  { // Devant la bouche du métro, tout est à plat
    const { x0, x1, z0, z1 } = LAKE_WAY, off = Math.hypot(Math.max(0, x0 - x, x - x1), Math.max(0, z0 - z, z - z1))
    y = lerp(FOOT, y, smoothstep(0, 9, off))
  }
  y = lerp(base, y, smoothstep(0, 16, v))
  if (d <= 0) return y
  // Les flancs : assez raides pour renvoyer n'importe quel élan, puis des arêtes déchiquetées
  const rise = 1.3 * (d < 12 ? (d * d) / 24 : d - 6), wild = smoothstep(20, 48, rise)
  const crest = lerp(57, 74, smoothstep(20, 90, v)) + 22 * ridge(x * 0.035 + Math.sin(z * 0.03) * 1.2) * ridge(z * 0.041 + 0.8) * smoothstep(20, 80, v) + 5 * ridge(x * 0.09 - z * 0.05)
    // Vers le bord du monde les arêtes montent toujours : même en suivant une crête, c'est la pente qui arrête, pas un mur
    + 1.3 * Math.hypot(Math.max(0, Math.abs(x) - 97), Math.max(0, -458 - z)) * smoothstep(60, 150, v)
  const wall = y + rise + wild * (9 * ridge(x * 0.06 + z * 0.045) * ridge(z * 0.07 - x * 0.03) - 3)
  return y + (Math.max(y, smin(wall, crest, 12)) - y) * smoothstep(0, 34, v)
}

/** Le relief existant, repris au nord de la ligne de neige. */
export const blendSnow = (x: number, z: number, y: number) => (z < SNOW.line ? shape(x, z, y) : y)

const NX = SNOW.x1 - SNOW.x0 + 1, NZ = SNOW.z1 - SNOW.z0 + 1
export const snowGrid = { NX, NZ, heights: new Float32Array(NX * NZ) }
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) snowGrid.heights[j * NX + i] = shape(SNOW.x0 + i, SNOW.z0 + j, 0)

/** Vrai au nord de la grille du terrain. */
export const onSnowGrid = (z: number) => z < SNOW.z1
export function snowHeight(x: number, z: number) {
  const fx = clamp(x - SNOW.x0, 0, NX - 1.001), fz = clamp(z - SNOW.z0, 0, NZ - 1.001), i = Math.floor(fx), j = Math.floor(fz), u = fx - i, v = fz - j, h = snowGrid.heights
  const a = h[j * NX + i], b = h[j * NX + i + 1], c = h[(j + 1) * NX + i], d = h[(j + 1) * NX + i + 1]
  return u + v <= 1 ? a + (b - a) * u + (c - a) * v : d + (c - d) * (1 - u) + (b - d) * (1 - v)
}

export const onLake = (x: number, z: number) => ((x - LAKE.x) / LAKE.rx) ** 2 + ((z - LAKE.z) / LAKE.rz) ** 2 < 1

/** Ce que la neige change à la conduite ; `null` partout ailleurs. `hold` : vitesse à laquelle le vélo reprend son cap. */
export interface Glide { drag: number; roll: number; brake: number; hold: number }
const PACKED: Glide = { drag: 0.0017, roll: 0.2, brake: 3.5, hold: 4.2 }, ICE: Glide = { drag: 0.004, roll: 0.3, brake: 9.5, hold: 1.1 }
/** La poudreuse freine : on peut dévaler le couloir tout droit. */
const POWDER: Glide = { drag: 0.011, roll: 0.4, brake: 6, hold: 5 }
/** De la poudreuse sur tout le versant du hors-piste : elle freine, et elle amortit. `margin` : un peu au-delà du bord, en bas. */
export const deepSnow = (x: number, z: number, margin = 0) => x < -12 + margin && z < SNOW.line - 16 && z > -378 - margin && (wallDist(x, z) > -margin || onFreeride(x, z, margin))
export const glideAt = (x: number, z: number) => (z > SNOW.line - 6 ? null : onLake(x, z) ? ICE : deepSnow(x, z) ? POWDER : PACKED)

/** Vrai dans la descente, de la cassure du col au plat du lac : on y est à skis, où que l'on passe. `on` : on l'est déjà, il faut en sortir franchement. */
export const onPiste = (x: number, y: number, z: number, on = false) => y > -4 && Math.abs(x) < SNOW.x1 && z < SNOW.line - (on ? 16 : 20) && z > -386 - (on ? 4 : 0)

// --- Les sapins : serrés au bord de la vallée, quelques bouquets dans la pente, jamais sur les pistes
export interface Pine { x: number; y: number; z: number; r: number; kind: 'pine'; scale: number }
export const pines: Pine[] = []
{
  const rnd = seeded(57)
  const liftX = (z: number) => onLine(LIFT.a, LIFT.b, z) + LIFT.gap / 2
  const { a, b } = JUMPS, jumpX = (z: number) => onLine(a, b, z)
  for (let n = 0; n < 9000 && pines.length < 330; n++) {
    const x = -118 + rnd() * 236, z = -194 - rnd() * 288, chance = rnd(), scale = 0.8 + rnd() * 0.9
    const d = wallDist(x, z)
    if (d > 34 || d < -34 || (d < -9 && (chance > 0.16 || z < -372))) continue
    if (onFreeride(x, z, 3) || (x < -20 && z > -372 && d > 0) || Math.hypot(x - HELI.x, z - HELI.z) < 14) continue
    if (z > -214 && d < 3) continue // le col reste dégagé
    if (z > -390 && (Math.abs(x - slalomX(z)) < 14 || Math.abs(x - liftX(z)) < 8 || (Math.abs(x - jumpX(z)) < 9 && z < -214))) continue
    if (Math.hypot((x - LAKE.x) / (LAKE.rx + 5), (z - LAKE.z) / (LAKE.rz + 5)) < 1 || Math.hypot(x - CABIN.x, z - CABIN.z) < 12 || Math.hypot(x - YETI.x, z - YETI.z) < 15) continue
    if (Math.hypot(x - LIFT.a.x, z - LIFT.a.z) < 13) continue
    if (x > LAKE_WAY.x0 - 3 && x < LAKE_WAY.x1 + 3 && z > LAKE_WAY.z0 - 2 && z < LAKE_WAY.z1 + 6) continue
    if (pines.some((p) => Math.hypot(p.x - x, p.z - z) < 3.6)) continue
    pines.push({ x, z, y: snowHeight(x, z), r: 0.3, kind: 'pine', scale })
  }
  // Le hors-piste : des bosquets entre lesquels slalomer, jamais sur la ligne du milieu
  for (let n = 0, left = 50; n < 900 && left; n++) {
    const s = 22 + rnd() * 118, side = rnd() < 0.55 ? -1 : 1, { x, z } = along(s, side * (18 + rnd() * 42))
    if (Math.sin(x * 0.17 + 1) * Math.sin(z * 0.14) < 0.12 || x < -124 || onFreeride(x, z, 4) || onCrest(x, z) || wallDist(x, z) < 2 || Math.hypot(x - YETI.x, z - YETI.z) < 14 || Math.hypot(x - HELI.x, z - HELI.z) < 14) continue
    if (pines.some((p) => Math.hypot(p.x - x, p.z - z) < 4.2)) continue
    pines.push({ x, z, y: snowHeight(x, z), r: 0.3, kind: 'pine', scale: 0.8 + rnd() * 0.8 }); left--
  }
}
