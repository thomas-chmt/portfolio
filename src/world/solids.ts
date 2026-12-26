import { clamp } from './math'

export type Dir = '+x' | '-x' | '+z' | '-z'

/**
 * Un module de la map : un rectangle au sol + un profil de hauteur.
 * `dir` est la direction dans laquelle le profil monte.
 */
export interface Solid {
  kind: 'box' | 'ramp' | 'stairs' | 'kick' | 'roller'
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
  }
}

export function solidHeight(s: Solid, x: number, z: number): number {
  if (x < s.x0 || x > s.x1 || z < s.z0 || z > s.z1) return -Infinity
  if (s.kind === 'box') return s.top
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
