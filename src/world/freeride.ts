import { clamp, lerp, smoothstep } from './math'

/**
 * Le hors-piste : tout le versant ouest de la vallée enneigée. L'hélicoptère dépose au sommet et rien ne ferme les côtés, on choisit sa ligne :
 * au milieu les barres à sauter puis le champ de bosses, à droite une face ouverte qui plonge sur la grande pente,
 * à gauche une arête à suivre et la grande combe qu'elle domine. Rien que des formes, sans Three.js.
 */
export const HELI = { x: -44, z: -367, r: 5 }
const HALF = 13, FOOT = 5
const CTRL: [number, number][] = [[-88, -229], [-95, -243], [-93, -261], [-79, -283], [-61, -308], [-43, -333], [-26, -357]]

interface Point { x: number; z: number; s: number }
const line: Point[] = []
for (let i = 0; i < CTRL.length - 1; i++) {
  const [a, b, c, d] = [CTRL[Math.max(0, i - 1)], CTRL[i], CTRL[i + 1], CTRL[Math.min(CTRL.length - 1, i + 2)]]
  const cr = (k: 0 | 1, t: number) => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)
  for (let k = i ? 1 : 0; k <= 16; k++) {
    const x = cr(0, k / 16), z = cr(1, k / 16), last = line[line.length - 1]
    line.push({ x, z, s: last ? last.s + Math.hypot(x - last.x, z - last.z) : 0 })
  }
}
const LONG = line[line.length - 1].s

/** Le profil des barres : [longueur, pente vers le bas]. Une lèvre à plat ou relevée, puis une réception aussi raide que la chute. */
const STEPS: [number, number][] = [[10, 0], [12, 0.36], [3, 0], [18, 0.95], [15, 0.18], [4, -0.05], [30, 0.98], [14, 0.24], [3, 0], [18, 0.9], [99, 0.4]]
/** Où sont les lèvres, le long du couloir. */
export const LIPS = [25, 62, 109]
const fall: number[] = [0]
{
  let y = 0, at = 0, i = 0
  for (let s = 1; s <= Math.ceil(LONG) + 1; s++) { while (s > at + STEPS[i][0] && i < STEPS.length - 1) at += STEPS[i++][0]; y -= STEPS[i][1]; fall.push(y) }
}
const profile = (s: number) => { s = clamp(s, 0, fall.length - 1.001); const i = Math.floor(s); return lerp(fall[i], fall[i + 1], s - i) }
const mean = (s: number, r: number) => { let sum = 0; for (let k = -4; k <= 4; k++) sum += profile(s + (k * r) / 4); return sum / 9 }
const TOP = FOOT - profile(LONG)

/** Abscisse le long du couloir et écart à son axe, positif à droite en descendant. */
function locate(x: number, z: number) {
  let best = Infinity, s = 0, off = 0
  for (let i = 0; i < line.length - 1; i++) {
    const a = line[i], b = line[i + 1], ux = b.x - a.x, uz = b.z - a.z, l2 = ux * ux + uz * uz, k = clamp(((x - a.x) * ux + (z - a.z) * uz) / l2, 0, 1), dx = x - a.x - ux * k, dz = z - a.z - uz * k, d = dx * dx + dz * dz
    if (d < best) { best = d; s = lerp(a.s, b.s, k); off = Math.sqrt(d) * (dx * uz - dz * ux > 0 ? -1 : 1) }
  }
  return { s, off }
}
const near = (x: number, z: number) => x < 0 && x > -128 && z < -178 && z > -378

/** Vrai sur la ligne du milieu : pas un sapin. */
export function onFreeride(x: number, z: number, margin = 0) {
  if (!near(x, z)) return false
  const { s, off } = locate(x, z)
  return s < LONG - 4 && Math.abs(off) < HALF + margin
}
/** Vrai sur l'arête : elle reste dégagée, on peut la suivre jusqu'en bas. */
export function onCrest(x: number, z: number) { const { s, off } = locate(x, z); return Math.abs(-off - 8 - wide(s)) < 6.5 }
/** La combe de gauche : sa largeur, et l'altitude de l'arête qui la borde. */
const wide = (s: number) => lerp(10, 37, smoothstep(10, 56, s))
const CREST: [number, number][] = [[0, 90], [14, 88], [25, 84.5], [45, 78], [65, 72], [90, 63], [115, 52], [140, 36], [165, 20], [200, 10]]
const crest = (s: number) => { let i = 0; while (i < CREST.length - 2 && CREST[i + 1][0] < s) i++; const a = CREST[i], b = CREST[i + 1]; return lerp(a[1], b[1], clamp((s - a[0]) / (b[0] - a[0]), 0, 1)) }

function face(x: number, z: number, y: number) {
  const { s, off } = locate(x, z)
  if (Math.abs(off) > 90) return y
  const tail = 1 - smoothstep(LONG - 38, LONG - 6, s), start = smoothstep(-178, -206, z), ripple = 0.25 * Math.sin(x * 0.3 + z * 0.17) * smoothstep(12, 20, s)
  const bumps = 1.5 * Math.sin(s * 0.42) * Math.sin(off * 0.42 + 0.6) * smoothstep(20, 34, s)
  const middle = TOP + lerp(mean(s, 1.6), mean(s, 13) + bumps, smoothstep(0.5, 5, off)) + ripple
  if (off > 0) {
    // À droite, la face ouverte : des éperons et des goulets, tout droit jusqu'à la grande pente
    const out = Math.max(0, off - 9), soft = (out * out) / (out + 9)
    const spurs = 2.6 * Math.sin(s * 0.17 + 0.8 + Math.sin(out * 0.09)) * smoothstep(4, 18, out) * smoothstep(8, 30, s) + 1.1 * Math.sin(out * 0.36) * Math.sin(s * 0.29) * smoothstep(8, 16, out)
    const h = middle - 0.84 * soft + spurs
    if (y > h) return lerp(y, h, (1 - smoothstep(2, 24, off - HALF)) * tail) // en bas, on se fond dans la vallée
    return lerp(y, h, tail * start)
  }
  // À gauche, la combe monte jusqu'à l'arête, avec des coussins de neige ; derrière, la montagne reprend, plus haut
  const w = Math.max(0, -off - 8), W = wide(s), t = clamp(w / W, 0, 1), base = lerp(middle, TOP + mean(s + 6, 8) + ripple, smoothstep(0, 9, w))
  const pillows = (1.9 * Math.sin(s * 0.31 + 1) * Math.sin(w * 0.27) + 1.2 * Math.sin(s * 0.13 + w * 0.11)) * smoothstep(3, 12, w) * (1 - smoothstep(W - 8, W, w)) * smoothstep(20, 36, s)
  const h = base + Math.max(0, crest(s) - base) * (0.35 * t + 0.65 * t * t * (3 - 2 * t)) + pillows, past = w - W - 5
  if (y > h) return lerp(y, h, (1 - smoothstep(0, 22, past)) * tail)
  return lerp(y, Math.max(y, h - 1.1 * Math.max(0, past)), tail * start)
}
/** Le relief de la montagne, retaillé pour le hors-piste. */
export function carveFreeride(x: number, z: number, y: number) {
  if (!near(x, z)) return y
  y = lerp(y, face(x, z, y), smoothstep(-128, -118, x))
  // Le replat du yéti : taillé dans la pente derrière lui, à pic devant
  return lerp(LEDGE.y, y, smoothstep(LEDGE.r, LEDGE.r + 5, Math.hypot(x - LEDGE.x, z - LEDGE.z)))
}

/** Un point du couloir : `off` mètres à droite de l'axe. */
export function along(s: number, off = 0) {
  let i = 0; while (i < line.length - 2 && line[i + 1].s < s) i++
  const a = line[i], b = line[i + 1], l = b.s - a.s, dx = (b.x - a.x) / l, dz = (b.z - a.z) / l, t = s - a.s
  return { x: a.x + dx * t - dz * off, z: a.z + dz * t + dx * off, yaw: Math.atan2(dx, dz) }
}
/** Le sommet, où l'hélicoptère dépose. */
export const SUMMIT = { ...along(5), y: TOP }
/** Le replat du yéti, au pied de l'arête, d'où il voit tout le versant. `yaw` : vers le vide. */
export const LEDGE = (() => { const p = along(112, -33); return { x: p.x, z: p.z, yaw: p.yaw + 0.9, r: 6.2, y: 0 } })()
LEDGE.y = face(LEDGE.x, LEDGE.z, 0) + 1.2
{
  // Le vrai sens de la pente autour du replat : la grotte s'adosse à la montagne, les rochers portent le vide
  let gx = 0, gz = 0
  for (let a = 0; a < 16; a++) { const s = Math.sin((a / 8) * Math.PI), k = Math.cos((a / 8) * Math.PI), h = face(LEDGE.x + s * 10, LEDGE.z + k * 10, 0); gx -= s * h; gz -= k * h }
  LEDGE.yaw = Math.atan2(gx, gz)
}
