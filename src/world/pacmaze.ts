import * as THREE from 'three'
import type { BikePhysics } from '../bike/physics'
import type { Input } from '../input'
import { Ghost } from './ghost'
import { clamp, damp, smoothstep, wrapAngle } from './math'
import { cellId, corridors, doors, links, MAZE, mazeX, mazeZ, outline, type Cell } from './maze'
import { glow, glowMat, NEON } from './neon'

const last = MAZE.cols - 1, far = MAZE.half + 3.9
const WEST = mazeX(0) - far, EAST = mazeX(last) + far
const FEAR = 8, SPEED = 6.4, PLAYER = 9
const COLORS = [new THREE.Color(0.62, 0.002, 0.006), new THREE.Color(0.75, 0.12, 0.38), new THREE.Color(0.01, 0.5, 0.62), new THREE.Color(0.7, 0.2, 0.01)]
const CORNERS: Cell[] = [[last, 0], [0, 0], [last, 3], [0, 3]]
const inMaze = (b: BikePhysics) => b.y < 2.5 && b.z < -20.6 && b.z > mazeZ(0) - MAZE.half - 0.3 && b.x > WEST - 3 && b.x < EAST + 3
const isWrap = (a: Cell, b: Cell) => Math.abs(a[0] - b[0]) > 1

/** Quelque part entre deux croisements. */
interface Spot { from: Cell; to: Cell; t: number }
interface Hunter extends Spot { g: Ghost; wait: number; state: 'pen' | 'hunt' | 'fear' | 'eyes' }

/** Le joueur a deux couloirs de plus : les bouches, vers un croisement imaginaire dehors. */
const ways = (c: Cell): Cell[] => (c[1] > 3 ? [[c[0], 3]] : [...(links.get(cellId(c[0], c[1])) ?? []), ...(c[1] === 3 && (MAZE.mouths as readonly number[]).includes(c[0]) ? [[c[0], 4] as Cell] : [])])
const direction = (a: Cell, b: Cell): Cell => (isWrap(a, b) ? [a[0] === 0 ? -1 : 1, 0] : [Math.sign(b[0] - a[0]), Math.sign(b[1] - a[1])])
const exit = (at: Cell, d: Cell) => ways(at).find((n) => { const e = direction(at, n); return e[0] === d[0] && e[1] === d[1] })
const length = (s: Spot) => (isWrap(s.from, s.to) ? far * 2 : Math.hypot((s.to[0] - s.from[0]) * MAZE.dx, (s.to[1] - s.from[1]) * MAZE.dz) || 1)

/** Prochain croisement sur le plus court chemin de `a` à l'enclos. */
const home = new Map<number, Cell>()
{
  const start: Cell = [7, 0], queue: Cell[] = [start], seen = new Set([cellId(7, 0)])
  while (queue.length) {
    const c = queue.shift()!
    for (const n of links.get(cellId(c[0], c[1])) ?? []) { const k = cellId(n[0], n[1]); if (!seen.has(k)) { seen.add(k); home.set(k, c); queue.push(n) } }
  }
}

/**
 * Le grand labyrinthe. Le rider devient la boule jaune, quatre fantômes sortent de l'enclos, chacun avec son caractère.
 * Une grosse pastille renverse la chasse. Tout manger remplit à nouveau le labyrinthe, et les fantômes accélèrent.
 */
export class PacMaze {
  readonly group = new THREE.Group()
  inside = false
  level = 1
  onEat: (big: boolean) => void = () => {}
  onEnter: (on: boolean) => void = () => {}
  onPhase: (p: 'charge' | 'flee' | 'caught' | 'hit') => void = () => {}
  /** Points gagnés : pastille, fantôme, fruit, labyrinthe vidé. */
  onPoints: (points: number, what: 'dot' | 'ghost' | 'fruit' | 'clear') => void = () => {}
  onWrap: () => void = () => {}

  private time = 0
  private fear = 0
  private chain = 0
  private dead = false
  private eatenCount = 0
  private hunters: Hunter[]
  private dots: { x: number; z: number; big: boolean; eaten: boolean }[] = []
  private small: THREE.InstancedMesh
  private big: THREE.InstancedMesh
  private fruit = new THREE.Group()
  private fruitLeft = 0
  private burst: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private pop = 0
  private o = new THREE.Object3D()
  private map = document.createElement('canvas')
  private walls = document.createElement('canvas')

  constructor() {
    this.hunters = COLORS.map((c, i) => { const p = MAZE.pen[i % 2]; return { g: new Ghost(c), from: p, to: p, t: 0, wait: 0, state: 'pen' as const } })
    for (const h of this.hunters) this.group.add(h.g.group, h.g.sparks)

    const add = (x: number, z: number) => { if (!this.dots.some((d) => Math.hypot(d.x - x, d.z - z) < 0.5)) this.dots.push({ x, z, big: CORNERS.some(([i, j]) => mazeX(i) === x && mazeZ(j) === z), eaten: false }) }
    for (const [a, b] of corridors) for (let k = 0; k <= 3; k++) add(mazeX(a[0]) + ((mazeX(b[0]) - mazeX(a[0])) * k) / 3, mazeZ(a[1]) + ((mazeZ(b[1]) - mazeZ(a[1])) * k) / 3)
    this.small = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), glowMat(0xffe9b0, 1.6), this.dots.length)
    this.big = new THREE.InstancedMesh(new THREE.SphereGeometry(0.46, 18, 14), glowMat(NEON.acid, 2.2), 4)
    this.small.frustumCulled = this.big.frustumCulled = false

    // La cerise
    const red = new THREE.MeshStandardMaterial({ color: 0xd80f24, emissive: 0xd80f24, emissiveIntensity: 0.7, roughness: 0.15 })
    for (const s of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.SphereGeometry(0.36, 18, 14), red); c.position.set(s * 0.36, 0, 0)
      const stem = new THREE.Mesh(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * 0.36, 0.3, 0), new THREE.Vector3(s * 0.3, 0.8, 0), new THREE.Vector3(0.15, 1.05, 0)), 8, 0.035, 6), glowMat(0x6dffb0, 0.9))
      this.fruit.add(c, stem)
    }
    this.fruit.position.set((mazeX(7) + mazeX(8)) / 2, 0.8, mazeZ(2)); this.fruit.visible = false

    // Les portes de l'enclos : deux barres roses
    for (const [x0, x1, z0, z1] of doors) for (const y of [0.9, 1.7]) { const bar = new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.12, 0.12), glowMat(NEON.pink, 2)); bar.position.set((x0 + x1) / 2, y, (z0 + z1) / 2); this.group.add(bar) }

    this.burst = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: glow(0x3a6bff, 1.6), wireframe: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
    this.burst.visible = false
    this.group.add(this.small, this.big, this.fruit, this.burst)
    this.drawDots()

    // Mini-carte façon borne : les murs sont dessinés une fois pour toutes
    this.map.id = 'maze-map'; this.map.hidden = true; this.map.setAttribute('aria-hidden', 'true')
    for (const c of [this.map, this.walls]) { c.width = 760; c.height = 190 }
    const c = this.walls.getContext('2d')!
    c.strokeStyle = '#3a5cff'; c.lineWidth = 3; c.lineCap = 'round'; c.beginPath()
    for (const [x0, z0, x1, z1] of outline) { c.moveTo(...this.px(x0, z0)); c.lineTo(...this.px(x1, z1)) }
    c.stroke(); c.strokeStyle = '#ff7ab0'; c.beginPath()
    for (const [x0, x1, z0, z1] of doors) { c.moveTo(...this.px(x0, (z0 + z1) / 2)); c.lineTo(...this.px(x1, (z0 + z1) / 2)) }
    c.stroke()
    document.body.append(this.map)
  }

  /** Repère de la mini-carte. */
  private px(x: number, z: number): [number, number] { return [(x - WEST + 1) * (760 / (EAST - WEST + 2)), (z - mazeZ(0) + 3.4) * 6.05] }

  private reset() {
    this.fear = this.chain = 0; this.dead = false
    this.hunters.forEach((h, i) => { h.from = h.to = MAZE.pen[i % 2]; h.t = 0; h.wait = [0.5, 4, 9, 15][i]; h.state = 'pen'; h.g.group.position.set(mazeX(h.from[0]), 0, mazeZ(h.from[1])) })
  }

  private place(h: Spot, out: THREE.Vector3) {
    const [a, b, t] = [h.from, h.to, h.t]
    if (isWrap(a, b)) { // par un bord, et on ressort de l'autre côté
      const s = a[0] === 0 ? -1 : 1
      return out.set(t < 0.5 ? mazeX(a[0]) + s * far * t * 2 : mazeX(b[0]) + s * -far * (1 - t) * 2, 0, mazeZ(a[1]))
    }
    return out.set(mazeX(a[0]) + (mazeX(b[0]) - mazeX(a[0])) * t, 0, mazeZ(a[1]) + (mazeZ(b[1]) - mazeZ(a[1])) * t)
  }

  /** Où va ce fantôme ? Le rouge fonce, le rose coupe la route, le bleu prend à revers, l'orange se dégonfle de près. */
  private target(i: number, b: BikePhysics): [number, number] {
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw), rest = Math.floor(this.time / 6) % 5 === 4
    if (rest) return [mazeX(CORNERS[i][0]), mazeZ(CORNERS[i][1])]
    if (i === 1) return [b.x + fx * 16, b.z + fz * 16]
    if (i === 2) { const r = this.hunters[0].g.group.position; return [2 * (b.x + fx * 6) - r.x, 2 * (b.z + fz * 6) - r.z] }
    if (i === 3 && Math.hypot(this.hunters[3].g.group.position.x - b.x, this.hunters[3].g.group.position.z - b.z) < 14) return [mazeX(CORNERS[3][0]), mazeZ(CORNERS[3][1])]
    return [b.x, b.z]
  }

  private choose(h: Hunter, i: number, b: BikePhysics) {
    const at = h.to, back = h.from
    h.from = at
    if (at[1] === 1 && (at[0] === 7 || at[0] === 8)) { h.to = [at[0], 0]; if (h.state === 'eyes') h.state = 'pen'; if (h.state === 'pen') h.state = this.fear > 0 && h.wait < -900 ? 'fear' : 'hunt'; return }
    if (h.state === 'eyes') { h.to = at[0] === 7 && at[1] === 0 ? MAZE.pen[0] : home.get(cellId(at[0], at[1])) ?? MAZE.pen[0]; return }
    let ways = (links.get(cellId(at[0], at[1])) ?? []).filter((n) => n[0] !== back[0] || n[1] !== back[1])
    if (!ways.length) ways = [back]
    if (h.state === 'fear') { h.to = ways[Math.floor(Math.random() * ways.length)]; return }
    const [tx, tz] = this.target(i, b)
    h.to = ways.reduce((p, n) => (Math.hypot(mazeX(n[0]) - tx, mazeZ(n[1]) - tz) < Math.hypot(mazeX(p[0]) - tx, mazeZ(p[1]) - tz) ? n : p))
  }

  private drawDots() {
    let n = 0
    this.dots.forEach((d, i) => {
      const o = this.o
      o.position.set(d.x, 0.75, d.z); o.scale.setScalar(d.eaten || d.big ? 0.0001 : 1); o.updateMatrix(); this.small.setMatrixAt(i, o.matrix)
      if (d.big) { o.position.y = 0.95; o.scale.setScalar(d.eaten ? 0.0001 : 1 + Math.sin(this.time * 8) * 0.16); o.updateMatrix(); this.big.setMatrixAt(n++, o.matrix) }
    })
    this.small.instanceMatrix.needsUpdate = this.big.instanceMatrix.needsUpdate = true
  }

  update(b: BikePhysics, dt: number) {
    this.time += dt
    const now = b.crashed <= 0 && inMaze(b)
    if (now !== this.inside) {
      this.inside = now
      b.rail = now ? (step, input) => this.roll(b, step, input) : null
      this.last.set(1e9, 0, 0)
      this.map.hidden = !now
      this.reset()
      for (const h of this.hunters) h.g.group.visible = now
      this.onEnter(now)
      if (now) this.onPhase('charge')
    }
    if (now && !this.dead) this.play(b, dt)
    if (now) {
      this.fear = Math.max(0, this.fear - dt)
      for (const [i, h] of this.hunters.entries()) this.drive(h, i, b, dt)
      this.drawMap(b)
    }
    const near = this.hunters.reduce((m, h) => Math.min(m, h.state === 'hunt' ? Math.hypot(h.g.group.position.x - b.x, h.g.group.position.z - b.z) : 99), 99)
    for (const h of this.hunters) {
      h.g.near = h.state === 'hunt' ? clamp(1 - (near - 3) / 14, 0, 1) : 0
      h.g.flash = h.state === 'fear' && this.fear < 2 && Math.sin(this.time * 18) > 0
      if (now) h.g.update(this.time, dt)
      else if (h.g.sparks.visible) h.g.sparks.visible = false
      if (now) h.g.sparks.visible = true
    }
    this.fruit.rotation.y = this.time * 1.6
    this.pop = Math.max(0, this.pop - dt * 1.8)
    this.burst.visible = this.pop > 0
    if (this.burst.visible) this.burst.position.set(b.x, b.y + 1.3, b.z)
    this.burst.scale.setScalar(0.8 + (1 - this.pop) * 3.4); this.burst.material.opacity = this.pop
  }

  private me: Spot = { from: [3, 4], to: [3, 3], t: 0 }
  private last = new THREE.Vector3(1e9, 0, 0)
  /** Écart au milieu du couloir, qui se résorbe tout seul : les virages restent souples à l'œil. */
  private drift = new THREE.Vector3()
  private spot = new THREE.Vector3()
  private held = { left: false, right: false, back: false }
  /** Le virage demandé, et combien de temps on s'en souvient. */
  private want: 'left' | 'right' | null = null
  private memory = 0

  /** Accroche le vélo au couloir le plus proche, dans le sens où il regarde. */
  private hook(b: BikePhysics) {
    let best = Infinity
    const fx = Math.sin(b.yaw), fz = Math.cos(b.yaw)
    for (const [p, q] of [...corridors, ...MAZE.mouths.map((i): [Cell, Cell] => [[i, 3], [i, 4]])]) {
      const x = mazeX(p[0]), z = mazeZ(p[1]), dx = mazeX(q[0]) - x, dz = mazeZ(q[1]) - z
      const t = clamp(((b.x - x) * dx + (b.z - z) * dz) / (dx * dx + dz * dz), 0, 1), along = dx * fx + dz * fz
      const d = Math.hypot(b.x - x - dx * t, b.z - z - dz * t) - Math.abs(along) * 0.02
      if (d < best) { best = d; this.me = along >= 0 ? { from: p, to: q, t } : { from: q, to: p, t: 1 - t } }
    }
    this.place(this.me, this.spot)
    this.drift.set(b.x - this.spot.x, 0, b.z - this.spot.z)
    this.want = null
  }

  /**
   * On roule comme sur la borne : toujours au milieu du couloir, jamais à l'arrêt sauf face à un mur.
   * Gauche ou droite : le prochain virage de ce côté, demandé à l'avance. Arrière : demi-tour. Avant : on annule.
   */
  private roll(b: BikePhysics, dt: number, input: Input) {
    if (Math.hypot(b.x - this.last.x, b.z - this.last.z) > 1) this.hook(b)
    const me = this.me, turn = (d: Cell, w: 'left' | 'right'): Cell => (w === 'left' ? [d[1], -d[0]] : [-d[1], d[0]])
    const from = b.x
    for (const w of ['left', 'right'] as const) {
      if (input[w] && !this.held[w]) {
        this.want = w; this.memory = 1.1
        // Demandé juste après le croisement : on tourne quand même
        const late = me.t * length(me) < 1.8 && me.t < 0.5 && exit(me.from, turn(direction(me.from, me.to), w))
        if (late) { me.to = late; me.t = 0; this.want = null; this.place(me, this.spot); this.drift.set(b.x - this.spot.x, 0, b.z - this.spot.z) }
      }
      this.held[w] = input[w]
    }
    if (input.back && !this.held.back) { [me.from, me.to] = [me.to, me.from]; me.t = 1 - me.t; this.want = null }
    this.held.back = input.back
    if (input.forward && !input.left && !input.right) this.want = null
    if (this.want && !input[this.want] && (this.memory -= dt) <= 0) this.want = null

    let v = PLAYER
    me.t += (PLAYER * dt) / length(me)
    if (me.t >= 1) {
      const d = direction(me.from, me.to), on = exit(me.to, d)
      // Face au mur, une touche encore enfoncée suffit
      const w = this.want ?? (on ? null : input.left ? 'left' : input.right ? 'right' : null), side = w && exit(me.to, turn(d, w))
      const next = side || on
      if (side) this.want = null
      if (next) { const over = (me.t - 1) * length(me); me.from = me.to; me.to = next; me.t = over / length(me) } else { me.t = 1; v = 0 }
    }
    this.drift.multiplyScalar(Math.exp(-11 * dt))
    this.place(me, this.spot)
    b.x = this.spot.x + this.drift.x; b.z = this.spot.z + this.drift.z
    this.last.set(b.x, 0, b.z)

    const [dx, dz] = direction(me.from, me.to), off = wrapAngle(Math.atan2(dx, dz) - b.yaw)
    b.yaw += off * (1 - Math.exp(-13 * dt))
    b.y = damp(b.y, 0, 14, dt)
    b.speed = damp(b.speed, v, 9, dt)
    b.vx = Math.sin(b.yaw) * b.speed; b.vz = Math.cos(b.yaw) * b.speed; b.vy = 0
    b.grounded = true; b.airTime = b.pitch = b.steer = 0
    b.lean = damp(b.lean, clamp(off * 0.6, -0.5, 0.5), 10, dt)
    if (Math.abs(b.x - from) > 20) this.onWrap()
  }

  private play(b: BikePhysics, dt: number) {
    let left = 0
    for (const d of this.dots) {
      if (d.eaten) continue
      if (Math.hypot(d.x - b.x, d.z - b.z) > (d.big ? 1.7 : 1.45)) { left++; continue }
      d.eaten = true; this.eatenCount++
      this.onEat(d.big); this.onPoints(d.big ? 50 : 10, 'dot')
      if (this.eatenCount === 60 || this.eatenCount === 150) this.fruitLeft = 14
      if (d.big) {
        this.fear = FEAR; this.chain = 0; this.onPhase('flee')
        for (const h of this.hunters) if (h.state === 'hunt') { h.state = 'fear'; if (!isWrap(h.from, h.to) && !(h.from[1] === 1 && (h.from[0] === 7 || h.from[0] === 8))) { [h.from, h.to] = [h.to, h.from]; h.t = 1 - h.t } }
      }
    }
    this.drawDots()

    this.fruitLeft = Math.max(0, this.fruitLeft - dt)
    this.fruit.visible = this.fruitLeft > 0
    if (this.fruit.visible && Math.hypot(this.fruit.position.x - b.x, this.fruit.position.z - b.z) < 1.8) { this.fruitLeft = 0; this.fruit.visible = false; this.onEat(true); this.onPoints(500 * this.level, 'fruit') }

    if (!left) { // vidé : on remplit, un cran plus vite
      this.level++; this.eatenCount = 0
      for (const d of this.dots) d.eaten = false
      this.reset(); this.onPoints(5000, 'clear')
    }
  }

  private drive(h: Hunter, i: number, b: BikePhysics, dt: number) {
    const g = h.g.group, p = this.o.position
    if (this.dead) { h.g.mood = 'gloat'; g.rotation.y = Math.atan2(b.x - g.position.x, b.z - g.position.z); return }
    if (h.state === 'fear' && this.fear <= 0) h.state = 'hunt'
    if (h.state === 'pen' && h.wait > 0) { h.wait -= dt; g.position.y = 0; g.position.x = mazeX(h.from[0]) + Math.sin(this.time * 2 + i * 2) * 0.9; g.rotation.y = Math.sin(this.time * 2 + i); h.g.mood = 'hunt'; h.g.eyes = false; if (h.wait <= 0) this.choose(h, i, b); return }
    const v = h.state === 'eyes' ? 15 : h.state === 'fear' ? 4 : Math.min(8.8, SPEED + this.level * 0.5 - i * 0.25)
    h.t += (v * dt) / length(h)
    if (h.t >= 1) { h.t = 0; this.choose(h, i, b) }
    const ox = g.position.x, oz = g.position.z
    this.place(h, p)
    if (Math.hypot(p.x - ox, p.z - oz) > 6) g.position.copy(p)
    else { g.position.x = damp(ox, p.x, 14, dt); g.position.z = damp(oz, p.z, 14, dt) }
    const dx = g.position.x - ox, dz = g.position.z - oz
    if (Math.hypot(dx, dz) > 0.001) { const a = Math.atan2(dx, dz); g.rotation.y += Math.atan2(Math.sin(a - g.rotation.y), Math.cos(a - g.rotation.y)) * (1 - Math.exp(-10 * dt)) }
    h.g.eyes = h.state === 'eyes'
    h.g.mood = h.state === 'fear' ? 'fear' : 'hunt'
    if (Math.hypot(g.position.x - b.x, g.position.z - b.z) > 1.75) return
    if (h.state === 'fear') {
      h.state = 'eyes'; this.pop = 1; this.onPhase('caught'); this.onPoints(200 * 2 ** this.chain++, 'ghost')
      if (isWrap(h.from, h.to)) h.t = Math.max(h.t, 0.5)
    } else if (h.state === 'hunt') { this.dead = true; this.onPhase('hit') }
  }

  private drawMap(b: BikePhysics) {
    const c = this.map.getContext('2d')!, disc = (x: number, z: number, r: number, color: string) => { c.fillStyle = color; c.beginPath(); c.arc(...this.px(x, z), r, 0, 7); c.fill() }
    c.clearRect(0, 0, 760, 190); c.drawImage(this.walls, 0, 0)
    for (const d of this.dots) if (!d.eaten) disc(d.x, d.z, d.big ? 6 : 2, '#ffe9b0')
    if (this.fruit.visible) disc(this.fruit.position.x, this.fruit.position.z, 7, '#ff2e44')
    this.hunters.forEach((h, i) => disc(h.g.group.position.x, h.g.group.position.z, h.state === 'eyes' ? 4 : 9, h.state === 'eyes' ? '#fff' : h.state === 'fear' ? (h.g.flash ? '#fff' : '#3a5cff') : ['#ff3040', '#ff9ad0', '#3ae8ff', '#ff9a3d'][i]))
    // Le joueur, la bouche dans le sens de la marche
    const [x, y] = this.px(b.x, b.z), a = Math.atan2(Math.cos(b.yaw), Math.sin(b.yaw)), m = 0.15 + 0.55 * smoothstep(-1, 1, Math.sin(this.time * 14))
    c.fillStyle = '#ffe14d'; c.beginPath(); c.moveTo(x, y); c.arc(x, y, 11, a + m, a - m + Math.PI * 2); c.fill()
  }
}
