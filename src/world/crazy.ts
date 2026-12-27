import * as THREE from 'three'
import { boosts, COLORS, LOOP, loopPoint, MEGA, pads } from './layout'
import { glow, NEON } from './neon'
import { seeded } from './math'
import { canvasTexture } from './texture'
import { groundHeight } from './world'

/** Habillage des modules délirants : looping, trampolines, accélérateurs, donut géant. */
export function crazyStuff() {
  const group = new THREE.Group()
  const ticks: ((t: number) => void)[] = []
  const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, ...extra })
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = group) => {
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z); o.castShadow = o.receiveShadow = true
    parent.add(o)
    return o
  }

  // Looping : un ruban et deux rails, sur la même courbe que la physique
  {
    const N = 96, pos: number[] = [], col: number[] = [], idx: number[] = []
    const colors = [0x2a1650, 0x7a1a58, 0x123a60, 0x0f7f9a].map((c) => new THREE.Color(c))
    for (let i = 0; i < N; i++) {
      const a = loopPoint((i / N) * Math.PI * 2), b = loopPoint(((i + 1) / N) * Math.PI * 2)
      const c = colors[Math.floor(i / 4) % 4], k = pos.length / 3
      for (const [p, s] of [[a, -1], [a, 1], [b, 1], [b, -1]] as const) { pos.push(p.x + s * LOOP.half, p.y + 0.01, p.z); col.push(c.r, c.g, c.b) }
      idx.push(k, k + 2, k + 1, k, k + 3, k + 2)
    }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
    g.setIndex(idx); g.computeVertexNormals()
    add(g, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6 }))
    const steel = new THREE.MeshBasicMaterial({ color: glow(NEON.cyan, 1.5) })
    for (const s of [-1, 1]) {
      const pts = Array.from({ length: 65 }, (_, i) => { const p = loopPoint((i / 64) * Math.PI * 2); return new THREE.Vector3(p.x + s * LOOP.half, p.y, p.z) })
      add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 128, 0.09, 8), steel)
    }
    // Deux mâts sur les côtés, hors de la trajectoire
    for (const a of [Math.PI * 0.62, Math.PI * 1.38]) {
      const p = loopPoint(a), x = p.x + (a < Math.PI ? -1 : 1) * (LOOP.half + 0.35)
      add(new THREE.CylinderGeometry(0.12, 0.16, p.y, 10), steel, x, p.y / 2, p.z)
    }
  }

  // Trampolines
  const skirt = std(COLORS.coral), rim = new THREE.MeshBasicMaterial({ color: glow(NEON.cyan, 2.2) })
  const mat = new THREE.MeshStandardMaterial({
    map: canvasTexture(256, 256, (c) => {
      for (const [r, f] of [[128, '#0a0c1a'], [96, '#0f6f8c'], [62, '#0a0c1a'], [30, '#ff2e74']] as const) { c.fillStyle = f; c.beginPath(); c.arc(128, 128, r, 0, 7); c.fill() }
    }), roughness: 0.6,
  })
  pads.forEach((p, i) => {
    const y = groundHeight(p.x, p.z, p.y)
    add(new THREE.CylinderGeometry(p.r, p.r + 0.15, 0.1, 28), skirt, p.x, y + 0.04, p.z)
    const top = add(new THREE.CircleGeometry(p.r - 0.15, 28).rotateX(-Math.PI / 2), mat, p.x, y + 0.11, p.z)
    const ring = add(new THREE.TorusGeometry(p.r, 0.1, 8, 32).rotateX(Math.PI / 2), rim, p.x, y + 0.1, p.z)
    ticks.push((t) => { const s = 1 + Math.sin(t * 4 + i) * 0.04; ring.scale.set(s, 1, s); top.scale.set(s, 1, s) })
  })

  // Accélérateurs : chevrons lumineux qui défilent
  const chevrons = (color: string) => canvasTexture(128, 128, (c) => {
    c.fillStyle = '#0a0c1a'; c.fillRect(0, 0, 128, 128)
    c.strokeStyle = color; c.lineWidth = 22
    for (const y of [-64, 0, 64, 128]) { c.beginPath(); c.moveTo(8, y + 56); c.lineTo(64, y + 14); c.lineTo(120, y + 56); c.stroke() }
  })
  const [strip, stop] = ([['#f4e52e', 1.6], ['#ff2e4a', 0.5]] as const).map(([color, pace]) => {
    const arrows = chevrons(color)
    arrows.wrapS = arrows.wrapT = THREE.RepeatWrapping
    ticks.push((t) => { arrows.offset.y = -((t * pace) % 1) })
    return new THREE.MeshStandardMaterial({ map: arrows, emissive: 0xffffff, emissiveMap: arrows, emissiveIntensity: 1.7, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3 })
  })
  for (const b of boosts) {
    // Posé sur le sol réel, pente comprise ; les flèches pointent dans la direction `dir`.
    const alongX = b.dir.endsWith('x'), w = alongX ? b.z1 - b.z0 : b.x1 - b.x0, l = alongX ? b.x1 - b.x0 : b.z1 - b.z0
    const h = (x: number, z: number) => groundHeight(x, z, b.y) + 0.03
    const corners = alongX ? [[b.x0, b.z1], [b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1]] : [[b.x0, b.z0], [b.x1, b.z0], [b.x1, b.z1], [b.x0, b.z1]]
    if (b.dir[0] === '-') corners.push(...corners.splice(0, 2))
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(corners.flatMap(([x, z]) => [x, h(x, z), z]), 3))
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, l / w, 0, l / w], 2))
    g.setIndex([0, 2, 1, 0, 3, 2]); g.computeVertexNormals()
    add(g, b.brake ? stop : strip).castShadow = false
  }

  // Donut géant à traverser au-dessus du gap de la méga rampe
  {
    const g = new THREE.Group()
    g.position.set(MEGA.x, MEGA.lip + 5, (MEGA.gap0 + MEGA.gap1) / 2); group.add(g)
    add(new THREE.TorusGeometry(6, 1.5, 14, 40), std(0x5a2f8a, { roughness: 0.3 }), 0, 0, 0, g)
    const icing = add(new THREE.TorusGeometry(6, 1.56, 14, 40), std(0xff2e74, { roughness: 0.2, emissive: 0xff2e74, emissiveIntensity: 0.7 }), 0, 0, -0.35, g)
    icing.scale.z = 0.95
    const rnd = seeded(4), bits = [NEON.acid, NEON.cyan, 0xd8f7ff, NEON.violet].map((c) => new THREE.MeshBasicMaterial({ color: glow(c, 1.8) }))
    for (let i = 0; i < 70; i++) {
      const a = rnd() * Math.PI * 2, b = Math.PI * (1.15 + rnd() * 0.7), r = 6 + Math.cos(b) * 1.58
      const s = add(new THREE.CapsuleGeometry(0.08, 0.35, 3, 6), bits[i % 4], Math.cos(a) * r, Math.sin(a) * r, -0.35 + Math.sin(b) * 1.52, g)
      s.rotation.z = rnd() * 6
    }
    ticks.push((t) => { g.rotation.z = t * 0.25 })
  }
  return { group, tick: (t: number) => { for (const f of ticks) f(t) } }
}
