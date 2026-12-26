import type { Landing } from './bike/physics'
import type { Score } from './score'

const $ = (id: string) => document.getElementById(id)!
const speedEl = $('speed'), trickEl = $('trick'), helpEl = $('help'), placeEl = $('place')
let shown = -1

export function setSpeed(ms: number) {
  const k = Math.round(Math.abs(ms) * 3.6)
  if (k !== shown) speedEl.textContent = String((shown = k))
}

export function describe({ air, flip, spin }: Landing): string | null {
  const parts: string[] = []
  const flips = Math.round(Math.abs(flip) / (Math.PI * 2))
  if (flips) parts.push(`${flips > 1 ? flips + ' x ' : ''}${flip > 0 ? 'Backflip' : 'Frontflip'}`)
  const half = Math.round(Math.abs(spin) / Math.PI)
  if (half) parts.push(String(half * 180))
  if (!parts.length && air < 0.9) return null
  return `${parts.join(' + ') || 'Gros air'}  ${air.toFixed(1).replace('.', ',')} s`
}

function pop(el: HTMLElement, text: string) {
  el.textContent = text
  el.classList.remove('pop')
  void el.offsetWidth // relance l'animation
  el.classList.add('pop')
}
export const showTrick = (text: string) => pop(trickEl, text)
export const showPlace = (text: string) => pop(placeEl, text)
export const toggleHelp = (open?: boolean) => helpEl.classList.toggle('closed', open === undefined ? undefined : !open)

const comboEl = $('combo'), pointsEl = $('points'), multEl = $('mult'), barEl = $('bar'), findsEl = $('finds')
let lastPoints = -1, lastCombo = -1
export function setScore(s: Score) {
  if (s.combo !== lastCombo || s.pending !== lastPoints) {
    lastCombo = s.combo; lastPoints = s.pending
    comboEl.classList.toggle('on', s.combo > 0)
    if (s.combo) { pointsEl.textContent = s.pending.toLocaleString('fr-FR'); multEl.textContent = `x${s.combo}` }
  }
  if (s.combo) barEl.style.transform = `scaleX(${s.progress})`
}
export function setFinds(n: number, total: number) { findsEl.textContent = `${n}/${total}` }
