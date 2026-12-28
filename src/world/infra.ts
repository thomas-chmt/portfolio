import * as THREE from 'three'
import { BRIDGE, MEGA, pillars, TUNNEL, FRONTS } from './layout'
import { seeded } from './math'
import { BORES, MEGA_BORE, RUN } from './landing'
import { MAZE, outline } from './maze'
import { glow, glowMat, NEON, tubes, type Line } from './neon'
import { terrainHeight } from './terrain'

/** Habillage du pont, du tunnel et de la méga rampe, et les clins d'œil qui vont avec. */
export function infra() {
  const group = new THREE.Group(), ticks: ((t: number) => void)[] = []
  const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...extra })
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = group) => {
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z); o.castShadow = o.receiveShadow = true
    parent.add(o)
    return o
  }
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d)
  const lines: Line[] = []
  const steel = std(0x222845, { metalness: 0.4 })

  // Pont à haubans
  for (const [n, z] of BRIDGE.pylons.entries()) {
    const color = n ? NEON.pink : NEON.cyan, cx = (BRIDGE.x0 + BRIDGE.x1) / 2
    for (const [x, s] of [[BRIDGE.x0 - 0.9, -1], [BRIDGE.x1 + 0.9, 1]]) {
      add(box(1, BRIDGE.mast, 1.2), steel, x, BRIDGE.mast / 2, z)
      lines.push({ a: [x + s * 0.52, 0.3, z], b: [x + s * 0.52, BRIDGE.mast, z], color: glow(color, 2), w: 0.1 })
      for (let k = 1; k <= 5; k++) for (const d of [-1, 1]) {
        const zd = z + d * k * 5.6
        lines.push({ a: [x, BRIDGE.mast - 1 - (5 - k) * 1.5, z], b: [x - s * 0.9, BRIDGE.y, zd], color: glow(color, 1.1), w: 0.045 })
      }
    }
    for (const y of [BRIDGE.mast - 0.6, BRIDGE.mast - 7]) add(box(BRIDGE.x1 - BRIDGE.x0 + 1.8, 0.8, 0.9), steel, cx, y, z)
  }
  // Piles de la réception
  for (const p of pillars) { add(box(0.7, p.top, 0.7), steel, p.x, p.top / 2, p.z); lines.push({ a: [p.x, 0.2, p.z + 0.38], b: [p.x, p.top, p.z + 0.38], color: glow(NEON.violet, 1.6), w: 0.06 }) }

  // Labyrinthe : les murs bleus de la borne, soulignés en bas et en haut
  for (const [x0, z0, x1, z1] of outline) for (const [y, power, w] of [[0.5, 1.7, 0.07], [MAZE.roof - 0.12, 0.9, 0.06]]) lines.push({ a: [x0, y, z0], b: [x1, y, z1], color: glow(0x2a4bff, power), w })
  for (const [k, side] of [TUNNEL.a, TUNNEL.b].entries()) for (const z of [-20.4, -21.6]) {
    const color = glow(k ? 0x2a6bff : 0xff2340, 2), top = MAZE.roof - 0.1
    lines.push({ a: [side[0], 0.1, z], b: [side[0], top, z], color, w: 0.1 }, { a: [side[0], top, z], b: [side[1], top, z], color, w: 0.1 }, { a: [side[1], top, z], b: [side[1], 0.1, z], color, w: 0.1 })
  }

  // La réception de la méga rampe : un seul ruban de lumière, de la pente jusqu'aux docks
  for (const [x, color, w] of [[RUN.x0 + 0.05, glow(NEON.pink, 2.2), 0.1], [-98, glow(NEON.violet, 1.2), 0.06], [RUN.x1 - 0.05, glow(NEON.cyan, 2), 0.1]] as [number, THREE.Color, number][]) {
    lines.push({ a: [x, RUN.low + 0.04, RUN.mid], b: [x, 0.09, RUN.z1], color, w }, { a: [x, 0.09, RUN.z1], b: [x, 0.09, RUN.end], color, w })
  }
  // Les trois passages sous la montée du circuit : le ruban, une coque à pans coupés, et des arches qui passent du rose au bleu de la mer
  const deck = std(0x1d2236, { roughness: 0.35, side: THREE.DoubleSide }), shell = new THREE.MeshStandardMaterial({ color: 0x232a55, roughness: 0.6, side: THREE.DoubleSide, flatShading: true })
  const sheet = (pos: number[], m: THREE.Material) => {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.computeVertexNormals()
    const o = new THREE.Mesh(g, m); o.receiveShadow = true; group.add(o)
  }
  for (const b of BORES) {
    const { x0, x1, z0, z1, clear: top } = b, e = 0.04, wide = b === MEGA_BORE, arch: [number, number][] = [[x0 + e, 0], [x0 + e, top - 1.7], [x0 + 2, top - e], [x1 - 2, top - e], [x1 - e, top - 1.7], [x1 - e, 0]]
    const floor: number[] = [], walls: number[] = [], pink = glow(NEON.pink, 2.1), blue = glow(NEON.cyan, 2.1), tone = (z: number) => pink.clone().lerp(blue, Math.min(1, Math.max(0, (z - z0) / (z1 - z0))))
    const strip = (pos: number[], ax: number, ay: number, bx: number, by: number, za: number, zb: number) => {
      const p = [[ax, ay + b.floor(za), za], [bx, by + b.floor(za), za], [bx, by + b.floor(zb), zb], [ax, ay + b.floor(zb), zb]]
      for (const k of [0, 2, 1, 0, 3, 2]) pos.push(...p[k])
    }
    for (let z = b.from; z < b.to; z++) {
      const [ex0, ex1] = [x0, x1]
      strip(floor, ex0, 0.005, ex1, 0.005, z, z + 1)
      // Les bords du ruban, à ciel ouvert : une jupe ferme le vide au-dessus du talus
      if (z < z0 || z >= z1) { strip(floor, ex0, -1, ex0, 0.005, z, z + 1); strip(floor, ex1, 0.005, ex1, -1, z, z + 1) }
      else for (let i = 0; i < 5; i++) strip(walls, ...arch[i], ...arch[i + 1], z, z + 1)
      for (const [x, w] of [[x0 + 0.3, 0.09], [x1 - 0.3, 0.09], ...(wide ? [[-98, 0.06]] : [])]) lines.push({ a: [x, b.floor(z) + 0.05, z], b: [x, b.floor(z + 1) + 0.05, z + 1], color: tone(z).multiplyScalar(z < z0 || z >= z1 ? 0.7 : 0.9), w })
    }
    sheet(floor, deck); sheet(walls, shell)
    const n = Math.round((z1 - z0) / 4)
    for (let k = 0; k <= n; k++) {
      const z = z0 + 0.1 + ((z1 - z0 - 0.2) * k) / n, y = b.floor(z)
      for (let i = 0; i < 5; i++) lines.push({ a: [arch[i][0], arch[i][1] + y, z], b: [arch[i + 1][0], arch[i + 1][1] + y, z], color: tone(z), w: k % n ? 0.11 : 0.18 })
    }
  }
  // Le contour des façades (posées dans layout.ts), jusqu'au sol
  for (const f of FRONTS) {
    const z = f.z + (f.first ? -0.03 : 0.03), color = glow(f.first ? NEON.pink : NEON.cyan, 2.1), foot = (x: number) => Math.min(f.y, Math.max(f.y - 1.5, terrainHeight(x, z)))
    const p: [number, number][] = [[f.x0, foot(f.x0)], [f.x0, f.top], [f.x1, f.top], [f.x1, foot(f.x1)]]
    for (let i = 0; i < 3; i++) lines.push({ a: [p[i][0], p[i][1], z], b: [p[i + 1][0], p[i + 1][1], z], color, w: 0.09 })
  }

  // Matrix : une bouche rouge, une bouche bleue, il faut choisir
  for (const [x, c] of [[(TUNNEL.a[0] + TUNNEL.a[1]) / 2, 0xff2340], [53, 0x2a6bff]]) {
    const pill = add(new THREE.CapsuleGeometry(0.7, 1.7, 8, 20).rotateZ(Math.PI / 2), std(c, { emissive: c, emissiveIntensity: 1.1, roughness: 0.12 }), x, 7.5, -19.4)
    ticks.push((t) => { pill.position.y = 7.5 + Math.sin(t * 1.4 + x) * 0.15; pill.rotation.set(t * 0.7, Math.sin(t * 0.5) * 0.25, 0.18) })
  }

  // Ça : un ballon rouge attend dans un recoin du labyrinthe
  {
    const g = new THREE.Group(); g.position.set(-17.8, 0, -47.8); group.add(g)
    add(new THREE.SphereGeometry(0.42, 20, 16).scale(1, 1.2, 1), std(0xd80f24, { roughness: 0.12, emissive: 0xd80f24, emissiveIntensity: 0.55 }), 0, 2.5, 0, g)
    add(new THREE.CylinderGeometry(0.008, 0.008, 2, 4), std(0xd8f7ff), 0, 1, 0, g)
    ticks.push((t) => { g.rotation.set(Math.sin(t * 0.8) * 0.06, 0, Math.sin(t * 0.6) * 0.08) })
  }

  // Là-haut : une petite maison emportée par ses ballons au-dessus des collines
  {
    const g = new THREE.Group(), x = 74, z = -112, y = terrainHeight(x, z) + 9; group.add(g)
    add(box(3, 2.2, 2.6), std(0x5fb7c9), 0, 1.1, 0, g)
    const roof = add(new THREE.ConeGeometry(2.6, 1.6, 4).rotateY(Math.PI / 4), std(0xb5468a), 0, 3, 0, g); roof.scale.z = 0.88
    add(box(0.5, 1, 0.5), std(0x9c2358), 0.8, 3.4, 0.3, g)
    for (const dx of [-0.85, 0.85]) add(box(0.7, 0.7, 0.08), glowMat(0xffc56b, 1.4), dx, 1.3, 1.3, g)
    add(box(0.6, 1.2, 0.08), std(0x7a1836), 0, 0.6, 1.3, g)
    const rnd = seeded(12), N = 90, balloons = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 12, 10).scale(1, 1.15, 1), std(0xffffff, { roughness: 0.2, emissive: 0x555566, emissiveIntensity: 0.6 }), N)
    const o = new THREE.Object3D(), colors = [NEON.pink, NEON.cyan, NEON.acid, NEON.violet, NEON.orange].map((c) => new THREE.Color(c))
    for (let i = 0; i < N; i++) {
      const v = 1 - (2 * (i + 0.5)) / N, a = i * 2.4, r = Math.sqrt(1 - v * v) * (2 + rnd() * 0.6)
      o.position.set(Math.cos(a) * r, 8.6 + v * 2.7, Math.sin(a) * r); o.updateMatrix(); balloons.setMatrixAt(i, o.matrix); balloons.setColorAt(i, colors[i % 5])
    }
    g.add(balloons)
    for (let i = 0; i < 6; i++) { const s = add(new THREE.CylinderGeometry(0.012, 0.012, 3.4, 4), std(0xd8f7ff), Math.cos(i) * 0.5, 5.4, Math.sin(i) * 0.5, g); s.rotation.set(Math.sin(i) * 0.25, 0, -Math.cos(i) * 0.25) }
    ticks.push((t) => { g.position.set(x + Math.sin(t * 0.15) * 4, y + Math.sin(t * 0.35) * 0.9, z); g.rotation.set(Math.sin(t * 0.4) * 0.04, t * 0.06, Math.sin(t * 0.5) * 0.05) })
  }

  // Inception : la toupie tourne sur le toit du gratte-ciel, et ne tombe jamais tout à fait
  {
    const pts = [[0, 0], [0.12, 0.35], [1, 0.95], [1.05, 1.1], [0.3, 1.3], [0.1, 1.5], [0.1, 2.1], [0, 2.15]].map(([x, y]) => new THREE.Vector2(x, y))
    const g = new THREE.Group(); g.position.set(MEGA.x + 5.4, MEGA.top, -76); group.add(g)
    const top = add(new THREE.LatheGeometry(pts, 28), std(0xc7ccd8, { metalness: 0.85, roughness: 0.18 }), 0, 0, 0, g)
    ticks.push((t) => { top.rotation.y = t * 14; const w = 0.05 + 0.05 * Math.sin(t * 0.7); g.rotation.set(Math.sin(t * 5) * w, 0, Math.cos(t * 5) * w) })
    // Piste d'envol peinte sur le toit
    const pad = new THREE.Mesh(new THREE.RingGeometry(3.2, 3.6, 48).rotateX(-Math.PI / 2), glowMat(NEON.acid, 1.1))
    pad.position.set(MEGA.x, MEGA.top + 0.03, -66); group.add(pad)
  }

  const fixed = tubes(lines)
  group.add(fixed)
  return { group, tick(t: number) { for (const f of ticks) f(t) } }
}
