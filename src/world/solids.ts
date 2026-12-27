import { clamp } from './math'

export type Dir = '+x' | '-x' | '+z' | '-z'

/**
 * Un module de la map : un rectangle au sol + un profil de hauteur.
 * `dir` est la direction dans laquelle le profil monte.
 */
export interface Solid {
  kind: 'box' | 'ramp' | 'stairs' | 'kick' | 'roller' | 'bowl' | 'mound' | 'berm'
  x0: number
  x1: number
  z0: number
  z1: number
  /** Altitude du bas du module. */
  base: number
  /** Altitude du haut du module. */
  top: number
  dir: Dir
  color: number
  /** Nombre de marches (stairs). */
  steps?: number
  /** Courbure (kick) : plus c'est grand, plus la lèvre est raide. */
  pow?: number
  /** Collision seule, dessinée ailleurs (voitures, bâtiments...). */
  hidden?: boolean
  /** Épaisseur d'une dalle suspendue : on peut passer dessous. Sans elle, le module est plein depuis `base`. */
  thick?: number
  /** Pas de liseré néon. */
  plain?: boolean
  /** Bowl et butte : longueur de la courbe, arrondi du fond (ou du sommet), largeur de la plateforme (bowl), profondeur du cratère (butte). */
  run?: number
  round?: number
  deck?: number
  crater?: number
  /** Virage relevé : centre, rayons intérieur et extérieur, angle balayé. On y entre vers +z, il tourne vers +x. */
  arc?: { x: number; z: number; r0: number; r1: number; sweep: number }
}

/** Où en est un point dans un virage relevé : rayon, et angle depuis l'entrée. */
export function arcAt(a: NonNullable<Solid['arc']>, x: number, z: number) {
  return { r: Math.hypot(x - a.x, z - a.z), a: Math.atan2(z - a.z, a.x - x) }
}
/** Point du virage : l'inverse de `arcAt`. */
export const arcPoint = (c: NonNullable<Solid['arc']>, r: number, a: number): [number, number] => [c.x - Math.cos(a) * r, c.z + Math.sin(a) * r]
function bermHeight(s: Solid, x: number, z: number): number {
  const c = s.arc!, p = arcAt(c, x, z), t = (p.r - c.r0) / (c.r1 - c.r0)
  if (t < -0.001 || t > 1.12 || p.a < 0 || p.a > c.sweep) return -Infinity
  // Le mur se lève à l'entrée et se recouche à la sortie : aucune marche dans le sens de la marche
  const rise = clamp(p.a / 0.5, 0, 1), fall = clamp((c.sweep - p.a) / 0.8, 0, 1), k = Math.min(rise * rise * (3 - 2 * rise), fall * fall * (3 - 2 * fall))
  return s.base + (s.top - s.base) * k * clamp(t, 0, 1) ** (s.pow ?? 2)
}

/** Bowl et butte se lisent en distance à un rectangle arrondi : le fond du bowl, le sommet de la butte. */
export const isRound = (s: Solid) => s.kind === 'bowl' || s.kind === 'mound'
function core(s: Solid) {
  const r = s.round ?? 0, m = (s.run ?? 0) + (s.deck ?? 0) + r
  let { x0, x1 } = s
  // Un bowl est fermé du côté `dir` (+x ou -x) et ouvert en face : son fond continue au-delà de la bouche
  if (s.kind === 'bowl') { if (s.dir === '-x') x1 += m + 1; else x0 -= m + 1 }
  return { cx: (x0 + x1) / 2, cz: (s.z0 + s.z1) / 2, ex: Math.max(0, (x1 - x0) / 2 - m), ez: Math.max(0, (s.z1 - s.z0) / 2 - m), r }
}
function roundHeight(s: Solid, x: number, z: number): number {
  const c = core(s), h = s.top - s.base, run = s.run ?? 1
  const d = Math.hypot(Math.max(0, Math.abs(x - c.cx) - c.ex), Math.max(0, Math.abs(z - c.cz) - c.ez)) - c.r
  if (s.kind === 'bowl') {
    // Les deux bras descendent jusqu'au sol vers la bouche : on y monte en roulant, et rien n'arrête une trajectoire
    const arm = clamp((s.dir === '-x' ? s.x1 - x : x - s.x0) / 8, 0, 1)
    return s.base + h * arm * clamp(d / run, 0, 1) ** (s.pow ?? 2)
  }
  return d > 0 ? s.base + h * clamp(1 - d / run, 0, 1) ** (s.pow ?? 1.5) : s.top - (s.crater ?? 0) * clamp(-d / 0.9, 0, 1)
}
/** Ligne de niveau à la distance `d` du rectangle arrondi, pour les néons. */
export function contour(s: Solid, d: number): [number, number][] {
  const { cx, cz, ex, ez, r } = core(s), out: [number, number][] = []
  for (const [sx, sz, a0] of [[1, 1, 0], [-1, 1, 1], [-1, -1, 2], [1, -1, 3]]) for (let i = 0; i <= 10; i++) {
    const a = (a0 + i / 10) * (Math.PI / 2)
    out.push([cx + sx * ex + Math.cos(a) * (r + d), cz + sz * ez + Math.sin(a) * (r + d)])
  }
  out.push(out[0])
  return out
}

/** Altitude du dessous du module là où sa surface est à `h`. */
export const underside = (s: Solid, h: number) => (s.thick ? h - s.thick : s.base)

/** Hauteur du profil pour t allant de 0 (bas) à 1 (haut). */
export function profile(s: Solid, t: number): number {
  const h = s.top - s.base
  switch (s.kind) {
    case 'box':
      return s.top
    case 'ramp':
      return s.base + h * t
    case 'stairs': {
      const n = s.steps ?? 8
      return s.base + (h * clamp(Math.floor(t * n) + 1, 1, n)) / n
    }
    case 'kick':
      return s.base + h * Math.pow(t, s.pow ?? 1.7)
    case 'roller':
      return s.base + h * Math.sin(Math.PI * t) ** 2
    default:
      return s.top
  }
}

export function solidHeight(s: Solid, x: number, z: number): number {
  if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) return -Infinity
  if (s.kind === 'box') return s.top
  if (s.kind === 'berm') return bermHeight(s, x, z)
  if (isRound(s)) return roundHeight(s, x, z)
  let t: number
  if (s.dir === '+x') t = (x - s.x0) / (s.x1 - s.x0)
  else if (s.dir === '-x') t = (s.x1 - x) / (s.x1 - s.x0)
  else if (s.dir === '+z') t = (z - s.z0) / (s.z1 - s.z0)
  else t = (s.z1 - z) / (s.z1 - s.z0)
  return profile(s, t)
}

/** Points (t, hauteur) qui décrivent le profil, pour construire le mesh. */
export function profilePoints(s: Solid): [number, number][] {
  if (s.kind === 'box' || s.kind === 'ramp') return [[0, profile(s, 0)], [1, profile(s, 1)]]
  const pts: [number, number][] = []
  if (s.kind === 'stairs') {
    const n = s.steps ?? 8
    for (let i = 0; i < n; i++) {
      const y = s.base + ((s.top - s.base) * (i + 1)) / n
      pts.push([i / n, y], [(i + 1) / n, y])
    }
    return pts
  }
  for (let i = 0; i <= 14; i++) pts.push([i / 14, profile(s, i / 14)])
  return pts
}
