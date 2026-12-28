import { BORES, RUN } from './landing'
import * as THREE from 'three'
import { buildings, cars, planters, posts, solids, VOLCANO, type Building } from './layout'
import { glow, HAZE, neonCity, neonEnvironment, NEON } from './neon'
import { drawIcon, type Icon } from './icons'
import { holograms } from './holograms'
import { stackProps } from './stack'
import { projectScreens } from './projects'
import { harbor } from './harbor'
import { park } from './park'
import { mergeStatic } from './merge'
import { giants } from './giants'
import { infra } from './infra'
import { ceilingHeight } from './world'
import { crazyStuff } from './crazy'
import { easterEggs } from './easter'
import { lerp, seeded } from './math'
import { DASHES, paved, streetEdge, ZEBRAS } from './streets'
import { fakeTunnel } from './fake'
import { outskirts } from './outskirts'
import { snowPaint, stitchNormals } from './snow'
import { SNOW } from './snow-ground'
import { circuitDist, inTunnel, MOUTHS, roadUnder, TUBE } from './circuit-ground'
import { canvasTexture } from './texture'
import { isRound, profilePoints, solidHeight, type Solid } from './solids'
import { DOCKS, SEABED, SHORE } from './plan'
import { asphalt as pavement, heights, holed, terrainGrid, terrainHeight, TERRAIN, trail, trailAt, trailDist } from './terrain'


/** Vrai dans un des tunnels du circuit : il n'y pleut pas. */
const covered = (p: THREE.Vector3) => { const r = roadUnder(p.x, p.z); return !!r && inTunnel(r.s) && p.y < r.y + 8 }

function terrainMesh() {
  const { NX, NZ } = terrainGrid
  const pos = new Float32Array(NX * NZ * 3), col = new Float32Array(NX * NZ * 3)
  const grass = new THREE.Color(0x1f3f4c), dry = new THREE.Color(0x3a2a5c), asphalt = new THREE.Color(0x1d2236)
  const c = new THREE.Color(), rnd = seeded(3)
  for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) {
    const k = j * NX + i, x = TERRAIN.x0 + i, z = TERRAIN.z0 + j
    pos.set([x, heights[k], z], k * 3)
    if (z > -22 && heights[k] < 0.35) c.copy(asphalt).multiplyScalar(0.97 + rnd() * 0.06)
    else c.copy(grass).lerp(dry, 0.5 + 0.5 * Math.sin(x * 0.13) * Math.cos(z * 0.17)).multiplyScalar(0.9 + rnd() * 0.18)
    col.set([c.r, c.g, c.b], k * 3)
  }
  // Découpé en dalles qui partagent les mêmes sommets : seules celles à l'écran sont dessinées, sans le fond de la baie ni les trous
  const tiles: { idx: THREE.BufferAttribute; ball: THREE.Sphere }[] = [], all: number[] = [], SIZE = 64
  for (let tj = 0; tj < NZ - 1; tj += SIZE) for (let ti = 0; ti < NX - 1; ti += SIZE) {
    const idx: number[] = [], i1 = Math.min(NX - 1, ti + SIZE), j1 = Math.min(NZ - 1, tj + SIZE)
    let low = Infinity, high = -Infinity
    for (let j = tj; j < j1; j++) for (let i = ti; i < i1; i++) {
      const a = j * NX + i, b = a + 1, cc = a + NX, d = cc + 1, top = Math.max(heights[a], heights[b], heights[cc], heights[d])
      if (top <= SEABED || holed(TERRAIN.x0 + i + 0.5, TERRAIN.z0 + j + 0.5)) continue
      low = Math.min(low, heights[a], heights[d]); high = Math.max(high, top)
      idx.push(a, cc, b, b, cc, d)
    }
    if (!idx.length) continue
    for (const v of idx) all.push(v)
    const w = i1 - ti, d = j1 - tj
    tiles.push({ idx: new THREE.BufferAttribute(new Uint32Array(idx), 1), ball: new THREE.Sphere(new THREE.Vector3(TERRAIN.x0 + ti + w / 2, (low + high) / 2, TERRAIN.z0 + tj + d / 2), Math.hypot(w / 2, d / 2, (high - low) / 2 + 1)) })
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.BufferAttribute(col, 3))
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(all), 1))
  g.computeVertexNormals()
  stitchNormals(g.attributes.normal)
  g.setAttribute('trailDist', new THREE.BufferAttribute(trailDist, 1)); g.setAttribute('asphalt', new THREE.BufferAttribute(pavement, 1))
  const ground = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1 })
  // Piste dessinée au pixel : terre et bord irrégulier.
  ground.onBeforeCompile = (sh) => {
    sh.uniforms.mouths = { value: MOUTHS.map((m) => new THREE.Vector4(m.x, m.y, m.z, m.yaw)) }
    sh.uniforms.mouthDepth = { value: MOUTHS.map((m) => new THREE.Vector2(m.depth + 9, m.slope)) }
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float trailDist, asphalt; varying float vTrail, vPaved; varying vec3 vGround;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvTrail = trailDist; vPaved = asphalt; vGround = position;')
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vTrail, vPaved; varying vec3 vGround; uniform vec4 mouths[' + MOUTHS.length + ']; uniform vec2 mouthDepth[' + MOUTHS.length + '];')
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Les bouches des tunnels du circuit sont percées ici
        for (int i = 0; i < ${MOUTHS.length}; i++) {
          vec3 q = vGround - mouths[i].xyz; float far = q.x * sin(mouths[i].w) + q.z * cos(mouths[i].w), side = q.x * cos(mouths[i].w) - q.z * sin(mouths[i].w); q.y -= far * mouthDepth[i].y;
          if (far > -4. && far < mouthDepth[i].x && abs(side) < ${(TUBE.half + 1).toFixed(1)} && q.y > (far > -1. ? -1. : -.2) && q.y < ${(TUBE.height + 1).toFixed(1)}) discard;
        }
        float wob = sin(vGround.x * .9) * .09 + sin(vGround.z * 1.3 + vGround.x) * .07;
        float d = vTrail + wob;
        vec3 earth = mix(vec3(.085, .07, .16), vec3(.05, .04, .1), smoothstep(2.05, 2.15, d));
        diffuseColor.rgb = mix(earth, diffuseColor.rgb, smoothstep(2.5, 2.6, d));
        // Les rues : le même bitume que la ville basse, d'un bord net au milieu de la colline
        float street = smoothstep(3.96, 4.04, vPaved);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(${asphalt.toArray().map((v) => v.toFixed(4)).join(', ')}), street);
        float wild = smoothstep(.4, 1.6, vGround.y) * (1. - street);`)
      // Bitume mouillé : des flaques lisses qui reflètent les néons.
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        float wet = sin(vGround.x * .31 + sin(vGround.z * .23) * 2.) * sin(vGround.z * .37 + sin(vGround.x * .19) * 2.);
        roughnessFactor = mix(mix(.55, .2, smoothstep(-.3, .75, wet)), .95, wild);`)
      // Courbes de niveau façon carte holographique, et bords de piste lumineux.
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float lvl = vGround.y / 2.5, w = fwidth(lvl);
        float iso = (1. - smoothstep(w * .7, w * 1.6, abs(fract(lvl - .5) - .5))) * (1. - smoothstep(.12, .4, w)) * wild * smoothstep(2.6, 5., vTrail);
        totalEmissiveRadiance += mix(vec3(.02, .5, .62), vec3(.6, .06, .45), smoothstep(8., 38., vGround.y)) * iso * .55;
        float edge = 1. - smoothstep(.03, .08, abs(d - 2.52));
        totalEmissiveRadiance += vec3(2.2, .22, .8) * edge * wild;
        // Le bord des rues, là où elles traversent l'herbe
        totalEmissiveRadiance += vec3(.12, .3, .5) * (1. - smoothstep(.05, .05 + fwidth(vPaved) * 1.2, abs(vPaved - 4.32))) * smoothstep(.4, 1.6, vGround.y);
        // Hors de la map : les avenues de la ville, vues de loin
        float away = smoothstep(8.2, 8.9, vTrail) * (1. - smoothstep(.4, 1.6, vGround.y)) * step(-.3, vGround.y);
        vec2 av = abs(fract(vGround.xz / vec2(46., 58.)) - .5), aw = fwidth(vGround.xz) / vec2(46., 58.);
        vec2 lane = 1. - smoothstep(vec2(.012), vec2(.012) + aw * 1.5, abs(av - .47));
        totalEmissiveRadiance += (vec3(1., .35, .16) * lane.x + vec3(.12, .7, 1.) * lane.y) * away * .7;`)
    snowPaint(sh)
  }
  const group = new THREE.Group()
  for (const { idx, ball } of tiles) {
    const part = new THREE.BufferGeometry()
    for (const name of Object.keys(g.attributes)) part.setAttribute(name, g.attributes[name])
    part.setIndex(idx); part.boundingSphere = ball
    const m = new THREE.Mesh(part, ground)
    m.receiveShadow = true
    group.add(m)
  }
  group.add(...outskirts(ground))
  return { group, ground }
}

/** Bowl ou butte : une grille fine, plus claire vers le haut, et les murs extérieurs. */
function pushRound(s: Solid, pos: number[], col: number[]) {
  const nx = Math.round((s.x1 - s.x0) * 2), nz = Math.round((s.z1 - s.z0) * 2)
  const low = new THREE.Color(s.color).multiplyScalar(0.45), high = new THREE.Color(s.color), wall = high.clone().multiplyScalar(0.7), c = new THREE.Color()
  const at = (i: number, j: number) => { const x = s.x0 + ((s.x1 - s.x0) * i) / nx, z = s.z0 + ((s.z1 - s.z0) * j) / nz; return [x, solidHeight(s, x, z), z] }
  const push = (v: number[], k: THREE.Color) => { pos.push(...v); col.push(k.r, k.g, k.b) }
  for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    const q = [at(i, j), at(i, j + 1), at(i + 1, j + 1), at(i + 1, j)]
    if (q.every((v) => v[1] < s.base + 0.015)) continue // le fond, c'est le sol peint
    for (const k of [0, 1, 2, 0, 2, 3]) push(q[k], c.copy(low).lerp(high, (q[k][1] - s.base) / (s.top - s.base)))
  }
  const side = (a: number[], b: number[]) => { if (a[1] > s.base + 0.01 || b[1] > s.base + 0.01) for (const v of [a, [a[0], s.base, a[2]], [b[0], s.base, b[2]], a, [b[0], s.base, b[2]], b]) push(v, wall) }
  for (let i = 0; i < nx; i++) { side(at(i + 1, 0), at(i, 0)); side(at(i, nz), at(i + 1, nz)) }
  for (let j = 0; j < nz; j++) { side(at(0, j), at(0, j + 1)); side(at(nx, j + 1), at(nx, j)) }
}

/** Construit le volume d'un module en extrudant son profil. */
function pushSolid(s: Solid, pos: number[], col: number[]) {
  if (isRound(s)) return pushRound(s, pos, col)
  const pts = profilePoints(s)
  const alongX = s.dir.endsWith('x'), flip = s.dir[0] === '-'
  const at = (t: number, y: number, side: 0 | 1): [number, number, number] => {
    const k = flip ? 1 - t : t
    return alongX ? [s.x0 + (s.x1 - s.x0) * k, y, side ? s.z1 : s.z0] : [side ? s.x1 : s.x0, y, s.z0 + (s.z1 - s.z0) * k]
  }
  const low = (y: number) => (s.thick ? y - s.thick : s.base)
  const top = new THREE.Color(s.color), wall = top.clone().multiplyScalar(0.7), tread = top.clone().multiplyScalar(0.62)
  const quad = (a: number[], b: number[], c: number[], d: number[], color: THREE.Color) => {
    for (const v of [a, b, c, a, c, d]) { pos.push(...v); col.push(color.r, color.g, color.b) }
  }
  // Les marches alternent deux teintes pour rester lisibles de haut.
  for (let i = 0; i < pts.length - 1; i++) {
    const [t0, y0] = pts[i], [t1, y1] = pts[i + 1]
    quad(at(t0, y0, 0), at(t0, y0, 1), at(t1, y1, 1), at(t1, y1, 0), t0 === t1 ? wall : s.kind === 'stairs' && i % 4 === 0 ? tread : top)
    if (t0 !== t1) for (const side of [0, 1] as const) quad(at(t0, low(y0), side), at(t1, low(y1), side), at(t1, y1, side), at(t0, y0, side), wall)
    if (s.thick && t0 !== t1) quad(at(t0, low(y0), 0), at(t0, low(y0), 1), at(t1, low(y1), 1), at(t1, low(y1), 0), wall)
  }
  for (const [t, y] of [pts[0], pts[pts.length - 1]]) {
    if (y > low(y) + 0.001) quad(at(t, low(y), 0), at(t, low(y), 1), at(t, y, 1), at(t, y, 0), wall)
  }
}

function solidsMesh() {
  const pos: number[] = [], col: number[] = []
  for (const s of solids) if (!s.hidden) pushSolid(s, pos, col)
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3))
  // Joints de dalles : UV en coordonnées monde.
  const uv: number[] = []
  for (let i = 0; i < pos.length; i += 3) uv.push(pos[i] / 4, pos[i + 2] / 4)
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.computeVertexNormals()
  const slab = canvasTexture(256, 256, (c) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, 256, 256)
    const r = seeded(11)
    for (let i = 0; i < 1400; i++) { c.fillStyle = `rgba(0,0,20,${r() * 0.07})`; c.fillRect(r() * 256, r() * 256, 2 + r() * 3, 2 + r() * 3) }
    c.strokeStyle = 'rgba(0,0,20,.5)'; c.lineWidth = 3; c.strokeRect(0, 0, 256, 256)
  })
  slab.wrapS = slab.wrapT = THREE.RepeatWrapping
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, map: slab, roughness: 0.75, side: THREE.DoubleSide }))
  m.castShadow = m.receiveShadow = true
  return m
}

function buildingMeshes() {
  const group = new THREE.Group()
  const windows = canvasTexture(512, 512, (c) => {
    c.fillStyle = '#fff'; c.fillRect(0, 0, 512, 512)
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      c.fillStyle = '#9a9cb8'; c.fillRect(x * 64 + 13, y * 64 + 9, 38, 48)
      c.fillStyle = '#1a2036'; c.fillRect(x * 64 + 17, y * 64 + 13, 30, 38)
      c.fillStyle = 'rgba(160,200,255,.2)'; c.fillRect(x * 64 + 31, y * 64 + 13, 2, 38)
    }
  })
  windows.wrapS = windows.wrapT = THREE.RepeatWrapping
  const lights = canvasTexture(512, 512, (c) => {
    c.fillStyle = '#000'; c.fillRect(0, 0, 512, 512)
    const r = seeded(6), tones = ['#ffb35c', '#ffb35c', '#19e0ff', '#ff2e74', '#b58cff']
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      if (r() > 0.46) continue
      c.globalAlpha = 0.45 + r() * 0.55
      c.fillStyle = tones[Math.floor(r() * tones.length)]; c.fillRect(x * 64 + 17, y * 64 + 13, 30, 38)
      c.globalAlpha = 1; c.fillStyle = '#000'
      if (r() < 0.5) c.fillRect(x * 64 + 17, y * 64 + 13, 30, 6 + r() * 20)
      c.fillRect(x * 64 + 31, y * 64 + 13, 2, 38)
    }
  })
  lights.wrapS = lights.wrapT = THREE.RepeatWrapping
  const lambert = (color: number) => new THREE.MeshStandardMaterial({ color, roughness: 0.9 })
  const roof = lambert(0x262b45), deck = [lambert(0x2b3152), lambert(0x33284e), lambert(0x203a50)]
  const unit = lambert(0x59628c), fan = lambert(0x141828), tank = lambert(0x5a2850)
  const block = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    b.position.set(x, y, z); b.castShadow = b.receiveShadow = true
    group.add(b)
  }
  const rnd = seeded(17)
  let index = 0

  /** Toits habillés : c'est ce qu'on voit le plus avec la caméra haute. */
  const roofDetails = (b: Building, w: number, d: number) => {
    const y = b.y + b.h + 0.35, cx = (b.x0 + b.x1) / 2, cz = (b.z0 + b.z1) / 2
    block(w - 0.7, 0.04, d - 0.7, cx, y, cz, deck[index++ % deck.length])
    block(2.4, 2.2, 2.8, cx - w * 0.22, y + 1.1, cz - d * 0.25, unit)
    for (let i = 0; i < 3; i++) {
      const x = cx + w * 0.22, z = cz + (i - 1) * 2.3 + rnd()
      block(1.4, 0.9, 1.4, x, y + 0.45, z, unit)
      block(1, 0.06, 1, x, y + 0.92, z, fan)
    }
    if (index % 2) {
      const t = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2, 14), tank)
      const hat = new THREE.Mesh(new THREE.ConeGeometry(1.35, 0.8, 14), fan)
      t.position.set(cx - w * 0.2, y + 1.9, cz + d * 0.25); hat.position.copy(t.position).setY(y + 3.3)
      t.castShadow = hat.castShadow = true
      group.add(t, hat)
      for (const [i, j] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) block(0.12, 1, 0.12, t.position.x + i * 0.75, y + 0.5, t.position.z + j * 0.75, fan)
    }
  }

  const awnings = [NEON.pink, NEON.cyan, NEON.violet].map((c) => {
    const t = canvasTexture(256, 32, (g) => {
      g.fillStyle = '#10142a'; g.fillRect(0, 0, 256, 32)
      g.fillStyle = '#' + new THREE.Color(c).getHexString()
      for (let i = 0; i < 8; i++) g.fillRect(i * 32, 0, 16, 32)
    })
    return new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.9, roughness: 0.6, side: THREE.DoubleSide })
  })
  const shop = [0x7a1f5c, 0x0f5f7a, 0x7a3d12].map((c) => new THREE.MeshStandardMaterial({ color: 0x10142a, emissive: c, emissiveIntensity: 0.9, roughness: 0.15 }))
  /** Vitrine et store rayé au pied des façades, côté rue. */
  const shopFront = (b: Building, w: number, d: number) => {
    const cz = (b.z0 + b.z1) / 2
    // En pente, une boutique tous les quatre mètres, chacune à la hauteur du trottoir
    const rise = b.rise ?? 0, n = Math.abs(rise) > 0.3 ? Math.round(w / 4.2) : 1, base = b.y + Math.max(0, -rise)
    for (const s of b.front ? [-1] : [-1, 1]) for (let i = 0; i < n; i++) {
      const x = b.x0 + (w * (i + 0.5)) / n, y = base + (rise * (i + (rise > 0 ? 1 : 0))) / n, wide = (w - (n > 1 ? 0.4 : 0)) / n
      block(wide - (n > 1 ? 0.3 : 1), 2.5, 0.08, x, y + 1.25, cz + s * (d / 2 + 0.03), shop[index % 3])
      const a = new THREE.Mesh(new THREE.PlaneGeometry(wide - (n > 1 ? 0 : 0.6), 1.7), awnings[index % 3])
      a.position.set(x, y + 2.75, cz + s * (d / 2 + 0.7))
      a.rotation.set(-s * 1.05, s < 0 ? Math.PI : 0, 0, 'YXZ')
      if (s < 0) a.rotation.x = -1.05
      a.castShadow = true
      group.add(a)
    }
    if (b.west) {
      block(0.08, 2.5, d - 1, b.x0 - 0.03, b.y + 1.25, cz, shop[index % 3])
      const a = new THREE.Mesh(new THREE.PlaneGeometry(d - 0.6, 1.7), awnings[index % 3])
      a.position.set(b.x0 - 0.7, b.y + 2.75, cz); a.rotation.set(-1.05, -Math.PI / 2, 0, 'YXZ'); a.castShadow = true
      group.add(a)
    }
  }
  const walls = new Map<number, THREE.Material>()
  const one = (b: Building) => {
    const w = b.x1 - b.x0, d = b.z1 - b.z0
    const g = new THREE.BoxGeometry(w, b.h, d)
    const uv = g.attributes.uv as THREE.BufferAttribute
    for (let i = 0; i < 24; i++) {
      const width = i < 8 ? d : w
      uv.setXY(i, uv.getX(i) * Math.round(width / 3) / 8, uv.getY(i) * Math.round(b.h / 3.2) / 8 + index * 0.25)
    }
    const wall = walls.get(b.color) ?? new THREE.MeshStandardMaterial({ color: b.color, map: windows, emissive: 0xffffff, emissiveMap: lights, emissiveIntensity: 1.1, roughness: 0.55 })
    walls.set(b.color, wall)
    const m = new THREE.Mesh(g, [wall, wall, roof, roof, wall, wall])
    m.position.set((b.x0 + b.x1) / 2, b.y + b.h / 2, (b.z0 + b.z1) / 2)
    m.castShadow = m.receiveShadow = true
    group.add(m)
    const parapet = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, b.bare ? 0.22 : 0.5, d + 0.4), roof)
    parapet.position.set(m.position.x, b.y + b.h + (b.bare ? -0.1 : 0.1), m.position.z)
    group.add(parapet)
    if (!b.bare) roofDetails(b, w, d)
    if ((b.y < 1 || b.rise !== undefined) && !b.plain) shopFront(b, w, d)
  }
  buildings.forEach(one)
  return mergeStatic(group)
}

function props() {
  const group = new THREE.Group()
  const mat = (color: number, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...extra })
  const instanced = (g: THREE.BufferGeometry, m: THREE.Material, list: typeof posts, y: number, tint?: THREE.Color[]) => {
    const mesh = new THREE.InstancedMesh(g, m, list.length)
    const o = new THREE.Object3D(), rnd = seeded(21)
    list.forEach((p, i) => {
      o.position.set(p.x, p.y + y * p.scale, p.z)
      o.rotation.y = rnd() * 6; o.scale.setScalar(p.scale); o.updateMatrix()
      mesh.setMatrixAt(i, o.matrix)
      if (tint) mesh.setColorAt(i, tint[Math.floor(rnd() * tint.length)])
    })
    mesh.castShadow = true
    mesh.computeBoundingSphere()
    group.add(mesh)
  }
  const trees = posts.filter((p) => p.kind === 'tree'), lamps = posts.filter((p) => p.kind === 'lamp')
  const greens = [0x0f7f86, 0x1a5f9a, 0x8a2a86, 0x5a35a8].map((c) => new THREE.Color(c))
  instanced(new THREE.CylinderGeometry(0.15, 0.26, 2.6, 6), mat(0x1c1a30), trees, 1.2)
  // Vu de haut, un arbre peut passer entre la caméra et le vélo : il se dissout en trame quand il est trop près.
  const leaves = mat(0xffffff, { emissive: 0x1b2450, emissiveIntensity: 0.55 })
  leaves.onBeforeCompile = (sh) => {
    sh.fragmentShader = sh.fragmentShader.replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
      float near = smoothstep(5.5, 10., length(vViewPosition));
      if (fract(52.9829189 * fract(dot(floor(gl_FragCoord.xy), vec2(.06711056, .00583715)))) > near) discard;`)
  }
  instanced(new THREE.IcosahedronGeometry(1.7, 1).scale(1, 1.25, 1), leaves, trees, 3.9, greens)

  const pole = new THREE.CylinderGeometry(0.07, 0.1, 5, 8)
  instanced(pole, mat(0x1a1f33), lamps, 2.5)
  instanced(new THREE.BoxGeometry(0.16, 1.3, 0.16), new THREE.MeshBasicMaterial(), lamps, 5, [glow(NEON.cyan, 2.4), glow(NEON.pink, 2.8)])

  // Fanions le long de la piste, alternés à gauche et à droite
  const stick = new THREE.CylinderGeometry(0.035, 0.035, 1.5, 6), cloth = new THREE.PlaneGeometry(0.62, 0.4).translate(0.31, 0, 0)
  const white = mat(0x2a3050), flags = [NEON.cyan, NEON.acid].map((c) => new THREE.MeshBasicMaterial({ color: glow(c, 1.6), side: THREE.DoubleSide }))
  let next = 8, n = 0
  for (let i = 1; i < trail.length - 1; i++) {
    const p = trail[i]
    if (p.s < next || p.z > -63) continue
    next = p.s + 11
    const a = Math.atan2(trail[i + 1].x - trail[i - 1].x, trail[i + 1].z - trail[i - 1].z), side = n++ % 2 ? 1 : -1
    const x = p.x + Math.cos(a) * 3.5 * side, z = p.z - Math.sin(a) * 3.5 * side, y = terrainHeight(x, z)
    const s = new THREE.Mesh(stick, white), f = new THREE.Mesh(cloth, flags[n % 2])
    s.position.set(x, y + 0.75, z); f.position.set(x, y + 1.28, z); f.rotation.y = a + 0.6
    s.castShadow = f.castShadow = true
    group.add(s, f)
  }

  // Touffes et cailloux décoratifs : trop petits pour gêner, ils donnent l'échelle et la vitesse
  const rnd = seeded(33), tufts: typeof posts = [], rocks: typeof posts = []
  for (let tries = 0; tufts.length < 1500 && tries < 20000; tries++) {
    const x = -112 + rnd() * 500, z = -185 + rnd() * 450
    if (z > -63 ? z < -40 || terrainHeight(x, z) < 1.2 || circuitDist(x, z) < 11 : Math.abs(x) > 112 || trailAt(x, z).dist < 3.8) continue
    if (streetEdge(x, z) < 1 || (z > -63 && paved(x, z) > -0.6) || BORES.some((b) => x > b.x0 - 2 && x < b.x1 + 2 && z > b.from && z < b.to)) continue
    if (z > 0 && x > RUN.x0 - 1.5 && x < RUN.x1 + 1.5) continue // la réception de la méga rampe reste propre
    const p = { x, z, y: terrainHeight(x, z), r: 0, kind: 'tree' as const, scale: 0.6 + rnd() }
    if (z < SNOW.line) p.scale = 0 // la neige recouvre tout
    ;(tufts.length % 6 ? tufts : rnd() < 0.5 ? rocks : tufts).push(p)
    if (rocks.length > 150) break
  }
  instanced(new THREE.ConeGeometry(0.24, 0.42, 5), mat(0xffffff), tufts, 0.16, [0x12707c, 0x6a2f8a, 0x1f4f8a].map((c) => new THREE.Color(c)))
  instanced(new THREE.DodecahedronGeometry(0.32).scale(1.2, 0.7, 1), mat(0x3b4268), rocks, 0.08)

  const soil = mat(0x15172a)
  for (const [x, z] of planters) {
    const m = new THREE.Mesh(new THREE.BoxGeometry(3.8, 0.04, 1.6), soil)
    m.position.set(x, 6.61, z); m.receiveShadow = true
    group.add(m)
  }

  const glass = mat(0x0a0e1c, { roughness: 0.08 }), tyre = mat(0x1a1b1e)
  for (const c of cars) {
    const g = new THREE.Group()
    const box = (w: number, h: number, d: number, y: number, z: number, m: THREE.Material) => {
      const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
      b.position.set(0, y, z); b.castShadow = true; g.add(b)
    }
    const paint = mat(c.color, { roughness: 0.18, metalness: 0.5 })
    box(1.75, 0.5, 4, 0.55, 0, paint); box(1.55, 0.42, 2.1, 1, -0.15, glass); box(1.5, 0.06, 1.9, 1.23, -0.15, paint)
    for (const x of [-0.8, 0.8]) for (const z of [-1.25, 1.25]) {
      const w = new THREE.Mesh(new THREE.CylinderGeometry(0.33, 0.33, 0.24, 14).rotateZ(Math.PI / 2), tyre)
      w.position.set(x, 0.33, z); g.add(w)
    }
    g.position.set(c.x, 0, c.z)
    if (c.alongX) g.rotation.y = Math.PI / 2
    group.add(g)
  }
  return mergeStatic(group)
}

function decals() {
  const group = new THREE.Group()
  const flats = new Map<number, THREE.Material>()
  const flat = (x0: number, x1: number, z0: number, z1: number, color: number, y: number) => {
    if (!flats.has(color)) flats.set(color, new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: 0.7, roughness: 0.6 }))
    const m = new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2), flats.get(color)!)
    m.position.set((x0 + x1) / 2, y, (z0 + z1) / 2)
    m.receiveShadow = true
    group.add(m)
  }
  const CREAM = '#d8f7ff', CORAL = '#ff2e74', TEAL = '#19a9d6', YELLOW = '#f4e52e'

  /** Peinture au sol, dessinée directement en mètres (x, z). */
  const paint = (x0: number, x1: number, z0: number, z1: number, y: number, width: number, draw: (c: CanvasRenderingContext2D) => void, at = { x: 0, z: 0 }) => {
    const k = width / (x1 - x0)
    const t = canvasTexture(width, Math.round((z1 - z0) * k), (c) => { c.scale(k, k); c.translate(-x0, -z0); draw(c) })
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ map: t, color: 0x8a8fa8, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 0.28, transparent: true, roughness: 0.85, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    )
    m.position.set((x0 + x1) / 2 + at.x, y, (z0 + z1) / 2 + at.z)
    m.receiveShadow = true
    group.add(m)
  }
  const disc = (c: CanvasRenderingContext2D, x: number, z: number, r: number, color: string) => {
    c.fillStyle = color; c.beginPath(); c.arc(x, z, r, 0, 7); c.fill()
  }
  const ring = (c: CanvasRenderingContext2D, x: number, z: number, r: number, w: number, color: string) => {
    c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.arc(x, z, r, 0, 7); c.stroke()
  }
  /** Chevrons au sol : ils montrent les lignes d'élan vers les sauts. */
  const chevron = (c: CanvasRenderingContext2D, x: number, z: number, dx: number, dz: number, color: string) => {
    c.strokeStyle = color; c.lineWidth = 0.55; c.lineJoin = 'miter'
    c.beginPath()
    c.moveTo(x - dx * 1.1 - dz * 1.5, z - dz * 1.1 + dx * 1.5)
    c.lineTo(x, z)
    c.lineTo(x - dx * 1.1 + dz * 1.5, z - dz * 1.1 - dx * 1.5)
    c.stroke()
  }

  // Skatepark : grande fresque
  paint(-90, -6, 28, 86, 0.015, 2048, (c) => {
    c.fillStyle = '#171b30'; c.fillRect(-90, 28, 84, 58)
    // Une piste ovale relie les deux bowls, avec le sens de la marche
    c.lineCap = 'round'; c.lineJoin = 'round'
    const oval = (w: number, color: string) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.roundRect(-81, 40.5, 64, 21, 9); c.stroke() }
    c.fillStyle = '#4a2a86'; c.beginPath(); c.moveTo(-6, 86); c.lineTo(-44, 86); c.lineTo(-6, 62); c.fill()
    c.fillStyle = '#0d4f6b'; c.beginPath(); c.moveTo(-90, 86); c.lineTo(-90, 72); c.lineTo(-58, 86); c.fill()
    oval(7, '#0d4f6b'); oval(4.6, '#171b30'); oval(2.6, '#7a1a4c')
    disc(c, VOLCANO.x, VOLCANO.z, 9, '#4a2a86')
    ring(c, -22, 46, 4.4, 1.1, '#0d4f6b'); ring(c, -22, 46, 2.2, 1.1, '#4a2a86')
    for (let z = 30; z <= 35; z += 2.4) chevron(c, -50.2, z, 0, 1, CREAM)
    for (let x = -38; x <= -32; x += 2.6) chevron(c, x, 40.5, -1, 0, CREAM)
  })

  // Le port : une pieuvre géante peinte sur le quai, couloirs et zones hachurées
  paint(-92, 92, 188, 261, 0.02, 4096, (c) => {
    c.lineCap = 'round'
    const ox = -2, oz = 226
    for (let pass = 0; pass < 2; pass++) for (let i = 0; i < 8; i++) {
      const a = (i / 8) * Math.PI * 2 + 0.3, reach = 30 + (i % 3) * 9, ex = Math.cos(a) * reach * 1.9, ez = Math.sin(a) * reach * 0.72
      c.strokeStyle = pass ? (i % 2 ? '#7a1a4c' : '#4a2a86') : '#0a0d1c'
      let px = ox, pz = oz
      for (let k = 1; k <= 40; k++) {
        const u = k / 40, w = Math.sin(u * 5 + i * 1.7) * 7 * u, x = ox + ex * u - Math.sin(a) * w, z = oz + ez * u + Math.cos(a) * w
        c.lineWidth = (7 * (1 - u) + 1.2) + (pass ? 0 : 1.1); c.beginPath(); c.moveTo(px, pz); c.lineTo(x, z); c.stroke(); px = x; pz = z
        if (pass && k % 4 === 0) disc(c, x, z, 1.5 * (1 - u) + 0.35, i % 2 ? CORAL : TEAL)
      }
    }
    disc(c, ox, oz, 11.6, '#0a0d1c'); disc(c, ox, oz, 11, '#5a1a6c')
    for (const s of [-1, 1]) { disc(c, ox + s * 4.4, oz - 2, 2.9, CREAM); disc(c, ox + s * 4.4, oz - 1.4, 1.5, '#0a0d1c') }
    // Zones hachurées devant les tremplins
    c.save(); c.beginPath(); c.rect(63, 189, 16, 3.5); c.rect(63, 234, 16, 5); c.rect(-90, 200, 2, 17); c.clip()
    c.strokeStyle = YELLOW; c.lineWidth = 0.8; for (let x = -110; x < 100; x += 2.4) { c.beginPath(); c.moveTo(x, 262); c.lineTo(x + 74, 188); c.stroke() }
    c.restore()
    for (const z of [217, 219.4, 221.8]) chevron(c, -71, z - 18, 1, 0, CREAM)
  }, DOCKS)
  // La route des docks, bien fléchée : l'avenue depuis la grand-rue, puis l'esplanade jusqu'à l'entrée
  const TOUR: [number, number, number, number][] = [[92, 107, 14, 96], [107, 166, 187, 235]]
  for (const [x0, x1, z0, z1] of TOUR) paint(x0, x1, z0, z1, 0.02, 1024, (c) => {
    if (z0 < 100) {
      for (const [a, col] of [[94.4, TEAL], [103.6, TEAL]] as [number, string][]) { c.fillStyle = col; c.fillRect(a - 0.12, 32, 0.24, 64) }
      for (let z = 36; z < 94; z += 7) chevron(c, 99, z, 0, 1, TEAL)
      for (const z of [44, 72]) { disc(c, 99, z, 2.6, '#0a0d1c'); drawIcon(c, 'fish', 99, z, 1.9, TEAL) }
      return
    }
    c.strokeStyle = TEAL; c.lineWidth = 0.24; c.strokeRect(110, 189, 44, 44)
    disc(c, 126, 218, 9, TEAL); disc(c, 126, 218, 8.4, '#12162a'); drawIcon(c, 'fish', 126, 218, 5.6, TEAL)
    for (let x = 136; x < 164; x += 6) chevron(c, x, 199.5, 1, 0, TEAL)
  })

  // Place haute : rosace au départ, puis ligne d'élan du gap
  paint(-9.2, 9.2, -45.2, -26.8, 6.015, 1536, (c) => {
    disc(c, 0, -36, 9, '#19a9d6'); disc(c, 0, -36, 8.2, '#12162a')
    // Cible façon interface : arcs brisés et graduations.
    const arc = (r: number, w: number, color: string, from: number, to: number) => { c.strokeStyle = color; c.lineWidth = w; c.beginPath(); c.arc(0, -36, r, from, to); c.stroke() }
    for (let i = 0; i < 3; i++) { const a = (i * Math.PI * 2) / 3; arc(6.7, 0.7, CORAL, a, a + 1.5); arc(5.2, 0.22, TEAL, a + 0.7, a + 2.4); arc(3.9, 0.5, YELLOW, a + 1.2, a + 1.75) }
    for (let i = 0; i < 72; i++) { const a = (i / 72) * Math.PI * 2; arc(7.7, i % 6 ? 0.25 : 0.6, i % 6 ? TEAL : CREAM, a, a + 0.02) }
    disc(c, 0, -36, 2.3, '#12162a'); ring(c, 0, -36, 1.4, 0.4, CREAM)
  })
  paint(27, 33, -57, -25, 6.015, 384, (c) => {
    for (let z = -54; z <= -27; z += 3) chevron(c, 30, z, 0, 1, z > -36 ? CORAL : YELLOW)
  })

  // Rues : trottoirs peints, passages piétons, places de parking
  for (let x = -88; x < 92; x += 6) flat(x, x + 3, 23.9, 24.1, 0x5f8fb0, 0.03)
  for (let z = 32; z < 90; z += 6) flat(48.9, 49.1, z, z + 3, 0x5f8fb0, 0.03)
  for (let i = 0; i < 7; i++) {
    flat(-4 + i * 1.4, -3.3 + i * 1.4, 19, 27, 0x5f8fb0, 0.03)
    flat(44.6 + i * 1.4, 45.3 + i * 1.4, 28.4, 31.4, 0x5f8fb0, 0.03)
  }
  // Les rues du casino et de la colline : posés sur la pente
  {
    const mark = flats.get(0x5f8fb0)!, lay = (x: number, z: number, yaw: number, w: number, d: number) => {
      const h = (k: number) => terrainHeight(x + Math.sin(yaw) * k * d * 0.5, z + Math.cos(yaw) * k * d * 0.5), m = new THREE.Mesh(new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2), mark)
      m.position.set(x, (h(1) + h(-1)) / 2 + 0.035, z); m.rotation.set(-Math.atan((h(1) - h(-1)) / d), yaw, 0, 'YXZ'); m.receiveShadow = true
      group.add(m)
    }
    for (const p of DASHES) lay(p.x, p.z, p.yaw, 0.2, 3)
    // Un passage piéton est plat : là où la rue se tord pour rejoindre la piste, le sol en couperait les bandes, on n'en peint pas
    const level = (p: (typeof ZEBRAS)[number]) => {
      const at = (a: number, b: number) => terrainHeight(p.x + Math.cos(p.yaw) * a + Math.sin(p.yaw) * b, p.z - Math.sin(p.yaw) * a + Math.cos(p.yaw) * b)
      for (let a = 0.35 - p.half; a < p.half; a += 0.7) for (const b of [-0.65, 0, 0.65]) for (const e of [-0.35, 0, 0.35]) if (at(a + e, b) > lerp(at(a, -1.3), at(a, 1.3), (b + 1.3) / 2.6) + 0.03) return false
      return true
    }
    for (const p of ZEBRAS) if (level(p)) for (let k = 0.7 - p.half; k < p.half - 0.3; k += 1.4) lay(p.x + Math.cos(p.yaw) * k, p.z - Math.sin(p.yaw) * k, p.yaw, 0.7, 2.6)
  }
  for (let x = 14.5; x <= 42; x += 5.4) flat(x, x + 0.15, 29.4, 32, 0x5f8fb0, 0.03)
  for (let x = 58; x <= 86; x += 5.4) flat(x, x + 0.15, 29.4, 32, 0x5f8fb0, 0.03)
  // Liseré au bord de la place : on voit où le sol s'arrête
  for (const [x0, x1] of [[-92, -60], [-48, -8.4], [8.4, 27], [33, 44.5], [50.5, 59], [64, 92]]) flat(x0, x1, -20.45, -20.02, 0xf4e52e, 6.02)
  // Le front de port et le bord des quais
  for (let x = -40; x < 90; x += 6) flat(x, x + 3, 197.4, 197.6, 0x5f8fb0, 0.03)
  const { front, gate, docks } = SHORE
  for (const [x0, x1, z] of [[-88, -52.8, front], [-35.2, gate.x, front], [gate.x, 137.2, gate.z], [156.8, docks.x, gate.z], [docks.x, docks.x + 58, docks.z], [docks.x + 142, docks.x + 184, docks.z]]) flat(x0, x1, z - 0.8, z - 0.3, 0xf4e52e, 0.03)
  for (const [x, z0, z1] of [[gate.x, front, gate.z], [docks.x, gate.z, docks.z]]) flat(x + 0.3, x + 0.8, z0, z1, 0xf4e52e, 0.03)
  flat(22.1, 37.9, 5.55, 5.98, 0xf4e52e, 5.02)

  // Barre métallique en haut de chaque courbe
  const steel = new THREE.MeshBasicMaterial({ color: glow(NEON.acid, 2) })
  for (const s of solids) {
    if (s.kind !== 'kick') continue
    const alongX = s.dir.endsWith('x'), plus = s.dir[0] === '+'
    const len = alongX ? s.z1 - s.z0 : s.x1 - s.x0
    const bar = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, len, 8), steel)
    if (alongX) { bar.rotation.x = Math.PI / 2; bar.position.set(plus ? s.x1 : s.x0, s.top, (s.z0 + s.z1) / 2) }
    else { bar.rotation.z = Math.PI / 2; bar.position.set((s.x0 + s.x1) / 2, s.top, plus ? s.z1 : s.z0) }
    bar.castShadow = true
    group.add(bar)
  }

  // Pochoirs néon sur le mur de soutènement
  const tag = (icons: [Icon, string][], x: number, w: number) => {
    const n = icons.length, W = 256 * n
    const t = canvasTexture(W, 256, (c) => icons.forEach(([name, color], i) => drawIcon(c, name, 128 + i * 256, 128, 92, color, 0.17)))
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, w / n), new THREE.MeshStandardMaterial({ map: t, emissive: 0xffffff, emissiveMap: t, emissiveIntensity: 1.3, transparent: true, roughness: 0.9 }))
    m.position.set(x, 3, -19.96)
    group.add(m)
  }
  tag([['bolt', CORAL], ['bike', CREAM], ['bolt', CORAL]], -30, 12)
  tag([['up', YELLOW], ['up', YELLOW]], 15, 8)
  group.add(fakeTunnel())
  return mergeStatic(group)
}

/** Ciel de nuit : pollution lumineuse à l'horizon, nuages éclairés par la ville, lune. */
function backdrop() {
  return new THREE.Mesh(
    new THREE.SphereGeometry(900, 32, 16),
    new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { haze: { value: new THREE.Color(HAZE) }, moon: { value: SUN.clone().normalize() } },
      vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
      fragmentShader: `varying vec3 d; uniform vec3 haze, moon;
        void main(){ vec3 n = normalize(d);
          vec3 c = mix(haze, vec3(.006, .008, .03), smoothstep(-.02, .5, n.y));
          c += vec3(.5, .07, .22) * exp(-abs(n.y) * 9.) * (.45 + .3 * sin(atan(n.z, n.x) * 2. + 1.));
          vec2 q = n.xz / (n.y + .25) * 2.2;
          float cloud = sin(q.x * 1.7 + sin(q.y * 2.1) * 1.4) * sin(q.y * 1.3 + sin(q.x * 1.9) * 1.6) * .5 + .5;
          c += vec3(.11, .04, .16) * smoothstep(.45, 1., cloud) * smoothstep(0., .25, n.y);
          float s = max(dot(n, moon), 0.);
          c += vec3(.35, .5, .9) * pow(s, 60.) * .3 + vec3(.9, 1., 1.2) * smoothstep(.9975, .998, s);
          gl_FragColor = vec4(c, 1.);
          #include <colorspace_fragment>
        }`,
    }),
  )
}

const SUN = new THREE.Vector3(-70, 62, 55)

export function buildScene(renderer: THREE.WebGLRenderer) {
  const scene = new THREE.Scene()
  scene.environment = neonEnvironment(renderer)
  scene.environmentIntensity = 0.42
  scene.fog = new THREE.Fog(HAZE, 70, 400)
  const land = terrainMesh()
  scene.add(land.group, solidsMesh(), buildingMeshes(), props(), decals(), backdrop())
  const eggs = easterEggs()
  const crazy = crazyStuff()
  const city = neonCity()
  const works = infra()
  const big = giants((who) => onRoar(who))
  let onRoar: (who: 'worm' | 'ape' | 'kaiju') => void = () => {}
  const games = park()
  scene.add(games.group)
  let onGame: (what: 'dunk' | 'apple') => void = () => {}
  const stack = stackProps()
  scene.add(stack.group)
  const holos = holograms(), screens = projectScreens()
  scene.add(screens.group)
  scene.add(holos.group)
  let onBlast: (x: number, z: number) => void = () => {}
  const port = harbor(() => onRoar('kaiju'), (x, z) => onBlast(x, z))
  scene.add(port.group, eggs.group, crazy.group, city.group, works.group, big.group)
  scene.add(new THREE.HemisphereLight(0x7f92ff, 0x6a2a8a, 1.05))

  const sun = new THREE.DirectionalLight(0xa9c4ff, 1.25)
  sun.castShadow = true
  sun.shadow.mapSize.set(2048, 2048)
  const cam = sun.shadow.camera
  cam.left = cam.bottom = -48; cam.right = cam.top = 48; cam.near = 1; cam.far = 260
  sun.shadow.bias = -0.0004
  sun.shadow.normalBias = 0.05
  scene.add(sun, sun.target)

  return {
    scene,
    /** La matière du sol, reprise par l'île. */
    ground: land.ground,
    setRoar(f: (who: 'worm' | 'ape' | 'kaiju') => void) { onRoar = f },
    setGame(f: (what: 'dunk' | 'apple') => void) { onGame = f },
    setBlast(f: (x: number, z: number) => void) { onBlast = f },
    tick(t: number, dt: number, bike: THREE.Vector3, eye: THREE.Vector3) {
      stack.tick(t, bike); eggs.tick(t); crazy.tick(t); works.tick(t); big.tick(t, dt, bike); port.tick(t, dt, bike); holos.tick(t); screens.tick(t); games.tick(t, dt, bike, onGame)
      // Il ne pleut pas sous un pont ni dans le tunnel ; au nord du sommet, il neige.
      city.tick(t, ceilingHeight(eye.x, eye.z, eye.y) === Infinity && eye.z > SNOW.line - 9 && !covered(eye))
    },
    /** L'ombre suit le vélo, calée sur une grille pour ne pas scintiller. */
    follow(p: THREE.Vector3) {
      sun.target.position.set(Math.round(p.x / 4) * 4, Math.round(p.y / 4) * 4, Math.round(p.z / 4) * 4)
      sun.position.copy(sun.target.position).add(SUN)
    },
  }
}
