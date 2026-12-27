import * as THREE from 'three'
import { FAKE } from './layout'
import { canvasTexture } from './texture'

/** Le vieux gag de dessin animé : un tunnel peint sur un mur, la route qui y mène, et le pot de peinture oublié. */
export function fakeTunnel() {
  const group = new THREE.Group(), { x, z } = FAKE, W = 1024, H = 720
  const wall = canvasTexture(W, H, (c) => {
    const cx = W / 2, base = H - 4, arch = (r: number, top: number) => { c.beginPath(); c.moveTo(cx - r, base); c.lineTo(cx - r, top + r); c.arc(cx, top + r, r, Math.PI, 0); c.lineTo(cx + r, base); c.closePath() }
    // Le tour en pierres, chacune un peu de travers
    arch(400, 26); c.fillStyle = '#141024'; c.fill()
    const stone = (a: number, b: number, w: number, h: number, turn: number, k: number) => { c.save(); c.translate(a, b); c.rotate(turn); c.fillStyle = ['#8d86b8', '#7a72a6', '#9f98c8'][k % 3]; c.beginPath(); c.roundRect(-w / 2, -h / 2, w, h, 12); c.fill(); c.restore() }
    for (let i = 0; i <= 12; i++) { const a = Math.PI + (i / 12) * Math.PI; stone(cx + Math.cos(a) * 364, 426 + Math.sin(a) * 364, 64, 84, a + Math.sin(i * 5) * 0.06, i) }
    for (const s of [-1, 1]) for (let i = 0; i < 3; i++) stone(cx + s * 364, 510 + i * 84, 64, 74, Math.sin(i * 3 + s) * 0.05, i + 1)
    // Le trou, et la route qui file vers une petite lumière
    arch(322, 104); c.save(); c.clip()
    const g = c.createRadialGradient(cx, 430, 20, cx, 430, 420); g.addColorStop(0, '#5a3a86'); g.addColorStop(0.25, '#2a1a50'); g.addColorStop(1, '#07060f'); c.fillStyle = g; c.fillRect(0, 0, W, H)
    c.fillStyle = '#ffd98a'; c.beginPath(); c.arc(cx, 424, 25, Math.PI, 0); c.rect(cx - 25, 423, 50, 13); c.fill()
    c.fillStyle = '#34385a'; c.beginPath(); c.moveTo(cx - 22, 436); c.lineTo(cx + 22, 436); c.lineTo(cx + 330, H); c.lineTo(cx - 330, H); c.fill()
    c.fillStyle = '#d8f7ff'; for (const s of [-1, 1]) { c.beginPath(); c.moveTo(cx + s * 19, 436); c.lineTo(cx + s * 21, 436); c.lineTo(cx + s * 306, H); c.lineTo(cx + s * 278, H); c.fill() }
    c.fillStyle = '#f4e52e'; for (const [a, b] of [[0.05, 0.12], [0.2, 0.32], [0.46, 0.66], [0.86, 1]]) { const y = (k: number) => 436 + (H - 436) * k, w = (k: number) => 1 + 16 * k; c.beginPath(); c.moveTo(cx - w(a), y(a)); c.lineTo(cx + w(a), y(a)); c.lineTo(cx + w(b), y(b)); c.lineTo(cx - w(b), y(b)); c.fill() }
    c.restore()
    // La peinture a coulé : c'est le seul indice
    c.fillStyle = '#8d86b8'; for (const [px, py, l] of [[128, 500, 90], [176, 300, 60], [870, 420, 110], [905, 560, 70]]) { c.beginPath(); c.roundRect(px, py, 11, l, 6); c.fill() }
  })
  const face = new THREE.Mesh(new THREE.PlaneGeometry(8, 5.63), new THREE.MeshStandardMaterial({ map: wall, emissive: 0xffffff, emissiveMap: wall, emissiveIntensity: 0.75, transparent: true, roughness: 0.9 }))
  face.position.set(x, 2.83, z + 0.04); group.add(face)

  // La route peinte au sol, dans le prolongement
  const L = 15, road = canvasTexture(256, 640, (c) => {
    c.fillStyle = '#34385a'; c.fillRect(0, 0, 256, 640)
    c.fillStyle = '#d8f7ff'; c.fillRect(12, 0, 11, 640); c.fillRect(233, 0, 11, 640)
    c.fillStyle = '#f4e52e'; for (let y = 24; y < 640; y += 128) c.fillRect(121, y, 14, 72)
    c.globalCompositeOperation = 'destination-out'; const g = c.createLinearGradient(0, 640, 0, 430); g.addColorStop(0, '#000'); g.addColorStop(1, 'transparent'); c.fillStyle = g; c.fillRect(0, 430, 256, 210)
  })
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(5.1, L).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: road, emissive: 0xffffff, emissiveMap: road, emissiveIntensity: 0.5, transparent: true, depthWrite: false, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4 }))
  ground.position.set(x, 0.03, z + 0.05 + L / 2); ground.receiveShadow = true; group.add(ground)

  // Le pot, le pinceau et l'escabeau, contre le mur
  const std = (color: number, power = 0.3) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: power, roughness: 0.6 })
  const add = (g: THREE.BufferGeometry, m: THREE.Material, px: number, py: number, pz: number) => { const o = new THREE.Mesh(g, m); o.position.set(x + px, py, z + pz); o.castShadow = true; group.add(o); return o }
  const tin = std(0x9aa3c0), paint = std(0x8d86b8, 0.6), wood = std(0x8a5a3a)
  add(new THREE.CylinderGeometry(0.3, 0.27, 0.55, 18), tin, 4.7, 0.28, 0.7); add(new THREE.CylinderGeometry(0.27, 0.27, 0.02, 18), paint, 4.7, 0.56, 0.7)
  add(new THREE.CylinderGeometry(0.6, 0.6, 0.02, 20).scale(1, 1, 0.6), paint, 5.1, 0.03, 1.1)
  const brush = add(new THREE.CylinderGeometry(0.04, 0.05, 0.9, 8), wood, 4.86, 0.75, 0.7); brush.rotation.z = -0.45
  for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.08, 4, 0.1), wood, -5 + s * 0.34, 1.95, 0.55).rotation.x = -0.22
  for (let i = 0; i < 6; i++) add(new THREE.BoxGeometry(0.7, 0.06, 0.12), wood, -5, 0.5 + i * 0.6, 0.87 - i * 0.134)
  return group
}
