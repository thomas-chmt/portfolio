import * as THREE from 'three'
import { BRIDGE, MEGA, pillars, TUNNEL } from './layout'
import { seeded } from './math'
import { glow, glowMat, NEON, tubes, type Line, type P3 } from './neon'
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
  const deckY = (z: number) => z < BRIDGE.up ? 6 + ((z + 20) / (BRIDGE.up + 20)) * (BRIDGE.y - 6) : z < BRIDGE.down ? BRIDGE.y : BRIDGE.y - ((z - BRIDGE.down) / (BRIDGE.end - BRIDGE.down)) * (BRIDGE.y - 2.4)
  for (const [n, z] of BRIDGE.pylons.entries()) {
    const color = n ? NEON.pink : NEON.cyan, cx = (BRIDGE.x0 + BRIDGE.x1) / 2
    for (const [x, s] of [[BRIDGE.x0 - 0.9, -1], [BRIDGE.x1 + 0.9, 1]]) {
      add(box(1, BRIDGE.mast, 1.2), steel, x, BRIDGE.mast / 2, z)
      lines.push({ a: [x + s * 0.52, 0.3, z], b: [x + s * 0.52, BRIDGE.mast, z], color: glow(color, 2), w: 0.1 })
      for (let k = 1; k <= 4; k++) for (const d of [-1, 1]) {
        const zd = z + d * k * 5.6
        lines.push({ a: [x, BRIDGE.mast - 1 - (4 - k) * 1.6, z], b: [x - s * 0.9, deckY(zd), zd], color: glow(color, 1.1), w: 0.045 })
      }
    }
    for (const y of [BRIDGE.mast - 0.6, BRIDGE.mast - 7]) add(box(BRIDGE.x1 - BRIDGE.x0 + 1.8, 0.8, 0.9), steel, cx, y, z)
  }
  // Piles de la réception
  for (const p of pillars) { add(box(0.7, p.top, 0.7), steel, p.x, p.top / 2, p.z); lines.push({ a: [p.x, 0.2, p.z + 0.38], b: [p.x, p.top, p.z + 0.38], color: glow(NEON.violet, 1.6), w: 0.06 }) }

  // Tunnel : arches qui s'allument en vague
  const arches: { a: P3; b: P3 }[] = [], order: number[] = []
  const arch = (p: (u: number, y: number) => P3, u0: number, u1: number, n: number) => {
    const top = TUNNEL.roof - 0.1
    for (const [a, b] of [[p(u0, 0.1), p(u0, top)], [p(u0, top), p(u1, top)], [p(u1, top), p(u1, 0.1)]]) { arches.push({ a, b }); order.push(n) }
  }
  let n = 0
  for (const z of [-20.6, -23.5, -26.5]) arch((u, y) => [u, y, z], TUNNEL.a[0] + 0.1, TUNNEL.a[1] - 0.1, n++)
  n += 2
  for (let x = -5; x <= 41; x += 4) arch((u, y) => [x, y, u], TUNNEL.z[0] + 0.1, TUNNEL.z[1] - 0.1, n++)
  n += 2
  for (const z of [-26.5, -23.5, -20.6]) arch((u, y) => [u, y, z], TUNNEL.b[0] + 0.1, TUNNEL.b[1] - 0.1, n++)
  const ribs = tubes(arches.map((l) => ({ ...l, color: glow(NEON.cyan, 1), w: 0.09 })))
  group.add(ribs)
  const cA = new THREE.Color(0xff2340), cB = new THREE.Color(0x2a6bff), mix = new THREE.Color()
  ticks.push((t) => {
    order.forEach((o, i) => {
      const wave = Math.max(0, Math.sin(o * 0.55 - t * 3)) ** 4
      ribs.setColorAt(i, mix.copy(cA).lerp(cB, o / n).multiplyScalar(0.9 + wave * 3))
    })
    ribs.instanceColor!.needsUpdate = true
  })

  // Matrix : une bouche rouge, une bouche bleue, il faut choisir
  for (const [x, c] of [[(TUNNEL.a[0] + TUNNEL.a[1]) / 2, 0xff2340], [53, 0x2a6bff]]) {
    const pill = add(new THREE.CapsuleGeometry(0.7, 1.7, 8, 20).rotateZ(Math.PI / 2), std(c, { emissive: c, emissiveIntensity: 1.1, roughness: 0.12 }), x, 7.5, -19.4)
    ticks.push((t) => { pill.position.y = 7.5 + Math.sin(t * 1.4 + x) * 0.15; pill.rotation.set(t * 0.7, Math.sin(t * 0.5) * 0.25, 0.18) })
  }

  // Ça : un ballon rouge attend dans un recoin du tunnel
  {
    const g = new THREE.Group(); g.position.set(-18.1, 0, -40.1); group.add(g)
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
