import type { Remote } from '../online'
import { roadUnder } from './circuit-ground'
import { clamp, wrapAngle } from './math'

/** Une autre voiture, là où elle est maintenant. `fresh` : elle vient d'apparaître ou d'être déplacée d'un coup. */
export interface Car { id: number; x: number; y: number; z: number; vx: number; vz: number; yaw: number; flags: number; fresh: boolean }

/** Ce qu'il faut, en gros, pour qu'une position arrive jusqu'ici. */
const LEAD = 0.1, SNAP = 12, /** Le serveur borne la vitesse ; au-delà, on la mesure. */ FASTEST = 59

/**
 * Les autres voitures, à leur place d'aujourd'hui et pas à celle d'il y a un instant : à 150 km/h, le retard du réseau fait plusieurs mètres,
 * et chacun verrait l'autre derrière lui. On prolonge donc leur dernière trajectoire, et on corrige en douceur.
 */
export class Cars {
  readonly list = new Map<number, Car>()
  /** `road` : posées sur le circuit. Sinon, à la hauteur qu'elles envoient. */
  constructor(private road = true) {}
  update(remotes: Iterable<Remote>, isDriving: (flags: number) => boolean, now: number, dt: number) {
    const seen = new Set<number>()
    for (const { id, track } of remotes) {
      const b = track[track.length - 1], a = track[track.length - 2]
      if (!b || !isDriving(b.s[8])) continue
      seen.add(id)
      const T = clamp((now - b.t) / 1000 + LEAD, 0, 0.45), gap = a ? clamp((b.t - a.t) / 1000, 0.08, 0.2) : 0.1
      const dx = a ? b.s[0] - a.s[0] : 0, dz = a ? b.s[2] - a.s[2] : 0, far = Math.hypot(dx, dz), turn = a && far < SNAP ? clamp(wrapAngle(b.s[3] - a.s[3]) / gap, -1.6, 1.6) : 0
      // Le cap de la course, qui n'est pas celui de la voiture quand elle glisse
      const sent = Math.abs(b.s[6]), v = now - b.t > 900 ? 0 : sent > FASTEST && far < SNAP ? Math.max(sent, far / gap) : sent, dir = far > 0.5 && far < SNAP ? Math.atan2(dx, dz) : b.s[3] + (b.s[6] < 0 ? Math.PI : 0), mid = dir + (turn * T) / 2
      const x = b.s[0] + Math.sin(mid) * v * T, z = b.s[2] + Math.cos(mid) * v * T, yaw = b.s[3] + turn * T
      const vx = Math.sin(dir + turn * T) * v, vz = Math.cos(dir + turn * T) * v
      const rise = a && far < SNAP ? clamp((b.s[1] - a.s[1]) / gap, -30, 30) * Math.min(T, 0.25) : 0
      let c = this.list.get(id)
      if (!c || Math.hypot(c.x - x, c.z - z) > SNAP) this.list.set(id, (c = { id, x, y: b.s[1], z, vx, vz, yaw, flags: 0, fresh: true }))
      else {
        const k = 1 - Math.exp(-10 * dt)
        c.vx = vx; c.vz = vz
        c.x += vx * dt; c.z += vz * dt
        c.x += (x - c.x) * k; c.z += (z - c.z) * k; c.yaw += wrapAngle(yaw - c.yaw) * k
      }
      c.flags = b.s[8]
      if (this.road) c.y = roadUnder(c.x, c.z)?.y ?? b.s[1]
      else c.y = c.fresh ? b.s[1] : c.y + (b.s[1] + rise - c.y) * (1 - Math.exp(-14 * dt))
    }
    for (const id of this.list.keys()) if (!seen.has(id)) this.list.delete(id)
  }
}

/** Une forme vue du dessus : des ronds de rayon `r` posés le long de l'axe, de l'avant vers l'arrière. */
export interface Shape { discs: number[]; r: number }
/** La monoplace, du museau à l'aileron. */
const F1: Shape = { discs: [1.65, 0.1, -1.4], r: 0.95 }
interface Spot { x: number; z: number; yaw: number }
/** Le choc le plus profond entre deux véhicules, ou null : `n` va de l'autre vers nous, `lever` est le point touché, vu de notre milieu. */
export function touch(me: Spot, car: Spot, a = F1, b = F1) {
  const reach = a.r + b.r
  if (Math.hypot(me.x - car.x, me.z - car.z) > a.discs[0] + b.discs[0] + reach) return null
  let deep = 0, hit: { nx: number; nz: number; deep: number; lx: number; lz: number } | null = null
  for (const i of a.discs) for (const j of b.discs) {
    const ox = Math.sin(me.yaw) * i, oz = Math.cos(me.yaw) * i, dx = me.x + ox - car.x - Math.sin(car.yaw) * j, dz = me.z + oz - car.z - Math.cos(car.yaw) * j, d = Math.hypot(dx, dz) || 1e-3
    if (reach - d > deep) { deep = reach - d; hit = { nx: dx / d, nz: dz / d, deep, lx: ox - (dx / d) * a.r, lz: oz - (dz / d) * a.r } }
  }
  return hit
}
