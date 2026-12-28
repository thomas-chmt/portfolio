import type { BikePhysics } from '../bike/physics'
import type { Input } from '../input'
import { clamp, lerp, smoothstep, wrapAngle } from './math'
import { inSubway, LINE, lineAt, onLine, stationAt, STATIONS, SUB, wayAt } from './subway-ground'

/**
 * La rame : son horaire, ses chocs et la plateforme ouverte de queue, qui prend le vélo à bord.
 * Elle va du lac aux docks, disparaît au bout du tunnel, puis revient. Tout se compte le long de la ligne : `s` en mètres, `d` l'écart côté quai. Dès qu'on attend sur un quai, elle arrive.
 * Aucun dessin ici.
 */
/** Volumes le long de la rame, depuis son centre, dans le sens de la marche. La plateforme est toujours en queue. */
export const CARS: [number, number][] = [[5.3, 16.3], [-6.5, 4.5]]
export const WAGON: [number, number] = [-16.3, -7.3]
export const DECK = SUB.bed + 0.55, HALF = 1.8
const V = 38, A = 8, DWELL = 6, GAP = 2
/** Où s'arrête le centre de la rame, dans chaque station. */
export const STOPS = STATIONS.map((t) => (t.s0 + t.s1) / 2)
const LAST = STOPS.length - 1
/** Attente au plus sur un quai, temps de portes retenues pour un retardataire, allure à vélo sur le ballast. */
const WAIT = 5, HOLD = 6, CRAWL = 6, SLOW = 10
const OUT = 30

interface Leg { t0: number; t1: number; from: number; to: number; start: number; end: number; peak: number; stop: number }
function run(dir: number) {
  const legs: Leg[] = [], stops = STOPS.map((_, i) => (dir > 0 ? i : LAST - i))
  let t = 0, z = dir > 0 ? -OUT : LINE + OUT
  const go = (to: number, start: number, end: number) => {
    const L = Math.abs(to - z), peak = start || end ? V : Math.min(V, Math.sqrt(L * A)), ramp = (peak * peak) / (2 * A)
    const time = (start ? 0 : peak / A) + (end ? 0 : peak / A) + (L - (start ? 0 : ramp) - (end ? 0 : ramp)) / peak
    legs.push({ t0: t, t1: t + time, from: z, to, start, end, peak, stop: -1 }); t += time; z = to
  }
  stops.forEach((s, i) => { go(STOPS[s], i ? 0 : V, 0); legs.push({ t0: t, t1: t + DWELL, from: z, to: z, start: 0, end: 0, peak: 0, stop: s }); t += DWELL })
  go(dir > 0 ? LINE + OUT : -OUT, 0, V)
  return { legs, time: t }
}
const RUNS = [run(1), run(-1)], ONE = RUNS[0].time + GAP, TWO = RUNS[1].time + GAP
export const CYCLE = ONE + TWO

export interface Train { /** Le centre de la rame, le long de la ligne. */ s: number; v: number; dir: 1 | -1; /** Station où elle est arrêtée, ou -1. */ stop: number; /** Temps avant le départ. */ left: number; /** Rangée dans le tunnel, invisible. */ away: boolean; /** Dernier arrêt de ce passage. */ last: boolean; /** On peut y monter : à l'arrêt, ou au pas le long d'un quai. */ open: boolean; /** Va bouger, ou bouge : la voie est dangereuse. */ alert: boolean }
export function trainAt(clock: number): Train {
  let t = ((clock % CYCLE) + CYCLE) % CYCLE
  const dir = t < ONE ? 1 : -1
  if (dir < 0) t -= ONE
  const { legs, time } = RUNS[dir > 0 ? 0 : 1], i = legs.findIndex((l) => t < l.t1), leg = legs[i]
  if (!leg) return { s: legs[legs.length - 1].to, v: 0, dir, stop: -1, left: 0, away: true, last: true, open: false, alert: time + GAP - t < 0.6 }
  const end = dir > 0 ? LAST : 0, last = leg.stop === end, serves = (l?: Leg) => !!l && l.stop >= 0 && l.stop !== end
  if (leg.stop >= 0) return { s: leg.to, v: 0, dir, stop: leg.stop, left: leg.t1 - t, away: false, last, open: !last, alert: leg.t1 - t < 1.6 }
  const u = t - leg.t0, L = Math.abs(leg.to - leg.from), p = leg.peak, up = leg.start ? 0 : p / A, down = leg.end ? 0 : p / A, rest = leg.t1 - t
  let s: number, v: number
  if (u < up) { s = (A * u * u) / 2; v = A * u } else if (rest < down) { s = L - (A * rest * rest) / 2; v = A * rest } else { s = (p * up) / 2 + p * (u - up); v = p }
  return { s: leg.from + dir * s, v: dir * v, dir, stop: -1, left: 0, away: false, last, open: v < SLOW && serves(legs[u < up ? i - 1 : i + 1]), alert: true }
}

/** Pour chaque station, les moments du cycle où l'on peut monter : jamais au terminus, la rame y repart à vide. */
const BOARDING = STOPS.map((_, k) => RUNS.flatMap((r, i) => r.legs.filter((l) => l.stop === k && k !== (i ? 0 : LAST)).map((l) => l.t0 + i * ONE)))
/** À côté de la plateforme : là où l'on descend (rien n'y est jamais posé), et jusqu'où la rame nous attrape. */
const SIDE = 4.9, REACH = 3.9
export class Subway {
  clock = 0
  train = trainAt(0)
  riding = false
  onEvent: (e: 'horn' | 'doors' | 'run' | 'board' | 'hit' | 'back', near: number) => void = () => {}
  private ride = { t: 0, k: 0, out: false, free: false, d: 0, ds: 0, y: 0, lx: 0, lz: 0, time: 0.45 }
  private held = 0
  private pace = 0
  private beat = 0
  private down = false

  update(b: BikePhysics, dt: number) {
    const was = this.train, here = b.y < -5 && inSubway(b.x, b.z), q = here ? onLine(b.x, b.z) : null, k = here && !this.riding && b.crashed <= 0 ? stationAt(b.x, b.z) : -1
    // Un retardataire sur le quai : la rame l'attend un peu
    const hold = k >= 0 && was.stop === k && !was.last && was.left < 1.8 && this.held < HOLD
    this.held = hold ? this.held + dt : was.stop < 0 ? 0 : this.held
    if (!hold) this.clock += dt
    // Personne à quai : la prochaine rame utile est avancée, tant qu'on ne la voit pas sauter
    if (k >= 0 && was.stop !== k && q && (was.away || Math.abs(was.s - q.s) > 120)) {
      const now = this.clock % CYCLE, left = Math.min(...BOARDING[k].map((at) => (((at - now) % CYCLE) + CYCLE) % CYCLE))
      if (left > WAIT) this.clock += left - WAIT
    }
    const t = (this.train = trainAt(this.clock)), near = here ? clamp(1.1 - (q ? Math.abs(q.s - t.s) : 90) / 110, 0.1, 1) : 0
    if (near) {
      if (t.alert && !was.alert) this.onEvent('horn', near)
      if (t.stop >= 0 && was.stop < 0) this.onEvent('doors', near)
      if (Math.abs(t.v) > 2 && !t.away && (this.beat -= dt) <= 0) { this.beat = 0.21; this.onEvent('run', near * clamp(Math.abs(t.v) / V, 0.2, 1)) }
    }
    if (this.riding) { if (b.rail !== this.roll || this.lost(b)) this.release(b); return }

    // Relevé sur la voie : on repart du quai de la station la plus proche
    const up = this.down && b.crashed <= 0
    this.down = b.crashed > 0
    const low = b.y < SUB.floor + 3.4 && b.y > SUB.bed - 1 && here
    if (up && q && q.d < SUB.half + 3.5 && !wayAt(b.x, b.z)) {
      const at = lineAt(STOPS.reduce((a, o) => (Math.abs(o - q.s) < Math.abs(a - q.s) ? o : a)), SIDE + 3)
      b.spawn(at.x, at.z, at.yaw + Math.PI / 2, SUB.floor); this.onEvent('back', 1)
      return
    }
    // Dans le tunnel, le ballast freine : on avance au pas
    if (low && b.crashed <= 0 && q && k < 0 && !wayAt(b.x, b.z)) {
      this.pace = Math.max(CRAWL, Math.min(this.pace, Math.abs(b.speed) + 1) - 30 * dt)
      const over = Math.max(1, Math.abs(b.speed) / this.pace)
      b.speed /= over; b.vx /= over; b.vz /= over
    } else this.pace = 60
    if (!low || !q || b.crashed > 0 || b.rail || t.away || wayAt(b.x, b.z)) return

    const s = (q.s - t.s) * t.dir
    // À l'arrêt ou au pas, il suffit de s'approcher de la rame, n'importe où : elle nous prend à bord
    if (t.open && k >= 0 && b.grounded && q.d < REACH && s > WAGON[0] - 0.6 && s < CARS[0][1] + 0.6) return this.board(b, q)
    if (q.d > HALF + 0.45) return
    const car = [...CARS, WAGON].find(([a, c]) => s > a - 0.5 && s < c + 0.5)
    if (!car) return
    if (Math.abs(t.v) > 1.5) { if (q.d < HALF + 0.35 && b.knock()) this.onEvent('hit', 1); return }
    // À l'arrêt, c'est un mur : on ressort par le côté le plus proche
    const side = HALF + 0.46 - q.d, front = car[1] + 0.51 - s, back = s - car[0] + 0.51
    const out = side <= Math.min(front, back) ? lineAt(q.s, q.d + side) : lineAt(q.s + (front < back ? front : -back) * t.dir, q.d)
    b.x = out.x; b.z = out.z
    b.speed *= -0.2; b.vx *= -0.2; b.vz *= -0.2
  }

  private board(b: BikePhysics, q: { s: number; d: number }) {
    Object.assign(this.ride, { t: this.clock, k: 0, out: false, free: false, d: q.d, ds: q.s - this.middle(this.clock), y: b.y, lx: b.x, lz: b.z })
    this.ride.time = Math.max(0.45, Math.abs(this.ride.ds) / 26)
    this.riding = true
    b.rail = this.roll
    b.speed = b.vx = b.vy = b.vz = 0
    this.onEvent('board', 1)
  }
  private middle(clock: number) { const t = trainAt(clock); return t.s + (t.dir * (WAGON[0] + WAGON[1])) / 2 }
  /** Téléporté ailleurs pendant le trajet : on lâche prise. */
  private lost(b: BikePhysics) { return b.crashed > 0 || Math.hypot(b.x - this.ride.lx, b.z - this.ride.lz) > 1.5 }
  private release(b: BikePhysics) { this.riding = false; if (b.rail === this.roll) b.rail = null }

  /** À bord, c'est la rame qui conduit. Saut pour descendre, quand on veut ; au terminus, on descend tout seul. */
  private roll = (dt: number, input: Input) => {
    const b = this.passenger, r = this.ride
    if (this.lost(b)) { this.release(b); return }
    r.t += dt; r.k = Math.min(1, r.k + dt / (r.out ? 0.45 : r.time))
    const t = trainAt(r.t), s = this.middle(r.t)
    if (!input.hop) r.free = true
    if (!r.out && r.k >= 1 && ((input.hop && r.free) || (t.stop >= 0 && t.last))) { r.out = true; r.k = 0 }
    const e = smoothstep(0, 1, r.k)
    // Monté loin de la plateforme : on longe d'abord la rame, puis on grimpe
    const on = Math.abs(r.ds) > 4.5 ? smoothstep(0.72, 1, r.k) : e
    const d = r.out ? lerp(0, SIDE, e) : lerp(Math.max(r.d, on < 1 && Math.abs(r.ds) > 4.5 ? HALF + 0.6 : r.d), 0, on), at = lineAt(r.out ? s : s + r.ds * (1 - e), d)
    b.x = at.x; b.z = at.z
    b.y = r.out ? lerp(DECK, SUB.floor, e) : lerp(r.y, DECK, on)
    b.yaw += wrapAngle(at.yaw + (t.dir > 0 ? 0 : Math.PI) - b.yaw) * (1 - Math.exp(-7 * dt))
    b.grounded = true
    b.speed = b.vx = b.vy = b.vz = b.pitch = b.lean = b.steer = b.airTime = b.clearance = b.preload = 0
    r.lx = b.x; r.lz = b.z
    if (r.out && r.k >= 1) { b.speed = clamp(Math.abs(t.v), 4, 15); this.release(b) }
  }
  /** Le vélo que la rame transporte. */
  constructor(private passenger: BikePhysics) {}
}
