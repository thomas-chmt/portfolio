import type { Project } from './projects'

const $ = (id: string) => document.getElementById(id)!
const dialog = $('arcade') as HTMLDialogElement, frame = $('arcade-frame') as HTMLIFrameElement

/** Un jeu est ouvert par-dessus la carte : le monde est en pause. */
export const inGame = () => dialog.open
export const arcade = { onToggle: (_open: boolean) => {}, onWait: (_game: string | null) => {} }

/** `online` : cherche tout de suite un adversaire. */
export function openGame({ name, accent, play }: Project, online = false) {
  if (!play || dialog.open) return
  $('arcade-name').textContent = frame.title = name
  dialog.style.setProperty('--accent', accent)
  dialog.style.setProperty('--h', play.h ? `${play.h}px` : '100vh')
  frame.src = `${import.meta.env.BASE_URL}games/${play.page}/index.html${online ? '?online' : ''}`
  dialog.showModal()
  arcade.onToggle(true)
}
addEventListener('message', (e) => {
  if (e.source === frame.contentWindow && e.origin === location.origin && e.data?.versus) arcade.onWait(e.data.versus === 'wait' ? e.data.game : null)
})
frame.addEventListener('load', () => {
  if (!dialog.open) return
  // Même site : on peut donner le clavier au jeu et y écouter Échap.
  frame.contentWindow!.focus()
  frame.contentWindow!.addEventListener('keydown', (e) => { if (e.key === 'Escape') dialog.close() })
})
dialog.addEventListener('close', () => {
  if (dialog.open) return // déjà rouvert sur un autre jeu
  frame.src = 'about:blank'
  arcade.onWait(null)
  // Rend le clavier au vélo : sans ça il peut rester dans le jeu fermé.
  ;(document.activeElement as HTMLElement | null)?.blur()
  window.focus()
  arcade.onToggle(false)
})
$('arcade-close').addEventListener('click', () => dialog.close())
