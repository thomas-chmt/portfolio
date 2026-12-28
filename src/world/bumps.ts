import type { BikePhysics } from '../bike/physics'
import { DEUCHE, FLAG, MOTO } from '../online'
import { touch, type Car, type Shape } from './contact'
import { clamp } from './math'
import { Sparks } from './sparks'

/** Ce qu'on conduit hors du circuit : sa forme en ronds, et ce qu'il pèse face à un autre. */
const KINDS = {
  bike: { discs: [0.55, -0.55], r: 0.36, mass: 1 },
  moto: { discs: [0.95, 0, -0.95], r: 0.42, mass: 1.8 },
  car: { discs: [0.95, 0, -0.95], r: 0.68, mass: 4 },
  boat: { discs: [1.7, 0, -1.7], r: 1.15, mass: 3 },
} satisfies Record<string, Shape & { mass: number }>
/** Le véhicule d'après les drapeaux envoyés aux autres (online.ts) ; au-delà de 88 km/h, un vélo est une voiture. */
const kindOf = (flags: number, v: number) => KINDS[flags & FLAG.boat ? 'boat' : flags & DEUCHE ? 'car' : flags & MOTO ? 'moto' : v * 3.6 >= 88 ? 'car' : 'bike']
/** Ceux qu'on ne touche pas : à terre, dans le looping ou le labyrinthe, et surtout en monoplace, qui ont leurs propres chocs (circuit.ts). */
export const solid = (flags: number) => !(flags & (FLAG.driving | FLAG.crashed | FLAG.loop | FLAG.munching))

/** Secondes avant qu'un contact compte comme un nouveau choc ; amorti de la poussée ; choc le plus fort. */
const AGAIN = 0.35, FADE = 3.2, MOST = 20, /** Assez fort pour décoller. */ POP = 6

/**
 * Les contacts entre riders, partout sauf dans la course. Comme sur le circuit, chacun ne déplace que soi et l'autre sent le même choc
 * de son côté. Le plus lourd bouge le moins ; un gros choc fait décoller, mais ne met personne par terre : on visite, on ne se bat pas.
 */
export class Bumps {
  readonly sparks = new Sparks()
  onHit: (force: number) => void = () => {}
  private shove = { x: 0, z: 0 }
  private spin = 0
  private clock = 0
  private hits = new Map<number, number>()
  /** Ceux avec qui on est superposé, au départ surtout : on ne se cogne qu'après s'être séparés. */
  private through = new Set<number>()
  private last = { x: 0, z: 0 }

  mixed = (id: number) => this.through.has(id)

  update(b: BikePhysics, others: Iterable<Car>, active: boolean, secret: number, dt: number) {
    this.sparks.update(dt)
    this.clock += dt
    const { shove, last, through } = this, fade = Math.exp(-FADE * dt)
    // Déplacé d'un coup, ou pas en état d'être touché : on repart sans élan, et sans cogner ceux qui sont là
    const placed = !active || Math.hypot(b.x - last.x, b.z - last.z) > 4 + 100 * dt
    if (placed) shove.x = shove.z = this.spin = 0
    const sx = Math.sin(b.yaw), sz = Math.cos(b.yaw), free = b.boat || !b.grounded
    const vx = free ? b.vx : sx * b.speed, vz = free ? b.vz : sz * b.speed, mine = kindOf((b.boat ? FLAG.boat : 0) | secret, Math.hypot(vx, vz)), seen = new Set<number>()
    for (const c of others) {
      seen.add(c.id)
      const its = kindOf(c.flags, Math.hypot(c.vx, c.vz)), far = Math.hypot(b.x - c.x, b.z - c.z)
      if (far > mine.discs[0] + its.discs[0] + mine.r + its.r + 0.3) through.delete(c.id)
      else if (placed || c.fresh) through.add(c.id)
      c.fresh = false
      const t = through.has(c.id) || Math.abs(c.y - b.y) > 1.5 ? null : touch(b, c, mine, its)
      if (!t) continue
      const share = its.mass / (mine.mass + its.mass), out = t.deep * share * 2 * (1 - Math.exp(-14 * dt))
      b.nudge(t.nx * out, t.nz * out)
      const closing = -((vx + shove.x - c.vx) * t.nx + (vz + shove.z - c.vz) * t.nz)
      if (closing <= 0) continue
      const first = this.clock - (this.hits.get(c.id) ?? -1) > AGAIN, j = Math.min(MOST, closing * share * (first ? 1.5 : 4 * dt))
      if (b.boat) { b.vx += t.nx * j; b.vz += t.nz * j }
      else {
        // Dans l'axe, on perd ou on gagne de la vitesse ; en travers, on est poussé sans changer de cap
        const long = (t.nx * sx + t.nz * sz) * j
        if (b.grounded) b.speed = b.speed > 0 ? Math.max(b.speed + long, j > POP ? -0.9 : -4) : b.speed + long // projeté en arrière, il retomberait à l'envers
        else { b.vx += sx * long; b.vz += sz * long }
        shove.x += t.nx * j - sx * long; shove.z += t.nz * j - sz * long
      }
      if (!first || closing < 1) continue
      this.hits.set(c.id, this.clock)
      this.spin = clamp(this.spin + (t.lz * t.nx - t.lx * t.nz) * j * 0.25, -2.5, 2.5)
      if (!b.boat && j > POP) b.launch(Math.min(6.5, j * 0.4))
      b.compress = Math.min(1, b.compress + closing / 14)
      this.sparks.burst(b.x + t.lx, b.y, b.z + t.lz, (vx + c.vx) / 2, (vz + c.vz) / 2, Math.min(closing, 12))
      this.onHit(closing)
    }
    for (const id of through) if (!seen.has(id)) through.delete(id)
    for (const id of this.hits.keys()) if (!seen.has(id)) this.hits.delete(id)
    if (Math.abs(shove.x) + Math.abs(shove.z) > 0.05) b.nudge(shove.x * dt, shove.z * dt)
    b.yaw += this.spin * dt
    shove.x *= fade; shove.z *= fade; this.spin *= Math.exp(-5 * dt)
    last.x = b.x; last.z = b.z
  }
}
