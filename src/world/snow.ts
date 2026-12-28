import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import type { BikePhysics } from '../bike/physics'
import type { Input } from '../input'
import { load, save } from '../storage'
import { clamp, damp, lerp, seeded, smoothstep, wrapAngle } from './math'
import { mergeStatic } from './merge'
import { glow, glowMat, NEON, tubes, type Line, type P3 } from './neon'
import { inSubwayPit } from './subway-ground'
import { CABIN, glideAt, LAKE, LIFT, onLake, onPiste, pines, SLALOM, slalomX, SNOW, snowGrid, SNOWMAN, YETI } from './snow-ground'
import { HELI, LEDGE } from './freeride'
import { Heli } from './heli'
import { TERRAIN, terrainHeight } from './terrain'

/** Pente du sol en un point : de quoi poser quelque chose à plat dessus. */
function normalAt(x: number, z: number, out = new THREE.Vector3()) {
  return out.set(terrainHeight(x - 1, z) - terrainHeight(x + 1, z), 2, terrainHeight(x, z - 1) - terrainHeight(x, z + 1)).normalize()
}
/** Le terrain et la neige sont deux maillages : la même lumière de chaque côté de la couture. */
export function stitchNormals(normals: THREE.BufferAttribute | THREE.InterleavedBufferAttribute) {
  const n = new THREE.Vector3()
  for (let i = 0; i < snowGrid.NX; i++) { normalAt(SNOW.x0 + i, SNOW.z1, n); normals.setXYZ(i + SNOW.x0 - TERRAIN.x0, n.x, n.y, n.z) }
}

/** La neige, peinte par la matière du sol au nord du sommet : bleue et douce, rose et cyan là où la ville s'y reflète, roche sur les à-pics, glace sur le lac. */
export function snowPaint(sh: { vertexShader: string; fragmentShader: string }) {
  const f = (v: number) => v.toFixed(2)
  sh.vertexShader = sh.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vSlope;')
    .replace('#include <fog_vertex>', '#include <fog_vertex>\nvSlope = normal;')
  sh.fragmentShader = sh.fragmentShader
    .replace('#include <common>', `#include <common>
      varying vec3 vSlope;
      float snowHash(vec2 p) { vec3 q = fract(p.xyx * .1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float snowNoise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3. - 2. * f);
        return mix(mix(snowHash(i), snowHash(i + vec2(1., 0.)), f.x), mix(snowHash(i + vec2(0., 1.)), snowHash(i + vec2(1., 1.)), f.x), f.y); }`)
    .replace('#include <roughnessmap_fragment>', `
      float snowK = 1. - smoothstep(-190., -181., vGround.z + sin(vGround.x * .8) * 1.2 + sin(vGround.x * .23 + 1.) * 1.6);
      // Au-dessus de Monaco, la neige ne tient que sur les hauteurs
      snowK *= mix(1., smoothstep(30., 46., vGround.y + sin(vGround.x * .17) * 3.), smoothstep(126., 136., abs(vGround.x)));
      vec2 lakeP = (vGround.xz - vec2(${f(LAKE.x)}, ${f(LAKE.z)})) / vec2(${f(LAKE.rx)}, ${f(LAKE.rz)});
      float iceK = snowK * (1. - smoothstep(.96, 1.02, length(lakeP) + sin(vGround.x * .9 + vGround.z * .6) * .012));
      float rockK = (1. - smoothstep(.5, .64, normalize(vSlope).y + sin(vGround.x * .9 + vGround.y * .7) * .05)) * smoothstep(14., 26., vGround.y);
      vec3 snowC = mix(vec3(.3, .4, .72), vec3(.045, .042, .11), rockK);
      diffuseColor.rgb = mix(diffuseColor.rgb, mix(snowC, vec3(.012, .05, .1), iceK), snowK);
      #include <roughnessmap_fragment>`)
    .replace('#include <metalnessmap_fragment>', 'roughnessFactor = mix(roughnessFactor, mix(.82, .1, iceK), snowK);\n#include <metalnessmap_fragment>')
    .replace('#include <lights_physical_fragment>', `
      if (snowK > 0.) {
        float facing = clamp(normalize(vSlope).z * .9 + .45, 0., 1.);
        // De larges nappes, chacune d'une seule teinte ; entre elles la neige reste bleue
        float hue = snowNoise(vGround.xz * .017 + 4.), sheet = smoothstep(.3, .8, snowNoise(vGround.xz * .028 + 31.));
        vec3 city = mix(vec3(.008, .075, .1), vec3(.115, .014, .062), smoothstep(.35, .65, hue)) * sheet;
        float drift = snowNoise(vGround.xz * vec2(.3, .16)) * .6 + snowNoise(vGround.xz * vec2(1.1, .5)) * .4;
        vec3 shine = (vec3(.014, .032, .085) + city * (.25 + .75 * facing)) * (.75 + .5 * drift) * (1. - .7 * rockK);
        // Le refuge éclaire la neige devant sa porte
        vec2 home = vGround.xz - vec2(${f(CABIN.x)}, ${f(CABIN.z + 3)});
        shine += vec3(.42, .17, .04) * exp(-dot(home, home) / 46.);
        // Quelques cristaux qui scintillent, de près seulement
        vec2 cell = floor(vGround.xz * 7.); float spark = snowHash(cell);
        float close = 1. - smoothstep(8., 30., distance(vGround, cameraPosition));
        shine += vec3(.7, .9, 1.2) * step(.985, spark) * pow(.5 + .5 * sin(spark * 900. + dot(cameraPosition, vec3(1.7, 2.3, 1.9))), 6.) * close * (1. - rockK);
        // La glace : de longues veines claires sous la surface
        vec2 q = vGround.xz * .22 + vec2(sin(vGround.z * .31), sin(vGround.x * .27)) * .9;
        float vein = min(abs(sin(q.x + q.y * .6)), abs(sin(q.y * 1.3 - q.x * .5)));
        vec3 ice = vec3(.004, .02, .04) + vec3(.05, .5, .62) * (1. - smoothstep(.0, .035, vein)) * .55 + vec3(.1, .45, .6) * smoothstep(.93, .99, length(lakeP)) * .6;
        totalEmissiveRadiance = mix(totalEmissiveRadiance, mix(shine, ice, iceK), snowK);
      }
      #include <lights_physical_fragment>`)
}

/** Le slalom : huit portes, un chrono. Une porte manquée coûte deux secondes, on ne remonte pas la chercher. */
export const slalomPoints = (time: number) => clamp(Math.round((26 - time) * 20) * 10, 100, 3600)
const LAST = SLALOM.gates - 1, PENALTY = 2
export const gates = Array.from({ length: SLALOM.gates }, (_, i) => {
  const z = lerp(SLALOM.a.z, SLALOM.b.z, i / LAST), end = i === 0 || i === LAST
  return { x: slalomX(z) + (end ? 0 : (i % 2 ? 1 : -1) * SLALOM.swing), z, half: end ? 6 : SLALOM.half }
})
export class Slalom {
  /** Prochaine porte ; -1 quand on ne court pas. */
  next = -1
  time = 0
  missed = 0
  readonly total = SLALOM.gates
  onGate: (n: number, clean: boolean) => void = () => {}
  onFinish: (time: number, missed: number) => void = () => {}
  private last = { x: 0, z: 0 }

  update(b: BikePhysics, dt: number) {
    const { x, z } = b, { x: ox, z: oz } = this.last
    this.last = { x, z }
    if (b.rail || Math.hypot(x - ox, z - oz) > 10) { this.next = -1; return }
    const off = (g: { x: number; z: number }) => Math.abs(ox + ((x - ox) * (g.z - oz)) / (z - oz || 1) - g.x), passed = (g: { z: number }) => oz > g.z && z <= g.z
    if (this.next < 0) {
      if (passed(gates[0]) && off(gates[0]) < gates[0].half) { this.next = 1; this.time = this.missed = 0; this.onGate(1, true) }
      return
    }
    this.time += dt
    if (z > SLALOM.a.z + 2 || this.time > 60 || Math.abs(x - slalomX(z)) > 45) { this.next = -1; return }
    const g = gates[this.next]
    if (!passed(g)) return
    const clean = off(g) < g.half
    if (!clean) { this.missed++; this.time += PENALTY }
    if (this.next === LAST) { this.next = -1; this.onFinish(this.time, this.missed); return }
    this.next++
    this.onGate(this.next, clean)
  }
}

/** Le télésiège : une boucle de plateaux. On roule dans le cadre au sol, le prochain nous emporte jusqu'au col. */
const { a: DOCK, b: ARRIVAL, gap: GAP } = LIFT
const LENGTH = Math.hypot(ARRIVAL.x - DOCK.x, ARRIVAL.z - DOCK.z), UX = (ARRIVAL.x - DOCK.x) / LENGTH, UZ = (ARRIVAL.z - DOCK.z) / LENGTH, HEADING = Math.atan2(UX, UZ)
const TURN = (Math.PI * GAP) / 2, LOOP_LENGTH = 2 * (LENGTH + TURN), CHAIRS = 14, SPACING = LOOP_LENGTH / CHAIRS, CABLE = 3.7
const FLOORS = (() => {
  const ground = (s: number) => { s = clamp(s, 0, LENGTH); return Math.max(terrainHeight(DOCK.x + UX * s, DOCK.z + UZ * s), terrainHeight(DOCK.x + UX * s + UZ * GAP, DOCK.z + UZ * s - UX * GAP)) }
  return Array.from({ length: Math.ceil(LENGTH) + 2 }, (_, s) => {
    let mean = 0
    for (let k = -14; k <= 14; k++) mean += ground(s + k) / 29
    const up = smoothstep(0, 26, s) * smoothstep(0, 26, LENGTH - s)
    return lerp(ground(s), mean + 6, up) + 0.16
  })
})()
const floorAt = (s: number) => { s = clamp(s, 0, LENGTH); const i = Math.floor(s); return lerp(FLOORS[i], FLOORS[i + 1], s - i) }
/** Un plateau à l'abscisse `p` de la boucle : montée, demi-tour, descente, demi-tour. */
function seat(p: number) {
  p = ((p % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH
  const at = (s: number, side: number, yaw: number) => ({ x: DOCK.x + UX * s + UZ * side, y: floorAt(s), z: DOCK.z + UZ * s - UX * side, yaw })
  if (p < LENGTH) return at(p, 0, HEADING)
  p -= LENGTH
  if (p < TURN) { const a = p / (GAP / 2); return at(LENGTH + Math.sin(a) * (GAP / 2), (GAP / 2) * (1 - Math.cos(a)), HEADING + a) }
  p -= TURN
  if (p < LENGTH) return at(LENGTH - p, GAP, HEADING + Math.PI)
  const a = (p - LENGTH) / (GAP / 2)
  return at(-Math.sin(a) * (GAP / 2), (GAP / 2) * (1 + Math.cos(a)), HEADING + Math.PI + a)
}
export class Lift {
  phase = 0
  /** Le plateau qui nous porte ; -1 : on l'attend. */
  private chair = -1
  private speed = 4
  private free = false
  private rest = 0
  private last = { x: 0, z: 0 }
  private ride: ((dt: number, input: Input) => void) | null = null
  onEvent: (e: 'board' | 'top') => void = () => {}

  update(b: BikePhysics, dt: number) {
    this.rest = Math.max(0, this.rest - dt)
    if (this.ride && b.rail !== this.ride) this.ride = null
    if (this.ride) return
    this.speed = damp(this.speed, 4, 1.5, dt); this.phase += this.speed * dt
    if (this.rest > 0 || b.rail || b.boat || b.loop >= 0 || !b.grounded || b.crashed > 0 || Math.hypot(b.x - DOCK.x, b.z - DOCK.z) > 2.6) return
    this.chair = -1; this.free = false; this.last = { x: b.x, z: b.z }
    b.speed = b.vx = b.vy = b.vz = b.preload = b.slip = b.airTime = b.clearance = 0
    b.rail = this.ride = (step, input) => this.carry(b, step, input)
    this.onEvent('board')
  }

  private leave(b: BikePhysics) { b.rail = this.ride = null; this.rest = 1.5 }

  private carry(b: BikePhysics, dt: number, input: Input) {
    // Téléporté ou relevé ailleurs : le plateau repart sans nous
    if (Math.hypot(b.x - this.last.x, b.z - this.last.z) > 0.5) return this.leave(b)
    this.speed = damp(this.speed, this.chair < 0 ? 16 : 12, this.chair < 0 ? 5 : 1.5, dt)
    const before = this.phase
    this.phase += this.speed * dt
    b.yaw += wrapAngle(HEADING - b.yaw) * (1 - Math.exp(-6 * dt))
    b.steer = damp(b.steer, 0, 9, dt); b.lean = damp(b.lean, 0, 9, dt)
    if (!input.hop) this.free = true
    if (this.chair < 0) {
      b.x = damp(b.x, DOCK.x, 7, dt); b.z = damp(b.z, DOCK.z, 7, dt); b.y = terrainHeight(b.x, b.z)
      if (Math.hypot(b.x - DOCK.x, b.z - DOCK.z) < 0.15) for (let i = 0; i < CHAIRS; i++) {
        if (Math.floor((before + i * SPACING) / LOOP_LENGTH) < Math.floor((this.phase + i * SPACING) / LOOP_LENGTH)) { this.chair = i; this.speed = 5; b.stepOffset -= floorAt(0) + 0.06 - b.y }
      }
    } else {
      const s = (((this.phase + this.chair * SPACING) % LOOP_LENGTH) + LOOP_LENGTH) % LOOP_LENGTH, p = seat(s)
      const y = b.y
      b.x = damp(b.x, p.x, 20, dt); b.z = damp(b.z, p.z, 20, dt); b.y = p.y + 0.06
      b.pitch = damp(b.pitch, 0, 5, dt)
      if (s > LENGTH - 0.6 || s > LENGTH) { // arrivé au col : on roule tout seul vers le sommet
        this.leave(b); b.spawn(b.x, b.z, HEADING, b.y + 1); b.speed = 7; this.onEvent('top')
        return
      }
      if (this.free && input.hop && s > 4) { // on saute en route
        this.leave(b); b.grounded = false; b.airTime = 0
        b.vx = UX * 6; b.vz = UZ * 6; b.vy = 2 + (b.y - y) / dt
        return
      }
    }
    this.last = { x: b.x, z: b.z }
  }
}

/** Le versant enneigé : tout ce qu'on y voit, et ce qui y vit. */
export class Snow {
  readonly group = new THREE.Group()
  readonly run = new Slalom()
  readonly lift = new Lift()
  readonly heli = new Heli()
  onEvent: (e: 'roar' | 'acorn' | 'smash') => void = () => {}
  /** Une boule de neige éclate ici. */
  onBlast: (x: number, z: number) => void = () => {}
  private land = new THREE.Group()
  private near = new THREE.Group()
  private ticks: ((t: number, dt: number, b: BikePhysics, eye: THREE.Vector3) => void)[] = []
  private time = 0
  private puff!: (x: number, y: number, z: number, n: number, power: number) => void

  constructor(ground: THREE.Material) {
    this.group.add(this.land, this.near)
    const fixed = new THREE.Group()
    this.relief(ground); this.powder(); this.forest(); this.course(); this.cable(fixed); this.cabin(fixed)
    this.near.add(mergeStatic(fixed))
    this.near.add(this.heli.group)
    this.yeti(); this.snowman(); this.flakes(); this.tracks()
  }

  update(b: BikePhysics, dt: number, eye: THREE.Vector3) {
    this.time += dt
    this.run.update(b, dt); this.lift.update(b, dt); this.heli.update(b, dt)
    // Depuis la ville, la crête cache toute la vallée ; il ne reste que les pics
    this.land.visible = b.z < 230
    this.near.visible = b.y > -8 && (b.z < -60 || (b.y > 44 && b.z < 120)) // rien de tout ça depuis le métro, dessous
    if (this.near.visible) for (const f of this.ticks) f(this.time, dt, b, eye)
  }

  private std(color: number, power = 0.25, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) {
    return new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: power, roughness: 0.85, flatShading: true, ...extra })
  }
  private add(g: THREE.BufferGeometry, m: THREE.Material, [x, y, z]: P3, parent: THREE.Object3D) {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = o.receiveShadow = true; parent.add(o); return o
  }
  private blob(size: P3, m: THREE.Material, at: P3, parent: THREE.Object3D, detail = 2) { return this.add(new THREE.IcosahedronGeometry(1, detail).scale(...size), m, at, parent) }

  private relief(ground: THREE.Material) {
    const { NX, NZ, heights } = snowGrid, pos = new Float32Array(NX * NZ * 3), nor = new Float32Array(NX * NZ * 3), n = new THREE.Vector3()
    for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
      const k = j * NX + i, x = SNOW.x0 + i, z = SNOW.z0 + j
      pos.set([x, heights[k], z], k * 3); normalAt(x, z, n); nor.set([n.x, n.y, n.z], k * 3)
    }
    const shared = { position: new THREE.BufferAttribute(pos, 3), normal: new THREE.BufferAttribute(nor, 3), color: new THREE.BufferAttribute(new Float32Array(NX * NZ * 3).fill(0.2), 3), trailDist: new THREE.BufferAttribute(new Float32Array(NX * NZ).fill(8), 1) }
    // Trois bandes : seules celles à l'écran sont dessinées
    const rows = NZ - 1, step = Math.ceil(rows / 3)
    for (let j0 = 0; j0 < rows; j0 += step) {
      const g = new THREE.BufferGeometry(), idx: number[] = [], j1 = Math.min(rows, j0 + step)
      for (const [name, a] of Object.entries(shared)) g.setAttribute(name, a)
      for (let j = j0; j < j1; j++) for (let i = 0; i < NX - 1; i++) { if (inSubwayPit(SNOW.x0 + i + 0.5, SNOW.z0 + j + 0.5)) continue; const a = j * NX + i, b = a + 1, c = a + NX, d = c + 1; idx.push(a, c, b, b, c, d) }
      g.setIndex(idx)
      g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 45, SNOW.z0 + (j0 + j1) / 2), Math.hypot(NX / 2, step / 2, 55))
      const m = new THREE.Mesh(g, ground); m.receiveShadow = true; this.land.add(m)
    }
  }

  /** Une réserve de flocons pour les gerbes, les impacts et le bonhomme qui éclate. */
  private powder() {
    const N = 110, mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.16, 0), this.std(0xbfd4ff, 0.5), N), o = new THREE.Object3D()
    mesh.frustumCulled = false; this.near.add(mesh)
    const list = Array.from({ length: N }, () => ({ x: 0, y: -99, z: 0, vx: 0, vy: 0, vz: 0, life: 0, size: 1 }))
    let at = 0
    this.puff = (x, y, z, n, power) => {
      for (let i = 0; i < n; i++) {
        const p = list[at = (at + 1) % N], a = Math.random() * Math.PI * 2, r = Math.random() * power
        Object.assign(p, { x, y, z, vx: Math.cos(a) * r, vz: Math.sin(a) * r, vy: power * (0.4 + Math.random() * 0.7), life: 1, size: 0.5 + Math.random() * 1.3 })
      }
    }
    this.ticks.push((_t, dt) => {
      list.forEach((p, i) => {
        if (p.life > 0) { p.life -= dt * 1.1; p.vy -= 11 * dt; p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt }
        o.position.set(p.x, p.y, p.z); o.rotation.set(p.x * 3, p.y * 2, 0); o.scale.setScalar(Math.max(0, p.life) * p.size); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix)
      })
      mesh.instanceMatrix.needsUpdate = true
    })
  }

  private forest() {
    const tint = (g: THREE.BufferGeometry, color: number) => {
      const flat = g.index ? g.toNonIndexed() : g, c = new THREE.Color(color), n = flat.attributes.position.count
      flat.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: n * 3 }, (_, i) => [c.r, c.g, c.b][i % 3]), 3))
      return flat
    }
    // Trois étages, chacun coiffé de neige
    const parts = [tint(new THREE.CylinderGeometry(0.16, 0.26, 1.6, 6).translate(0, 0.5, 0), 0x241c38)]
    for (const [y, r, h] of [[1, 1.75, 2.3], [2.4, 1.35, 2.1], [3.7, 0.95, 2]]) parts.push(
      tint(new THREE.ConeGeometry(r, h, 8).translate(0, y + h / 2, 0), 0x0f4a5c),
      tint(new THREE.ConeGeometry(r * 0.74, h * 0.78, 8).translate(0, y + h * 0.64, 0), 0xa9bff0),
    )
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, emissive: 0x16245c, emissiveIntensity: 0.55, roughness: 0.9, flatShading: true })
    // Trop près de la caméra, un sapin se dissout en trame, comme les arbres de la montagne
    mat.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        float near = smoothstep(5.5, 10., length(vViewPosition));
        if (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) > near) discard;`)
    }
    const mesh = new THREE.InstancedMesh(mergeGeometries(parts)!, mat, pines.length), o = new THREE.Object3D(), rnd = seeded(13)
    pines.forEach((p, i) => { o.position.set(p.x, p.y - 0.15, p.z); o.rotation.y = rnd() * 6; o.scale.setScalar(p.scale); o.updateMatrix(); mesh.setMatrixAt(i, o.matrix) })
    mesh.castShadow = true; mesh.computeBoundingSphere(); this.near.add(mesh)
  }

  /** Les portes du slalom : des piquets souples qui plient au passage. */
  private course() {
    const pole = new THREE.CylinderGeometry(0.06, 0.06, 2.3, 8).translate(0, 1.15, 0)
    const flag = (s: number) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([0, 2.25, 0, 0, 1.45, 0, s * 0.95, 1.85, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1], 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(6, 2)); return g }
    const bare = pole.toNonIndexed()
    const poles: { g: THREE.Group; x: number; z: number; bend: number }[] = []
    const mats = gates.map(({ x, z, half }, i) => {
      const m = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), end = i === 0 || i === LAST
      for (const s of [-1, 1]) {
        const g = new THREE.Group(), px = x + s * half, y = terrainHeight(px, z)
        g.position.set(px, y, z); this.near.add(g)
        if (end) g.add(new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 5, 8).translate(0, 2.5, 0), m))
        else { g.add(new THREE.Mesh(mergeGeometries([bare, flag(-s)])!, m)); poles.push({ g, x: px, z, bend: 0 }) }
      }
      if (end) { // une arche au départ et à l'arrivée
        const y0 = terrainHeight(x - half, z) + 5, y1 = terrainHeight(x + half, z) + 5
        for (const dy of [0, -0.7]) { const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, Math.hypot(half * 2, y1 - y0), 8).rotateZ(Math.PI / 2), m); bar.position.set(x, (y0 + y1) / 2 + dy, z); bar.rotation.z = Math.atan2(y1 - y0, half * 2); this.near.add(bar) }
      }
      return m
    })
    // L'arrivée : un damier posé sur la neige
    const g = gates[LAST], tiles: THREE.BufferGeometry[] = []
    for (let i = 0; i < 12; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) { const x = g.x - 5.5 + i, z = g.z + j - 0.5; tiles.push(new THREE.BoxGeometry(1, 0.06, 1).translate(x, terrainHeight(x, z) + 0.05, z)) }
    this.near.add(new THREE.Mesh(mergeGeometries(tiles)!, glowMat(0xdff2ff, 1.1)))
    const arrow = new THREE.Mesh(new THREE.ConeGeometry(0.7, 1.3, 4).rotateX(Math.PI), glowMat(NEON.acid, 1.9)); this.near.add(arrow)
    let shown = -2
    this.ticks.push((t, dt, b) => {
      const n = this.run.next, target = gates[Math.max(0, n)]
      arrow.position.set(target.x, terrainHeight(target.x, target.z) + (n > 0 && n < LAST ? 4.2 : 6.6) + Math.sin(t * 3) * 0.25, target.z); arrow.rotation.y = t * 1.5
      if (n !== shown) { shown = n; mats.forEach((m, i) => m.color.copy(i === Math.max(0, n) ? glow(NEON.acid, 2.2) : glow(i % 2 ? NEON.pink : NEON.cyan, n < 0 ? 1.5 : i < n ? 0.35 : 1.5))) }
      for (const p of poles) {
        const hit = Math.hypot(b.x - p.x, b.z - p.z) < 0.9 && b.y < p.g.position.y + 2
        p.bend = hit ? 1.25 : damp(p.bend, 0, 3, dt); p.g.rotation.x = -p.bend * (1 + Math.sin(t * 18) * 0.12)
      }
    })
  }

  private cable(fixed: THREE.Group) {
    const steel = this.std(0x2a3358, 0.35), lines: Line[] = [], cyan = glow(NEON.cyan, 1.7), pink = glow(NEON.pink, 1.8)
    for (const side of [0, GAP]) for (let s = 0; s < LENGTH; s += 6) {
      const p = (q: number): P3 => [DOCK.x + UX * q + UZ * side, floorAt(q) + CABLE, DOCK.z + UZ * q - UX * side]
      lines.push({ a: p(s), b: p(Math.min(LENGTH, s + 6)), color: glow(NEON.violet, 0.9), w: 0.06 })
    }
    for (const k of LIFT.pylons) {
      const s = k * LENGTH, x = DOCK.x + UX * s + (UZ * GAP) / 2, z = DOCK.z + UZ * s - (UX * GAP) / 2, y = terrainHeight(x, z), top = floorAt(s) + CABLE + 0.35, end = k === 0 || k === 1
      this.add(new THREE.CylinderGeometry(0.22, 0.34, top - y + 0.6, 8), steel, [x, (top + y) / 2 - 0.3, z], fixed)
      if (end) { // la grande poulie des gares
        this.add(new THREE.CylinderGeometry(GAP / 2 - 0.1, GAP / 2 - 0.1, 0.16, 28), steel, [x, top, z], fixed)
        const rim: P3[] = Array.from({ length: 28 }, (_, i) => [x + Math.cos((i / 14) * Math.PI) * (GAP / 2), top - 0.35, z + Math.sin((i / 14) * Math.PI) * (GAP / 2)])
        rim.forEach((p, i) => lines.push({ a: p, b: rim[(i + 1) % 28], color: k ? cyan : pink, w: 0.12 }))
      } else {
        this.add(new THREE.BoxGeometry(GAP + 1.2, 0.28, 0.4), steel, [x, top + 0.05, z], fixed).rotation.y = HEADING
        lines.push({ a: [x, y + 0.5, z + 0.36], b: [x, top, z + 0.26], color: cyan, w: 0.07 })
      }
    }
    // Le cadre où l'on monte, et des chevrons qui y mènent
    const y = (x: number, z: number) => terrainHeight(x, z) + 0.07, corner: P3[] = [[-1.5, -2.2], [1.5, -2.2], [1.5, 2.2], [-1.5, 2.2]].map(([dx, dz]) => [DOCK.x + dx, y(DOCK.x + dx, DOCK.z + dz), DOCK.z + dz])
    corner.forEach((p, i) => lines.push({ a: p, b: corner[(i + 1) % 4], color: glow(NEON.acid, 2), w: 0.12 }))
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) { const x = DOCK.x - 4 - i * 2, z = DOCK.z; lines.push({ a: [x, y(x, z + s * 1.1), z + s * 1.1], b: [x + 1.1, y(x + 1.1, z), z], color: glow(NEON.acid, 1.7), w: 0.14 }) }
    // Une grande flèche vers le haut, visible de toute la vallée
    const ax = DOCK.x + GAP / 2, ay = floorAt(0) + CABLE + 1.3
    for (let i = 0; i < 3; i++) for (const s of [-1, 1]) lines.push({ a: [ax + s * 1.5, ay + i * 1.2, DOCK.z], b: [ax, ay + 1.1 + i * 1.2, DOCK.z], color: glow([NEON.pink, NEON.violet, NEON.cyan][i], 2), w: 0.17 })
    this.near.add(tubes(lines))

    // Les plateaux : un plancher, deux montants, une potence jusqu'au câble
    const body = mergeGeometries([
      new THREE.BoxGeometry(1.7, 0.1, 2.5).translate(0, -0.05, 0),
      ...[-1, 1].map((s) => new THREE.BoxGeometry(0.08, 2.7, 0.08).translate(s * 0.85, 1.35, 0)),
      new THREE.BoxGeometry(1.78, 0.1, 0.1).translate(0, 2.7, 0), new THREE.BoxGeometry(0.09, CABLE - 2.7, 0.09).translate(0, (CABLE + 2.7) / 2, 0),
    ])!
    const edge = mergeGeometries([...[-1, 1].flatMap((s) => [new THREE.BoxGeometry(0.07, 0.07, 2.5).translate(s * 0.87, 0, 0), new THREE.BoxGeometry(1.7, 0.07, 0.07).translate(0, -0.06, s * 1.25)])])!
    const seats = new THREE.InstancedMesh(body, steel, CHAIRS), rims = new THREE.InstancedMesh(edge, new THREE.MeshBasicMaterial(), CHAIRS), o = new THREE.Object3D()
    for (let i = 0; i < CHAIRS; i++) rims.setColorAt(i, i % 2 ? cyan : pink)
    seats.castShadow = true; seats.frustumCulled = rims.frustumCulled = false; this.near.add(seats, rims)
    this.ticks.push((t) => {
      for (let i = 0; i < CHAIRS; i++) { const p = seat(this.lift.phase + i * SPACING); o.position.set(p.x, p.y, p.z); o.rotation.set(0, p.yaw, Math.sin(t * 1.3 + i) * 0.008); o.updateMatrix(); seats.setMatrixAt(i, o.matrix); rims.setMatrixAt(i, o.matrix) }
      seats.instanceMatrix.needsUpdate = rims.instanceMatrix.needsUpdate = true
    })
  }

  /** Le refuge : des rondins, un toit chargé de neige, du feu dedans. */
  private cabin(fixed: THREE.Group) {
    const { x, z } = CABIN, y = terrainHeight(x, z), wood = this.std(0x5a3448, 0.3), dark = this.std(0x2c1c30, 0.2), snow = this.std(0x9db4ea, 0.3), warm = glowMat(0xffa040, 1.9), W = 3.4, D = 2.6
    this.add(new THREE.BoxGeometry(W * 2 - 0.1, 3.1, D * 2 - 0.1), dark, [x, y + 1.45, z], fixed)
    for (let i = 0; i < 8; i++) {
      const h = y + 0.2 + i * 0.38
      for (const s of [-1, 1]) {
        this.add(new THREE.CylinderGeometry(0.2, 0.2, W * 2 + 0.8, 7).rotateZ(Math.PI / 2), wood, [x, h, z + s * D], fixed)
        this.add(new THREE.CylinderGeometry(0.2, 0.2, D * 2 + 0.8, 7).rotateX(Math.PI / 2), wood, [x + s * W, h + 0.19, z], fixed)
      }
    }
    const RISE = 2.3, OVER = 3.5, eave = y + 2.95, pitch = Math.atan2(RISE, OVER), slab = Math.hypot(RISE, OVER)
    const gable = new THREE.Shape([[-D, 0], [D, 0], [0, RISE * (D / OVER)]].map(([a, b]) => new THREE.Vector2(a, b)))
    for (const s of [-1, 1]) {
      this.add(new THREE.ExtrudeGeometry(gable, { depth: 0.2, bevelEnabled: false }).rotateY(Math.PI / 2), wood, [x + s * W - 0.1, y + 3.1, z], fixed)
      for (const [m, up, thick, grow] of [[dark, 0, 0.16, 0], [snow, 0.27, 0.4, 0.12]] as const) {
        const roof = this.add(new THREE.BoxGeometry(W * 2 + 1.5 + grow, thick, slab + 0.12), m, [x, eave + RISE / 2 + 0.12 + up, z + s * (OVER / 2)], fixed)
        roof.rotation.x = s * pitch
      }
      // Les fenêtres et leurs croisillons
      for (const [wx, wz, turn] of [[s * 2, D + 0.21, 0], [s * 1.9, -D - 0.21, 0], [s * (W + 0.21), 0, Math.PI / 2]]) {
        const pane = this.add(new THREE.BoxGeometry(1.15, 1, 0.06), warm, [x + wx, y + 1.75, z + wz], fixed); pane.rotation.y = turn; pane.castShadow = false
        for (const [w, h] of [[1.3, 0.09], [0.09, 1.1]]) this.add(new THREE.BoxGeometry(w, h, 0.12), dark, [x + wx, y + 1.75, z + wz], fixed).rotation.y = turn
      }
    }
    this.add(new THREE.BoxGeometry(1.15, 2.1, 0.12), dark, [x, y + 1.05, z + D + 0.2], fixed); this.add(new THREE.SphereGeometry(0.07, 8, 6), warm, [x + 0.4, y + 1.05, z + D + 0.3], fixed)
    this.add(new THREE.BoxGeometry(0.2, 0.32, 0.2), warm, [x + 0.85, y + 2, z + D + 0.32], fixed)
    const cx = x - 1.9, cz = z - 1.3, top = eave + RISE + 0.9
    this.add(new THREE.BoxGeometry(0.8, 3, 0.8), this.std(0x3a3658, 0.25), [cx, top - 1.5, cz], fixed); this.add(new THREE.BoxGeometry(1, 0.2, 1), snow, [cx, top + 0.05, cz], fixed)
    // Une vieille luge contre le mur : on n'en dira pas plus
    const sled = new THREE.Group(); sled.position.set(x + 2.1, y + 0.75, z + D + 0.75); sled.rotation.x = -0.32; fixed.add(sled)
    const red = this.std(0xb02348, 0.5)
    for (const dx of [-0.24, 0, 0.24]) this.add(new THREE.BoxGeometry(0.2, 1.5, 0.05), red, [dx, 0, 0], sled)
    for (const s of [-1, 1]) this.add(new THREE.BoxGeometry(0.05, 1.7, 0.16), wood, [s * 0.38, 0, 0.08], sled)

    const smoke = Array.from({ length: 6 }, () => { const m = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: 0x6a6a98, transparent: true, depthWrite: false })); this.near.add(m); return m })
    this.ticks.push((t) => smoke.forEach((m, i) => { const k = (t * 0.1 + i / 6) % 1; m.position.set(cx + k * 3 + Math.sin(k * 7 + i) * 0.4, top + 0.4 + k * 9, cz + k * 1.2); m.scale.setScalar(0.3 + k * 1.5); m.material.opacity = 0.3 * Math.sin(Math.min(1, k * 1.15) * Math.PI) }))
  }

  /** Le yéti : il vise les vélos avec des boules de neige qui soufflent en l'air. Il laisse courir ceux qui slaloment. */
  private yeti() {
    const fur = this.std(0xc4d6ff, 0.32), pale = this.std(0x8fb0f0, 0.3), skin = this.std(0x3a6ab8, 0.4), black = this.std(0x0a0a18, 0), horn = this.std(0x6a5a80, 0.3), tooth = this.std(0xffffff, 0.8), eye = glowMat(NEON.acid, 2.6)
    const y = terrainHeight(YETI.x, YETI.z), root = new THREE.Group(); root.position.set(YETI.x, y, YETI.z); root.scale.setScalar(1.25); this.near.add(root)
    this.lair()
    const still = new THREE.Group()
    for (const s of [-1, 1]) { this.blob([0.62, 1, 0.7], fur, [s * 0.7, 0.8, 0], still); this.blob([0.6, 0.28, 0.95], skin, [s * 0.75, 0.22, 0.35], still) }
    const body = new THREE.Group(); body.position.y = 1.4; root.add(body)
    const trunk = new THREE.Group()
    this.blob([1.45, 1.55, 1.15], fur, [0, 0.8, 0], trunk); this.blob([1.65, 1, 1.15], fur, [0, 1.85, -0.05], trunk); this.blob([0.95, 1.1, 0.5], pale, [0, 0.75, 0.82], trunk)
    // Des mèches tout autour de la taille
    for (let i = 0; i < 12; i++) { const a = (i / 12) * Math.PI * 2; this.add(new THREE.ConeGeometry(0.32, 1, 5).rotateX(Math.PI), i % 2 ? fur : pale, [Math.cos(a) * 1.18, -0.1, Math.sin(a) * 0.9], trunk) }
    // Fusionnés avant d'être placés : la fusion se fait en coordonnées du monde
    body.add(mergeStatic(trunk)); root.add(mergeStatic(still))
    const head = new THREE.Group(); head.position.set(0, 2.75, 0.45); body.add(head)
    this.blob([0.95, 0.95, 0.85], fur, [0, 0.2, 0], head); this.blob([0.68, 0.6, 0.4], skin, [0, 0.08, 0.62], head); this.blob([0.76, 0.2, 0.3], fur, [0, 0.52, 0.72], head)
    const jaw = this.blob([0.42, 0.2, 0.14], black, [0, -0.22, 0.95], head)
    for (const s of [-1, 1]) {
      this.blob([0.13, 0.13, 0.08], eye, [s * 0.27, 0.27, 0.96], head, 1); this.add(new THREE.ConeGeometry(0.07, 0.26, 5), tooth, [s * 0.2, -0.2, 1.06], head)
      this.add(new THREE.ConeGeometry(0.17, 0.75, 6), horn, [s * 0.72, 0.95, 0], head).rotation.z = -s * 0.6
    }
    const arms = [-1, 1].map((s) => {
      const arm = new THREE.Group(); arm.position.set(s * 1.45, 2.05, 0.1); body.add(arm)
      this.blob([0.52, 1.15, 0.55], fur, [s * 0.1, -0.8, 0], arm); this.blob([0.46, 0.9, 0.5], fur, [s * 0.12, -2, 0.15], arm); this.blob([0.4, 0.42, 0.42], skin, [s * 0.12, -2.85, 0.25], arm)
      return arm
    })
    const held = this.blob([0.62, 0.62, 0.62], this.std(0xdfe9ff, 0.5), [0.12, -3.3, 0.5], arms[1])

    const balls = Array.from({ length: 3 }, () => {
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(0.85, 1), this.std(0xdfe9ff, 0.55)), mark = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: glow(NEON.pink, 2.2), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }))
      ball.visible = mark.visible = false; ball.castShadow = true; ball.frustumCulled = mark.frustumCulled = false; this.near.add(ball, mark)
      return { ball, mark, t: -1, from: new THREE.Vector3(), to: new THREE.Vector3() }
    })
    const FLIGHT = 1.5, last = new THREE.Vector3(), pace = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), n = new THREE.Vector3()
    let clock = 0, wind = 0, yaw = LEDGE.yaw, awake = false
    this.ticks.push((t, dt, b) => {
      const d = Math.hypot(b.x - YETI.x, b.z - YETI.z), seen = d < 78 && b.z < -262 && Math.hypot(b.x - HELI.x, b.z - HELI.z) > 18 && // on attend l'hélicoptère tranquille
         !b.rail && b.crashed <= 0 && b.y > 0 && this.run.next < 0
      if (dt > 0) { n.set(b.x, b.y, b.z).sub(last); if (n.length() < 3) pace.lerp(n.divideScalar(dt), 1 - Math.exp(-4 * dt)) }
      last.set(b.x, b.y, b.z)
      if (seen && !awake) { clock = Math.max(clock, 1.2); this.onEvent('roar') }
      awake = seen || (awake && d < 95)
      // Trois boules, puis il souffle
      const before = clock
      if (seen || wind > 0) clock = (clock + dt) % 9
      for (const at of [2.6, 3.7, 4.8]) if (before < at && clock >= at) {
        const s = balls.find((s) => s.t < 0)
        if (!s || !seen) continue
        const x = b.x + pace.x * FLIGHT * 0.9 + (Math.random() - 0.5) * 5, z = Math.min(SNOW.line - 12, b.z + pace.z * FLIGHT * 0.9 + (Math.random() - 0.5) * 5)
        s.to.set(x, terrainHeight(x, z) + 0.1, z); held.getWorldPosition(s.from); s.t = 0; wind = 1
        s.mark.position.copy(s.to); s.mark.quaternion.setFromUnitVectors(up, normalAt(x, z, n))
      }
      wind = Math.max(0, wind - dt * 1.6)
      for (const s of balls) {
        s.ball.visible = s.mark.visible = s.t >= 0
        if (s.t < 0) continue
        s.t += dt
        const k = Math.min(1, s.t / FLIGHT)
        s.ball.position.lerpVectors(s.from, s.to, k); s.ball.position.y += Math.sin(k * Math.PI) * 9; s.ball.rotation.set(t * 5, t * 3, 0)
        s.mark.scale.setScalar(3.4 + (1 - k) * 4)
        if (k >= 1) { s.t = -1; this.puff(s.to.x, s.to.y + 0.3, s.to.z, 22, 6); this.onBlast(s.to.x, s.to.z) }
      }
      if (awake) yaw += wrapAngle(Math.atan2(b.x - YETI.x, b.z - YETI.z) - yaw) * (1 - Math.exp(-3 * dt))
      root.rotation.y = yaw
      const load = seen ? smoothstep(1.4, 2.5, clock) * (1 - smoothstep(4.9, 5.6, clock)) : 0
      arms[1].rotation.x = lerp(Math.sin(t * 1.1) * 0.12, -2.7 + wind * 2.1, load); arms[1].rotation.z = 0.18
      arms[0].rotation.x = lerp(-Math.sin(t * 1.1) * 0.12, -0.6, load); arms[0].rotation.z = -0.18
      held.visible = load > 0.2 && wind < 0.35
      body.position.y = 1.4 + Math.sin(t * 1.6) * 0.05; body.rotation.x = wind * 0.18; head.rotation.set(Math.sin(t * 0.9) * 0.06, awake ? 0 : Math.sin(t * 0.5) * 0.5, 0)
      jaw.scale.y = 1 + (awake ? 0.9 + Math.sin(t * 7) * 0.4 : 0)
    })
  }

  /** Le replat du yéti : une barre de rochers qui le porte, une grotte de glace dans la pente, et les restes de skieurs moins rapides. */
  private lair() {
    const rock = this.std(0x2a2850, 0.35), snow = this.std(0xaec4ff, 0.42), ice = this.std(0x3fa8d8, 0.7), deep = this.std(0x04060f, 0), rnd = seeded(71), g = new THREE.Group(), { x, z, yaw, r } = LEDGE
    // `a` : angle autour du replat, 0 vers le vide
    const at = (a: number, d: number, up: number): P3 => { const px = x + Math.sin(yaw + a) * d, pz = z + Math.cos(yaw + a) * d; return [px, Math.min(LEDGE.y, terrainHeight(px, pz)) + up, pz] }
    for (let i = 0; i < 13; i++) {
      const a = lerp(-1.45, 1.45, i / 12) + (rnd() - 0.5) * 0.1, w = 1.5 + rnd() * 0.8
      for (const [d, y, k] of [[r + 0.7, LEDGE.y - 1.5, 1], [r + 1.7, LEDGE.y - 4, 1.2], [r + 2.7, LEDGE.y - 6.8, 1.35]]) { const [px, , pz] = at(a, d, 0), m = this.add(new THREE.DodecahedronGeometry(1, 0).scale(w * k, 1.7 * k, w * k), rock, [px, y - rnd() * 0.5, pz], g); m.rotation.set(rnd() * 0.5, rnd() * 6, rnd() * 0.5) }
      const [cx, , cz] = at(a, r + 0.3, 0); this.blob([w * 0.95, 0.42, w * 0.95], snow, [cx, LEDGE.y - 0.12, cz], g, 1)
    }
    // La grotte
    const cave = new THREE.Group(), [cx, , cz] = at(Math.PI, r + 0.9, 0); cave.position.set(cx, LEDGE.y, cz); cave.rotation.y = yaw; cave.scale.setScalar(1.5); g.add(cave)
    this.blob([2.5, 3.4, 1], deep, [0, 0.4, -0.5], cave)
    this.blob([3.7, 4.7, 3.4], this.std(0x7f98ee, 0.34), [0, 0, -2.9], cave, 3) // la congère qui la relie à la pente
    for (let i = 0; i <= 10; i++) { const a = (i / 10) * Math.PI, s = 0.75 + rnd() * 0.5, m = this.add(new THREE.DodecahedronGeometry(1, 0).scale(s, s * 1.15, 1.3), i % 3 ? rock : ice, [Math.cos(a) * 2.8, Math.sin(a) * 3.7, 0], cave); m.rotation.set(rnd(), rnd() * 6, rnd()) }
    for (let i = -3; i <= 3; i++) this.blob([0.85, 0.42, 1.1], snow, [Math.sin(i * 0.3) * 3, Math.cos(i * 0.3) * 4.45, 0], cave, 1)
    for (let i = 0; i < 7; i++) this.add(new THREE.ConeGeometry(0.15, 0.6 + rnd() * 0.9, 5).rotateX(Math.PI), ice, [-1.8 + i * 0.6, 3.05 - Math.abs(i - 3) * 0.26, 0.75], cave)
    // Des skis plantés dans la neige
    for (const [a, d, c] of [[1.9, 4.6, NEON.pink], [2.05, 4.9, NEON.pink], [-1.85, 4.7, NEON.cyan], [-2.1, 4.3, NEON.acid]]) { const m = this.add(new THREE.BoxGeometry(0.16, 2.3, 0.05), this.std(c, 1), at(a, d, 0.95), g); m.rotation.set((rnd() - 0.5) * 0.4, rnd() * 3, (rnd() - 0.5) * 0.4) }
    this.near.add(mergeStatic(g))
  }

  /** Un bonhomme de neige seul sur le lac. Sous lui, un gland : on connaît la suite. */
  private snowman() {
    const { x, z } = SNOWMAN, y = LAKE.y, white = this.std(0xcfdcff, 0.45, { flatShading: false }), black = this.std(0x0a0a18, 0), wood = this.std(0x4a3040, 0.3), man = new THREE.Group()
    for (const [r, h] of [[0.85, 0.7], [0.62, 1.8], [0.44, 2.62]]) this.blob([r, r * 0.95, r], white, [0, h, 0], man, 3)
    this.add(new THREE.ConeGeometry(0.09, 0.6, 7).rotateX(Math.PI / 2), glowMat(NEON.orange, 1.3), [0, 2.6, 0.68], man)
    for (const s of [-1, 1]) { this.blob([0.06, 0.07, 0.04], black, [s * 0.16, 2.76, 0.4], man, 1); this.add(new THREE.CylinderGeometry(0.03, 0.05, 1.2, 5), wood, [s * 0.98, 2.05, 0], man).rotation.z = -s * 1 }
    for (let i = 0; i < 3; i++) this.blob([0.07, 0.07, 0.05], black, [0, 1.55 + i * 0.25, 0.6 - Math.abs(i - 1) * 0.03], man, 1)
    const scarf = this.std(NEON.pink, 0.7); this.add(new THREE.TorusGeometry(0.42, 0.11, 7, 18).rotateX(Math.PI / 2), scarf, [0, 2.28, 0], man); this.add(new THREE.BoxGeometry(0.2, 0.75, 0.08), scarf, [0.28, 1.95, 0.52], man).rotation.z = 0.15
    // Il porte un casque de vélo, évidemment
    this.add(new THREE.SphereGeometry(0.47, 14, 7, 0, Math.PI * 2, 0, 1.35).scale(1, 0.85, 1.15), this.std(0x0f6f8c, 0.8), [0, 2.78, -0.02], man)
    for (const s of [-1, 0, 1]) this.add(new THREE.TorusGeometry(0.47, 0.03, 5, 14, 2.2).rotateZ(0.47).rotateY(Math.PI / 2).scale(1, 0.9, 1.15), glowMat(NEON.cyan, 1.8), [s * 0.17, 2.8 - Math.abs(s) * 0.03, -0.02], man)
    mergeStatic(man); man.position.set(x, y, z); man.rotation.y = 0.35; this.near.add(man)

    const acorn = new THREE.Group(); this.near.add(acorn)
    this.blob([0.38, 0.5, 0.38], this.std(0xd98a2a, 0.9, { flatShading: false }), [0, 0, 0], acorn, 3); this.add(new THREE.ConeGeometry(0.16, 0.24, 10).rotateX(Math.PI), this.std(0xd98a2a, 0.9), [0, -0.52, 0], acorn)
    this.add(new THREE.SphereGeometry(0.45, 12, 6, 0, Math.PI * 2, 0, 1.6).scale(1, 0.8, 1), this.std(0x6a3a2a, 0.6), [0, 0.13, 0], acorn); this.add(new THREE.CylinderGeometry(0.05, 0.07, 0.3, 6), wood, [0.03, 0.6, 0], acorn).rotation.z = -0.25
    // Les fissures filent sur la glace, du gland vers la rive
    const lines: Line[] = [], rnd = seeded(37)
    const crack = (px: number, pz: number, a: number, w: number, depth: number) => {
      for (let i = 0; i < 26; i++) {
        a += (rnd() - 0.5) * 0.55
        const nx = px + Math.cos(a) * 1.9, nz = pz + Math.sin(a) * 1.9
        if (!onLake(nx + Math.cos(a), nz + Math.sin(a))) return
        lines.push({ a: [px, y + 0.03, pz], b: [nx, y + 0.03, nz], color: glow(depth ? NEON.pink : NEON.cyan, 1.8), w }); px = nx; pz = nz
        if (!depth && rnd() < 0.2) crack(px, pz, a + (rnd() < 0.5 ? 0.8 : -0.8), w * 0.6, 1)
      }
    }
    for (let i = 0; i < 9; i++) crack(x, z, (i / 9) * Math.PI * 2 + rnd() * 0.3, 0.11, 0)
    const far = (l: Line) => Math.hypot(l.b[0] - x, l.b[2] - z); lines.sort((p, q) => far(p) - far(q))
    const cracks = tubes(lines); this.near.add(cracks)
    let since = -1
    this.ticks.push((t, dt, b) => {
      const d = Math.hypot(b.x - x, b.z - z)
      if (since < 0 && d < 1.5 && b.crashed <= 0 && b.y < y + 2.6) {
        since = 0
        for (const h of [0.6, 1.7, 2.6]) this.puff(x, y + h, z, 22, 5)
        const first = !load('acorn', false)
        if (first) save('acorn', true)
        this.onEvent(first ? 'acorn' : 'smash')
      }
      if (since >= 0) since += dt
      if (since > 8 && d > 60) since = -1 // il est reconstruit dès qu'on a le dos tourné
      man.visible = since < 0; acorn.visible = cracks.visible = since >= 0
      cracks.count = Math.floor(lines.length * clamp((since - 0.5) / 2.2, 0, 1))
      acorn.position.set(x, y + 0.7 + Math.min(1, Math.max(0, since) * 1.5) + Math.sin(t * 2) * 0.12, z); acorn.rotation.set(0.15, t * 1.6, 0)
    })
  }

  /** La pluie devient neige : des flocons enroulés autour de la caméra, calculés sur la carte graphique. */
  private flakes() {
    const N = 1500, rnd = seeded(9), pos = new Float32Array(N * 3).map((_, i) => rnd() * (i % 3 === 1 ? 26 : 46)), g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    const m = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { t: { value: 0 }, size: { value: 60 }, k: { value: 0 } },
      vertexShader: `uniform float t, size; varying float a; const vec3 B = vec3(46., 26., 46.);
        void main(){ float s = position.x * 7. + position.z; vec3 p = position + vec3(t * 1.1 + sin(t * .9 + s) * .7, -t * (2.1 + fract(s) * 1.2), cos(t * .7 + s) * .7);
          p = mod(p - cameraPosition, B) - B * .5 + cameraPosition;
          vec4 v = viewMatrix * vec4(p, 1.); a = smoothstep(1.5, 5., -v.z) * (1. - smoothstep(17., 23., -v.z)); gl_PointSize = clamp(size / -v.z, 1.5, 14.); gl_Position = projectionMatrix * v; }`,
      fragmentShader: 'varying float a; uniform float k; void main(){ float r = length(gl_PointCoord - .5); gl_FragColor = vec4(vec3(.5, .68, 1.) * (1. - smoothstep(.12, .5, r)) * a * k * .75, 1.); }',
    })
    const cloud = new THREE.Points(g, m); cloud.frustumCulled = false; this.near.add(cloud)
    this.ticks.push((t, _dt, _b, eye) => {
      const k = (1 - smoothstep(SNOW.line - 14, SNOW.line - 4, eye.z)) * smoothstep(-3, 2, eye.y)
      cloud.visible = k > 0
      // Le même pas de temps pour tous : la période de chaque flocon n'a pas besoin de se refermer
      m.uniforms.t.value = t; m.uniforms.k.value = k; m.uniforms.size.value = innerHeight * 0.075
    })
  }

  /** La trace du vélo dans la neige, et la gerbe quand il glisse. */
  private tracks() {
    const N = 1200, W = 0.09, pos = new Float32Array(N * 12), g = new THREE.BufferGeometry(), attr = new THREE.BufferAttribute(pos, 3), idx: number[] = []
    attr.setUsage(THREE.DynamicDrawUsage); g.setAttribute('position', attr)
    for (let i = 0; i < N; i++) { const k = i * 4; idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3) }
    g.setIndex(idx)
    const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: 0x0b1440, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 })); m.frustumCulled = false; this.near.add(m)
    let at = 0, last: { x: number; z: number; marks: [P3, P3][] } | null = null, spray = 0
    this.ticks.push((_t, dt, b) => {
      if (!b.grounded || b.rail || b.crashed > 0 || b.y < -4 || !glideAt(b.x, b.z)) { last = null; return }
      if ((spray -= dt) <= 0 && Math.abs(b.slip) > 0.16 && Math.abs(b.speed) > 7) { spray = 0.05; this.puff(b.x - Math.sin(b.yaw) * 0.6, b.y + 0.1, b.z - Math.cos(b.yaw) * 0.6, 2, 2.6) }
      const dx = last ? b.x - last.x : 0, dz = last ? b.z - last.z : 0, d = Math.hypot(dx, dz)
      if (last && d < 0.45) return
      const nx = d ? (dz / d) * W : W, nz = d ? (-dx / d) * W : 0, edge = (s: number): P3 => [b.x + nx * s, terrainHeight(b.x + nx * s, b.z + nz * s) + 0.03, b.z + nz * s]
      // Une roue, ou deux skis
      const marks = (onPiste(b.x, b.y, b.z) ? [-1.6, 1.6] : [0]).map((o): [P3, P3] => [edge(o - (o ? 0.6 : 1)), edge(o + (o ? 0.6 : 1))])
      if (last && d < 5 && last.marks.length === marks.length) { marks.forEach(([l, r], i) => { pos.set([...last!.marks[i][0], ...last!.marks[i][1], ...l, ...r], at * 12); at = (at + 1) % N }); attr.needsUpdate = true }
      last = { x: b.x, z: b.z, marks }
    })
  }
}
