import { arcade, inGame } from './arcade'

export interface Input {
  forward: boolean; back: boolean; left: boolean; right: boolean; hop: boolean; sprint: boolean
}
export const input: Input = { forward: false, back: false, left: false, right: false, hop: false, sprint: false }

// `code` désigne la position physique : KeyW = Z sur un clavier AZERTY, donc ZQSD et WASD marchent tous les deux.
const MAP: Record<string, keyof Input> = {
  KeyW: 'forward', ArrowUp: 'forward', KeyS: 'back', ArrowDown: 'back',
  KeyA: 'left', ArrowLeft: 'left', KeyD: 'right', ArrowRight: 'right',
  Space: 'hop', ShiftLeft: 'sprint', ShiftRight: 'sprint',
}

export function listen(onAction: (code: string) => void, onPause: (on: boolean) => void) {
  addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || inGame()) return
    const k = MAP[e.code]
    if (k) { input[k] = true; e.preventDefault() }
    if (!e.repeat) onAction(e.code)
  })
  addEventListener('keyup', (e) => {
    const k = MAP[e.code]
    if (k) input[k] = false
  })
  const release = () => { for (const k in input) input[k as keyof Input] = false }
  addEventListener('blur', release)
  arcade.onToggle = (open) => { release(); onPause(open) }
  document.addEventListener('visibilitychange', release)
}
