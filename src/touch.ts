import { input, type Input } from './input'

/** Joystick et boutons, affichés seulement sur les écrans tactiles. */
export function touchControls(onPlace: () => void) {
  if (!matchMedia('(pointer: coarse)').matches && !navigator.maxTouchPoints) return
  document.documentElement.classList.add('touch')
  const stick = document.getElementById('stick')!, knob = stick.firstElementChild as HTMLElement
  let id: number | null = null

  const set = (x: number, y: number) => {
    input.left = x < -0.28; input.right = x > 0.28
    input.forward = y < -0.25; input.back = y > 0.45
    knob.style.transform = `translate(${x * 38}px, ${y * 38}px)`
  }
  const move = (e: PointerEvent) => {
    if (e.pointerId !== id) return
    const r = stick.getBoundingClientRect()
    const x = (e.clientX - r.left - r.width / 2) / (r.width / 2), y = (e.clientY - r.top - r.height / 2) / (r.height / 2)
    const l = Math.max(1, Math.hypot(x, y))
    set(x / l, y / l)
  }
  stick.addEventListener('pointerdown', (e) => { id = e.pointerId; stick.setPointerCapture(id); move(e) })
  stick.addEventListener('pointermove', move)
  for (const t of ['pointerup', 'pointercancel'] as const) stick.addEventListener(t, (e) => { if (e.pointerId === id) { id = null; set(0, 0) } })

  for (const el of document.querySelectorAll<HTMLElement>('[data-hold]')) {
    const key = el.dataset.hold as keyof Input
    const hold = (on: boolean) => { input[key] = on; el.classList.toggle('down', on) }
    el.addEventListener('pointerdown', (e) => { e.preventDefault(); el.setPointerCapture(e.pointerId); hold(true) })
    for (const t of ['pointerup', 'pointercancel']) el.addEventListener(t, () => hold(false))
  }
  document.getElementById('go')!.addEventListener('click', onPlace)
}
