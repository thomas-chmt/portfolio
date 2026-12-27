import * as THREE from 'three'
import type { BikePhysics } from '../bike/physics'
import { drawIcon, type Icon } from './icons'
import { mergeStatic } from './merge'
import { glow, glowMat, NEON, tubes, type Line, type P3 } from './neon'
import { BENCHES, CANOPY, DOOR, GATES, NICHES, ROOMS, STATIONS, SUB, WAYS, wayHeight, type Style } from './subway-ground'
import { CARS, DECK, HALF, Subway, WAGON } from './subway-train'
import { ROOF } from './terrain'
import { canvasTexture } from './texture'

const TINT: Record<Style, number> = { lake: 0x8fd8ff, city: NEON.pink, line: NEON.violet, port: NEON.cyan, way: NEON.violet }
/** La couleur de chaque bouche, dans l'ordre de `WAYS`. */
const MOUTH = [NEON.pink, NEON.cyan, 0x8fd8ff]
const css = (c: number) => '#' + new THREE.Color(c).getHexString()
type Pt = [number, number]

/** Carrelage de station, ou béton de tunnel : une image pour 4 m de mur sur toute la hauteur. */
function wallPaint(style: Style) {
  const W = 512, H = 960, tint = css(TINT[style]), y = (m: number) => H - (m / SUB.clear) * H
  const t = canvasTexture(W, H, (c) => {
    if (style === 'line' || style === 'way') {
      c.fillStyle = '#20264a'; c.fillRect(0, 0, W, H)
      c.strokeStyle = '#141936'; c.lineWidth = 6; for (const m of [2.5, 5]) { c.beginPath(); c.moveTo(0, y(m)); c.lineTo(W, y(m)); c.stroke() }
      c.strokeRect(0, 0, W, H)
      c.fillStyle = '#2f376a'; c.fillRect(0, y(1), W, y(0) - y(1))
      return
    }
    c.fillStyle = '#141a36'; c.fillRect(0, 0, W, H)
    // Carreaux biseautés, posés en quinconce
    for (let j = 0; j < 30; j++) for (let i = -1; i < 8; i++) {
      c.fillStyle = (i * 7 + j * 3) % 5 ? '#6d79ad' : '#7b88bd'; c.fillRect(i * 64 + (j % 2) * 32 + 2, j * 32 + 2, 60, 28)
      c.fillStyle = 'rgba(220,235,255,.22)'; c.fillRect(i * 64 + (j % 2) * 32 + 2, j * 32 + 2, 60, 4)
    }
    c.fillStyle = tint; c.globalAlpha = 0.85; c.fillRect(0, y(1.7), W, 62); c.globalAlpha = 1
    c.fillStyle = '#0c1024'; c.fillRect(0, y(1.7) + 24, W, 14); c.fillRect(0, y(0.35), W, H - y(0.35)); c.fillRect(0, 0, W, y(6.7))
    c.fillStyle = tint; for (let i = 0; i < 8; i++) { c.beginPath(); c.moveTo(i * 64 + 10, y(6.85)); c.lineTo(i * 64 + 32, y(7.25)); c.lineTo(i * 64 + 54, y(6.85)); c.fill() }
  })
  t.wrapS = THREE.RepeatWrapping
  return t
}

/** L'emblème : une rame de face, dessinée pour cette map. */
function emblem(c: CanvasRenderingContext2D, x: number, y: number, s: number, color: string) {
  c.save(); c.translate(x, y); c.scale(s, s); c.strokeStyle = c.fillStyle = color; c.lineWidth = 0.13; c.lineCap = c.lineJoin = 'round'
  c.beginPath(); c.roundRect(-0.62, -0.85, 1.24, 1.35, 0.32); c.stroke()
  c.beginPath(); c.roundRect(-0.38, -0.58, 0.76, 0.5, 0.1); c.fill()
  for (const k of [-1, 1]) { c.beginPath(); c.arc(k * 0.33, 0.2, 0.11, 0, 7); c.fill(); c.beginPath(); c.moveTo(k * 0.35, 0.55); c.lineTo(k * 0.7, 0.92); c.stroke() }
  c.beginPath(); c.moveTo(-0.45, 0.76); c.lineTo(0.45, 0.76); c.stroke(); c.restore()
}

/** Le métro : les galeries, les stations, les trois bouches et la rame. */
export class SubwayView {
  readonly group = new THREE.Group()
  readonly trains: Subway
  /** Sous terre : visible seulement d'en bas, ou près d'une bouche. */
  private deep = new THREE.Group()
  private mouths = new THREE.Group()
  private rame = new THREE.Group()
  private edge = glowMat(NEON.cyan, 1.5)
  private bars = glowMat(0xff2340, 2)
  private arrows = glowMat(0x4dff9a, 1.6)
  private calm = glow(NEON.acid, 1.3)
  private red = glow(0xff2340, 2.4)
  private go = glow(0x4dff9a, 1.8)
  private no = glow(0xff2340, 1.2)
  private time = 0

  constructor(bike: BikePhysics) {
    this.trains = new Subway(bike)
    this.group.add(this.deep, this.mouths)
    this.deep.add(this.rame)
    const fixed = new THREE.Group(), lines: Line[] = []
    this.shell(); this.track(fixed, lines); this.stations(fixed, lines); this.deep.add(mergeStatic(fixed), tubes(lines))
    this.entrances(); this.train()
  }

  update(b: BikePhysics, dt: number) {
    this.trains.update(b, dt)
    this.time += dt
    const surface = b.y > -1, dist = Math.min(...WAYS.map((w) => Math.hypot(b.x - (w.x0 + w.x1) / 2, b.z - w.top)))
    this.deep.visible = !surface || dist < 70
    this.mouths.visible = dist < 420
    if (!this.deep.visible) return
    const t = this.trains.train, blink = Math.sin(this.time * 9) > 0, open = t.open
    this.rame.visible = !t.away
    this.rame.position.set(SUB.axis, SUB.bed, t.z); this.rame.rotation.y = t.dir > 0 ? 0 : Math.PI
    this.edge.color.copy(t.alert && blink ? this.red : this.calm)
    this.arrows.color.copy(open ? this.go : this.no).multiplyScalar(open && blink ? 1.5 : 1)
  }

  private std(color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra }) }
  private box(parent: THREE.Object3D, m: THREE.Material, x: Pt, y: Pt, z: Pt) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]), m)
    o.position.set((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2); parent.add(o)
    return o
  }

  /** Sols, murs et plafonds, case par case sur la grille de 1 m : exactement le volume de la physique, sans fente. */
  private shell() {
    interface Cell { style: Style; floor: (z: number) => number; roof: (z: number) => number; pit: boolean }
    const cells = new Map<string, Cell>(), id = (x: number, z: number) => `${x},${z}`
    for (const r of ROOMS) for (let x = r.x0; x < r.x1; x++) for (let z = r.z0; z < r.z1; z++) {
      const f = x < SUB.track ? SUB.bed : SUB.floor
      cells.set(id(x, z), { style: r.style, floor: () => f, roof: () => SUB.roof, pit: false })
    }
    for (const w of WAYS) for (let x = w.x0; x < w.x1; x++) for (let z = Math.min(w.top, w.foot); z < Math.max(w.top, w.foot); z++) {
      const pit = z + 0.5 > Math.min(w.open, w.top) && z + 0.5 < Math.max(w.open, w.top)
      cells.set(id(x, z), { style: 'way', floor: (k) => wayHeight(w, k), roof: pit ? () => w.y : (k) => Math.min(ROOF, wayHeight(w, k) + SUB.clear), pit })
    }
    const lots = new Map<string, { pos: number[]; uv: number[] }>()
    const quad = (name: string, p: P3[], uv: Pt[]) => {
      if (!lots.has(name)) lots.set(name, { pos: [], uv: [] })
      const l = lots.get(name)!
      for (const i of [0, 1, 2, 0, 2, 3]) { l.pos.push(...p[i]); l.uv.push(...uv[i]) }
    }
    for (const [key, c] of cells) {
      const [x, z] = key.split(',').map(Number), f0 = c.floor(z), f1 = c.floor(z + 1), r0 = c.roof(z), r1 = c.roof(z + 1)
      const flat: Pt[] = [[x / 4, z / 4], [x / 4, (z + 1) / 4], [(x + 1) / 4, (z + 1) / 4], [(x + 1) / 4, z / 4]]
      quad(x < SUB.track ? 'bed' : c.style === 'line' || c.style === 'way' ? 'floor' : 'deck', [[x, f0, z], [x, f1, z + 1], [x + 1, f1, z + 1], [x + 1, f0, z]], flat)
      if (!c.pit) quad('roof', [[x, r0, z], [x + 1, r0, z], [x + 1, r1, z + 1], [x, r1, z + 1]], flat)
      // Un mur vers chaque voisine fermée ; vers une voisine ouverte, juste la marche ou le linteau
      for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
        if (dx > 0 && x + 1 === -66) continue // la salle d'arcade
        const n = cells.get(id(x + dx, z + dz))
        const a: Pt = dx ? [x + (dx > 0 ? 1 : 0), z] : [x, z + (dz > 0 ? 1 : 0)], b: Pt = dx ? [a[0], z + 1] : [x + 1, a[1]]
        const wall = (la: number, ha: number, lb: number, hb: number) => {
          if (ha - la < 0.005 && hb - lb < 0.005) return
          const u = (p: Pt) => (dx ? p[1] : p[0]) / 4, v = (y: number, p: Pt) => (y - c.floor(p[1])) / SUB.clear
          quad(`wall-${c.style}`, [[a[0], la, a[1]], [b[0], lb, b[1]], [b[0], hb, b[1]], [a[0], ha, a[1]]], [[u(a), v(la, a)], [u(b), v(lb, b)], [u(b), v(hb, b)], [u(a), v(ha, a)]])
        }
        const fa = c.floor(a[1]), fb = c.floor(b[1]), ra = c.roof(a[1]), rb = c.roof(b[1])
        // Les deux bouts de la voie s'ouvrent sur le tunnel noir
        if (!n && dz && x < SUB.track) { wall(SUB.bed + 6, ra, SUB.bed + 6, rb); continue }
        if (!n) { wall(fa, ra, fb, rb); continue }
        wall(fa, Math.max(fa, n.floor(a[1])), fb, Math.max(fb, n.floor(b[1])))
        wall(Math.min(ra, n.roof(a[1])), ra, Math.min(rb, n.roof(b[1])), rb)
      }
    }
    const slabs = canvasTexture(256, 256, (c) => {
      c.fillStyle = '#5b6696'; c.fillRect(0, 0, 256, 256); c.fillStyle = '#4b5585'
      for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) if ((i + j) % 2) c.fillRect(i * 64, j * 64, 64, 64)
      c.strokeStyle = '#2a315a'; c.lineWidth = 3; for (let i = 0; i <= 4; i++) { c.strokeRect(i * 64, -5, 64, 266); c.strokeRect(-5, i * 64, 266, 64) }
    })
    slabs.wrapS = slabs.wrapT = THREE.RepeatWrapping
    for (const [name, l] of lots) {
      const g = new THREE.BufferGeometry()
      g.setAttribute('position', new THREE.Float32BufferAttribute(l.pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(l.uv, 2)); g.computeVertexNormals()
      const lit = (map: THREE.Texture, k: number) => this.std(0xffffff, { map, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: k, side: THREE.DoubleSide })
      const m = name === 'deck' ? lit(slabs, 0.3) : name.startsWith('wall') ? lit(wallPaint(name.slice(5) as Style), name.endsWith('line') || name.endsWith('way') ? 0.6 : 0.42)
        : this.std(name === 'floor' ? 0x2a3156 : 0x161b38, { emissive: name === 'floor' ? 0x141a3a : 0x0a0d20, side: THREE.DoubleSide, roughness: name === 'floor' ? 0.45 : 0.95 })
      const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true
      this.deep.add(o)
    }
  }

  /** Rails, traverses, bord du quai, et les deux tunnels fermés par des barreaux de lumière. */
  private track(fixed: THREE.Group, lines: Line[]) {
    const { axis, bed, z0, z1, tube, x0, track } = SUB, steel = this.std(0x8d99c8, { metalness: 0.7, roughness: 0.3 }), wood = this.std(0x2c2548, { roughness: 0.9 }), black = new THREE.MeshBasicMaterial({ color: 0x02030a, side: THREE.DoubleSide })
    for (const s of [-1, 1]) this.box(fixed, steel, [axis + s * 1.1 - 0.05, axis + s * 1.1 + 0.05], [bed, bed + 0.12], [z0 - tube, z1 + tube])
    const n = Math.floor((z1 - z0) / 1.6), ties = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 0.06, 0.4), wood, n), o = new THREE.Object3D()
    for (let i = 0; i < n; i++) { o.position.set(axis, bed + 0.03, z0 + 0.8 + i * 1.6); o.updateMatrix(); ties.setMatrixAt(i, o.matrix) }
    ties.computeBoundingSphere(); this.deep.add(ties)
    for (const r of STATIONS) this.box(this.deep, this.edge, [track + 0.04, track + 0.24], [SUB.floor - 0.02, SUB.floor + 0.02], [r.z0, r.z1])
    const bars = new THREE.Group()
    for (const [z, s] of [[z0, -1], [z1, 1]]) {
      const end = z + s * tube, lo = Math.min(z, end), hi = Math.max(z, end), top = bed + 6
      const tunnel = this.box(this.deep, black, [x0, track], [bed - 0.01, top], [lo, hi])
      const idx = tunnel.geometry.index!, keep: number[] = [], normal = tunnel.geometry.attributes.normal
      for (let i = 0; i < idx.count; i += 3) if (normal.getZ(idx.getX(i)) !== -s) keep.push(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2))
      tunnel.geometry.setIndex(keep); tunnel.geometry.clearGroups() // ouvert du côté de la station
      const arch = (q: number, color: THREE.Color, w: number) => lines.push({ a: [x0 + 0.1, bed, q], b: [x0 + 0.1, top - 0.1, q], color, w }, { a: [x0 + 0.1, top - 0.1, q], b: [track - 0.1, top - 0.1, q], color, w }, { a: [track - 0.1, top - 0.1, q], b: [track - 0.1, bed, q], color, w })
      for (let k = 6; k < tube - 4; k += 8) arch(z + s * k, glow(NEON.violet, 0.7), 0.08)
      const q = z - s * 0.06
      arch(q, this.red, 0.16)
      for (let y = 0.7; y < 5.6; y += 0.8) this.box(bars, this.bars, [x0 + 0.1, track - 0.1], [bed + y - 0.025, bed + y + 0.025], [q - 0.025, q + 0.025])
    }
    this.deep.add(mergeStatic(bars))
    // Le tunnel : une arche tous les 8 m, de la couleur d'une station vers celle de la suivante, et une veilleuse verte par niche
    const tones = STATIONS.map((r) => glow(TINT[r.style], 1.1))
    for (const r of ROOMS) {
      if (r.style !== 'line') continue
      const top = SUB.roof - 0.1, niche = r.x0 !== x0, from = r.z0 < STATIONS[1].z0 ? 0 : 1
      if (niche) { lines.push({ a: [track - 0.06, SUB.floor + 3, r.z0 + 0.4], b: [track - 0.06, SUB.floor + 3, r.z1 - 0.4], color: this.go, w: 0.14 }); continue }
      for (let z = r.z0 + 4; z < r.z1; z += 8) {
        const color = tones[from].clone().lerp(tones[from + 1], (z - r.z0) / (r.z1 - r.z0))
        lines.push({ a: [x0 + 0.08, bed, z], b: [x0 + 0.08, top, z], color, w: 0.08 }, { a: [x0 + 0.08, top, z], b: [track - 0.08, top, z], color, w: 0.08 })
        if (!NICHES.some((n) => z >= n.z0 && z <= n.z1)) lines.push({ a: [track - 0.08, top, z], b: [track - 0.08, bed, z], color, w: 0.08 })
      }
      for (let z = r.z0 + 8; z < r.z1; z += 24) lines.push({ a: [axis, top, z - 1.5], b: [axis, top, z + 1.5], color: glow(0xffc37a, 1.5), w: 0.16 })
    }
    // Deux files de lampes au plafond, et deux lignes le long du mur, côté voie
    for (const r of STATIONS) for (let z = r.z0 + 3; z < r.z1 - 3; z += 6) for (const x of [axis, -76]) lines.push({ a: [x, SUB.roof - 0.12, z], b: [x, SUB.roof - 0.12, z + 4], color: glow(x === axis ? NEON.cyan : 0xd8e6ff, 1.5), w: 0.18 })
    for (const r of STATIONS) for (const y of [3.4, 6.5]) lines.push({ a: [x0 + 0.06, SUB.floor + y, r.z0], b: [x0 + 0.06, SUB.floor + y, r.z1], color: glow(TINT[r.style], 1.5), w: 0.09 })
  }

  private stations(fixed: THREE.Group, lines: Line[]) {
    const F = SUB.floor, R = SUB.roof, steel = this.std(0x2b3360, { metalness: 0.4 }), seat = this.std(0x7a3fd0, { emissive: 0x4a1f90, emissiveIntensity: 0.6 }), dark = this.std(0x0c1024)
    for (const [bx0, bx1, z0, z1, h] of BENCHES) {
      this.box(fixed, seat, [bx0, bx1], [F + h - 0.12, F + h], [z0, z1]); this.box(fixed, seat, [bx1 - 0.08, bx1 + 0.02], [F + h + 0.15, F + h + 0.7], [z0, z1])
      for (const z of [z0 + 0.4, z1 - 0.5]) this.box(fixed, steel, [bx1 - 0.5, bx1], [F, F + h - 0.12], [z, z + 0.1])
      for (const z of [z0 + 0.4, z1 - 0.5]) this.box(fixed, steel, [bx1 - 0.06, bx1], [F + h, F + h + 0.15], [z, z + 0.1])
    }
    // Tourniquets : des bornes basses, et un passage large au milieu
    const mark = glowMat(0x4dff9a, 1.6)
    for (const [x0, x1, z0, z1, h] of GATES) { this.box(fixed, steel, [x0, x1], [F, F + h], [z0, z1]); this.box(fixed, mark, [x0 + 0.15, x1 - 0.15], [F + h, F + h + 0.04], [z0 + 0.12, z1 - 0.12]) }
    // Le cadre de l'ouverture vers la salle d'arcade, vu des deux côtés
    const acid = glow(NEON.acid, 2), d0 = DOOR.z0 - 0.1, d1 = DOOR.z1 + 0.1
    for (const x of [-67.06, -65.9]) lines.push({ a: [x, F, d0], b: [x, R + 0.06, d0], color: acid, w: 0.16 }, { a: [x, R + 0.06, d0], b: [x, R + 0.06, d1], color: acid, w: 0.16 }, { a: [x, R + 0.06, d1], b: [x, F, d1], color: acid, w: 0.16 })
    // Le nom de chaque station est une image, en grand sur le mur d'en face, au-dessus de la voie
    const sign = (icon: Icon, tint: number, at: number[]) => {
      const map = canvasTexture(768, 256, (c) => {
        c.fillStyle = '#080a14'; c.fillRect(0, 0, 768, 256); c.strokeStyle = css(tint); c.lineWidth = 10; c.strokeRect(8, 8, 752, 240)
        emblem(c, 150, 122, 86, '#d8f7ff'); drawIcon(c, icon, 384, 128, 84, css(tint)); emblem(c, 618, 122, 86, '#d8f7ff')
      })
      const m = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.4, 1.4, 1.4) })
      for (const z of at) { const o = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 2.2), m); o.position.set(SUB.x0 + 0.08, F + 5, z); o.rotation.y = Math.PI / 2; this.deep.add(o) }
    }
    sign('flake', TINT.lake, [-467, -449]); sign('house', TINT.city, [-72, -54]); sign('fish', TINT.port, [111, 128])
    // Le plan de la ligne : trois arrêts, trois images
    const plan = canvasTexture(900, 300, (c) => {
      c.fillStyle = '#d8e6ff'; c.fillRect(0, 0, 900, 300); c.strokeStyle = '#5a2bb8'; c.lineWidth = 22; c.beginPath(); c.moveTo(120, 215); c.lineTo(780, 215); c.stroke()
      for (const [x, i, k] of [[120, 'flake', '#2f6fc0'], [450, 'house', '#c01a56'], [780, 'fish', '#0b7f96']] as [number, Icon, string][]) { c.fillStyle = '#fff'; c.beginPath(); c.arc(x, 215, 26, 0, 7); c.fill(); c.strokeStyle = '#12162a'; c.lineWidth = 10; c.stroke(); drawIcon(c, i, x, 100, 62, k) }
    })
    const paper = new THREE.MeshStandardMaterial({ map: plan, emissive: 0xffffff, emissiveMap: plan, emissiveIntensity: 0.4 })
    for (const [x, z] of [[-54, -463], [-67, 116.6], [-61, -69.5]]) { this.box(fixed, steel, [x - 0.06, x], [F + 2.2, F + 3.8], [z - 2.3, z + 2.3]); const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.46), paper); m.position.set(x - 0.08, F + 3, z); m.rotation.y = -Math.PI / 2; this.deep.add(m) }
    // Distributeurs, encastrés dans le mur
    for (const [x, z, c] of [[-67, 106.5, NEON.pink], [-54, -470, NEON.cyan], [-61, -58, NEON.cyan]]) {
      this.box(fixed, dark, [x - 0.12, x], [F, F + 2.4], [z - 0.8, z + 0.8]); this.box(fixed, glowMat(c, 1.2), [x - 0.16, x - 0.12], [F + 0.8, F + 2.1], [z - 0.6, z + 0.3])
      for (let i = 0; i < 3; i++) this.box(fixed, dark, [x - 0.19, x - 0.15], [F + 1 + i * 0.4, F + 1.06 + i * 0.4], [z - 0.6, z + 0.3])
    }

    // Clin d'œil : un mur de brique, et un chariot à bagages à moitié passé au travers
    {
      const x = -65, z = STATIONS[1].z0, brick = canvasTexture(256, 512, (c) => { c.fillStyle = '#2a1420'; c.fillRect(0, 0, 256, 512); for (let j = 0; j < 16; j++) for (let i = -1; i < 4; i++) { c.fillStyle = (i + j * 3) % 4 ? '#a04a3c' : '#8a3a34'; c.fillRect(i * 85 + (j % 2) * 42 + 3, j * 32 + 3, 79, 26) } })
      this.box(fixed, new THREE.MeshStandardMaterial({ map: brick, emissive: 0xffffff, emissiveMap: brick, emissiveIntensity: 0.35, roughness: 0.9 }), [x - 1.8, x + 1.8], [F, R], [z, z + 0.08])
      const brass = this.std(0xc79a4a, { metalness: 0.6, roughness: 0.3 }), trunk = this.std(0x7a3a1c, { emissive: 0x3a1a0c }), y = F + 0.35, f = z + 0.08
      this.box(fixed, brass, [x - 0.55, x + 0.55], [y, y + 0.08], [f, f + 0.9])
      for (const s of [-0.5, 0.5]) { this.box(fixed, brass, [x + s - 0.03, x + s + 0.03], [y, y + 1.15], [f + 0.84, f + 0.9]); const w = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 14).rotateZ(Math.PI / 2), dark); w.position.set(x + s, F + 0.17, f + 0.7); fixed.add(w) }
      this.box(fixed, brass, [x - 0.55, x + 0.55], [y + 1.1, y + 1.17], [f + 0.84, f + 0.9])
      this.box(fixed, trunk, [x - 0.45, x + 0.45], [y + 0.08, y + 0.6], [f, f + 0.7]); this.box(fixed, this.std(0x2f5a8a, { emissive: 0x142a44 }), [x - 0.35, x + 0.35], [y + 0.6, y + 0.95], [f, f + 0.55])
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 12, 1, true), new THREE.MeshBasicMaterial({ color: glow(0xffd98a, 1.1), wireframe: true })); cage.position.set(x, y + 1.16, f + 0.28); this.deep.add(cage)
      const owl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10).scale(1, 1.4, 1), this.std(0xf2f6ff, { emissive: 0x8a92b8, emissiveIntensity: 0.5 })); owl.position.set(x, y + 1.13, f + 0.28); fixed.add(owl)
    }
  }

  /** Les trois bouches : marquise, emblème lumineux, globes verts, et des arches jusqu'au quai. */
  private entrances() {
    const fixed = new THREE.Group(), lines: Line[] = [], ribs: Line[] = [], steel = this.std(0x222845, { metalness: 0.4 }), roof = this.std(0x1f5a52, { metalness: 0.3, emissive: 0x0b2a28 })
    const globe = glowMat(0x4dff9a, 1.5)
    const face = canvasTexture(768, 320, (c) => {
      c.fillStyle = '#080a14'; c.fillRect(0, 0, 768, 320); c.strokeStyle = '#4dff9a'; c.lineWidth = 14; c.strokeRect(12, 12, 744, 296)
      emblem(c, 384, 156, 118, '#4dff9a')
      c.strokeStyle = '#d8f7ff'; c.lineWidth = 20; c.lineCap = c.lineJoin = 'round'
      for (const x of [140, 628]) for (const y of [110, 170]) { c.beginPath(); c.moveTo(x - 46, y); c.lineTo(x, y + 44); c.lineTo(x + 46, y); c.stroke() }
    })
    const bright = new THREE.MeshBasicMaterial({ map: face, color: new THREE.Color(1.5, 1.5, 1.5) })
    WAYS.forEach((w, i) => {
      const c = CANOPY[i], cx = (c.x0 + c.x1) / 2, tint = MOUTH[i]
      this.box(fixed, roof, [c.x0, c.x1], [c.y, c.y + 0.4], [c.z0, c.z1])
      for (const [x, z] of c.posts) this.box(fixed, steel, [x - 0.2, x + 0.2], [w.y, c.y], [z - 0.2, z + 0.2])
      const y = c.y + 0.2, at = (x: number, z: number): P3 => [x, y, z]
      lines.push({ a: at(c.x0 - 0.02, c.z0), b: at(c.x0 - 0.02, c.z1), color: glow(tint, 2), w: 0.12 }, { a: at(c.x1 + 0.02, c.z0), b: at(c.x1 + 0.02, c.z1), color: glow(tint, 2), w: 0.12 }, { a: at(c.x0, c.z1 + 0.02), b: at(c.x1, c.z1 + 0.02), color: glow(tint, 2), w: 0.12 })
      this.box(fixed, steel, [cx - 3.7, cx + 3.7], [c.y + 0.4, c.y + 3.5], [c.z1 - 0.5, c.z1 - 0.2])
      const s = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3), bright); s.position.set(cx, c.y + 1.95, c.z1 - 0.18); this.mouths.add(s)
      // Globes verts posés sur le bout des parapets
      for (const x of [w.x0 - (i === 1 ? 0.5 : 0.2), w.x1 + (i === 2 ? 0.2 : 0.5)]) {
        this.box(fixed, steel, [x - 0.06, x + 0.06], [w.y + 0.9, w.y + 2.5], [w.top - 0.5, w.top - 0.38])
        const g = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), globe); g.position.set(x, w.y + 2.8, w.top - 0.44); fixed.add(g)
      }
      for (const x of [w.x0 + 0.08, w.x1 - 0.08]) ribs.push({ a: [x, w.y + 0.1, w.top], b: [x, SUB.floor + 0.1, w.foot], color: glow(tint, 1.9), w: 0.13 })
      const down = Math.sign(w.foot - w.top)
      ribs.push({ a: [w.x0, ROOF, w.open - down * 0.06], b: [w.x1, ROOF, w.open - down * 0.06], color: glow(tint, 2), w: 0.14 })
      for (let z = w.open + down * 2; (w.foot - z) * down > 1; z += down * 5) {
        const lo = wayHeight(w, z), hi = Math.min(ROOF, lo + SUB.clear) - 0.1, a = w.x0 + 0.1, b = w.x1 - 0.1, color = glow(tint, 1.7)
        ribs.push({ a: [a, lo, z], b: [a, hi, z], color, w: 0.12 }, { a: [a, hi, z], b: [b, hi, z], color, w: 0.12 }, { a: [b, hi, z], b: [b, lo, z], color, w: 0.12 })
      }
    })
    for (const o of fixed.children) o.castShadow = o.receiveShadow = true
    this.mouths.add(mergeStatic(fixed), tubes(lines)); this.deep.add(tubes(ribs))
  }

  /** La rame, tournée vers +z, posée sur la voie : motrice, voiture, et la plateforme ouverte en queue. */
  private train() {
    const g = new THREE.Group(), lines: Line[] = [], h = 3.7
    const paint = this.std(0x4a3fb0, { metalness: 0.5, roughness: 0.25, emissive: 0x1c1660 }), dark = this.std(0x0a0d1c, { metalness: 0.3 }), glass = glowMat(0xffe2a8, 1.15), lamp = glowMat(0xf4fbff, 3.2), tail = glowMat(0xff1c30, 2.6)
    const hull = new THREE.Shape(), w = HALF, r = 0.7
    hull.moveTo(-w, 0.5); hull.lineTo(w, 0.5); hull.lineTo(w, h - r); hull.quadraticCurveTo(w, h, w - r, h); hull.lineTo(-w + r, h); hull.quadraticCurveTo(-w, h, -w, h - r); hull.closePath()
    CARS.forEach(([a, b], n) => {
      g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(hull, { depth: b - a, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, a), paint))
      this.box(g, dark, [-1.4, 1.4], [0.12, 0.5], [a + 0.6, b - 0.6])
      for (const s of [-1, 1]) {
        const out = (d: number): Pt => (s > 0 ? [w, w + d] : [-w - d, -w])
        // Fenêtres allumées entre des portes sombres
        for (let i = 0; i < 4; i++) { const z = a + 0.7 + i * 2.6; this.box(g, glass, out(0.03), [1.65, 2.75], [z, z + 1.5]); if (i < 3) this.box(g, dark, out(0.025), [0.7, 2.95], [z + 1.62, z + 2.48]) }
        lines.push({ a: [s * (w + 0.04), 1.3, a + 0.1], b: [s * (w + 0.04), 1.3, b - 0.1], color: glow(NEON.pink, 2.2), w: 0.1 }, { a: [s * (w + 0.02), 0.52, a + 0.1], b: [s * (w + 0.02), 0.52, b - 0.1], color: glow(NEON.cyan, 2.2), w: 0.09 })
      }
      if (!n) { // la face avant : pare-brise et deux phares
        this.box(g, dark, [-1.35, 1.35], [1.7, 3.1], [b, b + 0.05]); this.box(g, glass, [-0.9, 0.9], [3.2, 3.45], [b, b + 0.06])
        for (const s of [-1, 1]) this.box(g, lamp, [s * 1.1 - 0.28, s * 1.1 + 0.28], [0.95, 1.25], [b, b + 0.08])
        lines.push({ a: [-1.5, 1.5, b + 0.06], b: [1.5, 1.5, b + 0.06], color: glow(NEON.pink, 2.4), w: 0.09 })
      } else for (const s of [-1, 1]) this.box(g, tail, [s * 1.2 - 0.2, s * 1.2 + 0.2], [1, 1.2], [a - 0.05, a])
      this.box(g, dark, [-0.5, 0.5], [0.3, 0.6], [a - 0.9, a + 0.1])
    })
    // La plateforme : un plancher, deux arceaux bas aux bouts, des flèches vertes quand on peut monter
    const [a, b] = WAGON, y = DECK - SUB.bed
    this.box(g, dark, [-1.2, 1.2], [0.12, y - 0.2], [a + 0.8, b - 0.8]); this.box(g, paint, [-w, w], [y - 0.2, y], [a, b])
    const acid = glow(NEON.acid, 1.8)
    for (const z of [a + 0.08, b - 0.08]) {
      for (const s of [-1, 1]) lines.push({ a: [s * (w - 0.1), y, z], b: [s * (w - 0.1), y + 0.9, z], color: acid, w: 0.09 })
      lines.push({ a: [-w + 0.1, y + 0.9, z], b: [w - 0.1, y + 0.9, z], color: acid, w: 0.09 })
    }
    const arrow = new THREE.Shape([[0, 0.7], [0.8, -0.1], [0.8, -0.6], [0, 0.2], [-0.8, -0.6], [-0.8, -0.1]].map(([p, q]) => new THREE.Vector2(p, q)))
    for (const s of [-1, 1]) {
      this.box(g, tail, [s * 1.4 - 0.2, s * 1.4 + 0.2], [y - 0.17, y - 0.03], [a - 0.05, a])
      lines.push({ a: [s * (w + 0.02), y - 0.1, a], b: [s * (w + 0.02), y - 0.1, b], color: acid, w: 0.1 })
      // Les flèches vont du quai vers le milieu, des deux côtés
      for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.ShapeGeometry(arrow).rotateX(-Math.PI / 2).rotateY((s * Math.PI) / 2), this.arrows); m.position.set(s * 1.05, y + 0.02, a + 2.2 + i * 2.3); g.add(m) }
    }
    this.rame.add(mergeStatic(g), tubes(lines))
  }
}
