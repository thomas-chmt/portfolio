import * as THREE from 'three'
import red from '../assets/projects/sus-red.png'
import blue from '../assets/projects/sus-blue.png'
import flappy from '../assets/projects/flappy.png'
import { COURT, GATE, HOOP, legTop, PIPES, pipeTop, RACK, SNAKE } from './games-ground'
import { drawIcon } from './icons'
import { clamp, lerp, seeded, smoothstep } from './math'
import { mergeStatic } from './merge'
import { glow, glowMat, NEON, tubes, type Line, type P3 } from './neon'
import { HIGH } from './streets'
import { canvasTexture } from './texture'

const G = HIGH.y
type Tick = (t: number, dt: number) => void
const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...extra })
const lit = (color: number, k = 0.45) => std(color, { emissive: color, emissiveIntensity: k })
const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
const steel = std(0x222845, { metalness: 0.4 }), dark = std(0x0c0f20)

/** Un jeu posé dans la ville : on le dessine dans son propre repère, puis il est tourné et posé d'un bloc. */
function site(x: number, y: number, z: number, turn = 0) {
  const group = new THREE.Group(), fixed = new THREE.Group(), lines: Line[] = []
  return {
    group,
    add(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = fixed) {
      const o = new THREE.Mesh(g, m)
      o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o)
      return o
    },
    line(a: P3, b: P3, color: number, k = 2, w = 0.1) { lines.push({ a, b, color: glow(color, k), w }) },
    done() {
      group.add(mergeStatic(fixed)); if (lines.length) group.add(tubes(lines))
      group.position.set(x, y, z); group.rotation.y = turn
      return group
    },
  }
}

/**
 * Le quartier arcade : mes premiers jeux, posés dans la ville autour du circuit. Leur plan est dans games-ground.ts,
 * ce qu'on heurte dans layout.ts, leurs écrans dans projects.ts.
 */
export function park() {
  const all = new THREE.Group(), ticks: Tick[] = [], hoop = basket(ticks), snake = serpent(ticks)
  all.add(gate(ticks), pipes(ticks), hoop.group, rack(ticks), snake.group)
  for (const f of ticks) f(0, 0) // chaque objet à sa place dès le départ, même si on n'est pas encore venu
  const last = new THREE.Vector3()
  return {
    group: all,
    /** Prévient quand on marque un panier ou qu'on croque la pomme. */
    tick(t: number, dt: number, rider: THREE.Vector3, on: (what: 'dunk' | 'apple') => void) {
      // De loin, tout reste en place, mais rien ne bouge
      if (Math.hypot(rider.x - 215, rider.z - 120) > 190) { last.copy(rider); return }
      for (const f of ticks) f(t, dt)
      const mid = rider.y + 0.9
      if (last.y + 0.9 > G + HOOP.y && mid <= G + HOOP.y && last.distanceTo(rider) < 3 && Math.hypot(rider.x - HOOP.x, rider.z - HOOP.z) < HOOP.r + 0.3 && hoop.score()) on('dunk')
      if (Math.hypot(rider.x - SNAKE.apple.x, mid - SNAKE.apple.y, rider.z - SNAKE.apple.z) < 2.9 && snake.eat()) on('apple')
      last.copy(rider)
    },
  }
}

/** L'entrée du quartier : une borne géante dont on traverse le socle, au bord de la piste. */
function gate(ticks: Tick[]) {
  const { add, line, group, done } = site(GATE.x, G, GATE.z), { half, h } = GATE, wide = half * 2 + 2
  for (const s of [-1, 1]) {
    add(box(2, h + 1, 2), steel, 0, h / 2 - 0.5, s * half)
    for (const side of [-1, 1]) for (const dz of [-1, 1]) line([side * 1.05, 0.2, s * half + dz], [side * 1.05, h, s * half + dz], s < 0 ? NEON.cyan : NEON.pink, 2.2)
  }
  add(box(2, 4, wide), dark, 0, h + 2, 0)
  const face = canvasTexture(1320, 290, (c) => {
    c.fillStyle = '#080a14'; c.fillRect(0, 0, 1320, 290)
    drawIcon(c, 'joystick', 160, 145, 100, '#f4e52e'); c.fillStyle = '#ff2e74'; c.font = '185px Bungee'; c.textBaseline = 'middle'; c.fillText('ARCADE', 300, 155)
  }), bright = new THREE.MeshBasicMaterial({ map: face, color: new THREE.Color(1.6, 1.6, 1.6) })
  for (const side of [-1, 1]) {
    for (const y of [h, h + 4]) line([side * 1.05, y, -wide / 2], [side * 1.05, y, wide / 2], NEON.acid, 2.2)
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(wide - 0.6, (wide - 0.6) * (290 / 1320)), bright)
    sign.position.set(side * 1.06, h + 2, 0); sign.rotation.y = (side * Math.PI) / 2; group.add(sign)
  }
  // Manche à balai sur le toit, qui bouge tout seul
  const stick = new THREE.Group(); stick.position.y = h + 4; stick.scale.setScalar(0.5); group.add(stick)
  add(new THREE.CylinderGeometry(0.4, 0.5, 5, 14), steel, 0, 2.5, 0, stick); add(new THREE.SphereGeometry(1.7, 28, 20), lit(0xff2e74, 0.7), 0, 5.6, 0, stick)
  ticks.push((t) => { stick.rotation.set(Math.sin(t * 1.1) * 0.3, 0, Math.sin(t * 1.7) * 0.25) })
  return done()
}

/** Flappy : les tuyaux du bas sortent de la chaussée ; ceux du haut sont la plomberie des immeubles, coudée au-dessus de la rue. */
function pipes(ticks: Tick[]) {
  const { add, line, group, done } = site(0, G, 0), { r, gap, bend, list } = PIPES
  const green = lit(0x2fae4e, 0.32), lip = lit(0x4fe07a, 0.4), hole = new THREE.MeshBasicMaterial({ color: 0x03130a })
  for (const { x, z, h, wall } of list) {
    const side = Math.sign(wall - z), top = pipeTop(h), y0 = h + gap, turn = top - bend
    add(new THREE.CylinderGeometry(r, r, h + 1, 26), green, x, (h - 1) / 2, z); add(new THREE.CylinderGeometry(r * 1.18, r * 1.18, 0.9, 26), lip, x, h - 0.44, z)
    add(new THREE.CylinderGeometry(r, r, turn - y0, 26), green, x, (turn + y0) / 2, z); add(new THREE.CylinderGeometry(r * 1.18, r * 1.18, 1.1, 26), lip, x, y0 + 0.54, z)
    // L'intérieur, noir : un tuyau est creux
    for (const [y, up] of [[h + 0.025, -1], [y0 - 0.025, 1]]) add(new THREE.CircleGeometry(r * 0.94, 30).rotateX((up * Math.PI) / 2), hole, x, y, z)
    add(new THREE.TorusGeometry(bend, r, 18, 14, Math.PI / 2).rotateY((side * Math.PI) / 2), green, x, turn, z + side * bend)
    const from = z + side * bend, long = Math.abs(wall - from) + 0.2
    add(new THREE.CylinderGeometry(r, r, long, 26).rotateX(Math.PI / 2), green, x, top, from + (side * long) / 2)
    add(new THREE.CylinderGeometry(r * 1.25, r * 1.25, 0.8, 26).rotateX(Math.PI / 2), lip, x, top, wall - side * 0.4)
  }
  // L'écran, sur la façade d'en face, est une fenêtre de navigateur
  const z = list[1].wall - 0.2, x = 217.2
  add(box(14.6, 0.9, 0.3), std(0x2b3150), x, 7.35, z); add(box(14.6, 5.6, 0.2), dark, x, 4.2, z + 0.05)
  for (const [i, c] of [NEON.pink, NEON.acid, 0x6dffb0].entries()) add(new THREE.SphereGeometry(0.22, 12, 8), glowMat(c, 1.6), x + 6.6 - i * 0.75, 7.35, z - 0.18, group)
  line([x - 7.3, 1.4, z - 0.1], [x + 7.3, 1.4, z - 0.1], 0x6dffb0, 1.4, 0.07)
  const map = new THREE.TextureLoader().load(flappy); map.colorSpace = THREE.SRGBColorSpace
  const bird = new THREE.Sprite(new THREE.SpriteMaterial({ map, alphaTest: 0.4 })); bird.scale.setScalar(2.3); group.add(bird)
  const stops: [number, number][] = [[202, 6], ...list.map(({ x, h }): [number, number] => [x, h + gap / 2 + 0.3]), [236, 8]]
  ticks.push((t) => {
    const u = (t * 0.07) % 1, x = lerp(202, 236, u > 0.5 ? 2 - u * 2 : u * 2)
    let i = 0; while (i < stops.length - 2 && stops[i + 1][0] < x) i++
    const [p, q] = [stops[i], stops[i + 1]], flap = Math.abs(Math.sin(t * 5))
    bird.position.set(x, lerp(p[1], q[1], smoothstep(0, 1, clamp((x - p[0]) / (q[0] - p[0]), 0, 1))) + flap * 0.5, list[0].z + (x - list[0].x) * 0.16)
    bird.material.rotation = (flap - 0.5) * 0.5
  })
  return done()
}

/** SUS Ball : le panneau du panier est l'écran. Dessiné autour de l'anneau, on y joue vers +z. */
function basket(ticks: Tick[]) {
  const { add, line, group, done } = site(HOOP.x, G, HOOP.z, Math.PI / 2), { y, r } = HOOP, board = HOOP.board - HOOP.x
  for (const s of [-6.5, 6.5]) add(box(1, 12, 1), steel, s, 5, board + 1.6)
  add(box(15, 8.2, 0.5), dark, 0, 8.1, board + 0.3); add(box(0.5, 0.4, board - r), steel, 0, y, (board + r) / 2)
  for (const s of [-1, 1]) line([s * 7.5, 4, board], [s * 7.5, 12.2, board], 0xff4a4a, 2.2)
  line([-7.5, 4, board], [7.5, 4, board], 0xff4a4a, 2.2); line([-7.5, 12.2, board], [7.5, 12.2, board], 0xff4a4a, 2.2)
  const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.14, 10, 48).rotateX(Math.PI / 2), glowMat(NEON.orange, 2.4)); rim.position.y = y; group.add(rim)
  for (let i = 0; i < 16; i++) for (const d of [1, -1]) {
    const at = (k: number, h: number, q: number): P3 => [Math.cos(k) * q, h, Math.sin(k) * q], a = (i / 16) * Math.PI * 2
    line(at(a, y, r), at(a + d * 0.35, y - 1, r * 0.82), 0xd8f7ff, 0.8, 0.035); line(at(a + d * 0.35, y - 1, r * 0.82), at(a, y - 1.9, r * 0.72), 0xd8f7ff, 0.8, 0.035)
  }
  const ball = new THREE.Group()
  add(new THREE.SphereGeometry(1.1, 26, 18), lit(0xff7a1a, 0.5), 0, 0, 0, ball)
  for (const k of [0, 1]) add(new THREE.TorusGeometry(1.11, 0.05, 6, 36).rotateY((k * Math.PI) / 2), dark, 0, 0, 0, ball)
  add(new THREE.TorusGeometry(1.11, 0.05, 6, 36).rotateX(Math.PI / 2), dark, 0, 0, 0, ball)
  group.add(ball)
  // Le ballon rebondit au bord du terrain ; après un panier, il fait la fête
  let dunk = 0
  ticks.push((t, dt) => { dunk = Math.max(0, dunk - dt); ball.position.set(-6.4, 1.1 + Math.abs(Math.sin(t * (dunk ? 6 : 2.6))) * (dunk ? 6 : 3), -14); ball.rotation.set(t * 1.3, t * 0.7, 0) })
  const loader = new THREE.TextureLoader()
  for (const [src, s] of [[red, -1], [blue, 1]] as const) {
    const map = loader.load(src, (m) => { const i = m.image as HTMLImageElement; o.scale.set((i.width / i.height) * 4.4, 4.4, 1) }); map.colorSpace = THREE.SRGBColorSpace
    const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, color: 0xc8c8d8, alphaTest: 0.5, side: THREE.DoubleSide }))
    o.position.set(s * 9.6, 2.3, 1); o.rotation.y = Math.PI + s * 0.35; o.scale.setScalar(4.4); group.add(o)
    ticks.push((t) => { o.position.y = 2.3 + Math.abs(Math.sin(t * (dunk ? 7 : 1.6) + s)) * (dunk ? 1.6 : 0.25) })
  }
  // Le terrain, peint sur le bitume
  const half = (COURT.z1 - COURT.z0) / 2, z0 = COURT.x0 - HOOP.x, z1 = COURT.x1 - HOOP.x, k = 1536 / (z1 - z0)
  const map = canvasTexture(Math.round(half * 2 * k), 1536, (c) => {
    c.scale(k, k); c.translate(half, -z0); c.lineWidth = 0.22; c.strokeStyle = '#d8f7ff'
    c.fillStyle = '#5a1f3c'; c.fillRect(-half, z0, half * 2, z1 - z0); c.strokeRect(0.4 - half, z0 + 0.4, half * 2 - 0.8, z1 - z0 - 0.8)
    c.fillStyle = '#4a2a86'; c.fillRect(-3, board - 12, 6, 11.4); c.strokeRect(-3, board - 12, 6, 11.4)
    c.beginPath(); c.arc(0, board - 12, 3, Math.PI, 0); c.stroke(); c.beginPath(); c.arc(0, board - 6, 7.4, Math.PI, 0); c.moveTo(-7.4, board - 6); c.lineTo(-7.4, z1 - 0.4); c.moveTo(7.4, board - 6); c.lineTo(7.4, z1 - 0.4); c.stroke()
    c.beginPath(); c.moveTo(0.4 - half, z0 + 9.5); c.lineTo(half - 0.4, z0 + 9.5); c.stroke()
  })
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(half * 2, z1 - z0).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, color: 0x8a8fa8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.28, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
  floor.position.set(0, 0.03, (z0 + z1) / 2); floor.receiveShadow = true; group.add(floor)
  return { group: done(), score: () => { if (dunk) return false; dunk = 3; return true } }
}

/** Puissance 4 : une vraie partie, jouée en boucle. Dessiné face à -z, puis tourné vers la rue. */
function rack(ticks: Tick[]) {
  const { add, line, group, done } = site(RACK.x, G, RACK.z, Math.PI / 2), { cell: c, base } = RACK, W = 7 * c, H = 6 * c
  const shape = new THREE.Shape().moveTo(-W / 2, 0).lineTo(W / 2, 0).lineTo(W / 2, H).lineTo(-W / 2, H).closePath()
  for (let i = 0; i < 7; i++) for (let j = 0; j < 6; j++) shape.holes.push(new THREE.Path().absarc((i - 3) * c, (j + 0.5) * c, c * 0.4, 0, Math.PI * 2, true))
  const plate = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false, curveSegments: 14 }), paint = lit(0x2a34d8, 0.35)
  for (const dz of [-0.55, 0.4]) add(plate, paint, 0, base, dz)
  for (const s of [-1, 1]) { add(box(0.4, H + base + 1, 1.4), steel, s * (W / 2 + 0.2), (H + base - 1) / 2, 0); line([s * (W / 2 + 0.2), 0.2, -0.75], [s * (W / 2 + 0.2), base + H, -0.75], 0x9a6bff, 2.2) }
  add(box(W, base + 1, 0.9), dark, 0, (base - 1) / 2, 0.1)
  // Une partie tirée au hasard, gardée si quelqu'un gagne au bon moment
  let moves: [number, number][] = [], win: number[] = []
  for (let seed = 1; !win.length && seed < 400; seed++) {
    const rnd = seeded(seed), grid = new Map<string, number>(), top = Array<number>(7).fill(0)
    moves = []
    while (moves.length < 34 && !win.length) {
      const i = Math.floor(rnd() * 7); if (top[i] > 5) continue
      const j = top[i]++, who = moves.length % 2
      grid.set(`${i},${j}`, who); moves.push([i, j])
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        const run = [[i, j]]
        for (const s of [-1, 1]) for (let k = 1; grid.get(`${i + dx * k * s},${j + dy * k * s}`) === who; k++) run.push([i + dx * k * s, j + dy * k * s])
        if (run.length > 3) win = run.map(([a, b]) => moves.findIndex((m) => m[0] === a && m[1] === b))
      }
    }
    if (moves.length < 18) win = []
  }
  const discs = new THREE.InstancedMesh(new THREE.CylinderGeometry(c * 0.45, c * 0.45, 0.5, 28).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial(), moves.length)
  const colors = [glow(NEON.pink, 0.95), glow(NEON.acid, 0.85)], white = glow(0xffffff, 1.5), mix = new THREE.Color(), o = new THREE.Object3D(), every = 1.1, all = moves.length * every, end = all + 5
  discs.frustumCulled = false; group.add(discs)
  ticks.push((t) => {
    const now = t % end
    moves.forEach(([i, j], n) => {
      const age = now - n * every, rest = (j + 0.5) * c, fall = now - all - 3.4
      let y = age < 0 ? -99 : Math.max(rest, H + 2 - 13 * age * age)
      if (fall > 0) y = rest - 13 * fall * fall
      o.position.set((3 - i) * c, base + y, 0); o.scale.setScalar(age < 0 || base + y < base + 0.2 ? 0.0001 : 1); o.updateMatrix(); discs.setMatrixAt(n, o.matrix)
      mix.copy(colors[n % 2]); if (now > all && win.includes(n)) mix.lerp(white, 0.5 + 0.5 * Math.sin(t * 7)); discs.setColorAt(n, mix)
    })
    discs.instanceMatrix.needsUpdate = true; if (discs.instanceColor) discs.instanceColor.needsUpdate = true
  })
  return done()
}

/** Snake : le corps est une route ; on le voit de loin, un carré clair, un carré foncé, comme sur l'écran. */
function serpent(ticks: Tick[]) {
  const { add, line, group, done } = site(0, 0, 0), { head, apple: at, screen: s } = SNAKE, z = (head.z0 + head.z1) / 2, y = head.y
  for (const [px, pz] of SNAKE.pillars) { const top = legTop(px, pz); add(box(0.8, 5.3, 0.8), steel, px, top - 2.65, pz); line([px - 0.42, G + 0.2, pz], [px - 0.42, top, pz], 0x6dffb0, 1.6, 0.07) }
  const skins = [lit(0x1f9a58, 0.42), lit(0x36c878, 0.42)], GLOW = 0x6dffb0
  const slab = (x0: number, x1: number, z0: number, z1: number, a: number, b: number, thick: number, skin: THREE.Material) => {
    const g = box(x1 - x0, thick, z1 - z0), p = g.attributes.position
    for (let i = 0; i < p.count; i++) p.setY(i, p.getY(i) - thick / 2 + (p.getX(i) < 0 ? a : b))
    g.computeVertexNormals(); add(g, skin, (x0 + x1) / 2, 0, (z0 + z1) / 2)
  }
  const at0 = (x: number, z: number) => SNAKE.body.some((p) => x > p.x0 && x < p.x1 && z > p.z0 && z < p.z1) || (x > head.x0 && x < head.x1 && z > head.z0 && z < head.z1)
  SNAKE.body.forEach((p, i) => {
    slab(p.x0, p.x1, p.z0, p.z1, p.west, p.east, i ? 0.7 : 0.4, skins[i % 2])
    // Un liseré, seulement là où le corps s'arrête
    const mx = (p.x0 + p.x1) / 2, mz = (p.z0 + p.z1) / 2, e = 0.05
    for (const [zz, out] of [[p.z0, -1], [p.z1, 1]]) if (!at0(mx, zz + out)) line([p.x0, p.west + e, zz], [p.x1, p.east + e, zz], GLOW, 1.9, 0.12)
    for (const [xx, out, h] of [[p.x0, -1, p.west], [p.x1, 1, p.east]]) if (i && !at0(xx + out, mz)) line([xx, h + e, p.z0], [xx, h + e, p.z1], GLOW, 1.9, 0.12)
  })
  slab(head.x0, head.x1, head.z0, head.z1, y, y, 0.9, skins[1])
  for (const zz of [head.z0, head.z1]) line([head.x0, y, zz], [head.x1, y, zz], GLOW, 1.9, 0.12)
  line([head.x0, y, head.z0], [head.x0, y, head.z1], GLOW, 1.9, 0.12)
  // Il regarde vers l'ouest, au-dessus des voitures qui sortent du tunnel
  for (const k of [-1, 1]) {
    add(new THREE.SphereGeometry(1.35, 22, 16), lit(0xe6f6ff, 0.5), head.x0 + 2, y + 0.9, z + k * 4.3)
    add(new THREE.SphereGeometry(0.66, 16, 12), dark, head.x0 + 0.95, y + 1.1, z + k * 4.5)
    line([head.x0, y - 0.5, z + k * 0.12], [head.x0 - 3, y - 0.8, z + k * 0.12], NEON.pink, 2, 0.3); line([head.x0 - 3, y - 0.8, z + k * 0.12], [head.x0 - 4.6, y - 0.9, z + k], NEON.pink, 2, 0.3)
  }
  const apple = new THREE.Group(); apple.position.set(at.x, at.y, at.z); group.add(apple)
  add(new THREE.SphereGeometry(1.5, 26, 18).scale(1, 0.92, 1), lit(0xff2e4a, 0.8), 0, 0, 0, apple); add(box(0.2, 1, 0.2), steel, 0.1, 1.7, 0, apple)
  add(new THREE.SphereGeometry(0.6, 12, 8).scale(1, 0.25, 0.5), lit(0x6dffb0, 0.8), 0.7, 2, 0, apple)
  let gone = 0
  ticks.push((t, dt) => { gone = Math.max(0, gone - dt); apple.rotation.y = t; apple.position.y = at.y + Math.sin(t * 1.8) * 0.25; apple.scale.setScalar(Math.max(0.001, smoothstep(0.5, 0, gone))) })
  // L'écran, sur ses deux poteaux
  for (const k of [-1, 1]) add(box(0.4, 5, 0.4), steel, s.x + k * 4.4, G + 1.5, s.z + 0.2)
  add(box(s.w + 0.4, s.h + 0.4, 0.3), dark, s.x, G + s.y, s.z + 0.2)
  for (const k of [-1, 1]) line([s.x - s.w / 2 - 0.2, G + s.y + k * (s.h / 2 + 0.2), s.z], [s.x + s.w / 2 + 0.2, G + s.y + k * (s.h / 2 + 0.2), s.z], 0x6dffb0, 1.8, 0.08)
  return { group: done(), eat: () => { if (gone) return false; gone = 6; return true } }
}
