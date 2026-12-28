import * as THREE from 'three'
import { graves, projects, type Project } from '../projects'
import { HOOP, RACK, SNAKE } from './games-ground'
import { buildings as b, GRAVES, SPOTS } from './layout'
import { DOCK_BORE } from './landing'
import { DOCKS } from './plan'
import { HIGH } from './streets'
import { drawIcon, type Icon } from './icons'
import { glow, glowMat } from './neon'
import { canvasTexture } from './texture'

interface Screen { x: number; y: number; z: number; ry: number; w: number; h: number; /** Hauteur du sol devant l'écran. */ ground: number; /** Distance de lecture. */ far?: number; /** Rayon de la zone de lecture. */ near?: number }
const mid = (i: number): [number, number] => [(b[i].x0 + b[i].x1) / 2, (b[i].z0 + b[i].z1) / 2]
const street = (i: number, y: number, w: number, h: number): Screen => ({ x: b[i].x0 - 0.12, y, z: mid(i)[1], ry: -Math.PI / 2, w, h, ground: 0 })
const SCREENS: Screen[] = [
  // Le studio : les projets sérieux, dans la première rue
  street(0, 4.4, 14, 6.4), street(4, 3.4, 13, 5),
  // Et plus loin dans le quartier, de part et d'autre de l'avenue sous le pont
  { x: b[1].x1 + 0.12, y: 4.4, z: mid(1)[1], ry: Math.PI / 2, w: 13, h: 5.6, ground: 0 }, street(5, 4, 13, 5),
  // Le port : la donnée, chaque projet sur sa pile de conteneurs
  ...[[64.6, 195.84], [85.6, 195.84], [-42.4, 194.84], [-19.4, 192.84]].map(([x, z]) => ({ x: x + DOCKS.x, y: 2.7, z: z + DOCKS.z, ry: Math.PI, w: 11.6, h: 4.6, ground: 0 })),
  // Celui-ci se cherche : une impasse du labyrinthe. Zone courte, pour que la fiche ne traverse pas les murs
  { x: DOCKS.x - 66.72, y: 1.3, z: DOCKS.z + 203.1, ry: -Math.PI / 2, w: 5.1, h: 2.1, ground: 0, far: 6, near: 4.8 },
  // Le quartier arcade, au bord du circuit : panneau de basket, écran au pied du serpent, façade de la rue des tuyaux, socle du Puissance 4
  { x: HOOP.board - 0.04, y: HIGH.y + 8.1, z: HOOP.z, ry: -Math.PI / 2, w: 14.6, h: 7.8, ground: HIGH.y, far: 33 },
  { x: SNAKE.screen.x, y: HIGH.y + SNAKE.screen.y, z: SNAKE.screen.z - 0.02, ry: Math.PI, w: SNAKE.screen.w, h: SNAKE.screen.h, ground: HIGH.y, near: 10.5 },
  { x: 217.2, y: HIGH.y + 4.2, z: 104.18, ry: Math.PI, w: 14, h: 5.2, ground: HIGH.y },
  { x: RACK.x - 0.76, y: HIGH.y + 3.2, z: RACK.z, ry: -Math.PI / 2, w: 11.4, h: 5.4, ground: HIGH.y },
  // Le grand immeuble de la place, l'ancienne arcade : ce site en façade, la boîte à outils derrière
  { x: mid(8)[0], y: 10.6, z: b[8].z1 + 0.12, ry: 0, w: 19, h: 7, ground: 6, far: 10, near: 11 }, { x: mid(8)[0], y: 9.6, z: b[8].z0 - 0.12, ry: Math.PI, w: 13, h: 5, ground: 6, far: 6, near: 7 },
]
/** Un panneau néon par quartier. */
const SIGNS: { text: string; icon: Icon; color: string; x: number; y: number; z: number; ry: number; w: number; h: number }[] = [
  { text: 'STUDIO', icon: 'bolt', color: '#b45cff', x: b[0].x0 - 0.12, y: 9.3, z: mid(0)[1], ry: -Math.PI / 2, w: 10, h: 2 },
  { text: 'DATA DOCK', icon: 'fish', color: '#19e0ff', x: DOCKS.x + 64.6, y: 6.5, z: DOCKS.z + 195.84, ry: Math.PI, w: 11.6, h: 2 },
  { text: 'DATA DOCK', icon: 'fish', color: '#19e0ff', x: DOCKS.x - 42.4, y: 6.5, z: DOCKS.z + 194.84, ry: Math.PI, w: 11.6, h: 2 },
  // L'avenue des docks : au-dessus du tunnel, puis la grande porte à l'entrée du quartier
  { text: 'DATA DOCK', icon: 'fish', color: '#19e0ff', x: (DOCK_BORE.x0 + DOCK_BORE.x1) / 2, y: 9.6, z: DOCK_BORE.z0 - 0.12, ry: Math.PI, w: 17.4, h: 3 },
  { text: 'DATA DOCK', icon: 'fish', color: '#19e0ff', x: 166.5, y: 10.6, z: 200, ry: -Math.PI / 2, w: 17, h: 3 },
  // Au bas de la rue qui monte au quartier arcade
  { text: 'ARCADE', icon: 'joystick', color: '#ff2e74', x: 122.38, y: 8.6, z: 103, ry: -Math.PI / 2, w: 8.6, h: 2 },
]
const areas = [
  ...SCREENS.map((s, i) => ({ project: projects[i], x: s.x + Math.sin(s.ry) * (s.far ?? 8), z: s.z + Math.cos(s.ry) * (s.far ?? 8), y: s.ground, r: s.near ?? 9, screen: s as Screen | null })),
  ...GRAVES.map((g, i) => ({ project: graves[i] as Project, x: g.x, z: g.z - 2, y: 0, r: 2.9, screen: null })),
]
/** Le projet devant lequel se trouve le vélo, et son écran si c'en est un. */
export function projectAt(x: number, y: number, z: number) {
  let best: (typeof areas)[number] | null = null, near = Infinity
  for (const a of areas) {
    const d = Math.hypot(x - a.x, z - a.z)
    if (d < a.r && d < near && y > a.y - 1.5 && y < a.y + 5) { best = a; near = d }
  }
  return best
}

type C = CanvasRenderingContext2D
/** Dessine l'illustration dans un carré centré, tout de suite ou dès que ses images sont chargées. */
function art(p: Project, c: C, x: number, y: number, half: number, done: () => void) {
  if (p.draw) { c.save(); c.translate(x, y); c.scale(half, half); p.draw(c); c.restore() }
  if (!p.images) return
  Promise.all(p.images.map(([src]) => { const i = new Image(); i.src = src; return i.decode().then(() => i) })).then((list) => {
    list.forEach((img, i) => {
      const [, ix, iy, size] = p.images![i], k = (size * half) / Math.max(img.width, img.height)
      c.drawImage(img, x + ix * half - (img.width * k) / 2, y + iy * half - (img.height * k) / 2, img.width * k, img.height * k)
    })
    // Un voile sur les images : les blancs purs déclencheraient le halo et mangeraient les couleurs
    c.save(); c.globalCompositeOperation = 'source-atop'; c.fillStyle = 'rgba(8,10,20,.24)'; c.fillRect(x - half, y - half, half * 2, half * 2); c.restore()
    done()
  }).catch(() => {}) // image absente : l'écran garde son nom et son texte
}
function fit(c: C, text: string, font: (px: number) => string, px: number, max: number) {
  c.font = font(px)
  const w = c.measureText(text).width
  if (w > max) c.font = font((px * max) / w)
}
const bungee = (px: number) => `${px}px Bungee`, chakra = (px: number) => `600 ${px}px "Chakra Petch"`

/** Les écrans géants, un par projet, et le petit cimetière. */
export function projectScreens() {
  const group = new THREE.Group(), time = { value: 0 }
  SCREENS.forEach((s, i) => {
    const p = projects[i], k = Math.max(72, 800 / s.w), W = Math.round(s.w * k), H = Math.round(s.h * k)
    const map: THREE.CanvasTexture = canvasTexture(W, H, (c) => {
      c.fillStyle = '#080a14'; c.fillRect(0, 0, W, H)
      const g = c.createRadialGradient(H * 0.5, H / 2, 0, H * 0.5, H / 2, W * 0.75)
      g.addColorStop(0, p.accent + '38'); g.addColorStop(1, p.accent + '00'); c.fillStyle = g; c.fillRect(0, 0, W, H)
      const left = H * 0.98, room = W - left - H * 0.12
      c.textBaseline = 'alphabetic'
      if (p.lines) {
        c.fillStyle = p.accent; fit(c, p.name, bungee, H * 0.2, room); c.fillText(p.name, left, H * 0.29)
        c.fillStyle = '#d8f7ff'; p.lines.forEach((l, i) => { fit(c, l, chakra, H * 0.085, room); c.fillText(l, left, H * (0.45 + i * 0.125)) })
        c.fillStyle = '#f4e52e'; fit(c, p.tag, chakra, H * 0.085, room); c.fillText(p.tag, left, H * 0.87)
      } else {
        c.fillStyle = p.accent; fit(c, p.name, bungee, H * 0.25, room); c.fillText(p.name, left, H * 0.53)
        c.fillStyle = '#b9d6e2'; fit(c, p.tag, chakra, H * 0.115, room); c.fillText(p.tag, left, H * 0.71)
      }
      c.strokeStyle = p.accent; c.lineWidth = 8; c.strokeRect(4, 4, W - 8, H - 8)
      art(p, c, H * 0.5, H / 2, H * 0.36, () => { map.needsUpdate = true })
    })
    const m = new THREE.ShaderMaterial({
      uniforms: { map: { value: map }, t: time, k: { value: i * 1.7 }, h: { value: s.h } },
      vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      // Balayage et petit décrochage de temps en temps ; jamais de flash plein écran.
      fragmentShader: `uniform sampler2D map; uniform float t, k, h; varying vec2 u;
        void main(){ float g = step(.97, fract(t * .07 + k)); float row = floor(u.y * h * 2.);
          vec2 p = u; p.x += g * (fract(sin(row * 91.7 + floor(t * 9.)) * 437.) - .5) * .05;
          vec3 c = vec3(texture2D(map, p + vec2(.004 * g, 0.)).r, texture2D(map, p).g, texture2D(map, p - vec2(.004 * g, 0.)).b);
          c *= 1. + .06 * sin(u.y * h * 40.) + .15 * smoothstep(.06, 0., abs(fract(u.y + t * .12 + k) - .5));
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    })
    const o = new THREE.Mesh(new THREE.PlaneGeometry(s.w, s.h), m)
    o.position.set(s.x, s.y, s.z); o.rotation.y = s.ry
    group.add(o)
  })

  for (const g of SIGNS) {
    const W = Math.round(g.w * 60), H = Math.round(g.h * 60)
    const face = canvasTexture(W, H, (c) => {
      c.fillStyle = '#080a14'; c.fillRect(0, 0, W, H)
      c.strokeStyle = c.fillStyle = g.color; c.lineWidth = 7; c.strokeRect(5, 5, W - 10, H - 10)
      drawIcon(c, g.icon, H * 0.62, H / 2, H * 0.3, g.color)
      c.textBaseline = 'middle'; fit(c, g.text, bungee, H * 0.56, W - H * 1.45); c.fillText(g.text, H * 1.12, H * 0.53)
    })
    const o = new THREE.Mesh(new THREE.PlaneGeometry(g.w, g.h), new THREE.MeshBasicMaterial({ map: face, color: new THREE.Color(1.5, 1.5, 1.5), side: THREE.DoubleSide }))
    o.position.set(g.x, g.y, g.z); o.rotation.y = g.ry
    group.add(o)
  }

  // Le grand panneau du skatepark indique les trois quartiers et le départ du circuit. Face au sud : l'est est à gauche.
  {
    const w = 16.4, h = 5.8, W = 1180, H = 418
    const map = canvasTexture(W, H, (c) => {
      c.fillStyle = '#080a14'; c.fillRect(0, 0, W, H)
      const rows: [string, Icon, string, number][] = [['DATA DOCK', 'fish', '#19e0ff', -Math.PI / 3], ['STUDIO', 'bolt', '#b45cff', -Math.PI / 2], ['ARCADE', 'joystick', '#ff2e74', -Math.PI / 2], ['MONACO F1', 'flag', '#ffe14d', Math.PI / 6]]
      c.textBaseline = 'middle'
      rows.forEach(([text, icon, color, turn], i) => {
        const y = 62 + i * 98
        c.save(); c.translate(130, y); c.rotate(turn); c.strokeStyle = color; c.lineWidth = 13; c.lineCap = c.lineJoin = 'round'
        c.beginPath(); c.moveTo(0, 34); c.lineTo(0, -34); c.moveTo(-26, -8); c.lineTo(0, -34); c.lineTo(26, -8); c.stroke(); c.restore()
        drawIcon(c, icon, 280, y, 35, color)
        c.fillStyle = color; c.font = bungee(74); c.fillText(text, 370, y + 4)
      })
      c.strokeStyle = '#d8f7ff'; c.lineWidth = 8; c.strokeRect(4, 4, W - 8, H - 8)
    })
    const o = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.3, 1.3, 1.3) }))
    o.position.set(SPOTS.billboard.x, 5.4, SPOTS.billboard.z + 0.03); o.rotation.y = Math.PI
    group.add(o)
  }

  // Le cimetière : pour chaque projet, une stèle un peu penchée, un liseré et une lueur
  const stone = new THREE.MeshStandardMaterial({ color: 0x2b2f4a, roughness: 0.85 })
  const shape = new THREE.Shape().moveTo(-1.1, 0).lineTo(-1.1, 1.6).absarc(0, 1.6, 1.1, Math.PI, 0, true).lineTo(1.1, 0).closePath()
  const slab = new THREE.ExtrudeGeometry(shape, { depth: 0.36, bevelEnabled: false, curveSegments: 20 }).translate(0, 0, -0.18)
  const rim = new THREE.CatmullRomCurve3(shape.getPoints(20).slice(0, -1).map((q) => new THREE.Vector3(q.x, q.y, 0.2)), false, 'catmullrom', 0.01)
  GRAVES.forEach((g, i) => {
    const p = graves[i], o = new THREE.Group()
    o.position.set(g.x, 0, g.z); o.rotation.set(0, Math.PI, [0.05, -0.07, 0.03][i % 3]); group.add(o)
    const s = new THREE.Mesh(slab, stone); s.castShadow = s.receiveShadow = true
    const tex: THREE.CanvasTexture = canvasTexture(400, 480, (c) => {
      c.textAlign = 'center'; art(p, c, 200, 150, 78, () => { tex.needsUpdate = true })
      c.fillStyle = '#d8f7ff'; fit(c, p.name, bungee, 56, 350); c.fillText(p.name, 200, 320)
      c.fillStyle = p.accent; c.font = chakra(50); c.fillText(p.year, 200, 390)
    })
    const face = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.4), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }))
    face.position.set(0, 1.32, 0.19)
    const halo = new THREE.Mesh(new THREE.CircleGeometry(2.6, 32).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, uniforms: { c: { value: glow(p.accent, 0.8) } },
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 c; varying vec2 u; void main(){ float d = max(0., 1. - length(u)); gl_FragColor = vec4(c * d * d, 1.); }',
    }))
    halo.position.set(0, 0.04, 1); halo.rotation.z = -o.rotation.z // la lueur reste à plat au sol
    o.add(s, face, halo, new THREE.Mesh(new THREE.TubeGeometry(rim, 60, 0.03, 6), glowMat(p.accent, 1.6)))
  })
  return { group, tick(t: number) { time.value = t } }
}
