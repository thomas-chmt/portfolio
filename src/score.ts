import type { Landing } from './bike/physics'
import { load, save } from './storage'

const WINDOW = 4

/** Score de figures : chaque figure enchaînée en moins de 4 s augmente le multiplicateur. */
export class Score {
  best = load('best', 0)
  combo = 0
  pending = 0
  timer = 0
  /** Appelé quand un combo se termine proprement. */
  onBank: (total: number, record: boolean) => void = () => {}

  add(points: number) {
    this.combo++
    this.pending += points
    this.timer = WINDOW
  }

  land({ air, flip, spin }: Landing) {
    const flips = Math.round(Math.abs(flip) / (Math.PI * 2)), halves = Math.round(Math.abs(spin) / Math.PI)
    const points = flips * 500 + halves * 150 + (flips || halves || air > 0.9 ? Math.round(air * 10) * 10 : 0)
    if (points) this.add(points)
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
    const record = total > this.best
    if (record) save('best', (this.best = total))
    this.reset()
    this.onBank(total, record)
  }
  reset() { this.combo = this.pending = this.timer = 0 }
  get progress() { return Math.max(0, this.timer / WINDOW) }
}
