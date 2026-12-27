import * as THREE from 'three'
import red from '../assets/projects/sus-red.png'
import blue from '../assets/projects/sus-blue.png'
import flappy from '../assets/projects/flappy.png'
import { HALL_AT, HOOP, PARK, RACK, SNAKE } from './layout'
import { drawIcon } from './icons'
import { clamp, lerp, seeded, smoothstep } from './math'
import { mergeStatic } from './merge'
import { glow, glowMat, NEON, tubes, type Line, type P3 } from './neon'
import { HALL, ROOF, SHAFTS, shaftHeight, type Shaft } from './terrain'
import { DOOR, SUB } from './subway-ground'
import { canvasTexture } from './texture'

/**
 * La salle d'arcade, sous la ville : chaque jeu y est une attraction. Les volumes sont dans layout.ts, les écrans dans projects.ts.
 * Tout est dessiné dans le plan de la salle, puis tourné et descendu d'un bloc.
 */
export function park() {
  const group = new THREE.Group(), fixed = new THREE.Group(), lines: Line[] = [], ticks: ((t: number, dt: number) => void)[] = []
  const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.45, ...extra })
  const lit = (color: number, k = 0.45) => std(color, { emissive: color, emissiveIntensity: k })
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = fixed) => {
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o)
    return o
  }
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
  const line = (a: P3, b: P3, color: number, k = 2, w = 0.1) => lines.push({ a, b, color: glow(color, k), w })
  const steel = std(0x222845, { metalness: 0.4 }), dark = std(0x0c0f20)

  // Au bas de la rampe : une borne géante dont on traverse le socle
  {
    const { gate: x, road: z } = PARK
    for (const s of [-1, 1]) {
      add(box(3, 9, 2), steel, x, 4.5, z + s * 9)
      for (const dz of [-1, 1]) line([x - 1.55, 0.2, z + s * 9 + dz], [x - 1.55, 9, z + s * 9 + dz], s < 0 ? NEON.cyan : NEON.pink, 2.2)
    }
    add(box(3, 5, 22), dark, x, 11.5, z)
    for (const y of [9, 14]) line([x - 1.55, y, z - 11], [x - 1.55, y, z + 11], NEON.acid, 2.2)
    const face = canvasTexture(1320, 290, (c) => {
      c.fillStyle = '#080a14'; c.fillRect(0, 0, 1320, 290)
      drawIcon(c, 'joystick', 160, 145, 100, '#f4e52e'); c.fillStyle = '#ff2e74'; c.font = '185px Bungee'; c.textBaseline = 'middle'; c.fillText('ARCADE', 300, 155)
    })
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(21, 4.6), new THREE.MeshBasicMaterial({ map: face, color: new THREE.Color(1.6, 1.6, 1.6) }))
    sign.position.set(x - 1.56, 11.5, z); sign.rotation.y = -Math.PI / 2; group.add(sign)
    // Manche à balai sur le toit, qui bouge tout seul
    const stick = new THREE.Group(); stick.position.set(x, 14, z); stick.scale.setScalar(0.36); group.add(stick)
    add(new THREE.CylinderGeometry(0.4, 0.5, 5, 14), steel, 0, 2.5, 0, stick); add(new THREE.SphereGeometry(1.7, 28, 20), lit(0xff2e74, 0.7), 0, 5.6, 0, stick)
    ticks.push((t) => { stick.rotation.set(Math.sin(t * 1.1) * 0.3, 0, Math.sin(t * 1.7) * 0.25) })
  }

  // Snake : le corps est la piste ; ici la tête, les piliers et la pomme
  const apple = new THREE.Group()
  let gone = 0
  {
    for (const [x, z] of SNAKE.pillars) { add(box(0.8, SNAKE.y - 0.6, 0.8), steel, x, (SNAKE.y - 0.6) / 2, z); line([x - 0.42, 0.2, z], [x - 0.42, SNAKE.y - 0.7, z], 0x6dffb0, 1.6, 0.07) }
    const { x, z } = SNAKE.head, y = SNAKE.y
    for (const s of [-1, 1]) {
      add(new THREE.SphereGeometry(1.25, 22, 16), lit(0xe6f6ff, 0.5), x + s * 4.4, y + 0.9, z + 1.5)
      add(new THREE.SphereGeometry(0.62, 16, 12), dark, x + s * 4.6, y + 1.1, z + 2.45)
      line([x + s * 0.12, y - 1, z + 4], [x + s * 0.12, y - 1.2, z + 7], NEON.pink, 2, 0.3); line([x + s * 0.12, y - 1.2, z + 7], [x + s * 1, y - 1.3, z + 8.6], NEON.pink, 2, 0.3)
    }
    apple.position.set(SNAKE.apple.x, SNAKE.apple.y, SNAKE.apple.z); group.add(apple)
    add(new THREE.SphereGeometry(1.5, 26, 18).scale(1, 0.92, 1), lit(0xff2e4a, 0.8), 0, 0, 0, apple); add(box(0.2, 1, 0.2), steel, 0.1, 1.7, 0, apple)
    add(new THREE.SphereGeometry(0.6, 12, 8).scale(1, 0.25, 0.5), lit(0x6dffb0, 0.8), 0.7, 2, 0, apple)
    ticks.push((t, dt) => { gone = Math.max(0, gone - dt); apple.rotation.y = t; apple.position.y = SNAKE.apple.y + Math.sin(t * 1.8) * 0.25; apple.scale.setScalar(Math.max(0.001, smoothstep(0.5, 0, gone))) })
  }

  // SUS Ball : le panneau du panier est l'écran
  const ball = new THREE.Group()
  let dunk = 0
  {
    const { x, y, z, r, board } = HOOP
    for (const s of [-6.5, 6.5]) add(box(1, 11, 1), steel, x + s, 5.5, board + 1.6)
    add(box(15, 8.2, 0.5), dark, x, 8.1, board + 0.3); add(box(0.5, 0.4, board - z - r), steel, x, y, (board + z + r) / 2)
    for (const s of [-1, 1]) line([x + s * 7.5, 4, board], [x + s * 7.5, 12.2, board], 0xff4a4a, 2.2)
    line([x - 7.5, 4, board], [x + 7.5, 4, board], 0xff4a4a, 2.2); line([x - 7.5, 12.2, board], [x + 7.5, 12.2, board], 0xff4a4a, 2.2)
    const rim = new THREE.Mesh(new THREE.TorusGeometry(r, 0.14, 10, 48).rotateX(Math.PI / 2), glowMat(NEON.orange, 2.4)); rim.position.set(x, y, z); group.add(rim)
    for (let i = 0; i < 16; i++) for (const d of [1, -1]) {
      const at = (k: number, h: number, q: number): P3 => [x + Math.cos(k) * q, h, z + Math.sin(k) * q], a = (i / 16) * Math.PI * 2
      line(at(a, y, r), at(a + d * 0.35, y - 1, r * 0.82), 0xd8f7ff, 0.8, 0.035); line(at(a + d * 0.35, y - 1, r * 0.82), at(a, y - 1.9, r * 0.72), 0xd8f7ff, 0.8, 0.035)
    }
    add(new THREE.SphereGeometry(1.1, 26, 18), lit(0xff7a1a, 0.5), 0, 0, 0, ball)
    for (const k of [0, 1]) add(new THREE.TorusGeometry(1.11, 0.05, 6, 36).rotateY((k * Math.PI) / 2), dark, 0, 0, 0, ball)
    add(new THREE.TorusGeometry(1.11, 0.05, 6, 36).rotateX(Math.PI / 2), dark, 0, 0, 0, ball)
    group.add(ball)
    // Le ballon rebondit au bord du terrain ; après un panier, il fait la fête
    ticks.push((t, dt) => { dunk = Math.max(0, dunk - dt); ball.position.set(x - 11, 1.1 + Math.abs(Math.sin(t * (dunk ? 6 : 2.6))) * (dunk ? 6 : 3), 62); ball.rotation.set(t * 1.3, t * 0.7, 0) })
    const loader = new THREE.TextureLoader()
    for (const [src, s] of [[red, -1], [blue, 1]] as const) {
      const map = loader.load(src, (m) => { const i = m.image as HTMLImageElement; o.scale.set((i.width / i.height) * 5, 5, 1) }); map.colorSpace = THREE.SRGBColorSpace
      const o = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map, color: 0xc8c8d8, alphaTest: 0.5, side: THREE.DoubleSide }))
      o.position.set(x + s * 11, 2.6, board - 1); o.rotation.y = Math.PI + s * 0.35; o.scale.setScalar(5); group.add(o)
      ticks.push((t) => { o.position.y = 2.6 + Math.abs(Math.sin(t * (dunk ? 7 : 1.6) + s)) * (dunk ? 1.6 : 0.25) })
    }
  }

  // Puissance 4 : une vraie partie, jouée en boucle
  {
    const { x, z, cell: c, base } = RACK, W = 7 * c, H = 6 * c
    const shape = new THREE.Shape().moveTo(-W / 2, 0).lineTo(W / 2, 0).lineTo(W / 2, H).lineTo(-W / 2, H).closePath()
    for (let i = 0; i < 7; i++) for (let j = 0; j < 6; j++) shape.holes.push(new THREE.Path().absarc((i - 3) * c, (j + 0.5) * c, c * 0.4, 0, Math.PI * 2, true))
    const plate = new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false, curveSegments: 14 }), paint = lit(0x2a34d8, 0.35)
    for (const dz of [-0.55, 0.4]) add(plate, paint, x, base, z + dz)
    for (const s of [-1, 1]) { add(box(0.4, H + base, 1.4), steel, x + s * (W / 2 + 0.2), (H + base) / 2, z); line([x + s * (W / 2 + 0.2), 0.2, z - 0.75], [x + s * (W / 2 + 0.2), base + H, z - 0.75], 0x9a6bff, 2.2) }
    add(box(W, base, 0.9), dark, x, base / 2, z + 0.1)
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
        o.position.set(x - (i - 3) * c, base + y, z); o.scale.setScalar(age < 0 || base + y < base + 0.2 ? 0.0001 : 1); o.updateMatrix(); discs.setMatrixAt(n, o.matrix)
        mix.copy(colors[n % 2]); if (now > all && win.includes(n)) mix.lerp(white, 0.5 + 0.5 * Math.sin(t * 7)); discs.setColorAt(n, mix)
      })
      discs.instanceMatrix.needsUpdate = true; if (discs.instanceColor) discs.instanceColor.needsUpdate = true
    })
  }

  // Flappy : des tuyaux, un oiseau qui passe entre eux
  {
    const green = lit(0x2fae4e, 0.32), lip = lit(0x4fe07a, 0.4), z = PARK.pipes.z
    const pipe = (x: number, y0: number, y1: number, r: number, mouth: number, pz = z) => { add(new THREE.CylinderGeometry(r, r, y1 - y0, 26), green, x, (y0 + y1) / 2, pz); add(new THREE.CylinderGeometry(r * 1.2, r * 1.2, 1.3, 26), lip, x, mouth, pz) }
    for (const [x, h] of PARK.pipes.list) { pipe(x, 0, h, 2, h - 0.65); pipe(x, h + 6.5, 16.7, 2, h + 7.15) }
    for (const x of PARK.pipes.frame) pipe(x, 0, 7.6, 0.9, 7.2, -12.6)
    // L'écran est une fenêtre de navigateur
    const [a, b] = PARK.pipes.frame
    add(box(b - a - 1.6, 1, 0.3), std(0x2b3150), (a + b) / 2, 7.95, -12); add(box(b - a - 1.6, 5, 0.3), dark, (a + b) / 2, 5, -12.2)
    for (const [i, c] of [NEON.pink, NEON.acid, 0x6dffb0].entries()) add(new THREE.SphereGeometry(0.24, 12, 8), glowMat(c, 1.6), a + 1.7 + i * 0.8, 7.95, -11.85, group)
    const map = new THREE.TextureLoader().load(flappy); map.colorSpace = THREE.SRGBColorSpace
    const bird = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), new THREE.MeshBasicMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide })); group.add(bird)
    const stops: P2[] = [[112, 9], ...PARK.pipes.list.map(([x, h]): P2 => [x, h + 3.2]), [196, 10]]
    ticks.push((t) => {
      const u = (t * 0.045) % 1, back = u > 0.5, k = back ? 2 - u * 2 : u * 2, x = lerp(112, 196, k)
      let i = 0; while (i < stops.length - 2 && stops[i + 1][0] < x) i++
      const [p, q] = [stops[i], stops[i + 1]], flap = Math.abs(Math.sin(t * 5))
      bird.position.set(x, lerp(p[1], q[1], smoothstep(0, 1, clamp((x - p[0]) / (q[0] - p[0]), 0, 1))) + flap * 0.7, z)
      bird.rotation.z = (flap - 0.5) * 0.5 * (back ? -1 : 1); bird.scale.x = back ? -1 : 1
    })
  }

  // Le sol : quadrillage de Snake, terrain de basket, jetons
  {
    const x0 = 110, x1 = 200, z0 = -18, z1 = 104, k = 2048 / (x1 - x0)
    const map = canvasTexture(2048, Math.round((z1 - z0) * k), (c) => {
      c.scale(k, k); c.translate(-x0, -z0); c.fillStyle = '#141830'; c.fillRect(x0, z0, x1 - x0, z1 - z0)
      for (let x = 122; x < 194; x += 4) for (let z = 2; z < 50; z += 4) if (((x - 122) / 4 + (z - 2) / 4) % 2 === 0) { c.fillStyle = '#143a3a'; c.fillRect(x, z, 4, 4) }
      c.fillStyle = '#171b30'; c.fillRect(x0, 19, x1 - x0, 10)
      c.fillStyle = '#5f8fb0'; for (let x = 112; x < 196; x += 6) c.fillRect(x, 23.9, 3, 0.2)
      c.fillStyle = '#0d4f6b'; c.fillRect(114, -8, 48, 8); c.strokeStyle = '#6dffb0'; c.lineWidth = 0.3; c.strokeRect(114, -8, 48, 8)
      const X = HOOP.x
      c.fillStyle = '#5a1f3c'; c.fillRect(X - 15, 53, 30, HOOP.board - 53); c.strokeStyle = '#d8f7ff'; c.lineWidth = 0.35; c.strokeRect(X - 14.4, 53.6, 28.8, HOOP.board - 54.2)
      c.fillStyle = '#4a2a86'; c.fillRect(X - 4, HOOP.board - 14, 8, 13.4); c.strokeRect(X - 4, HOOP.board - 14, 8, 13.4)
      c.beginPath(); c.arc(X, HOOP.board - 14, 4, Math.PI, 0); c.stroke(); c.beginPath(); c.arc(X, HOOP.board - 2, 13, Math.PI, 0); c.stroke()
      const rnd = seeded(4)
      for (let i = 0; i < 7; i++) for (let j = 0; j < 3; j++) { c.fillStyle = rnd() > 0.5 ? '#7a1a4c' : '#6a6420'; c.beginPath(); c.arc(RACK.x + (i - 3) * 4, 66 + j * 9.5, 1.9, 0, 7); c.fill() }
    })
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map, color: 0x8a8fa8, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.28, transparent: true, roughness: 0.6, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }))
    m.position.set((x0 + x1) / 2, 0.015, (z0 + z1) / 2); m.receiveShadow = true; group.add(m)
  }

  // Les murs et le plafond : béton sombre, lignes de néon, et une ouverture au bas de la rampe
  {
    const h = ROOF - HALL.floor, x0 = HALL.z0 - HALL_AT.z, x1 = HALL.z1 - HALL_AT.z, z0 = HALL_AT.x - HALL.x1, z1 = HALL_AT.x - HALL.x0
    const [city, port] = SHAFTS, a = HALL_AT.x - city.x1, b = HALL_AT.x - city.x0, c0 = HALL_AT.x - port.x1, c1 = HALL_AT.x - port.x0, mx = (x0 + x1) / 2, mz = (z0 + z1) / 2
    const wall = std(0x1b2040, { roughness: 0.8, emissive: 0x141a40, emissiveIntensity: 0.6 }), top = std(0x10132a, { roughness: 1, side: THREE.DoubleSide })
    add(box(x1 - x0, h, 0.6), wall, mx, h / 2, z0 - 0.3);
    // Côté ouest, le mur s'ouvre sur le quai du métro
    const d0 = DOOR.z0 - HALL_AT.z - 0.1, d1 = DOOR.z1 - HALL_AT.z + 0.1, dh = SUB.clear + 0.1
    add(box(d0 - x0, h, 0.6), wall, (x0 + d0) / 2, h / 2, z1 + 0.3); add(box(x1 - d1, h, 0.6), wall, (x1 + d1) / 2, h / 2, z1 + 0.3); add(box(d1 - d0, h - dh, 0.6), wall, (d0 + d1) / 2, (h + dh) / 2, z1 + 0.3)
    add(box(0.6, h, c0 - z0), wall, x1 + 0.3, h / 2, (c0 + z0) / 2); add(box(0.6, h, z1 - c1), wall, x1 + 0.3, h / 2, (z1 + c1) / 2)
    add(box(0.6, h, a - z0), wall, x0 - 0.3, h / 2, (a + z0) / 2); add(box(0.6, h, z1 - b), wall, x0 - 0.3, h / 2, (z1 + b) / 2)
    add(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(Math.PI / 2), top, mx, h, mz)
    for (const [y, c] of [[0.4, NEON.pink], [6, NEON.violet], [12, NEON.cyan]] as const) {
      line([x0, y, z0 + 0.05], [x1, y, z0 + 0.05], c, 1.3); line([x0, y, z1 - 0.05], [y < dh ? d0 - 0.3 : x1, y, z1 - 0.05], c, 1.3); if (y < dh) line([d1 + 0.3, y, z1 - 0.05], [x1, y, z1 - 0.05], c, 1.3); line([x1 - 0.05, y, z0], [x1 - 0.05, y, c0], c, 1.3); line([x1 - 0.05, y, c1], [x1 - 0.05, y, z1], c, 1.3)
      line([x0 + 0.05, y, z0], [x0 + 0.05, y, a], c, 1.3); line([x0 + 0.05, y, b], [x0 + 0.05, y, z1], c, 1.3)
    }
    // Plafond : des rampes lumineuses, comme dans une vraie salle de jeux
    for (let x = x0 + 9; x < x1; x += 12) line([x, h - 0.15, z0 + 4], [x, h - 0.15, z1 - 4], Math.round((x - x0) / 12) % 2 ? NEON.violet : NEON.cyan, 1.5, 0.2)
  }

  group.add(mergeStatic(fixed), tubes(lines))
  group.rotation.y = -Math.PI / 2; group.position.set(HALL_AT.x, HALL.floor, HALL_AT.z)
  const all = new THREE.Group(), ways = SHAFTS.map(entrance); all.add(group, ...ways.map((w) => w.group))
  for (const f of ticks) f(0, 0) // chaque objet à sa place dès le départ, même si on n'est pas encore venu
  const last = new THREE.Vector3(), here = new THREE.Vector3()
  return {
    group: all,
    /** Prévient quand on marque un panier ou qu'on croque la pomme. */
    tick(t: number, dt: number, rider: THREE.Vector3, on: (what: 'dunk' | 'apple') => void) {
      for (const w of ways) w.tick(t)
      // Invisible depuis la ville, sauf près des entrées
      group.visible = rider.y < -1 || SHAFTS.some((s) => Math.hypot(rider.x - s.x0 - 6, rider.z - s.top) < 60)
      if (!group.visible) return
      for (const f of ticks) f(t, dt)
      const bike = here.set(rider.z - HALL_AT.z, rider.y - HALL.floor, HALL_AT.x - rider.x)
      const mid = bike.y + 0.9
      if (!dunk && last.y + 0.9 > HOOP.y && mid <= HOOP.y && last.distanceTo(bike) < 3 && Math.hypot(bike.x - HOOP.x, bike.z - HOOP.z) < HOOP.r + 0.3) { dunk = 3; on('dunk') }
      if (!gone && Math.hypot(bike.x - SNAKE.apple.x, mid - SNAKE.apple.y, bike.z - SNAKE.apple.z) < 2.9) { gone = 6; on('apple') }
      last.copy(bike)
    },
  }
}
type P2 = [number, number]

/** Une descente : tranchée, portique, puis tunnel de lumière jusqu'à la salle. */
function entrance(s: Shaft) {
  const group = new THREE.Group(), fixed = new THREE.Group(), lines: Line[] = []
  const { x0, x1, top: z0, foot: z1, open } = s, w = x1 - x0, cx = (x0 + x1) / 2, F = HALL.floor, down = z1 > z0 ? 1 : -1, end = down > 0 ? HALL.z0 : HALL.z1
  const shape = (pts: P3[], color: number, glowing = 0x000000) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(pts.flatMap(() => [0, 0]), 2))
    g.setIndex([0, 1, 2, 0, 2, 3]); g.computeVertexNormals()
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ color, emissive: glowing, roughness: 0.6, side: THREE.DoubleSide })); m.receiveShadow = true; group.add(m)
  }
  shape([[x0, 0, z0], [x0, F, z1], [x1, F, z1], [x1, 0, z0]], 0x1a1f3a, 0x070a18)
  for (const x of [x0, x1]) {
    shape([[x, 0, z0], [x, F, z1], [x, F, end], [x, 0, end]], 0x241a44, 0x100a24)
    lines.push({ a: [x, 0.1, z0], b: [x, F + 0.1, z1], color: glow(NEON.pink, 2.2), w: 0.14 })
  }
  shape([[x0, ROOF, open], [x1, ROOF, open], [x1, ROOF, end], [x0, ROOF, end]], 0x10132a)
  shape([[x0, ROOF, open], [x1, ROOF, open], [x1, 0.02, open], [x0, 0.02, open]], 0x241a44)
  lines.push({ a: [x0, ROOF, open], b: [x1, ROOF, open], color: glow(NEON.cyan, 2), w: 0.14 })
  // Des arches s'allument l'une après l'autre vers le bas : la lumière montre le chemin
  const arches: Line[] = [], order: number[] = []
  let n = 0
  for (let z = z0 + down * 3; (end - z) * down > 0; z += down * 3.4, n++) {
    const y = shaftHeight(s, z), covered = (z - open) * down > 0, t = !covered ? 0 : ROOF - 0.1, parts: [P3, P3][] = [[[x0 + 0.1, y, z], [x0 + 0.1, t, z]], [[x1 - 0.1, y, z], [x1 - 0.1, t, z]]]
    if (covered) parts.push([[x0, t, z], [x1, t, z]])
    for (const [a, b] of parts) { arches.push({ a, b, color: glow(NEON.pink), w: 0.12 }); order.push(n) }
  }
  const ribs = tubes(arches); group.add(ribs)
  // Le portique : visible depuis la place
  const steel = new THREE.MeshStandardMaterial({ color: 0x222845, metalness: 0.4, roughness: 0.45 })
  const add = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => { const o = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), steel); o.position.set(x, y, z); o.castShadow = true; fixed.add(o) }
  const z = open + down * 0.9
  for (const [x, c] of [[x0 - 0.2, NEON.cyan], [x1 + 0.2, NEON.pink]]) { add(0.8, 11, 0.8, x, 5.5, z); lines.push({ a: [x, 0.2, z - down * 0.45], b: [x, 11, z - down * 0.45], color: glow(c, 2.2), w: 0.12 }) }
  add(w + 1.4, 5.4, 0.6, cx, 8.4, z)
  const face = canvasTexture(1240, 500, (c) => {
    c.fillStyle = '#080a14'; c.fillRect(0, 0, 1240, 500); c.strokeStyle = '#f4e52e'; c.lineWidth = 14; c.strokeRect(12, 12, 1216, 476)
    c.fillStyle = '#ff2e74'; c.font = '200px Bungee'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.fillText('ARCADE', 620, 170)
    c.strokeStyle = '#f4e52e'; c.lineWidth = 34; c.lineCap = c.lineJoin = 'round'
    for (const x of [400, 620, 840]) { c.beginPath(); c.moveTo(x - 62, 330); c.lineTo(x, 410); c.lineTo(x + 62, 330); c.stroke() }
  })
  const bright = new THREE.MeshBasicMaterial({ map: face, color: new THREE.Color(1.6, 1.6, 1.6) })
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(w + 1, 5.2), bright); sign.position.set(cx, 8.4, z - down * 0.32); sign.rotation.y = down > 0 ? Math.PI : 0
  group.add(sign, mergeStatic(fixed), tubes(lines))
  const from = new THREE.Color(NEON.violet), to = new THREE.Color(NEON.cyan), mix = new THREE.Color()
  return {
    group,
    tick(t: number) {
      order.forEach((o, i) => { const k = Math.max(0, Math.sin(o * 0.6 - t * 4)) ** 4; ribs.setColorAt(i, mix.lerpColors(from, to, k).multiplyScalar(0.7 + k * 2.4)) })
      ribs.instanceColor!.needsUpdate = true
    },
  }
}
