import * as THREE from 'three'
import { buildings, COLORS, SPOTS } from './layout'
import { glowMat, NEON } from './neon'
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
  const ink = '#080a14', cream = '#d8f7ff', coral = '#ff2e74', yellow = '#f4e52e', teal = '#0d5f80'
  const text = (c: CanvasRenderingContext2D, s: string, x: number, y: number, size: number, color: string, max?: number) => {
    c.font = `${size}px Bungee`; c.textAlign = 'center'; c.textBaseline = 'middle'
    c.fillStyle = color; c.fillText(s, x, y, max)
  }
  const dark = std(0x23272f), steel = std(0xd8dde0, { metalness: 0.7, roughness: 0.25 })

  // 2001 : le monolithe, au sommet
  {
    const s = SPOTS.monolith
    add(box(1.7, 4.2, 0.45), std(0x08090c, { roughness: 0.05, metalness: 0.9 }), s.x, terrainHeight(s.x, s.z) + 1.9, s.z)
  }

  // Retour vers le futur : traces en feu, panneau 88, horloge arrêtée à 10 h 04
  for (const z of [26.2, 27.6]) {
    const t = panel(30, 0.5, 40, (c, W, H) => {
      const g = c.createLinearGradient(0, 0, W, 0)
      g.addColorStop(0, 'rgba(20,16,20,0)'); g.addColorStop(0.35, 'rgba(20,16,20,.9)'); g.addColorStop(1, 'rgba(20,16,20,.95)')
      c.fillStyle = g; c.fillRect(0, 0, W, H)
    }, { transparent: true, depthWrite: false, emissiveIntensity: 0 })
    t.rotation.x = -Math.PI / 2; t.position.set(-30, 0.035, z)
  }
  const flame = new THREE.MeshStandardMaterial({ color: 0xffa02e, emissive: 0xff5a14, emissiveIntensity: 4, flatShading: true })
  const flames: THREE.Mesh[] = []
  for (let i = 0; i < 22; i++) flames.push(add(new THREE.ConeGeometry(0.17, 0.7, 5), flame, -29 + Math.floor(i / 2) * 1.35, 0.3, i % 2 ? 26.2 : 27.6))
  ticks.push((t) => flames.forEach((f, i) => { const h = 0.75 + 0.35 * Math.sin(t * 11 + i * 2.1); f.scale.set(1, h, 1); f.position.y = 0.33 * h }))
  add(cyl(0.06, 0.06, 3), dark, -11.5, 1.5, 29.6)
  const limit = panel(1.7, 1.7, 180, (c, W) => {
    c.clearRect(0, 0, W, W)
    c.fillStyle = coral; c.beginPath(); c.arc(W / 2, W / 2, W / 2, 0, 7); c.fill()
    c.fillStyle = cream; c.beginPath(); c.arc(W / 2, W / 2, W * 0.38, 0, 7); c.fill()
    text(c, '88', W / 2, W * 0.53, W * 0.42, ink)
  }, { transparent: true, side: THREE.DoubleSide })
  limit.position.set(-11.56, 3.2, 29.6); limit.rotation.y = -Math.PI / 2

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
    c.clearRect(0, 0, W, H)
    drawIcon(c, 'cake', W / 2, H / 2, H * 0.42, cream, 0.1)
    drawIcon(c, 'heart', W * 0.28, H / 2, H * 0.2, coral); drawIcon(c, 'heart', W * 0.72, H / 2, H * 0.2, coral)
  }, { transparent: true })
  cake.position.set(21.96, 2.6, -3.2); cake.rotation.y = -Math.PI / 2

  // Les Dents de la mer : le panneau d'affichage derrière le skatepark
  {
    const s = SPOTS.billboard
    for (const dx of [-6, 0, 6]) add(cyl(0.18, 0.18, 4), dark, s.x + dx, 2, s.z + 0.35)
    add(box(17, 6.4, 0.3), dark, s.x, 6.6, s.z + 0.2)
    const b = panel(16.4, 5.8, 70, (c, W, H) => {
      c.fillStyle = '#1c1238'; c.fillRect(0, 0, W, H)
      c.fillStyle = coral; c.beginPath(); c.arc(W * 0.8, H * 0.62, H * 0.24, 0, 7); c.fill()
      c.fillStyle = '#19e0ff'; c.beginPath(); c.moveTo(W * 0.3, H * 0.84); c.quadraticCurveTo(W * 0.48, H * 0.6, W * 0.58, H * 0.1); c.quadraticCurveTo(W * 0.56, H * 0.6, W * 0.66, H * 0.84); c.fill()
      c.fillStyle = teal; c.beginPath(); c.moveTo(0, H)
      for (let x = 0; x <= W; x += 8) c.lineTo(x, H * 0.76 + Math.sin(x / 38) * 11)
      c.lineTo(W, H); c.fill()
      drawIcon(c, 'bike', W * 0.16, H * 0.6, 44, yellow, 0.16)
    })
    b.position.set(s.x, 6.6, s.z + 0.03); b.rotation.y = Math.PI
  }

  // Enseignes : arcade, café, livreur de pizzas, vidéoclub
  const signs: [Icon, string, string][] = [['joystick', ink, yellow], ['cup', '#5a0c30', cream], ['pizza', '#0c3a2a', '#6dffb0'], ['tape', '#2a1470', coral]]
  signs.forEach(([name, bg, fg], i) => {
    const b = buildings[[0, 1, 2, 3][i]], x = (b.x0 + b.x1) / 2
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

  // L'épée dans la pierre, dans la clairière entre deux virages
  {
    const s = SPOTS.sword, y = terrainHeight(s.x, s.z)
    add(new THREE.DodecahedronGeometry(1.1).scale(1.2, 0.75, 1), std(0x3b4268), s.x, y + 0.3, s.z)
    const g = new THREE.Group()
    g.position.set(s.x, y + 1, s.z); g.rotation.z = 0.12; group.add(g)
    add(box(0.17, 1.5, 0.05), glowMat(NEON.cyan, 2.2), 0, 0.6, 0, g)
    const gold = std(0xf2b632, { metalness: 0.5, roughness: 0.3 })
    add(box(0.62, 0.1, 0.13), gold, 0, 1.38, 0, g); add(cyl(0.05, 0.05, 0.4, 8), std(0x7a2a22), 0, 1.62, 0, g); add(new THREE.SphereGeometry(0.09, 10, 8), gold, 0, 1.87, 0, g)
    const ray = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 1.9, 15, 20, 1, true), new THREE.MeshBasicMaterial({ color: NEON.cyan, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false, blending: THREE.AdditiveBlending }))
    ray.position.set(s.x, y + 7.5, s.z); group.add(ray)
    ticks.push((t) => { ray.material.opacity = 0.14 + Math.sin(t * 1.3) * 0.05 })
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
