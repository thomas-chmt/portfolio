import type { Landing } from './bike/physics'
import { openGame } from './arcade'
import { projects, type Project } from './projects'
import type { Score } from './score'
import type { Rank } from './online'
import { PAINT } from './riders'

const $ = (id: string) => document.getElementById(id)!
const speedEl = $('speed'), trickEl = $('trick'), helpEl = $('help'), placeEl = $('place')
let shown = -1

export function setSpeed(ms: number) {
  const k = Math.round(Math.abs(ms) * 3.6)
  if (k !== shown) speedEl.textContent = String((shown = k))
}

const turboEl = $('turbo')
let gauge = -1
/** La jauge du turbo, sous le compteur : de 0 à 1, ou null pour la cacher. `cooling` : rose, le temps de se recharger. */
export function setTurbo(k: number | null, cooling: boolean) {
  turboEl.classList.toggle('cooling', cooling)
  const w = k === null ? -1 : Math.round(k * 100)
  if (w === gauge) return
  gauge = w
  turboEl.hidden = w < 0
  turboEl.style.setProperty('--left', `${w}%`)
}

export function describe({ air, flip, spin }: Landing): string | null {
  const parts: string[] = []
  const flips = Math.round(Math.abs(flip) / (Math.PI * 2))
  if (flips) parts.push(`${flips > 1 ? flips + ' x ' : ''}${flip > 0 ? 'Backflip' : 'Frontflip'}`)
  const half = Math.round(Math.abs(spin) / Math.PI)
  if (half) parts.push(String(half * 180))
  if (!parts.length && air < 0.9) return null
  return `${parts.join(' + ') || 'Big air'}  ${air.toFixed(1)} s`
}

function pop(el: HTMLElement, text: string) {
  el.textContent = text
  el.classList.remove('pop')
  void el.offsetWidth // relance l'animation
  el.classList.add('pop')
}
export const showTrick = (text: string) => pop(trickEl, text)
export const showPlace = (text: string) => pop(placeEl, text)
export const showFinale = (text: string) => pop($('finale'), text)
export const popFinds = (n: number, total: number) => pop(findsEl, `${n}/${total}`)
/** Combien de riders sont sur la map, soi compris ; rien quand on est seul. */
export function setOnline(n: number) { const el = $('online'); el.hidden = n < 2; el.textContent = `${n} riders online` }
const raceEl = $('race')
/** Le chrono de la course du catamaran ; `gate` à -1 : pas de course. */
export function setRace(time: number, passed: number, total: number) {
  raceEl.hidden = passed < 0
  if (passed >= 0) raceEl.textContent = `${time.toFixed(1)} s   ${passed}/${total}`
}
/** Une ligne libre à la place du chrono. */
export function setStatus(text: string) { raceEl.hidden = false; raceEl.textContent = text }
const offerEl = $('offer'), unraceEl = $('unrace'), quitEl = $('quit')
/** Près de la ligne de départ : F pour une monoplace. Au doigt, un bouton la rend. */
export function setOffer(near: boolean, driving: boolean) { if (offerEl.hidden === near) offerEl.hidden = !near; if (unraceEl.hidden === driving) unraceEl.hidden = quitEl.hidden = !driving }
/** Le circuit n'est pas un jeu à l'écran : l'invitation y emmène. */
export const MONACO = 'monaco'
let join: () => void = () => {}
export const onJoin = (f: () => void) => { join = f }
const inviteEl = $('invite')
let invited: string | null = null
/** Un autre rider attend un adversaire : un bouton (ou J) pour le rejoindre. */
export function setInvite(game: string | null) {
  if (game === invited) return
  invited = game
  const name = game === MONACO ? 'Monaco' : projects.find((p) => p.play?.page === game)?.name
  inviteEl.hidden = !name
  if (name) $('invite-game').textContent = name
}
export function acceptInvite() {
  if (invited === MONACO) return join()
  const p = projects.find((p) => p.play?.page === invited)
  if (p) openGame(p, true)
}
inviteEl.addEventListener('click', acceptInvite)
let ranked = ''
/** Le classement des riders connectés : une pastille de leur couleur et leurs points. */
export function setRanking(list: Rank[]) {
  const key = JSON.stringify(list)
  if (key === ranked) return
  ranked = key
  const el = $('ranking')
  el.hidden = !list.length
  el.replaceChildren(...list.map((r) => {
    const li = document.createElement('li'), dot = document.createElement('i'), who = document.createElement('span'), pts = document.createElement('b')
    li.value = r.place; li.classList.toggle('me', r.me)
    dot.style.background = `#${PAINT[r.color % PAINT.length].toString(16).padStart(6, '0')}`
    who.textContent = r.me ? 'You' : ''
    pts.textContent = r.points.toLocaleString('en-US')
    li.append(dot, who, pts)
    return li
  }))
}
const cardEl = $('card'), actionsEl = $('card-actions')
/** Fiche du projet devant lequel on se trouve. */
export function showCard(p: Project | null) {
  cardEl.hidden = !p
  if (!p) return
  cardEl.style.setProperty('--accent', p.accent)
  $('card-name').textContent = p.name
  $('card-text').textContent = p.text
  const actions: HTMLElement[] = (p.links ?? []).map(({ url, label }) => {
    const a = document.createElement('a')
    a.href = url; a.target = '_blank'; a.rel = 'noopener'; a.textContent = label
    return a
  })
  if (p.play) {
    const b = document.createElement('button')
    b.type = 'button'; b.textContent = p.play.label; b.onclick = () => openGame(p)
    actions.unshift(b)
  }
  if (actions[0]) { const k = document.createElement('kbd'); k.textContent = 'E'; actions[0].prepend(k) }
  actionsEl.replaceChildren(...actions)
}
export const openCard = () => { if (!cardEl.hidden) (actionsEl.firstElementChild as HTMLElement | null)?.click() }
const noteEl = $('note')
/** Petit mot à l'entrée du quartier arcade, dans un coin pour laisser la place aux fiches. */
export const showNote = (on: boolean) => { noteEl.hidden = !on }
noteEl.addEventListener('click', () => showNote(false))
const talkEl = $('talk'), talkLines = [...talkEl.querySelectorAll('p')]
/** Bulle d'accueil : la phrase n, ou rien. */
export function showTalk(n: number) {
  talkEl.hidden = !talkLines[n]
  talkLines.forEach((p, i) => p.classList.toggle('now', i === n))
}
export const talkCount = talkLines.length
export const onTalkClick = (f: () => void) => talkEl.addEventListener('click', f)
export const toggleHelp = (open?: boolean) => helpEl.classList.toggle('closed', open === undefined ? undefined : !open)

const comboEl = $('combo'), pointsEl = $('points'), multEl = $('mult'), barEl = $('bar'), findsEl = $('finds')
let lastPoints = -1, lastCombo = -1
export function setScore(s: Score) {
  if (s.combo !== lastCombo || s.pending !== lastPoints) {
    lastCombo = s.combo; lastPoints = s.pending
    comboEl.classList.toggle('on', s.combo > 0)
    if (s.combo) { pointsEl.textContent = s.pending.toLocaleString('en-US'); multEl.textContent = `x${s.combo}` }
  }
  if (s.combo) barEl.style.transform = `scaleX(${s.progress})`
}
export function setFinds(n: number, total: number) { findsEl.textContent = `${n}/${total}` }

// L'aide montre les lettres du vrai clavier : ZQSD en AZERTY, WASD ailleurs.
type Keyboard = { getLayoutMap(): Promise<Map<string, string>> }
const keys = document.querySelectorAll<HTMLElement>('[data-key]')
const label = (get: (code: string) => string | undefined) => keys.forEach((k) => { k.textContent = (get(k.dataset.key!) ?? k.textContent!).toUpperCase() })
if (navigator.language === 'fr' || navigator.language === 'fr-FR') label((c) => ({ KeyW: 'z', KeyA: 'q' })[c])
;(navigator as { keyboard?: Keyboard }).keyboard?.getLayoutMap?.().then((m) => label((c) => m.get(c))).catch(() => {})
