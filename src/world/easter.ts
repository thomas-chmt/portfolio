import * as THREE from 'three'
import { buildings, COLORS, PIZZERIA, SPOTS } from './layout'
import { NEON } from './neon'
import { drawIcon, type Icon } from './icons'
import { canvasTexture } from './texture'
import { terrainHeight } from './terrain'

/**
 * Clins d'œil pop culture. Ce sont des allusions dessinées pour cette map :
 * pas de logo, de personnage ni de visuel repris d'une œuvre.
 */
export function easterEggs() {
  const group = new THREE.Group()
  const ticks: ((t: number) => void)[] = []
  const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, flatShading: true, ...extra })
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = group) => {
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z); o.castShadow = o.receiveShadow = true
    parent.add(o)
    return o
  }
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
  const cyl = (a: number, b: number, h: number, n = 16) => new THREE.CylinderGeometry(a, b, h, n)
  /** Panneau dessiné en canvas ; `k` = pixels par mètre. */
  const panel = (w: number, h: number, k: number, draw: (c: CanvasRenderingContext2D, W: number, H: number) => void, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => {
    const W = Math.round(w * k), H = Math.round(h * k)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: canvasTexture(W, H, (c) => draw(c, W, H)), roughness: 0.9, emissive: 0xffffff, emissiveIntensity: 0.85, ...extra }))
    // Les panneaux sont rétroéclairés.
    m.material.emissiveMap = m.material.map
    m.receiveShadow = true
    group.add(m)
    return m
  }
  const ink = '#080a14', cream = '#d8f7ff', coral = '#ff2e74', yellow = '#f4e52e'
  const dark = std(0x23272f), steel = std(0xd8dde0, { metalness: 0.7, roughness: 0.25 })

  // 2001 : le monolithe, au sommet
  {
    const s = SPOTS.monolith
    add(box(1.7, 4.2, 0.45), std(0x08090c, { roughness: 0.05, metalness: 0.9 }), s.x, terrainHeight(s.x, s.z) + 1.9, s.z)
  }

  // Retour vers le futur : l'horloge arrêtée à 10 h 04
  const tower = buildings[1]
  const clock = panel(4, 4, 110, (c, W) => {
    const r = W / 2
    c.clearRect(0, 0, W, W); c.translate(r, r)
    c.fillStyle = ink; c.beginPath(); c.arc(0, 0, r, 0, 7); c.fill()
    c.fillStyle = cream; c.beginPath(); c.arc(0, 0, r * 0.88, 0, 7); c.fill()
    const line = (a: number, r0: number, r1: number, w: number) => {
      c.strokeStyle = ink; c.lineWidth = w; c.lineCap = 'round'; c.beginPath()
      c.moveTo(Math.sin(a) * r0, -Math.cos(a) * r0); c.lineTo(Math.sin(a) * r1, -Math.cos(a) * r1); c.stroke()
    }
    for (let i = 0; i < 12; i++) line((i / 12) * Math.PI * 2, r * 0.7, r * 0.8, i % 3 ? 7 : 15)
    line(((10 + 4 / 60) / 12) * Math.PI * 2, 0, r * 0.42, 20)
    line((4 / 60) * Math.PI * 2, 0, r * 0.64, 13)
  }, { transparent: true })
  clock.position.set((tower.x0 + tower.x1) / 2, tower.y + tower.h - 3.4, tower.z0 - 0.08); clock.rotation.y = Math.PI

  // Portal : le gâteau (les portails sont dans portals.ts)
  const cake = panel(13, 3, 70, (c, W, H) => {
    c.fillStyle = ink; c.fillRect(0, 0, W, H)
    drawIcon(c, 'cake', W / 2, H / 2, H * 0.42, cream, 0.1)
    drawIcon(c, 'heart', W * 0.28, H / 2, H * 0.2, coral); drawIcon(c, 'heart', W * 0.72, H / 2, H * 0.2, coral)
  }, { transparent: true })
  cake.position.set(21.96, 2.6, -3.2); cake.rotation.y = -Math.PI / 2

  // Le panneau d'affichage derrière le skatepark ; son écran est dans projects.ts
  {
    const s = SPOTS.billboard
    for (const dx of [-6, 0, 6]) add(cyl(0.18, 0.18, 4), dark, s.x + dx, 2, s.z + 0.35)
    add(box(17, 6.4, 0.3), dark, s.x, 5.4, s.z + 0.2)
  }

  // Enseignes : arcade, café, poissonnerie, vidéoclub, pizzeria
  const signs: [Icon, string, string][] = [['joystick', ink, yellow], ['cup', '#5a0c30', cream], ['fish', '#0c3a2a', '#6dffb0'], ['tape', '#2a1470', coral], ['pizza', '#5a1220', yellow]]
  signs.forEach(([name, bg, fg], i) => {
    const b = [...buildings.slice(0, 4), PIZZERIA][i], x = (b.x0 + b.x1) / 2
    add(box(8, 1.35, 0.25), dark, x, b.y + 4.05, b.z0 - 0.14)
    const s = panel(7.7, 1.1, 90, (c, W, H) => { c.fillStyle = bg; c.fillRect(0, 0, W, H); for (const k of [0.14, 0.32, 0.5, 0.68, 0.86]) drawIcon(c, name, W * k, H * 0.5, H * 0.36, fg) })
    s.position.set(x, b.y + 4.05, b.z0 - 0.28); s.rotation.y = Math.PI
  })

  // E.T. / Matrix : la cabine qui sonne, sur la place
  {
    const s = SPOTS.booth, g = new THREE.Group()
    g.position.set(s.x, 6, s.z); group.add(g)
    const red = std(COLORS.coral, { emissive: NEON.pink, emissiveIntensity: 0.6 }), glass = std(0xbfe0e2, { transparent: true, opacity: 0.35, roughness: 0.1 })
    add(box(1.3, 0.12, 1.3), red, 0, 0.06, 0, g); add(box(1.4, 0.4, 1.4), red, 0, 2.6, 0, g)
    for (const x of [-0.58, 0.58]) for (const z of [-0.58, 0.58]) add(box(0.12, 2.4, 0.12), red, x, 1.25, z, g)
    for (const [w, d, x, z] of [[1.1, 0.03, 0, -0.58], [0.03, 1.1, -0.58, 0], [0.03, 1.1, 0.58, 0]]) add(box(w, 2.3, d), glass, x, 1.25, z, g)
    const phone = add(box(0.4, 0.55, 0.2), dark, 0, 1.45, -0.44, g)
    ticks.push((t) => { phone.rotation.z = t % 3 < 1 ? Math.sin(t * 60) * 0.09 : 0 })
    for (const [dx, dz, ry] of [[0, 0.71, 0], [0, -0.71, Math.PI], [0.71, 0, Math.PI / 2], [-0.71, 0, -Math.PI / 2]]) {
      const p = panel(1.36, 0.36, 260, (c, W, H) => { c.fillStyle = cream; c.fillRect(0, 0, W, H); for (const k of [0.25, 0.5, 0.75]) drawIcon(c, 'house', W * k, H * 0.5, H * 0.38, ink, 0.2) })
      p.position.set(s.x + dx, 8.6, s.z + dz); p.rotation.y = ry
    }
  }

  // Le lama piñata, plein de butin, dans la clairière entre deux virages
  {
    const s = SPOTS.llama, g = new THREE.Group(), body = new THREE.Group()
    g.position.set(s.x, terrainHeight(s.x, s.z), s.z); g.rotation.y = 0.5; g.add(body); group.add(g)
    const paper = (c: number) => std(c, { emissive: c, emissiveIntensity: 0.3, side: THREE.DoubleSide })
    const purple = paper(0x7d3fe0), violet = paper(0x5a2bb8), blue = paper(0x35b6f2), pink = paper(0xf062c0), cream = paper(0xf6ead6), gold = paper(0xf7b322), black = std(0x15101f, { flatShading: false })
    /** Un étage de papier crépon : une jupe évasée au bord découpé en dents. */
    const tier = (r0: number, r1: number, h: number, stretch: number, m: THREE.Material, x: number, y: number, z: number, n = 28) => {
      const q = new THREE.CylinderGeometry(r0, r1, h, n, 1, true), p = q.attributes.position
      for (let k = n + 1; k < p.count; k++) if (k % 2) p.setY(k, p.getY(k) + h * 0.32)
      return add(q.scale(1, 1, stretch).toNonIndexed(), m, x, y, z, body)
    }
    const ball = (r: number, m: THREE.Material, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1) => { const o = add(new THREE.SphereGeometry(r, 20, 14), m, x, y, z, body); o.scale.set(sx, sy, sz); return o }
    // Quatre pattes courtes et leurs sabots
    for (const dx of [-0.4, 0.4]) for (const dz of [-0.68, 0.62]) {
      add(cyl(0.22, 0.25, 0.22, 14), black, dx, 0.11, dz, body)
      ;[blue, purple, pink, violet].forEach((m, k) => tier(0.2 + k * 0.015, 0.31 + k * 0.015, 0.34, 1, m, dx, 0.36 + k * 0.24, dz, 14))
    }
    // Le tronc, rond et lourd
    ball(0.78, violet, 0, 1.62, -0.05, 0.94, 0.86, 1.5)
    ;[[0.62, 0.9, violet], [0.76, 0.94, blue], [0.78, 0.92, purple], [0.7, 0.88, pink], [0.5, 0.78, purple]].forEach(([a, b, m], k) => tier(a as number, b as number, 0.36, 1.42, m as THREE.Material, 0, 1.2 + k * 0.23, -0.05))
    // Le cou, un peu vers l'avant
    ;[purple, blue, violet, pink, purple, blue, violet].forEach((m, k) => tier(0.3 - k * 0.006, 0.45 - k * 0.012, 0.33, 1, m, 0, 2.18 + k * 0.21, 0.72 + k * 0.035, 20))
    // La tête : crâne violet, long museau crème, sourire et deux grandes dents
    ball(0.46, purple, 0, 3.86, 1.04, 0.95, 0.98, 1.05)
    tier(0.4, 0.55, 0.26, 1.05, violet, 0, 3.72, 1, 20)
    ball(0.33, cream, 0, 3.68, 1.52, 1.02, 0.78, 1.15)
    for (const dx of [-0.1, 0.1]) { ball(0.04, black, dx, 3.8, 1.87); add(box(0.11, 0.13, 0.05), std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.4 }), dx * 0.62, 3.5, 1.84, body) }
    const smile = add(new THREE.TorusGeometry(0.2, 0.025, 6, 16, Math.PI), black, 0, 3.66, 1.84, body); smile.rotation.x = Math.PI + 0.15
    // De gros yeux ronds, un peu perdus
    for (const e of [-1, 1]) {
      ball(0.21, std(0xffffff, { emissive: 0xffffff, emissiveIntensity: 0.5, flatShading: false }), e * 0.29, 4, 1.36, 0.95, 1.1, 0.7)
      ball(0.1, black, e * 0.29 + 0.03, 4 + e * 0.045, 1.49, 1, 1, 0.5)
      // Les oreilles, longues et droites, roses dedans
      const ear = ball(0.15, purple, e * 0.27, 4.5, 0.92, 0.8, 2.5, 0.6), inner = ball(0.1, pink, e * 0.27, 4.5, 1, 0.7, 2.4, 0.5)
      ear.rotation.z = inner.rotation.z = -e * 0.2
    }
    for (let k = 0; k < 5; k++) { const lock = add(new THREE.ConeGeometry(0.11, 0.42, 6), [pink, blue][k % 2], (k - 2) * 0.09, 4.38 - Math.abs(k - 2) * 0.03, 1.12, body); lock.rotation.set(0.7, 0, -(k - 2) * 0.22) }
    // Le licol doré, le tapis de selle à pompons et la queue
    const strap = add(new THREE.TorusGeometry(0.35, 0.04, 8, 28), gold, 0, 3.72, 1.42, body); strap.scale.set(1, 0.86, 1)
    const collar = add(new THREE.TorusGeometry(0.42, 0.06, 8, 28), gold, 0, 2.4, 0.76, body); collar.rotation.x = Math.PI / 2
    ball(0.13, gold, 0, 2.28, 1.2)
    const rug = add(new THREE.CylinderGeometry(1.03, 1.03, 0.9, 28, 1, true, -1.25, 2.5).rotateX(-Math.PI / 2), gold, 0, 1.45, -0.15, body); rug.scale.y = 0.98
    for (const z of [-0.6, 0.3]) { const hem = add(new THREE.TorusGeometry(1.05, 0.05, 8, 28, 2.5).rotateZ(Math.PI / 2 - 1.25), blue, 0, 1.45, z, body); hem.scale.y = 0.98 }
    for (const e of [-1, 1]) for (const z of [-0.5, -0.15, 0.2]) ball(0.08, pink, e * 1.01, 1.72, z)
    ;[blue, pink, purple].forEach((m, k) => tier(0.05, 0.2 - k * 0.02, 0.32, 1, m, 0, 1.55 + k * 0.17, -1.28 + k * 0.03, 12))
    ticks.push((t) => { const beat = Math.sin(t * 3.4); body.position.y = Math.max(0, beat) * 0.28; body.rotation.z = Math.sin(t * 1.7) * 0.07; body.scale.y = 1 - Math.max(0, -beat) * 0.05 })
  }

  // L'arrêt de bus sous la pluie, version forêt : un banc, un panneau, un parapluie oublié
  {
    const s = SPOTS.busStop, y = terrainHeight(s.x, s.z), wood = std(0x39305a)
    add(cyl(0.05, 0.05, 2.8, 8), dark, s.x, y + 1.4, s.z)
    const sign = add(cyl(0.45, 0.45, 0.07, 20), std(COLORS.yellow), s.x, y + 2.75, s.z); sign.rotation.z = Math.PI / 2
    add(box(0.55, 0.1, 2), wood, s.x + 0.3, y + 0.55, s.z + 1.8)
    for (const dz of [1.1, 2.5]) add(box(0.4, 0.7, 0.1), wood, s.x + 0.3, y + 0.2, s.z + dz)
    add(cyl(0.025, 0.025, 1.7, 6), dark, s.x + 0.2, y + 1.3, s.z + 1.8)
    add(new THREE.ConeGeometry(1.15, 0.5, 8), std(COLORS.coral, { emissive: NEON.pink, emissiveIntensity: 0.7 }), s.x + 0.2, y + 2.25, s.z + 1.8)
  }

  // La soucoupe au-dessus de la montagne et son cercle dans l'herbe
  {
    const s = SPOTS.ufo, y = terrainHeight(s.x, s.z), g = new THREE.Group()
    group.add(g)
    const hull = add(new THREE.SphereGeometry(3.6, 24, 12).scale(1, 0.24, 1), steel, 0, 0, 0, g)
    add(new THREE.SphereGeometry(1.45, 18, 12), std(0x8fd3c9, { roughness: 0.1, transparent: true, opacity: 0.75 }), 0, 0.6, 0, g)
    const lamp = std(0xfff1d6, { emissive: 0xffc04a, emissiveIntensity: 5 })
    for (let i = 0; i < 10; i++) add(new THREE.SphereGeometry(0.2, 8, 6), lamp, Math.cos((i / 10) * Math.PI * 2) * 3.1, -0.38, Math.sin((i / 10) * Math.PI * 2) * 3.1, hull)
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 3.4, 15, 24, 1, true), new THREE.MeshBasicMaterial({ color: 0xb8ffe6, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }))
    beam.position.y = -7.8; g.add(beam)
    // La vache, évidemment
    const cow = new THREE.Group(); g.add(cow)
    const white = std(0xfff6e6)
    add(box(0.7, 0.7, 1.4), white, 0, 0, 0, cow); add(box(0.42, 0.45, 0.45), white, 0, 0.4, 0.85, cow); add(box(0.44, 0.2, 0.2), std(0xe7a08c), 0, 0.28, 1.08, cow)
    add(box(0.72, 0.4, 0.45), dark, 0, 0.17, -0.2, cow)
    for (const x of [-0.24, 0.24]) for (const z of [-0.5, 0.5]) add(box(0.16, 0.55, 0.16), white, x, -0.6, z, cow)
    ticks.push((t) => {
      g.position.set(s.x + Math.sin(t * 0.4) * 1.5, y + 15 + Math.sin(t * 0.9) * 0.5, s.z)
      hull.rotation.y = t * 0.9
      cow.position.y = -9 + Math.sin(t * 0.7) * 3; cow.rotation.set(t * 0.5, t * 0.8, 0)
    })
  }

  return { group, tick: (t: number) => { for (const f of ticks) f(t) } }
}
