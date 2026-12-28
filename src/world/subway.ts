import * as THREE from 'three'
import type { BikePhysics } from '../bike/physics'
import { drawIcon, type Icon } from './icons'
import { mergeStatic } from './merge'
import { glow, glowMat, NEON, tubes, type Line, type P3 } from './neon'
import { CANOPY, LAKE_HALL, LINE, lineAt, NICHE, NICHES, roomOf, STATIONS, SUB, WAYS, wayHeight, type Style } from './subway-ground'
import { CARS, DECK, HALF, Subway, WAGON } from './subway-train'
import { ROOF } from './terrain'
import { canvasTexture } from './texture'

/** Une station, le tunnel ou une rampe. */
type Look = Style | 'line' | 'way'
const TINT: Record<Look, number> = { lake: 0x8fd8ff, city: NEON.pink, start: NEON.acid, docks: NEON.cyan, line: NEON.violet, way: NEON.violet }
const ICON: Record<Style, Icon> = { lake: 'flake', city: 'house', start: 'flag', docks: 'fish' }
const css = (c: number) => '#' + new THREE.Color(c).getHexString()
type Pt = [number, number]

/** Carrelage de station, ou béton de tunnel : une image pour 4 m de mur sur toute la hauteur. */
function wallPaint(style: Look) {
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

/** Le métro : le tunnel, les stations, les quatre bouches et la rame. */
export class SubwayView {
  readonly group = new THREE.Group()
  readonly trains: Subway
  /** Sous terre : visible seulement d'en bas, ou près d'une bouche. */
  private deep = new THREE.Group()
  private mouths = new THREE.Group()
  /** La rame, en trois morceaux qui suivent chacun la courbe : motrice, voiture, plateforme. */
  private rame = [...CARS, WAGON].map(() => new THREE.Group())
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
    this.deep.add(...this.rame)
    const fixed = new THREE.Group(), lines: Line[] = []
    this.shell(); this.track(fixed, lines); this.stations(fixed); this.deep.add(mergeStatic(fixed), tubes(lines))
    this.entrances(); this.train()
  }

  update(b: BikePhysics, dt: number) {
    this.trains.update(b, dt)
    this.time += dt
    const surface = b.y > -1, dist = Math.min(...WAYS.map((w) => (w.axis === 'z' ? Math.hypot(b.x - (w.x0 + w.x1) / 2, b.z - w.top) : Math.hypot(b.x - w.top, b.z - (w.z0 + w.z1) / 2))))
    this.deep.visible = !surface || dist < 70
    this.mouths.visible = dist < 420
    if (!this.deep.visible) return
    const t = this.trains.train, blink = Math.sin(this.time * 9) > 0, open = t.open
    ;[...CARS, WAGON].forEach(([a, z], i) => { const g = this.rame[i], at = lineAt(t.s + (t.dir * (a + z)) / 2); g.visible = !t.away; g.position.set(at.x, SUB.bed, at.z); g.rotation.y = at.yaw + (t.dir > 0 ? 0 : Math.PI) })
    this.edge.color.copy(t.alert && blink ? this.red : this.calm)
    this.arrows.color.copy(open ? this.go : this.no).multiplyScalar(open && blink ? 1.5 : 1)
  }

  private std(color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) { return new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra }) }
  private box(parent: THREE.Object3D, m: THREE.Material, x: Pt, y: Pt, z: Pt) {
    const o = new THREE.Mesh(new THREE.BoxGeometry(x[1] - x[0], y[1] - y[0], z[1] - z[0]), m)
    o.position.set((x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2); parent.add(o)
    return o
  }

  /** Sols, murs et plafonds : exactement le volume de la physique. Les salles et les rampes en rectangles, le tunnel en suivant sa courbe. */
  private shell() {
    const lots = new Map<string, { pos: number[]; uv: number[] }>()
    const quad = (name: string, p: P3[], uv: Pt[]) => {
      if (!lots.has(name)) lots.set(name, { pos: [], uv: [] })
      const l = lots.get(name)!
      for (const i of [0, 1, 2, 0, 2, 3]) { l.pos.push(...p[i]); l.uv.push(...uv[i]) }
    }
    interface Cell { style: Look; bed: boolean; pit: boolean; floor: (x: number, z: number) => number; roof: (x: number, z: number) => number }
    STATIONS.forEach((st, n) => {
      const room = roomOf(st), w = WAYS[n], hall = st.style === 'lake' ? [LAKE_HALL] : [], alongZ = Math.abs(Math.sin(lineAt(st.s0).yaw)) < 0.5, a = lineAt(st.s0)
      const track = Math.round((alongZ ? a.x + SUB.half * Math.cos(a.yaw) : a.z - SUB.half * Math.sin(a.yaw)) * 2) / 2
      const cap = w.foot + ((w.top - w.foot) * (ROOF - SUB.clear - SUB.floor)) / (w.y - SUB.floor) // là où le plafond de la rampe touche la dalle de la ville
      const cuts = (v: number[]) => [...new Set(v)].sort((p, q) => p - q), rects = [room, w, ...hall]
      const xs = cuts([...rects.flatMap((r) => [r.x0, r.x1]), ...(alongZ ? [track] : []), ...(w.axis === 'x' ? [w.open, cap] : [])]), zs = cuts([...rects.flatMap((r) => [r.z0, r.z1]), ...(alongZ ? [] : [track]), ...(w.axis === 'z' ? [w.open, cap] : [])])
      const inside = (r: { x0: number; x1: number; z0: number; z1: number }, x: number, z: number) => x > r.x0 && x < r.x1 && z > r.z0 && z < r.z1
      const cell = (i: number, j: number): Cell | null => {
        if (i < 0 || j < 0 || i >= xs.length - 1 || j >= zs.length - 1) return null
        const x = (xs[i] + xs[i + 1]) / 2, z = (zs[j] + zs[j + 1]) / 2
        if (inside(room, x, z) || hall.some((r) => inside(r, x, z))) {
          const at = alongZ ? x : z, bed = inside(room, x, z) && (alongZ ? at < track : at > track), y = bed ? SUB.bed : SUB.floor
          return { style: st.style, bed, pit: false, floor: () => y, roof: () => SUB.roof }
        }
        if (!inside(w, x, z)) return null
        const pit = (w.axis === 'z' ? z : x) > w.open
        return { style: 'way', bed: false, pit, floor: (px, pz) => wayHeight(w, px, pz), roof: pit ? () => w.y : (px, pz) => Math.min(ROOF, wayHeight(w, px, pz) + SUB.clear) }
      }
      for (let i = 0; i < xs.length - 1; i++) for (let j = 0; j < zs.length - 1; j++) {
        const q = cell(i, j)
        if (!q) continue
        const [x0, x1, z0, z1] = [xs[i], xs[i + 1], zs[j], zs[j + 1]], ring: Pt[] = [[x0, z0], [x0, z1], [x1, z1], [x1, z0]], flat = ring.map(([x, z]): Pt => [x / 4, z / 4])
        quad(q.bed ? 'bed' : q.style === 'way' ? 'floor' : 'deck', ring.map(([x, z]): P3 => [x, q.floor(x, z), z]), flat)
        if (!q.pit) quad('roof', [...ring].reverse().map(([x, z]): P3 => [x, q.roof(x, z), z]), [...flat].reverse())
        // Un mur vers chaque voisine fermée ; vers une voisine ouverte, juste la marche ou le linteau
        for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
          const o = cell(i + dx, j + dz), a: Pt = dx ? [dx > 0 ? x1 : x0, z0] : [x0, dz > 0 ? z1 : z0], b: Pt = dx ? [a[0], z1] : [x1, a[1]]
          if (!o && q.bed && (alongZ ? dz : dx)) continue // la voie continue dans le tunnel
          const wall = (la: number, ha: number, lb: number, hb: number) => {
            if (ha - la < 0.005 && hb - lb < 0.005) return
            const u = (p: Pt) => (dx ? p[1] : p[0]) / 4, v = (y: number, p: Pt) => (y - q.floor(...p)) / SUB.clear
            quad(`wall-${q.style}`, [[a[0], la, a[1]], [b[0], lb, b[1]], [b[0], hb, b[1]], [a[0], ha, a[1]]], [[u(a), v(la, a)], [u(b), v(lb, b)], [u(b), v(hb, b)], [u(a), v(ha, a)]])
          }
          const fa = q.floor(...a), fb = q.floor(...b), ra = q.roof(...a), rb = q.roof(...b)
          if (!o) { wall(fa, ra, fb, rb); continue }
          wall(fa, Math.max(fa, o.floor(...a)), fb, Math.max(fb, o.floor(...b)))
          wall(Math.min(ra, o.roof(...a)), ra, Math.min(rb, o.roof(...b)), rb)
        }
      }
    })
    // Le tunnel, par tranches de 2 m entre deux stations ; dans une niche, la paroi de gauche recule
    const { bed, floor, roof, half } = SUB, P = (s: number, d: number, y: number): P3 => { const p = lineAt(s, d); return [p.x, y, p.z] }
    const ends = [0, ...STATIONS.flatMap((t) => [t.s0, t.s1]), LINE]
    for (let k = 0; k < ends.length; k += 2) {
      const cuts = [...new Set([ends[k], ends[k + 1], ...NICHES.flat().filter((s) => s > ends[k] && s < ends[k + 1]), ...Array.from({ length: Math.floor((ends[k + 1] - ends[k]) / 2) }, (_, i) => ends[k] + i * 2)])].sort((a, b) => a - b)
      for (let i = 0; i < cuts.length - 1; i++) {
        const a = cuts[i], b = cuts[i + 1], niche = NICHES.some(([p, q]) => a >= p && b <= q), L = niche ? half + NICHE.deep : half
        const side = (d: number, y0: number, y1: number) => quad('wall-line', [P(a, d, y0), P(b, d, y0), P(b, d, y1), P(a, d, y1)], [[a / 4, (y0 - bed) / SUB.clear], [b / 4, (y0 - bed) / SUB.clear], [b / 4, (y1 - bed) / SUB.clear], [a / 4, (y1 - bed) / SUB.clear]])
        const slab = (name: string, d0: number, d1: number, y: number) => quad(name, [P(a, d0, y), P(b, d0, y), P(b, d1, y), P(a, d1, y)], [[a / 4, d0 / 4], [b / 4, d0 / 4], [b / 4, d1 / 4], [a / 4, d1 / 4]])
        slab('bed', -half, half, bed); slab('roof', -half, L, roof); side(-half, bed, roof); side(L, niche ? floor : bed, roof)
        if (niche) { slab('floor', half, L, floor); side(half, bed, floor) }
      }
      for (const [a, b] of NICHES) if (a > ends[k] && b < ends[k + 1]) for (const s of [a, b]) quad('wall-line', [P(s, half, floor), P(s, half + NICHE.deep, floor), P(s, half + NICHE.deep, roof), P(s, half, roof)], [[0, 0], [NICHE.deep / 4, 0], [NICHE.deep / 4, 1], [0, 1]])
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
      const m = name === 'deck' ? lit(slabs, 0.3) : name.startsWith('wall') ? lit(wallPaint(name.slice(5) as Look), name.endsWith('line') || name.endsWith('way') ? 0.6 : 0.42)
        : this.std(name === 'floor' ? 0x2a3156 : 0x161b38, { emissive: name === 'floor' ? 0x141a3a : 0x0a0d20, side: THREE.DoubleSide, roughness: name === 'floor' ? 0.45 : 0.95 })
      const o = new THREE.Mesh(g, m); o.castShadow = o.receiveShadow = true
      this.deep.add(o)
    }
  }

  /** Rails, traverses, bord du quai, et les deux bouts fermés par des barreaux de lumière. */
  private track(fixed: THREE.Group, lines: Line[]) {
    const { bed, half, floor, roof } = SUB, steel = this.std(0x8d99c8, { metalness: 0.7, roughness: 0.3 }), wood = this.std(0x2c2548, { roughness: 0.9 }), top = roof - 0.1
    const at = (s: number, d: number, y: number): P3 => { const p = lineAt(s, d); return [p.x, y, p.z] }
    // Les rails : des tronçons de 4 m, bout à bout
    for (let s = 0; s < LINE; s += 4) for (const d of [-1.1, 1.1]) {
      const a = lineAt(s, d), b = lineAt(Math.min(LINE, s + 4), d), l = Math.hypot(b.x - a.x, b.z - a.z), o = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.12, l + 0.05), steel)
      o.position.set((a.x + b.x) / 2, bed + 0.06, (a.z + b.z) / 2); o.rotation.y = Math.atan2(b.x - a.x, b.z - a.z); fixed.add(o)
    }
    const n = Math.floor(LINE / 1.6), ties = new THREE.InstancedMesh(new THREE.BoxGeometry(3, 0.06, 0.4), wood, n), o = new THREE.Object3D()
    for (let i = 0; i < n; i++) { const p = lineAt(0.8 + i * 1.6); o.position.set(p.x, bed + 0.03, p.z); o.rotation.y = p.yaw; o.updateMatrix(); ties.setMatrixAt(i, o.matrix) }
    ties.computeBoundingSphere(); this.deep.add(ties)
    const bars = new THREE.Group()
    for (const [s, dir] of [[2, 1], [LINE - 2, -1]]) {
      const p = lineAt(s), g = new THREE.Group(); g.position.set(p.x, 0, p.z); g.rotation.y = p.yaw; bars.add(g)
      for (let y = 0.7; y < 7; y += 0.8) this.box(g, this.bars, [-half + 0.1, half - 0.1], [bed + y - 0.025, bed + y + 0.025], [-0.025, 0.025])
      this.box(g, new THREE.MeshBasicMaterial({ color: 0x02030a }), [-half, half], [bed, roof], [-dir * 1.6 - 0.1, -dir * 1.6 + 0.1])
      lines.push({ a: at(s, -half + 0.1, bed), b: at(s, -half + 0.1, top), color: this.red, w: 0.16 }, { a: at(s, -half + 0.1, top), b: at(s, half - 0.1, top), color: this.red, w: 0.16 }, { a: at(s, half - 0.1, top), b: at(s, half - 0.1, bed), color: this.red, w: 0.16 })
    }
    this.deep.add(mergeStatic(bars))
    // Le tunnel : une arche tous les 8 m, de la couleur d'une station vers celle de la suivante, une lampe au plafond, et une veilleuse verte par niche
    const tones = STATIONS.map((r) => glow(TINT[r.style], 1.1)), last = STATIONS.length - 1
    for (let s = 8; s < LINE - 4; s += 8) {
      if (STATIONS.some((t) => s > t.s0 - 1 && s < t.s1 + 1)) continue
      const next = STATIONS.findIndex((t) => t.s0 > s), i = next < 0 ? last : Math.max(0, next - 1), k = next > 0 ? (s - STATIONS[i].s1) / (STATIONS[next].s0 - STATIONS[i].s1) : 0
      const color = tones[i].clone().lerp(tones[Math.min(last, i + 1)], k)
      lines.push({ a: at(s, -half + 0.08, bed), b: at(s, -half + 0.08, top), color, w: 0.08 }, { a: at(s, -half + 0.08, top), b: at(s, half - 0.08, top), color, w: 0.08 })
      if (!NICHES.some(([a, b]) => s >= a && s <= b)) lines.push({ a: at(s, half - 0.08, top), b: at(s, half - 0.08, bed), color, w: 0.08 })
      if (s % 24 === 0) lines.push({ a: at(s - 1.5, 0, top), b: at(s + 1.5, 0, top), color: glow(0xffc37a, 1.5), w: 0.16 })
    }
    for (const [a, b] of NICHES) lines.push({ a: at(a + 0.4, half + NICHE.deep - 0.06, floor + 3), b: at(b - 0.4, half + NICHE.deep - 0.06, floor + 3), color: this.go, w: 0.14 })
    for (const t of STATIONS) {
      const p = lineAt(t.s0), edge = this.box(this.deep, this.edge, [0.04, 0.24], [-0.02, 0.02], [0, t.s1 - t.s0]), m = lineAt((t.s0 + t.s1) / 2, half + 0.14)
      edge.position.set(m.x, floor, m.z); edge.rotation.y = p.yaw
      // Deux files de lampes au plafond, et deux lignes le long du mur, côté voie
      for (let s = t.s0 + 3; s < t.s1 - 3; s += 6) for (const d of [0, t.wide * 0.52]) lines.push({ a: at(s, d, roof - 0.12), b: at(s + 4, d, roof - 0.12), color: glow(d ? 0xd8e6ff : NEON.cyan, 1.5), w: 0.18 })
      for (const y of [3.4, 6.5]) lines.push({ a: at(t.s0, -half + 0.06, floor + y), b: at(t.s1, -half + 0.06, floor + y), color: glow(TINT[t.style], 1.5), w: 0.09 })
    }
  }

  /** Chaque station est meublée dans son propre repère : x vers le quai depuis l'axe de la voie, z le long de la ligne. */
  private stations(all: THREE.Group) {
    const F = SUB.floor, steel = this.std(0x2b3360, { metalness: 0.4 }), seat = this.std(0x7a3fd0, { emissive: 0x4a1f90, emissiveIntensity: 0.6 }), dark = this.std(0x0c1024)
    // Le plan de la ligne : quatre arrêts, quatre images
    const plan = canvasTexture(900, 300, (c) => {
      c.fillStyle = '#d8e6ff'; c.fillRect(0, 0, 900, 300); c.strokeStyle = '#5a2bb8'; c.lineWidth = 22; c.lineJoin = 'round'; c.beginPath(); c.moveTo(100, 215); c.lineTo(360, 215); c.lineTo(440, 235); c.lineTo(800, 235); c.stroke()
      for (const [x, y, i, k] of [[100, 215, 'flake', '#2f6fc0'], [333, 215, 'house', '#c01a56'], [567, 235, 'flag', '#8a7a00'], [800, 235, 'fish', '#0b7f96']] as [number, number, Icon, string][]) { c.fillStyle = '#fff'; c.beginPath(); c.arc(x, y, 24, 0, 7); c.fill(); c.strokeStyle = '#12162a'; c.lineWidth = 10; c.stroke(); drawIcon(c, i, x, 105, 58, k) }
    })
    const paper = new THREE.MeshStandardMaterial({ map: plan, emissive: 0xffffff, emissiveMap: plan, emissiveIntensity: 0.4 })
    for (const t of STATIONS) {
      const at = lineAt(t.s0), fixed = new THREE.Group(), len = t.s1 - t.s0, back = SUB.half + t.wide, tint = TINT[t.style]
      fixed.position.set(at.x, 0, at.z); fixed.rotation.y = at.yaw; all.add(fixed)
      for (const k of [0.18, 0.34]) {
        const z0 = len * k, z1 = z0 + 4, bx0 = back - 1.1, bx1 = back - 0.3, h = 0.5
        this.box(fixed, seat, [bx0, bx1], [F + h - 0.12, F + h], [z0, z1]); this.box(fixed, seat, [bx1 - 0.08, bx1 + 0.02], [F + h + 0.15, F + h + 0.7], [z0, z1])
        for (const z of [z0 + 0.4, z1 - 0.5]) { this.box(fixed, steel, [bx1 - 0.5, bx1], [F, F + h - 0.12], [z, z + 0.1]); this.box(fixed, steel, [bx1 - 0.06, bx1], [F + h, F + h + 0.15], [z, z + 0.1]) }
      }
      // Le nom de la station est une image, en grand sur le mur d'en face, au-dessus de la voie
      const map = canvasTexture(768, 256, (c) => {
        c.fillStyle = '#080a14'; c.fillRect(0, 0, 768, 256); c.strokeStyle = css(tint); c.lineWidth = 10; c.strokeRect(8, 8, 752, 240)
        emblem(c, 150, 122, 86, '#d8f7ff'); drawIcon(c, ICON[t.style], 384, 128, 84, css(tint)); emblem(c, 618, 122, 86, '#d8f7ff')
      })
      const sign = new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.4, 1.4, 1.4) })
      for (const k of [0.27, 0.73]) { const o = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 2.2), sign); o.position.set(-SUB.half + 0.08, F + 5, len * k); o.rotation.y = Math.PI / 2; fixed.add(o) }
      // Au fond du quai : le plan et un distributeur, encastrés dans le mur
      const x = back, zp = len * 0.56, zd = len * 0.08
      this.box(fixed, steel, [x - 0.06, x], [F + 2.2, F + 3.8], [zp - 2.3, zp + 2.3]); const m = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1.46), paper); m.position.set(x - 0.08, F + 3, zp); m.rotation.y = -Math.PI / 2; fixed.add(m)
      this.box(fixed, dark, [x - 0.12, x], [F, F + 2.4], [zd - 0.8, zd + 0.8]); this.box(fixed, glowMat(tint, 1.2), [x - 0.16, x - 0.12], [F + 0.8, F + 2.1], [zd - 0.6, zd + 0.3])
      for (let i = 0; i < 3; i++) this.box(fixed, dark, [x - 0.19, x - 0.15], [F + 1 + i * 0.4, F + 1.06 + i * 0.4], [zd - 0.6, zd + 0.3])
      if (t.style === 'city') this.platform(fixed, dark)
    }
  }
  private platform(fixed: THREE.Group, dark: THREE.Material) {
    const F = SUB.floor, R = SUB.roof
    // Clin d'œil : un mur de brique, et un chariot à bagages à moitié passé au travers
    {
      const x = 18.5, z = 0, brick = canvasTexture(256, 512, (c) => { c.fillStyle = '#2a1420'; c.fillRect(0, 0, 256, 512); for (let j = 0; j < 16; j++) for (let i = -1; i < 4; i++) { c.fillStyle = (i + j * 3) % 4 ? '#a04a3c' : '#8a3a34'; c.fillRect(i * 85 + (j % 2) * 42 + 3, j * 32 + 3, 79, 26) } })
      this.box(fixed, new THREE.MeshStandardMaterial({ map: brick, emissive: 0xffffff, emissiveMap: brick, emissiveIntensity: 0.35, roughness: 0.9 }), [x - 1.8, x + 1.8], [F, R], [z, z + 0.08])
      const brass = this.std(0xc79a4a, { metalness: 0.6, roughness: 0.3 }), trunk = this.std(0x7a3a1c, { emissive: 0x3a1a0c }), y = F + 0.35, f = z + 0.08
      this.box(fixed, brass, [x - 0.55, x + 0.55], [y, y + 0.08], [f, f + 0.9])
      for (const s of [-0.5, 0.5]) { this.box(fixed, brass, [x + s - 0.03, x + s + 0.03], [y, y + 1.15], [f + 0.84, f + 0.9]); const w = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.08, 14).rotateZ(Math.PI / 2), dark); w.position.set(x + s, F + 0.17, f + 0.7); fixed.add(w) }
      this.box(fixed, brass, [x - 0.55, x + 0.55], [y + 1.1, y + 1.17], [f + 0.84, f + 0.9])
      this.box(fixed, trunk, [x - 0.45, x + 0.45], [y + 0.08, y + 0.6], [f, f + 0.7]); this.box(fixed, this.std(0x2f5a8a, { emissive: 0x142a44 }), [x - 0.35, x + 0.35], [y + 0.6, y + 0.95], [f, f + 0.55])
      const cage = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.42, 12, 1, true), new THREE.MeshBasicMaterial({ color: glow(0xffd98a, 1.1), wireframe: true })); cage.position.set(x, y + 1.16, f + 0.28); fixed.add(cage)
      const owl = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10).scale(1, 1.4, 1), this.std(0xf2f6ff, { emissive: 0x8a92b8, emissiveIntensity: 0.5 })); owl.position.set(x, y + 1.13, f + 0.28); fixed.add(owl)
    }
  }

  /** Les quatre bouches : marquise, emblème lumineux, globes verts, et des arches jusqu'au quai. */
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
    // Chaque bouche dans son repère : z monte vers la surface, 0 en haut de la rampe
    WAYS.forEach((w, i) => {
      const g = new THREE.Group(), turned = w.axis === 'x', half = (turned ? w.z1 - w.z0 : w.x1 - w.x0) / 2, tint = TINT[STATIONS[i].style], mid: Pt = turned ? [w.top, (w.z0 + w.z1) / 2] : [(w.x0 + w.x1) / 2, w.top]
      g.position.set(mid[0], 0, mid[1]); g.rotation.y = turned ? Math.PI / 2 : 0; fixed.add(g)
      const out = (x: number, y: number, z: number): P3 => (turned ? [mid[0] + z, y, mid[1] - x] : [mid[0] + x, y, mid[1] + z])
      const c = CANOPY[i], [x0, x1] = turned ? [-half - 0.9, half + 1.2] : [-half - 1.2, half + 0.9], open = w.open - w.top, z0 = open - 0.6, z1 = open + 5.4, cx = (x0 + x1) / 2
      this.box(g, roof, [x0, x1], [c.y, c.y + 0.4], [z0, z1])
      for (const x of [x0 + 0.5, x1 - 0.5]) for (const z of [z0 + 0.6, z1 - 0.6]) this.box(g, steel, [x - 0.2, x + 0.2], [w.y, c.y], [z - 0.2, z + 0.2])
      const y = c.y + 0.2, color = glow(tint, 2)
      lines.push({ a: out(x0 - 0.02, y, z0), b: out(x0 - 0.02, y, z1), color, w: 0.12 }, { a: out(x1 + 0.02, y, z0), b: out(x1 + 0.02, y, z1), color, w: 0.12 }, { a: out(x0, y, z1 + 0.02), b: out(x1, y, z1 + 0.02), color, w: 0.12 })
      this.box(g, steel, [cx - 3.7, cx + 3.7], [c.y + 0.4, c.y + 3.5], [z1 - 0.5, z1 - 0.2])
      const s = new THREE.Mesh(new THREE.PlaneGeometry(7.2, 3), bright); s.position.set(cx, c.y + 1.95, z1 - 0.18); g.add(s)
      // Globes verts posés sur le bout des parapets
      for (const x of [-half - 0.2, half + 0.2]) {
        this.box(g, steel, [x - 0.06, x + 0.06], [w.y + 0.9, w.y + 2.5], [-0.5, -0.38])
        const o = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), globe); o.position.set(x, w.y + 2.8, -0.44); g.add(o)
      }
      const foot = w.foot - w.top, deep = (z: number) => w.y + ((SUB.floor - w.y) * z) / foot
      for (const x of [-half + 0.08, half - 0.08]) ribs.push({ a: out(x, w.y + 0.1, 0), b: out(x, SUB.floor + 0.1, foot), color: glow(tint, 1.9), w: 0.13 })
      ribs.push({ a: out(-half, ROOF, open + 0.06), b: out(half, ROOF, open + 0.06), color, w: 0.14 })
      for (let z = open - 2; z - foot > 1; z -= 5) {
        const lo = deep(z), hi = Math.min(ROOF, lo + SUB.clear) - 0.1, a = -half + 0.1, b = half - 0.1, color = glow(tint, 1.7)
        ribs.push({ a: out(a, lo, z), b: out(a, hi, z), color, w: 0.12 }, { a: out(a, hi, z), b: out(b, hi, z), color, w: 0.12 }, { a: out(b, hi, z), b: out(b, lo, z), color, w: 0.12 })
      }
    })
    fixed.traverse((o) => { o.castShadow = o.receiveShadow = true })
    this.mouths.add(mergeStatic(fixed), tubes(lines)); this.deep.add(tubes(ribs))
  }

  /** La rame, tournée vers +z, posée sur la voie : motrice, voiture, et la plateforme ouverte en queue. */
  private train() {
    const h = 3.7
    const paint = this.std(0x4a3fb0, { metalness: 0.5, roughness: 0.25, emissive: 0x1c1660 }), dark = this.std(0x0a0d1c, { metalness: 0.3 }), glass = glowMat(0xffe2a8, 1.15), lamp = glowMat(0xf4fbff, 3.2), tail = glowMat(0xff1c30, 2.6)
    const hull = new THREE.Shape(), w = HALF, r = 0.7
    hull.moveTo(-w, 0.5); hull.lineTo(w, 0.5); hull.lineTo(w, h - r); hull.quadraticCurveTo(w, h, w - r, h); hull.lineTo(-w + r, h); hull.quadraticCurveTo(-w, h, -w, h - r); hull.closePath()
    CARS.forEach(([from, to], n) => {
      const g = new THREE.Group(), lines: Line[] = [], a = (from - to) / 2, b = -a // chaque voiture autour de son milieu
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
      this.rame[n].add(mergeStatic(g), tubes(lines))
    })
    // La plateforme : un plancher, deux arceaux bas aux bouts, des flèches vertes quand on peut monter
    const g = new THREE.Group(), lines: Line[] = [], a = (WAGON[0] - WAGON[1]) / 2, b = -a, y = DECK - SUB.bed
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
    this.rame[2].add(mergeStatic(g), tubes(lines))
  }
}
