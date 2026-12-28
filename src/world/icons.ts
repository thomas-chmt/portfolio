/** Pictogrammes au néon : la ville parle en images, pas en texte. Dessinés dans un carré de -1 à 1. */
type C = CanvasRenderingContext2D
const line = (c: C, ...p: number[]) => { c.beginPath(); c.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) c.lineTo(p[i], p[i + 1]); c.stroke() }
const ring = (c: C, x: number, y: number, r: number, a = 0, b = Math.PI * 2) => { c.beginPath(); c.arc(x, y, r, a, b); c.stroke() }
const dot = (c: C, x: number, y: number, r: number) => { c.beginPath(); c.arc(x, y, r, 0, 7); c.fill() }

const ICONS = {
  bike(c: C) { ring(c, -0.55, 0.3, 0.38); ring(c, 0.55, 0.3, 0.38); line(c, -0.55, 0.3, -0.25, -0.3, 0.35, -0.3, 0, 0.3, -0.25, -0.3); line(c, 0, 0.3, -0.55, 0.3); line(c, 0.55, 0.3, 0.3, -0.55, 0.5, -0.6); line(c, -0.4, -0.45, -0.15, -0.45) },
  joystick(c: C) { c.strokeRect(-0.7, 0.35, 1.4, 0.4); line(c, 0, 0.35, 0, -0.35); dot(c, 0, -0.5, 0.26); dot(c, 0.42, 0.22, 0.1) },
  cup(c: C) { line(c, -0.6, -0.15, -0.45, 0.7, 0.3, 0.7, 0.45, -0.15, -0.6, -0.15); ring(c, 0.5, 0.2, 0.22, -1.4, 1.6); line(c, -0.25, -0.4, -0.15, -0.6, -0.25, -0.8); line(c, 0.1, -0.4, 0.2, -0.6, 0.1, -0.8) },
  pizza(c: C) { line(c, -0.65, -0.5, 0, 0.8, 0.65, -0.5); c.beginPath(); c.moveTo(-0.72, -0.5); c.quadraticCurveTo(0, -0.9, 0.72, -0.5); c.stroke(); dot(c, -0.2, -0.25, 0.13); dot(c, 0.24, -0.3, 0.13); dot(c, 0, 0.15, 0.13) },
  tape(c: C) { c.strokeRect(-0.8, -0.5, 1.6, 1); ring(c, -0.36, -0.05, 0.2); ring(c, 0.36, -0.05, 0.2); line(c, -0.4, 0.5, -0.3, 0.3, 0.3, 0.3, 0.4, 0.5) },
  bolt(c: C) { line(c, 0.2, -0.85, -0.4, 0.1, 0.05, 0.1, -0.2, 0.85, 0.45, -0.2, 0, -0.2, 0.2, -0.85) },
  eye(c: C) { c.beginPath(); c.moveTo(-0.9, 0); c.quadraticCurveTo(0, -0.95, 0.9, 0); c.quadraticCurveTo(0, 0.95, -0.9, 0); c.stroke(); dot(c, 0, 0, 0.26) },
  up(c: C) { line(c, -0.6, 0.6, 0, 0.05, 0.6, 0.6); line(c, -0.6, 0.1, 0, -0.45, 0.6, 0.1) },
  heart(c: C) { c.beginPath(); c.moveTo(0, 0.7); c.bezierCurveTo(-1.2, -0.1, -0.55, -0.9, 0, -0.35); c.bezierCurveTo(0.55, -0.9, 1.2, -0.1, 0, 0.7); c.stroke() },
  fish(c: C) { c.beginPath(); c.moveTo(-0.75, 0); c.quadraticCurveTo(-0.1, -0.65, 0.45, 0); c.quadraticCurveTo(-0.1, 0.65, -0.75, 0); c.stroke(); line(c, 0.45, 0, 0.85, -0.35, 0.85, 0.35, 0.45, 0); dot(c, -0.45, -0.06, 0.08) },
  flake(c: C) { for (let i = 0; i < 6; i++) { c.save(); c.rotate((i * Math.PI) / 3); line(c, 0, 0, 0, -0.85); line(c, -0.24, -0.72, 0, -0.48, 0.24, -0.72); c.restore() } },
  cake(c: C) { line(c, -0.75, 0.05, 0.75, -0.3, 0.75, 0.5, -0.75, 0.7, -0.75, 0.05); line(c, -0.75, 0.36, 0.75, 0.1); dot(c, 0.1, -0.35, 0.16); line(c, 0.1, -0.5, 0.25, -0.8) },
  house(c: C) { line(c, -0.75, 0, 0, -0.7, 0.75, 0); line(c, -0.5, -0.1, -0.5, 0.65, 0.5, 0.65, 0.5, -0.1); dot(c, 0, 0.25, 0.14) },
  flag(c: C) { line(c, -0.6, 0.85, -0.6, -0.8, 0.7, -0.8, 0.7, 0.15, -0.6, 0.15); for (const [x, y] of [[-0.6, -0.8], [0.05, -0.8], [-0.28, -0.48], [0.38, -0.48], [-0.6, -0.16], [0.05, -0.16]]) c.fillRect(x, y, 0.33, 0.32) },
  hand(c: C) { line(c, -0.4, 0.8, -0.4, -0.35); line(c, -0.13, 0, -0.13, -0.7); line(c, 0.13, 0, 0.13, -0.75); line(c, 0.4, 0.8, 0.4, -0.5); line(c, -0.4, 0.8, 0.4, 0.8); line(c, -0.4, 0.35, -0.75, 0) },
}
export type Icon = keyof typeof ICONS

export function drawIcon(c: C, name: Icon, x: number, y: number, size: number, color: string, weight = 0.15) {
  c.save()
  c.translate(x, y); c.scale(size, size)
  c.strokeStyle = c.fillStyle = color; c.lineWidth = weight; c.lineCap = c.lineJoin = 'round'
  ICONS[name](c)
  c.restore()
}
