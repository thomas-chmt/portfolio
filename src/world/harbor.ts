import * as THREE from 'three'
import { CRANES, crates, KAIJU, SHIP, WHEEL } from './layout'
import { damp, seeded, wrapAngle } from './math'
import { mergeStatic } from './merge'
import { glow, glowMat, HAZE, NEON, tubes, type Line, type P3 } from './neon'
import { PORT, reach, roadPoint } from './circuit-ground'
import { BAY, DOCKS, SHORE, SLIPS, WATER } from './plan'
import { canvasTexture } from './texture'
import { groundHeight as worldHeight } from './world'

/** Des conteneurs... Docker. Juste la baleine, au milieu, en peinture mate et passée : aucune lumière propre. */
function dockerPaint() {
  const W = 1024, H = 222
  const t = canvasTexture(W, H, (c) => {
    c.fillStyle = '#1d3f78'; c.fillRect(0, 0, W, H)
    c.fillStyle = 'rgba(0,5,30,.32)'; for (let x = 0; x < W; x += 26) c.fillRect(x, 0, 9, H)
    c.translate(W / 2 - 219, 0)
    c.fillStyle = '#8fa6c8'
    // Les caisses sur le dos : 1, 3 puis 4
    const s = 27, gap = 5, x0 = 112, y0 = 88
    for (const [row, cols] of [[0, [0, 1, 2, 3]], [1, [1, 2, 3]], [2, [3]]] as const) for (const i of cols) c.fillRect(x0 + i * (s + gap), y0 - row * (s + gap), s, s)
    // Le corps, la queue relevée à droite
    c.beginPath(); c.moveTo(78, 122); c.lineTo(272, 122)
    c.bezierCurveTo(290, 122, 300, 112, 298, 96); c.bezierCurveTo(296, 84, 300, 74, 308, 66)
    c.bezierCurveTo(320, 76, 324, 86, 323, 96); c.bezierCurveTo(336, 93, 350, 95, 360, 102)
    c.bezierCurveTo(352, 120, 336, 128, 314, 127); c.bezierCurveTo(290, 180, 240, 202, 178, 202)
    c.bezierCurveTo(112, 202, 76, 176, 78, 122); c.fill()
    c.fillStyle = '#1d3f78'; c.beginPath(); c.arc(142, 154, 7, 0, 7); c.fill()
  })
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 })
}

/** Même peinture passée pour les autres outils : un dessin dans un carré de -1 à 1, puis le nom. */
function toolPaint(name: string, back: string, ink: string, draw: (c: CanvasRenderingContext2D) => void) {
  const W = 1024, H = 222
  const t = canvasTexture(W, H, (c) => {
    c.fillStyle = back; c.fillRect(0, 0, W, H)
    c.fillStyle = 'rgba(0,5,30,.32)'; for (let x = 0; x < W; x += 26) c.fillRect(x, 0, 9, H)
    c.fillStyle = c.strokeStyle = ink
    c.save(); c.translate(210, H / 2); c.scale(88, 88); draw(c); c.restore()
    c.font = '700 176px "Chakra Petch", sans-serif'; c.textBaseline = 'middle'; c.fillText(name, 410, 108, 560)
  })
  return new THREE.MeshStandardMaterial({ map: t, roughness: 0.95 })
}
/** Kafka : des nœuds reliés. Spark : une étoile qui file. */
const kafkaPaint = () => toolPaint('kafka', '#2b2f3d', '#a9b0c4', (c) => {
  const nodes = [[-0.25, 0, 0.26], [-0.25, -0.72, 0.18], [-0.25, 0.72, 0.18], [0.45, -0.38, 0.18], [0.45, 0.38, 0.18]]
  c.lineWidth = 0.11
  for (const [x, y] of nodes.slice(1)) { c.beginPath(); c.moveTo(-0.25, 0); c.lineTo(x, y); c.stroke() }
  for (const [x, y, r] of nodes) { c.beginPath(); c.arc(x, y, r, 0, 7); c.fillStyle = '#2b2f3d'; c.fill(); c.stroke() }
  c.fillStyle = '#a9b0c4'
})
const sparkPaint = () => toolPaint('spark', '#7a3a17', '#e0b08c', (c) => {
  c.beginPath()
  for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2 - 1.35, r = i % 2 ? 0.34 : 0.92; c.lineTo(Math.cos(a) * r, Math.sin(a) * r) }
  c.closePath(); c.fill()
})

/** La mer : des reflets de néon étirés. L'écume éclaire le bord des quais. */
export function seaMaterial() {
  return new THREE.ShaderMaterial({
    uniforms: { t: { value: 0 }, haze: { value: new THREE.Color(HAZE) } },
    vertexShader: 'varying vec3 w; void main(){ w = (modelMatrix * vec4(position, 1.)).xyz; gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.); }',
    fragmentShader: `uniform float t; uniform vec3 haze; varying vec3 w;
      void main(){
        vec2 p = w.xz; float d = distance(w, cameraPosition), far = 1. - smoothstep(120., 420., d);
        float a = sin(p.y * .62 + sin(p.x * .13 + t * .4) * 2.2 + t * .9) * sin(p.x * .11 + sin(p.y * .19 - t * .3) * 1.7);
        float b = sin(p.y * 1.5 - t * 1.6 + sin(p.x * .4) * 1.4) * sin(p.x * .29 - t * .3);
        float crest = smoothstep(.3, .95, a) + smoothstep(.45, 1., b) * .6;
        float hue = sin(p.x * .045 + sin(p.y * .02) * 2.) * .5 + .5;
        vec3 neon = mix(vec3(.06, .75, .95), vec3(.95, .12, .5), smoothstep(.35, .65, hue));
        vec3 c = vec3(.008, .016, .05) + neon * (crest * .6 * far + .05);
        float quay = p.x > ${SHORE.docks.x.toFixed(1)} ? ${SHORE.docks.z.toFixed(1)} : p.x > ${SHORE.gate.x.toFixed(1)} ? ${SHORE.gate.z.toFixed(1)} : p.x > ${SHORE.from.toFixed(1)} ? ${SHORE.front.toFixed(1)} : -1e3;
        float shore = 1. - smoothstep(0., 1.4, p.y - quay - 1.4 - sin(p.x * .5 + t) * .3);
        c += vec3(.1, .8, 1.) * shore * .5;
        gl_FragColor = vec4(mix(c, haze, smoothstep(120., 760., d)), 1.);
        #include <colorspace_fragment>
      }`,
  })
}

/** L'altitude du sol, en coordonnées des docks. */
const groundHeight = (x: number, z: number, y: number) => worldHeight(x + DOCKS.x, z + DOCKS.z, y)

/** Les docks, dans leurs propres coordonnées (voir plan.ts) : la mer, les grues, la grande roue, l'habillage du cargo, et ce qui vit dans la baie. */
export function harbor(onRoar: () => void, onBlast: (x: number, z: number) => void) {
  const group = new THREE.Group(), fixed = new THREE.Group(), lines: Line[] = []
  const ticks: ((t: number, dt: number, bike: THREE.Vector3) => void)[] = []
  const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.7, flatShading: true, ...extra })
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = fixed) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o)
    return o
  }
  const box = (w: number, h: number, d: number, m: THREE.Material, x: number, y: number, z: number, p?: THREE.Object3D) => add(new THREE.BoxGeometry(w, h, d), m, x, y, z, p)
  const steel = std(0x232846), dark = std(0x141830)

  // --- La mer : des reflets étirés, calculés au pixel
  const sea = seaMaterial(), bay = new THREE.Group(); bay.position.set(-DOCKS.x, 0, -DOCKS.z); group.add(bay)
  {
    // Son contour : les quais, le bord de la piste, de la chicane à la Rascasse, et le pied des immeubles
    const { front, gate, docks } = SHORE, edge: [number, number][] = [[docks.x - 0.5, docks.z + 0.6], [docks.x - 0.5, gate.z + 0.6], [gate.x - 0.6, gate.z + 0.6], [gate.x - 0.6, front + 0.6]]
    for (let s = PORT[0]; s < PORT[1]; s += 3) { const p = roadPoint(s), d = reach(s, 1) - 0.8; edge.push([p.x + Math.cos(p.yaw) * d, p.z - Math.sin(p.yaw) * d]) }
    edge.push([BAY.west - 1, 440], [BAY.west - 1, BAY.south + 12], [BAY.bend + 3, BAY.south + 12], [BAY.bend + 3, BAY.docks + 12], [BAY.east + 8, BAY.docks + 12], [BAY.east + 8, docks.z + 0.6])
    const g = new THREE.ShapeGeometry(new THREE.Shape(edge.map(([x, z]) => new THREE.Vector2(x, -z)))).rotateX(-Math.PI / 2)
    const water = new THREE.Mesh(g, sea); water.position.y = WATER; bay.add(water)
  }
  ticks.push((t) => { sea.uniforms.t.value = t })
  // La limite de navigation : des bouées lumineuses au lieu d'un mur. Elles longent les immeubles du front de mer.
  {
    const spots: [number, number][] = []
    for (let x = BAY.west + 4; x < BAY.bend; x += 14) spots.push([x, BAY.south - 2])
    for (let x = BAY.bend + 4; x < BAY.east; x += 14) spots.push([x, BAY.docks - 2])
    for (let z = SHORE.docks.z + 6; z < BAY.docks - 4; z += 14) spots.push([BAY.east - 1.5, z])
    const N = spots.length, float = new THREE.InstancedMesh(new THREE.ConeGeometry(0.75, 2, 8).translate(0, 0.7, 0), std(0x9c2358), N), lamp = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 10, 8).translate(0, 1.95, 0), glowMat(0xffb03a, 3), N), o = new THREE.Object3D()
    float.frustumCulled = lamp.frustumCulled = false
    bay.add(float, lamp)
    ticks.push((t) => {
      for (let i = 0; i < N; i++) {
        o.position.set(spots[i][0], WATER + Math.sin(t * 1.3 + i * 1.7) * 0.18, spots[i][1]); o.rotation.set(Math.sin(t + i) * 0.12, 0, Math.cos(t * 0.9 + i * 2) * 0.12)
        o.updateMatrix(); float.setMatrixAt(i, o.matrix); lamp.setMatrixAt(i, o.matrix)
      }
      float.instanceMatrix.needsUpdate = lamp.instanceMatrix.needsUpdate = true
    })
  }

  const docker = dockerPaint()
  /** Habille les deux grandes faces d'un conteneur de 12 m centré en (x, y, z). */
  const brand = (x: number, y: number, z: number, parent: THREE.Object3D = fixed, paint = docker) => {
    for (const s of [-1, 1]) add(new THREE.PlaneGeometry(11.9, 2.5), paint, x, y, z + s * 1.312, parent).rotation.y = s < 0 ? Math.PI : 0
  }
  const tools = [null, docker, null, kafkaPaint(), null, docker, null, sparkPaint()]
  crates.filter((b) => b.x1 - b.x0 === 12 && b.z1 - b.z0 < 3).forEach((b, i) => {
    const paint = tools[i % 8]
    if (paint) brand((b.x0 + b.x1) / 2, (b.y0 + b.y1) / 2, (b.z0 + b.z1) / 2, fixed, paint)
  })

  // --- Conteneurs : tôle ondulée, portes au bout, un liseré par couleur
  {
    const paints = [[0xd23a68, NEON.pink], [0x1fa3c4, NEON.cyan], [0xd9891f, NEON.orange], [0x7446d6, NEON.violet], [0xc9bd2a, NEON.acid]]
    const tin = canvasTexture(256, 256, (c) => {
      const g = c.createLinearGradient(0, 0, 32, 0)
      g.addColorStop(0, '#fff'); g.addColorStop(0.4, '#e8e8f0'); g.addColorStop(0.55, '#6a6a80'); g.addColorStop(0.9, '#8c8ca0'); g.addColorStop(1, '#fff')
      for (let x = 0; x < 256; x += 32) { c.save(); c.translate(x, 0); c.fillStyle = g; c.fillRect(0, 0, 32, 256); c.restore() }
      c.fillStyle = '#4a4a60'; c.fillRect(0, 0, 256, 12); c.fillRect(0, 244, 256, 12)
      const rust = seeded(8); for (let i = 0; i < 60; i++) { c.fillStyle = `rgba(40,16,30,${0.1 + rust() * 0.25})`; c.fillRect(rust() * 256, rust() * 200, 2 + rust() * 5, 10 + rust() * 50) }
    })
    tin.wrapS = tin.wrapT = THREE.RepeatWrapping
    const mats = paints.map(([color]) => new THREE.MeshStandardMaterial({ color, map: tin, emissive: color, emissiveMap: tin, emissiveIntensity: 0.16, roughness: 0.5, metalness: 0.2 }))
    for (const b of crates) {
      const w = b.x1 - b.x0, h = b.y1 - b.y0, d = b.z1 - b.z0, rows = Math.max(1, Math.round(d / 2.6)), floors = Math.round(h / 2.6)
      for (let i = 0; i < rows; i++) for (let k = 0; k < floors; k++) {
        const c = (b.color + i * 2 + k * 3) % 5, dz = d / rows, z = b.z0 + dz * (i + 0.5), y = b.y0 + 2.6 * (k + 0.5)
        const g = new THREE.BoxGeometry(w - 0.06, 2.56, dz - 0.05), uv = g.attributes.uv as THREE.BufferAttribute
        for (let v = 0; v < 24; v++) uv.setXY(v, uv.getX(v) * (v < 8 ? 1 : w / 2.4), uv.getY(v))
        add(g, mats[c], (b.x0 + b.x1) / 2, y, z).receiveShadow = true
        const top = y + 1.29, tone = glow(paints[c][1], 1.7)
        if (k === floors - 1) for (const s of [-1, 1]) lines.push({ a: [b.x0, top, z + s * dz * 0.49], b: [b.x1, top, z + s * dz * 0.49], color: tone, w: 0.05 })
        for (const s of [-1, 1]) {
          const x = s < 0 ? b.x0 : b.x1
          lines.push({ a: [x, y - 1.25, z - dz * 0.49], b: [x, y + 1.25, z - dz * 0.49], color: tone, w: 0.04 }, { a: [x, y - 1.25, z + dz * 0.49], b: [x, y + 1.25, z + dz * 0.49], color: tone, w: 0.04 })
        }
      }
    }
  }

  // --- Portiques du boulevard : une vague de lumière court dans le sens de la marche
  {
    const parts: Line[] = [], xs: number[] = []
    for (let x = -84; x <= 84; x += 8) {
      for (const [a, b] of [[[183, 0], [183, 5]], [[183, 5], [185, 6.6]], [[185, 6.6], [190.4, 6.6]], [[190.4, 6.6], [192.4, 5]], [[192.4, 5], [192.4, 0]]]) { parts.push({ a: [x, a[1], a[0]], b: [x, b[1], b[0]], color: glow(NEON.pink), w: 0.13 }); xs.push(x) }
    }
    const arches = tubes(parts), color = new THREE.Color(), from = new THREE.Color(NEON.violet), to = new THREE.Color(NEON.cyan)
    group.add(arches)
    ticks.push((t) => {
      xs.forEach((x, i) => { const k = Math.max(0, Math.sin(x * 0.055 - t * 3.4)) ** 6; arches.setColorAt(i, color.lerpColors(from, to, k).multiplyScalar(0.5 + k * 2.6)) })
      arches.instanceColor!.needsUpdate = true
    })
  }

  // --- Vedettes qui filent dans la baie, sillage lumineux
  {
    const hull = std(0x20263f, { metalness: 0.5, roughness: 0.3 })
    for (const [i, color] of [NEON.pink, NEON.acid, NEON.cyan].entries()) {
      const boat = new THREE.Group(); group.add(boat)
      add(new THREE.ConeGeometry(1.1, 6, 4).rotateX(Math.PI / 2).scale(1, 0.55, 1), hull, 0, 0.5, 0, boat); box(1.2, 0.7, 1.6, hull, 0, 1, -0.9, boat)
      const wake = new THREE.PlaneGeometry(1, 14).rotateX(-Math.PI / 2).translate(0, 0.12, -9)
      add(wake, new THREE.MeshBasicMaterial({ color: glow(color, 1.2), transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false }), 0, 0, 0, boat).castShadow = false
      for (const s of [-1, 1]) box(0.08, 0.08, 4, glowMat(color, 2.4), s * 0.75, 0.6, -0.8, boat)
      ticks.push((t) => {
        const a = t * (0.16 + i * 0.03) + i * 2.1, rx = 62 - i * 10, rz = 24 + i * 7
        const x = 34 + Math.cos(a) * rx, z = 362 + Math.sin(a) * rz
        boat.position.set(x, WATER + 0.1 + Math.sin(t * 5 + i) * 0.12, z)
        boat.rotation.set(-0.08, Math.atan2(-Math.sin(a) * rx, Math.cos(a) * rz), 0.12)
      })
    }
  }

  // --- Grues : portique, flèche au-dessus de l'eau, un conteneur suspendu qui se balance
  CRANES.forEach((c, i) => {
    const h = c.h, z0 = c.z - 5, z1 = c.z + 5, color = glow(i ? NEON.orange : NEON.acid, 1.8)
    for (const x of [c.x - 7, c.x + 7]) {
      for (const z of [z0, z1]) box(0.8, h, 0.8, steel, x, h / 2, z)
      box(0.6, 0.6, 10, steel, x, h * 0.45, c.z); box(0.7, 0.9, 11, steel, x, h, c.z)
      lines.push({ a: [x, 0.5, z0 - 0.45], b: [x, h, z0 - 0.45], color, w: 0.09 }, { a: [x, h * 0.45, z0], b: [x, h, z1], color, w: 0.07 })
    }
    for (const z of [z0, z1]) box(14.8, 0.9, 0.9, steel, c.x, h, z)
    for (const x of [c.x - 1.4, c.x + 1.4]) {
      box(0.5, 0.9, 52, steel, x, h + 1, c.z + 13)
      lines.push({ a: [x, h + 1.5, c.z - 13], b: [x, h + 1.5, c.z + 39], color, w: 0.09 })
      lines.push({ a: [x, h + 11, c.z], b: [x, h + 1.4, c.z + 33], color: glow(NEON.pink, 1.2), w: 0.05 }, { a: [x, h + 11, c.z], b: [x, h + 1.4, c.z - 12], color: glow(NEON.pink, 1.2), w: 0.05 })
      box(0.5, 10, 0.5, steel, x, h + 6, c.z)
    }
    box(3.4, 2.6, 4, dark, c.x, h - 1, c.z + 9)
    const load = new THREE.Group(); load.position.set(c.x, h + 0.8, c.z + 24); group.add(load)
    box(12, 2.6, 2.6, std(i ? 0x0f6f8c : 0x9c2358), 0, -9, 0, load)
    brand(0, -9, 0, load)
    for (const x of [-4, 4]) box(0.07, 8.4, 0.07, steel, x, -4.2, 0, load)
    ticks.push((t) => { load.rotation.z = Math.sin(t * 0.6 + i * 2) * 0.045; load.position.z = c.z + 24 + Math.sin(t * 0.17 + i * 3) * 6 })
  })

  // --- Grande roue
  {
    const { x, z, r, y } = WHEEL, wheel = new THREE.Group(); wheel.position.set(x, y, z); group.add(wheel)
    const spokes: Line[] = [], n = 14, colors = [NEON.pink, NEON.cyan, NEON.acid, NEON.violet]
    for (let i = 0; i < n; i++) {
      const p = (k: number, R: number, d: number): P3 => [Math.cos((k / n) * Math.PI * 2) * R, Math.sin((k / n) * Math.PI * 2) * R, d]
      for (const d of [-1.1, 1.1]) {
        spokes.push({ a: p(i, r, d), b: p(i + 1, r, d), color: glow(colors[i % 4], 2.2), w: 0.16 }, { a: p(i, r * 0.62, d), b: p(i + 1, r * 0.62, d), color: glow(NEON.violet, 1.2), w: 0.07 })
        spokes.push({ a: [0, 0, d], b: p(i, r, d), color: glow(colors[i % 4], 1.1), w: 0.06 })
      }
    }
    wheel.add(tubes(spokes))
    const cabin = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.95, 0.75, 1.7, 8), std(0xffffff, { emissive: 0x443366, emissiveIntensity: 0.8 }), n)
    cabin.frustumCulled = false
    for (let i = 0; i < n; i++) cabin.setColorAt(i, new THREE.Color(colors[i % 4]))
    group.add(cabin)
    for (const s of [-1, 1]) for (const d of [-2, 2]) lines.push({ a: [x + s * 6.5, 0, z + d * 1.2], b: [x, y, z + d], color: glow(NEON.cyan, 1.6), w: 0.3 })
    add(new THREE.CylinderGeometry(0.7, 0.7, 4.6, 12).rotateX(Math.PI / 2), steel, x, y, z)
    const o = new THREE.Object3D()
    ticks.push((t) => {
      wheel.rotation.z = t * 0.12
      for (let i = 0; i < n; i++) {
        const a = (i / n) * Math.PI * 2 + t * 0.12
        o.position.set(x + Math.cos(a) * r, y + Math.sin(a) * r - 1.1, z); o.updateMatrix(); cabin.setMatrixAt(i, o.matrix)
      }
      cabin.instanceMatrix.needsUpdate = true
    })
  }

  // --- Cargo : étrave, cheminée, hublots
  {
    const { x0, x1, z0, z1, deck } = SHIP, mid = (z0 + z1) / 2, w = z1 - z0
    const bow = new THREE.Shape(); bow.moveTo(0, -w / 2); bow.lineTo(7, 0); bow.lineTo(0, w / 2)
    add(new THREE.ExtrudeGeometry(bow, { depth: deck + 3.2, bevelEnabled: false }).rotateX(Math.PI / 2), std(0x5a2038, { side: THREE.DoubleSide }), x1, deck - 0.02, mid)
    for (const [a, b] of [[[x1, z0], [x1 + 7, mid]], [[x1 + 7, mid], [x1, z1]]]) lines.push({ a: [a[0], deck + 0.05, a[1]], b: [b[0], deck + 0.05, b[1]], color: glow(NEON.pink, 2), w: 0.1 })
    for (const z of [z0 - 0.04, z1 + 0.04]) {
      lines.push({ a: [x0, 1, z], b: [x1, 1, z], color: glow(NEON.pink, 1.6), w: 0.12 })
      for (let x = x0 + 4; x < x1 - 2; x += 4) add(new THREE.CylinderGeometry(0.32, 0.32, 0.1, 14).rotateX(Math.PI / 2), glowMat(0xffc46a, 1.5), x, 2.4, z)
    }
    add(new THREE.CylinderGeometry(1.5, 1.8, 6, 14), dark, x0 + 5, deck + 12.5, mid)
    add(new THREE.CylinderGeometry(1.66, 1.7, 0.9, 14), glowMat(NEON.pink, 1.8), x0 + 5, deck + 13.4, mid)
  }

  // --- Le kaiju, debout dans la baie : ses plaques dorsales s'allument une à une, puis il crache vers le ciel
  {
    const hide = std(0x2f6a78, { emissive: 0x0e4a58, emissiveIntensity: 0.9 }), belly = std(0x6a9a94, { emissive: 0x2a6a68, emissiveIntensity: 0.8 }), bone = std(0xe8f4ff, { emissive: 0x5a7a90 })
    const root = new THREE.Group(); root.position.set(KAIJU.x, WATER - 3, KAIJU.z); root.scale.setScalar(1.25); group.add(root)
    const blob = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, p: THREE.Object3D) => add(new THREE.IcosahedronGeometry(1, 2).scale(w, h, d), m, x, y, z, p)
    const torso = new THREE.Group(); root.add(torso)
    blob(7.4, 9, 7, 0, 5, 0, hide, torso); blob(5.8, 8, 5.4, 0, 13, 0.6, hide, torso); blob(4.4, 7.6, 3, 0, 11, 3.8, belly, torso)
    const neck = new THREE.Group(); neck.position.set(0, 18.5, 0.6); torso.add(neck)
    blob(3.6, 5, 3.6, 0, 1.4, 0, hide, neck)
    const head = new THREE.Group(); head.position.set(0, 5.6, 1); neck.add(head)
    blob(2.7, 2.3, 3, 0, 0.6, 0, hide, head); blob(2, 1.3, 3.1, 0, 0.5, 2.6, hide, head); blob(2.4, 0.6, 1.6, 0, 1.8, 1.4, hide, head)
    const jaw = new THREE.Group(); jaw.position.set(0, -0.4, 0.6); head.add(jaw)
    blob(1.8, 0.75, 3.2, 0, -0.3, 1.7, hide, jaw)
    const eye = glowMat(NEON.cyan, 3)
    for (const s of [-1, 1]) {
      box(0.75, 0.34, 0.3, eye, s * 1.45, 1.35, 2.6, head).rotation.set(0, s * 0.5, s * 0.3)
      for (let i = 0; i < 6; i++) {
        add(new THREE.ConeGeometry(0.17, 0.75, 5).rotateX(Math.PI), bone, s * (1.5 - i * 0.12), -0.45, 1.6 + i * 0.68, head)
        add(new THREE.ConeGeometry(0.15, 0.6, 5), bone, s * (1.3 - i * 0.1), 0.45, 1.2 + i * 0.62, jaw)
      }
      const arm = new THREE.Group(); arm.position.set(s * 5, 15.5, 2.4); arm.rotation.set(-0.75, 0, s * 0.35); torso.add(arm)
      blob(1.5, 3.2, 1.6, 0, -1.8, 0, hide, arm); blob(1.2, 2.4, 1.2, 0, -4.8, 1.1, hide, arm)
      for (let i = -1; i <= 1; i++) add(new THREE.ConeGeometry(0.26, 1.5, 5).rotateX(Math.PI - 0.5), bone, i * 0.7, -7.2, 1.9, arm)
      ticks.push((t) => { arm.rotation.x = -0.75 + Math.sin(t * 0.9 + s) * 0.14 })
    }
    const plates: THREE.MeshBasicMaterial[] = [], plate = new THREE.ConeGeometry(1, 2, 4, 1).scale(0.22, 1, 1)
    const spine: [number, number, number][] = [[1.2, -8.2, 1.2], [4.2, -8, 1.7], [7.6, -7.4, 2.3], [11, -6.4, 2.9], [14.4, -5.4, 3], [17.6, -4, 2.4], [20.4, -3.4, 1.8], [22.8, -2.9, 1.2]]
    for (const [y, z, k] of spine) for (const s of [-1, 0, 1]) {
      const m = new THREE.MeshBasicMaterial(); plates.push(m)
      const o = add(plate, m, s * k * 0.62, y + (s ? -0.4 : 0.5), z + Math.abs(s) * 0.7, torso)
      o.scale.setScalar(k * (s ? 0.62 : 1)); o.rotation.set(-0.95, 0, -s * 0.3)
    }
    // La queue ressort de l'eau derrière lui
    for (let i = 0; i < 12; i++) { const u = i / 11; blob(2.8 * (1 - u * 0.8), 2.6 * (1 - u * 0.8), 2.6, -Math.sin(u * 2.6) * 9, 1 + Math.sin(u * 3) * 6, -8 - u * 22, hide, root) }
    const beam = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 0.35, 160, 16, 1, true).translate(0, 80, 0).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: glow(NEON.cyan, 2.2), transparent: true, opacity: 0.75, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide }))
    beam.position.set(0, 0.1, 4); head.add(beam)
    // Ses boules de feu : un cercle prévient au sol, puis l'impact souffle le vélo en l'air
    const fire = glowMat(NEON.cyan, 3), shots = Array.from({ length: 4 }, () => {
      const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1, 2), fire)
      const mark = new THREE.Mesh(new THREE.RingGeometry(0.86, 1, 48).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: glow(NEON.pink, 2.4), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }))
      const boom = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: glow(NEON.cyan, 1.8), transparent: true, wireframe: true, depthWrite: false, blending: THREE.AdditiveBlending }))
      for (const m of [ball, mark, boom]) { m.visible = false; m.frustumCulled = false; group.add(m) }
      return { ball, mark, boom, t: -1, from: new THREE.Vector3(), to: new THREE.Vector3() }
    })
    const FLIGHT = 1.5, last = new THREE.Vector3(), pace = new THREE.Vector3()
    let volley = 0, pause = 0
    ticks.push((t, dt, bike) => {
      if (dt > 0 && last.distanceTo(bike) < 5) pace.lerp(last.subVectors(bike, last).divideScalar(dt), 1 - Math.exp(-4 * dt))
      last.copy(bike)
      pause -= dt
      const free = shots.find((s) => s.t < 0)
      if (volley > 0 && pause <= 0 && free) {
        volley--; pause = 0.75
        // Il vise là où on va, avec un peu d'imprécision
        const x = bike.x + pace.x * FLIGHT * 0.9 + (Math.random() - 0.5) * 5, z = bike.z + pace.z * FLIGHT * 0.9 + (Math.random() - 0.5) * 5
        free.to.set(x, Math.max(WATER, groundHeight(x, z, bike.y + 2)) + 0.08, z); group.worldToLocal(head.localToWorld(free.from.set(0, 0.2, 5))); free.t = 0
      }
      for (const s of shots) {
        if (s.t < 0) continue
        s.t += dt
        const k = Math.min(1, s.t / FLIGHT), after = s.t - FLIGHT
        s.ball.visible = s.mark.visible = after < 0; s.boom.visible = after >= 0
        s.ball.position.lerpVectors(s.from, s.to, k).setY(s.from.y + (s.to.y - s.from.y) * k + Math.sin(k * Math.PI) * 9)
        s.ball.scale.setScalar(1 + Math.sin(t * 40) * 0.12)
        s.mark.position.copy(s.to); s.mark.scale.setScalar(3.4 + (1 - k) * 4)
        if (after >= 0 && after - dt < 0) onBlast(s.to.x + DOCKS.x, s.to.z + DOCKS.z)
        s.boom.position.copy(s.to); s.boom.scale.setScalar(1 + after * 9); s.boom.material.opacity = Math.max(0, 1 - after * 1.8)
        if (after > 0.6) { s.t = -1; s.boom.visible = false }
      }
    })
    let clock = 0, awake = false, yaw = Math.PI
    const cold = new THREE.Color(0x1b3a58), hot = glow(NEON.cyan, 2.8)
    ticks.push((t, dt, bike) => {
      const near = bike.z > 182 && bike.z < 430 && Math.abs(bike.x) < 112 && bike.y > -2
      if (near && !awake) clock = 5
      if (!near) volley = 0
      awake = near
      const before = clock; clock = (clock + dt) % 14
      if (near && before < 12.4 && clock >= 12.4) volley = 3
      // 6 à 9 s : la charge monte le long du dos ; 9 à 11 s : le souffle
      const charge = Math.min(1, Math.max(0, (clock - 6) / 3)) * (clock < 11 ? 1 : Math.max(0, 1 - (clock - 11) * 1.5)), breath = clock > 9 && clock < 11
      if (near && before < 9 && clock >= 9) onRoar()
      plates.forEach((m, i) => m.color.lerpColors(cold, hot, Math.min(1, Math.max(0, charge * spine.length - Math.floor(i / 3))) * (breath ? 0.8 + Math.sin(t * 40) * 0.2 : 1)))
      yaw += wrapAngle(Math.atan2(bike.x - KAIJU.x, bike.z - KAIJU.z) - yaw) * (1 - Math.exp(-0.7 * dt))
      root.rotation.y = yaw
      torso.rotation.z = Math.sin(t * 0.5) * 0.03; torso.position.y = Math.sin(t * 0.8) * 0.25
      neck.rotation.x = damp(neck.rotation.x, breath ? -0.35 : 0.12, 4, dt); head.rotation.x = damp(head.rotation.x, breath ? -0.65 : volley > 0 ? 0.3 : 0.1, 5, dt)
      jaw.rotation.x = damp(jaw.rotation.x, breath || volley > 0 ? 0.55 : 0.08 + Math.max(0, Math.sin(t * 0.7)) * 0.12, 8, dt)
      beam.visible = breath; beam.scale.set(0.8 + Math.sin(t * 47) * 0.2, 0.8 + Math.cos(t * 41) * 0.2, 1)
    })
  }

  // Les cales du catamaran : un portique dans l'eau et des chevrons qui montrent la pente
  const marks: Line[] = [], acid = glow(NEON.acid, 2.2)
  for (const { x0, x1, z0 } of SLIPS) {
    const z = z0 + 13, mid = (x0 + x1) / 2
    for (const x of [x0, x1]) marks.push({ a: [x, WATER - 1.5, z], b: [x, 9, z], color: acid, w: 0.16 })
    marks.push({ a: [x0, 9, z], b: [x1, 9, z], color: acid, w: 0.16 })
    for (const dz of [18, 24, 30]) for (const e of [-1, 1]) marks.push({ a: [mid + e * 3.4, WATER + 0.12, z0 + dz + 3], b: [mid, WATER + 0.12, z0 + dz], color: glow(NEON.acid, 1.8), w: 0.16 })
  }
  bay.add(tubes(marks))

  // Bouées lumineuses dans la baie
  const rnd = seeded(91)
  for (let i = 0; i < 14; i++) add(new THREE.SphereGeometry(0.5, 10, 8), glowMat([NEON.acid, NEON.pink][i % 2], 2), -88 + rnd() * 176, WATER + 0.2, 340 + rnd() * 50)
  group.add(mergeStatic(fixed), tubes(lines))
  group.position.set(DOCKS.x, 0, DOCKS.z)
  const here = new THREE.Vector3()
  return { group, tick(t: number, dt: number, bike: THREE.Vector3) { here.set(bike.x - DOCKS.x, bike.y, bike.z - DOCKS.z); for (const f of ticks) f(t, dt, here) } }
}
