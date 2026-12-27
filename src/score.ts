import type { Landing } from './bike/physics'
import { load, save } from './storage'

const WINDOW = 4
/** Points en ligne : chaque trouvaille rapporte, et bien plus quand on les a toutes. */
const FIND = 1000, ALL_FINDS = 20_000

/** Score de figures : chaque figure enchaînée en moins de 4 s augmente le multiplicateur. */
export class Score {
  best = load('best', 0)
  /** Tout ce qu'on a gagné en figures, d'une visite à l'autre. */
  tricks = load('tricks', 0)
  combo = 0
  pending = 0
  timer = 0
  /** Appelé quand un combo se termine proprement. */
  onBank: (total: number, record: boolean) => void = () => {}

  /** Ce qui a déjà été fait dans le combo : une figure répétée rapporte de moins en moins et ne monte plus le multiplicateur. */
  private done = new Map<string, number>()

  add(points: number, what: string) {
    const n = this.done.get(what) ?? 0
    this.done.set(what, n + 1)
    if (!n) this.combo++
    this.pending += Math.round(points / (n + 1) ** 2 / 10) * 10
    this.timer = WINDOW
  }

  land({ air, flip, spin, flat }: Landing) {
    if (flat) return 0 // sauter sur place en tournant ne rapporte rien
    const flips = Math.round(Math.abs(flip) / (Math.PI * 2)), halves = Math.round(Math.abs(spin) / Math.PI)
    const points = flips * 500 + halves * 150 + (flips || halves || air > 0.9 ? Math.round(air * 10) * 10 : 0)
    if (points) this.add(points, `${flips} ${halves}`)
    return points
  }

  /** Le chrono du combo est en pause en l'air : un long saut ne le fait pas perdre. */
  update(dt: number, grounded: boolean) {
    if (!this.combo || !grounded) return
    this.timer -= dt
    if (this.timer <= 0) this.bank()
  }

  private bank() {
    const total = this.pending * this.combo
    save('tricks', (this.tricks += total))
    const record = total > this.best
    if (record) save('best', (this.best = total))
    this.reset()
    this.onBank(total, record)
  }
  /** Points gagnés d'un coup, hors combo (une course). */
  award(points: number) { save('tricks', (this.tricks += points)) }
  /** Le total montré aux autres riders : figures et trouvailles. */
  total(finds: number, all: number) { return this.tricks + finds * FIND + (finds >= all ? ALL_FINDS : 0) }
  reset() { this.done.clear(); this.combo = this.pending = this.timer = 0 }
  get progress() { return Math.max(0, this.timer / WINDOW) }
}
