import { inGame } from '../arcade'
import { TUNING } from './physics'

/** Ce que partagent les véhicules secrets (moto.ts, deuche.ts) : un mot à taper en roulant, et leurs propres réglages de conduite. */
const PAUSE = 2000, BIKE = { ...TUNING }

/** Les réglages du véhicule, par-dessus ceux du vélo ; sans rien, on retrouve le vélo. */
export const tune = (own: Partial<typeof TUNING> = {}) => { Object.assign(TUNING, BIKE, own) }

/** Le mot est lu avant les raccourcis du jeu : sinon H ouvre l'aide et M coupe le son. */
export function secretWord(word: string, found: () => void) {
  let n = 0, at = 0
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || inGame() || e.key.length !== 1) return
    const key = e.key.toLowerCase(), now = performance.now()
    if (e.repeat) { if (n > 1 && key === word[n - 1] && now - at < PAUSE) e.stopImmediatePropagation(); return }
    if (now - at > PAUSE) n = 0
    if (key !== word[n]) n = 0
    if (key !== word[n]) return
    n++; at = now
    if (n > 1) e.stopImmediatePropagation()
    if (n === word.length) { n = 0; found() }
  }, true)
}
