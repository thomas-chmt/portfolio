import type { BikePhysics } from '../bike/physics'
import type { Input } from '../input'
import { clamp, lerp, smoothstep, wrapAngle } from './math'
import { inSubway, SUB } from './subway-ground'

/**
 * La rame : son horaire, ses chocs et la plateforme ouverte de queue, qui prend le vélo à bord.
 * Elle traverse vers le sud, disparaît dans le tunnel, puis revient vers le nord. Aucun dessin ici.
 */
/** Volumes le long de la rame, depuis son centre, dans le sens de la marche. La plateforme est toujours en queue. */
export const CARS: [number, number][] = [[5.3, 16.3], [-6.5, 4.5]]
export const WAGON: [number, number] = [-16.3, -7.3]
export const DECK = SUB.bed + 0.55, HALF = 1.8
const V = 24, A = 7, DWELL = 5, GAP = 2
/** Où s'arrête le centre de la rame : ville, arcade, port. */
export const STOPS = [-63, 56, 118]
const OUT = SUB.tube + 20

interface Leg { t0: number; t1: number; from: number; to: number; start: number; end: number; peak: number; stop: number }
function run(dir: number) {
  const legs: Leg[] = [], stops = dir > 0 ? [0, 1, 2] : [2, 1, 0]
  let t = 0, z = dir > 0 ? SUB.z0 - OUT : SUB.z1 + OUT
  const go = (to: number, start: number, end: number) => {
    const L = Math.abs(to - z), peak = start || end ? V : Math.min(V, Math.sqrt(L * A)), ramp = (peak * peak) / (2 * A)
    const time = (start ? 0 : peak / A) + (end ? 0 : peak / A) + (L - (start ? 0 : ramp) - (end ? 0 : ramp)) / peak
    legs.push({ t0: t, t1: t + time, from: z, to, start, end, peak, stop: -1 }); t += time; z = to
  }
  stops.forEach((s, i) => { go(STOPS[s], i ? 0 : V, 0); legs.push({ t0: t, t1: t + DWELL, from: z, to: z, start: 0, end: 0, peak: 0, stop: s }); t += DWELL })
  go(dir > 0 ? SUB.z1 + OUT : SUB.z0 - OUT, 0, V)
  return { legs, time: t }
}
const RUNS = [run(1), run(-1)], ONE = RUNS[0].time + GAP, TWO = RUNS[1].time + GAP
export const CYCLE = ONE + TWO

export interface Train { z: number; v: number; dir: 1 | -1; /** Station où elle est arrêtée, ou -1. */ stop: number; /** Temps avant le départ. */ left: number; /** Rangée dans le tunnel, invisible. */ away: boolean; /** Dernier arrêt de ce passage. */ last: boolean; /** Va bouger, ou bouge : la voie est dangereuse. */ alert: boolean }
export function trainAt(clock: number): Train {
  let t = ((clock % CYCLE) + CYCLE) % CYCLE
  const dir = t < ONE ? 1 : -1
  if (dir < 0) t -= ONE
  const { legs, time } = RUNS[dir > 0 ? 0 : 1], leg = legs.find((l) => t < l.t1)
  if (!leg) return { z: legs[legs.length - 1].to, v: 0, dir, stop: -1, left: 0, away: true, last: true, alert: time + GAP - t < 0.6 }
  const last = leg.stop === (dir > 0 ? 2 : 0)
  if (leg.stop >= 0) return { z: leg.to, v: 0, dir, stop: leg.stop, left: leg.t1 - t, away: false, last, alert: leg.t1 - t < 1.6 }
  const u = t - leg.t0, L = Math.abs(leg.to - leg.from), p = leg.peak, up = leg.start ? 0 : p / A, down = leg.end ? 0 : p / A, rest = leg.t1 - t
  let s: number, v: number
  if (u < up) { s = (A * u * u) / 2; v = A * u } else if (rest < down) { s = L - (A * rest * rest) / 2; v = A * rest } else { s = (p * up) / 2 + p * (u - up); v = p }
  return { z: leg.from + dir * s, v: dir * v, dir, stop: -1, left: 0, away: false, last, alert: true }
}

/** À côté de la plateforme : là où l'on descend. Rien n'y est jamais posé. */
const SIDE = -78.6
export class Subway {
  clock = 0
  train = trainAt(0)
  riding = false
  onEvent: (e: 'horn' | 'doors' | 'run' | 'board' | 'hit', near: number) => void = () => {}
  private ride = { t: 0, k: 0, out: false, free: false, x: 0, dz: 0, y: 0, lx: 0, lz: 0 }
  private beat = 0
  private down = false

  update(b: BikePhysics, dt: number) {
    const was = this.train
    this.clock += dt
    const t = (this.train = trainAt(this.clock))
    const here = b.y < -5 && inSubway(b.x, b.z), near = here ? clamp(1.1 - Math.abs(b.z - t.z) / 110, 0.1, 1) : 0
    if (near) {
      if (t.alert && !was.alert) this.onEvent('horn', near)
      if (t.stop >= 0 && was.stop < 0) this.onEvent('doors', near)
      if (Math.abs(t.v) > 2 && !t.away && (this.beat -= dt) <= 0) { this.beat = 0.21; this.onEvent('run', near * clamp(Math.abs(t.v) / V, 0.2, 1)) }
    }
    if (this.riding) { if (b.rail !== this.roll || this.lost(b)) this.release(b); return }

    // Relevé sur la voie : on repart du quai, jamais sous la rame suivante
    const up = this.down && b.crashed <= 0
    this.down = b.crashed > 0
    const low = b.y < SUB.floor + 3.4 && b.y > SUB.bed - 1 && here
    if (up && low && b.x < SUB.track + 0.5) b.spawn(SIDE, b.z, b.yaw, SUB.floor)
    if (!low || b.crashed > 0 || b.rail || t.away || b.x > SUB.axis + HALF + 0.45) return

    const s = (b.z - t.z) * t.dir
    if (t.stop >= 0 && !t.last && b.grounded && s > WAGON[0] && s < WAGON[1]) return this.board(b)
    const car = [...CARS, WAGON].find(([a, c]) => s > a - 0.5 && s < c + 0.5)
    if (!car) return
    if (Math.abs(t.v) > 1.5) { if (b.x < SUB.axis + HALF + 0.35 && b.knock()) this.onEvent('hit', 1); return }
    // À l'arrêt, c'est un mur : on ressort par le côté le plus proche
    const side = SUB.axis + HALF + 0.46 - b.x, front = car[1] + 0.51 - s, back = s - car[0] + 0.51
    if (side <= Math.min(front, back)) b.x += side
    else b.z += (front < back ? front : -back) * t.dir
    b.speed *= -0.2; b.vx *= -0.2; b.vz *= -0.2
  }

  private board(b: BikePhysics) {
    Object.assign(this.ride, { t: this.clock, k: 0, out: false, free: false, x: b.x, dz: b.z - this.middle(this.clock), y: b.y, lx: b.x, lz: b.z })
    this.riding = true
    b.rail = this.roll
    b.speed = b.vx = b.vy = b.vz = 0
    this.onEvent('board', 1)
  }
  private middle(clock: number) { const t = trainAt(clock); return t.z + (t.dir * (WAGON[0] + WAGON[1])) / 2 }
  /** Téléporté ailleurs pendant le trajet : on lâche prise. */
  private lost(b: BikePhysics) { return b.crashed > 0 || Math.hypot(b.x - this.ride.lx, b.z - this.ride.lz) > 1.5 }
  private release(b: BikePhysics) { this.riding = false; if (b.rail === this.roll) b.rail = null }

  /** À bord, c'est la rame qui conduit. Saut pour descendre, quand on veut ; au terminus, on descend tout seul. */
  private roll = (dt: number, input: Input) => {
    const b = this.passenger, r = this.ride
    if (this.lost(b)) { this.release(b); return }
    r.t += dt; r.k = Math.min(1, r.k + dt / 0.45)
    const t = trainAt(r.t), z = this.middle(r.t), e = smoothstep(0, 1, r.k)
    if (!input.hop) r.free = true
    if (!r.out && r.k >= 1 && ((input.hop && r.free) || (t.stop >= 0 && t.last))) { r.out = true; r.k = 0 }
    b.x = r.out ? lerp(SUB.axis, SIDE, e) : lerp(r.x, SUB.axis, e)
    b.y = r.out ? lerp(DECK, SUB.floor, e) : lerp(r.y, DECK, e)
    b.z = r.out ? z : z + r.dz * (1 - e)
    b.yaw += wrapAngle((t.dir > 0 ? 0 : Math.PI) - b.yaw) * (1 - Math.exp(-7 * dt))
    b.grounded = true
    b.speed = b.vx = b.vy = b.vz = b.pitch = b.lean = b.steer = b.airTime = b.clearance = b.preload = 0
    r.lx = b.x; r.lz = b.z
    if (r.out && r.k >= 1) { b.speed = clamp(Math.abs(t.v), 4, 15); this.release(b) }
  }
  /** Le vélo que la rame transporte. */
  constructor(private passenger: BikePhysics) {}
}
