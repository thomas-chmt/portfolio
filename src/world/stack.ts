import * as THREE from 'three'
import { SVGLoader } from 'three/examples/jsm/loaders/SVGLoader.js'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { holo } from './holograms'
import { STACK } from './layout'
import { mergeStatic } from './merge'
import { glow, glowMat } from './neon'
import { DOCKS, WATER } from './plan'
import { canvasTexture } from './texture'
import { groundHeight } from './world'

const V = (x: number, y: number, z = 0) => new THREE.Vector3(x, y, z)

/** Les outils utilisés dans les projets, cachés dans le décor et sans aucun texte. */
export function stackProps() {
  const group = new THREE.Group(), fixed = new THREE.Group()
  const ticks: ((t: number, bike: THREE.Vector3) => void)[] = []
  const std = (color: number, power = 0.35) => new THREE.MeshStandardMaterial({ color, emissive: color, emissiveIntensity: power, roughness: 0.6 })
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = fixed) => {
    const o = new THREE.Mesh(g, m); o.position.set(x, y, z); o.castShadow = true; parent.add(o); return o
  }
  const flat = (pts: [number, number][], m: THREE.Material, depth = 0.05) => {
    const s = new THREE.Shape(pts.map(([x, y]) => new THREE.Vector2(x, y)))
    return new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false }), m)
  }

  // Google Cloud : un nuage en hologramme, un contour en quatre couleurs, au-dessus de la montagne, au milieu de la ronde du dragon
  {
    const cloud = new THREE.Group(), mats: THREE.ShaderMaterial[] = []
    const arc = (cx: number, cy: number, r: number, a: number, b: number) => Array.from({ length: 12 }, (_, i) => { const k = a + ((b - a) * i) / 11; return V(cx + Math.cos(k) * r, cy + Math.sin(k) * r) })
    const parts: [number, THREE.Vector3[]][] = [
      [0xea4335, arc(0, 1.2, 6, 2.75, 0.55)],
      [0x4285f4, [V(5.1, 4.3), ...arc(6, -1, 4, 1.2, -1.57)]],
      [0x34a853, [V(6, -5), V(3, -5), V(0, -5)]],
      [0xfbbc05, [V(0, -5), V(-3, -5), ...arc(-6, -1, 4, -1.57, -4.2), V(-5.5, 3.5)]],
    ]
    for (const [color, pts] of parts) {
      const m = holo(color, color, '', 'detail = .42;', 1.1); mats.push(m)
      cloud.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 1.15, 12), m))
    }
    cloud.scale.setScalar(1.6); group.add(cloud)
    ticks.push((t, bike) => {
      for (const m of mats) m.uniforms.t.value = t
      cloud.position.set(Math.sin(t * 0.06) * 14, 68 + Math.sin(t * 0.4) * 1.4, -122 + Math.cos(t * 0.05) * 5)
      // Toujours tourné vers le vélo, pour rester lisible depuis la ville comme depuis le sommet
      cloud.rotation.y = Math.atan2(bike.x - cloud.position.x, bike.z - cloud.position.z) + Math.sin(t * 0.17) * 0.25
    })
  }

  // Firebase : la flamme du logo actuel, tracé d'origine (256 x 322), brûle dans une vasque au bord du quai
  {
    const { x, z } = STACK.beacon, y = groundHeight(x, z - 3, 0.5), stone = std(0x2c3550, 0.2)
    add(new THREE.CylinderGeometry(0.35, 0.6, 1, 6), stone, x, y + 0.5, z); add(new THREE.CylinderGeometry(1.15, 0.45, 0.55, 6), stone, x, y + 1.25, z)
    add(new THREE.TorusGeometry(1.12, 0.05, 6, 6).rotateX(Math.PI / 2), glowMat(0xffa000, 2), x, y + 1.53, z)
    const fire = new THREE.Group(); fire.position.set(x, y + 1.45, z); group.add(fire)
    const pan = (d: string, color: number, power: number) => {
      const [path] = new SVGLoader().parse(`<svg xmlns="http://www.w3.org/2000/svg"><path d="${d}"/></svg>`).paths
      fire.add(flat(path.subPaths[0].getPoints(12).map((q) => [((q.x - 128) / 322) * 4, ((322 - q.y) / 322) * 4]), glowMat(color, power), 0.12))
    }
    pan('M80.18 312.3c13.45 5.41 28.05 8.63 43.38 9.16 20.74.72 40.46-3.56 58.09-11.71-21.14-8.31-40.29-20.45-56.63-35.56-10.6 16.96-26.27 30.36-44.84 38.11Z', 0xff9100, 1.1)
    pan('M125.01 274.19C87.71 239.69 65.07 189.75 66.99 134.97c.06-1.78.16-3.55.27-5.33-6.68-1.73-13.66-2.78-20.84-3.03-10.28-.36-20.23.91-29.62 3.56C6.84 147.61.83 167.63.08 189.07c-1.93 55.33 31.55 103.68 80.1 123.23 18.57-7.75 34.24-21.13 44.83-38.11Z', 0xffc400, 1.15)
    pan('M125.01 274.19c8.68-13.88 13.94-30.15 14.55-47.69 1.61-46.12-29.39-85.79-72.31-96.86-.11 1.78-.2 3.55-.26 5.33-1.91 54.78 20.72 104.72 58.02 139.22Z', 0xff9100, 1.1)
    pan('M134.76 0C110.32 19.58 91.02 45.4 79.35 75.14c-6.68 17.03-10.89 35.33-12.12 54.51 42.92 11.07 73.92 50.75 72.31 96.87-.61 17.53-5.89 33.79-14.54 47.68 16.34 15.12 35.49 27.26 56.63 35.56 42.44-19.61 72.55-61.83 74.3-111.76 1.13-32.35-11.3-61.18-28.87-85.52C208.52 86.74 134.76 0 134.76 0Z', 0xdd2c00, 1.25)
    const embers = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.06), glowMat(0xffa000, 2.4), 14), o = new THREE.Object3D(); embers.frustumCulled = false; fire.add(embers)
    ticks.push((t, bike) => {
      fire.rotation.y = Math.atan2(bike.x - x, bike.z - z)
      fire.scale.y = 1 + Math.sin(t * 5) * 0.025 + Math.sin(t * 8.3) * 0.015
      for (let i = 0; i < 14; i++) {
        const k = (t * 0.35 + i * 0.618) % 1
        o.position.set(Math.sin(i * 2.4 + t) * (0.5 + k * 0.5), 1.6 + k * 4, -0.1); o.scale.setScalar(1 - k); o.updateMatrix(); embers.setMatrixAt(i, o.matrix)
      }
      embers.instanceMatrix.needsUpdate = true
    })
  }

  // Vue : deux V emboîtés, peints en néon sur la passerelle du cargo
  {
    const ramp = new THREE.Group(); ramp.position.set(6, groundHeight(6, 262, 3) + 0.04, 262)
    ramp.rotation.set(-Math.atan(4 / 22), 0, 0); fixed.add(ramp)
    const v = (w: number, k: number, m: THREE.Material) => {
      const o = flat([[-w, w * 0.87], [-w + k, w * 0.87], [0, -w * 0.87 + k * 1.74], [w - k, w * 0.87], [w, w * 0.87], [0, -w * 0.87]], m, 0.01)
      o.rotation.x = Math.PI / 2; o.castShadow = false; ramp.add(o)
    }
    v(2.4, 0.95, glowMat(0x41b883, 1.35)); v(1.45, 0.95, glowMat(0x35495e, 1.3))
  }

  // Android : assis au bord du toit, les jambes dans le vide
  {
    const bot = new THREE.Group(); bot.position.set(23.5, 11.02, 35.75); bot.rotation.y = Math.PI; bot.scale.setScalar(1.35); group.add(bot)
    const green = std(0x3ddc84, 0.4), black = std(0x10141f, 0)
    const limb = (l: number) => new THREE.CapsuleGeometry(0.13, l, 6, 12)
    add(new THREE.CylinderGeometry(0.5, 0.5, 0.8, 24), green, 0, 0.55, 0, bot)
    const head = new THREE.Group(); head.position.y = 1.02; bot.add(head)
    add(new THREE.SphereGeometry(0.5, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2), green, 0, 0, 0, head)
    add(new THREE.CircleGeometry(0.5, 24).rotateX(Math.PI / 2), green, 0, 0, 0, head)
    const legs: THREE.Object3D[] = []
    for (const s of [-1, 1]) {
      add(new THREE.SphereGeometry(0.055, 10, 8), black, s * 0.2, 0.23, 0.42, head)
      add(new THREE.CapsuleGeometry(0.03, 0.26, 4, 8), green, s * 0.27, 0.55, 0, head).rotation.z = -s * 0.5
      add(limb(0.45), green, s * 0.66, 0.6, 0, bot)
      add(limb(0.3), green, s * 0.24, 0.16, 0.45, bot).rotation.x = Math.PI / 2
      const leg = new THREE.Group(); leg.position.set(s * 0.24, 0.14, 0.7); bot.add(leg); legs.push(leg)
      add(limb(0.3), green, 0, -0.22, 0, leg)
    }
    ticks.push((t) => { head.rotation.y = Math.sin(t * 0.5) * 0.5; legs.forEach((l, i) => { l.rotation.x = Math.sin(t * 2.2 + i * Math.PI) * 0.3 }) })
  }

  // Python : deux serpents, un bleu et un jaune, enroulés sur un lampadaire
  for (const [color, turn, dir] of [[0x3776ab, 0, 1], [0xffd43b, Math.PI, -1]]) {
    const { x, z } = STACK.lamp, pts: THREE.Vector3[] = [], m = std(color, 0.55), n = 60
    // Le bleu monte, le jaune descend : comme sur le logo, tête-bêche
    for (let i = 0; i <= n; i++) { const a = turn + (i / n) * Math.PI * 5; pts.push(V(Math.cos(a) * 0.22, 1.2 + (i / n) * 2.5, Math.sin(a) * 0.22)) }
    if (dir < 0) pts.reverse()
    const end = pts[n], out = V(end.x, 0, end.z).normalize(), nose = end.clone().addScaledVector(out, 0.28).add(V(0, dir * 0.1))
    pts.push(nose)
    add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.09, 8), m, x, 0, z)
    const head = add(new THREE.SphereGeometry(0.15, 14, 10).scale(1, 0.75, 1.35), m, x + nose.x, nose.y, z + nose.z); head.rotation.y = Math.atan2(out.x, out.z)
    for (const s of [-1, 1]) add(new THREE.SphereGeometry(0.03, 8, 6), glowMat(0xffffff, 1), x + nose.x + out.x * 0.08 + out.z * s * 0.1, nose.y + 0.07, z + nose.z + out.z * 0.08 - out.x * s * 0.1)
  }

  // MySQL : un dauphin qui saute dans la baie, à l'intérieur du parcours du catamaran
  {
    const body = new THREE.SphereGeometry(1, 24, 16), p = body.attributes.position
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i), k = z < 0 ? 1 - 0.75 * z * z : 1 - 0.25 * z
      p.setXYZ(i, p.getX(i) * 0.62 * k, p.getY(i) * 0.7 * k - z * z * 0.75, z * 2.4)
    }
    body.computeVertexNormals()
    const fin = (pts: number[][]) => { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3)); g.computeVertexNormals(); return g }
    const fins = [fin([[0, 0.55, 0.5], [0, 1.35, -0.6], [0, 0.45, -0.7]])]
    for (const s of [-1, 1]) fins.push(fin([[0, -0.72, -2.2], [s * 1.05, -1.1, -3], [0, -0.9, -2.7]]), fin([[s * 0.5, -0.25, 0.8], [s * 1.25, -0.9, 0], [s * 0.5, -0.35, 0.2]]))
    const skin = std(0x0a7ea4, 0.55), dolphin = new THREE.Group(), fm = std(0xf29111, 0.6); fm.side = THREE.DoubleSide
    add(body, skin, 0, 0, 0, dolphin); add(new THREE.ConeGeometry(0.24, 0.9, 12).rotateX(Math.PI / 2), skin, 0, -0.72, 2.55, dolphin)
    add(mergeGeometries(fins)!, fm, 0, 0, 0, dolphin); group.add(dolphin)
    const ring = new THREE.Mesh(new THREE.RingGeometry(0.85, 1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: glow(0x6fe8ff, 1.4), transparent: true, depthWrite: false })); group.add(ring)
    ticks.push((t) => {
      const every = 6, n = Math.floor(t / every), k = (t - n * every) / 1.9, yaw = n * 2.1, x = DOCKS.x + 50 + Math.sin(n * 1.7) * 5, z = DOCKS.z + 350 + Math.cos(n * 2.3) * 5
      const s = (k - 0.5) * 11
      dolphin.visible = k < 1
      dolphin.position.set(x + Math.sin(yaw) * s, WATER - 1.8 + Math.sin(Math.min(1, k) * Math.PI) * 5.6, z + Math.cos(yaw) * s)
      dolphin.rotation.set(-Math.cos(Math.min(1, k) * Math.PI) * 1.05, yaw, 0, 'YXZ')
      // Un rond dans l'eau à la sortie, puis au plongeon
      const w = k < 0.85 ? k - 0.1 : k - 0.9, side = k < 0.85 ? -4.4 : 4.4
      ring.visible = w > 0 && w < 0.7
      ring.position.set(x + Math.sin(yaw) * side, WATER + 0.12, z + Math.cos(yaw) * side); ring.scale.setScalar(1 + w * 6); ring.material.opacity = Math.max(0, 0.8 - w * 1.15)
    })
  }

  // Java : une tasse fumante sur un petit comptoir de rue
  {
    const { x, z } = STACK.cafe, y = groundHeight(x + 2, z, 0.5), wood = std(0x4a2f4a, 0.25), cup = std(0xe8eefc, 0.3), blue = glowMat(0x3f8fd0, 1.3)
    add(new THREE.BoxGeometry(2.2, 1, 0.8), wood, x, y + 0.5, z); add(new THREE.BoxGeometry(2.4, 0.08, 1), std(0x9aa4c4, 0.15), x, y + 1.04, z)
    add(new THREE.BoxGeometry(2.2, 0.05, 0.03), glowMat(0xf89820, 1.8), x, y + 0.9, z - 0.42)
    add(new THREE.CylinderGeometry(0.34, 0.2, 0.5, 20), cup, x, y + 1.36, z); add(new THREE.TorusGeometry(0.15, 0.045, 8, 16), cup, x + 0.36, y + 1.4, z)
    for (const [r, h] of [[0.46, 1.1], [0.36, 1.16]]) add(new THREE.TorusGeometry(r, 0.025, 6, 28).rotateX(Math.PI / 2), blue, x, y + h, z)
    const steam = new THREE.Group(); steam.position.set(x, y + 1.7, z); group.add(steam)
    for (const s of [-1, 0.6]) {
      const c = new THREE.CatmullRomCurve3([V(s * 0.08, 0), V(s * 0.08 + 0.14, 0.22), V(s * 0.08 - 0.12, 0.5), V(s * 0.08 + 0.1, 0.85 + s * 0.08)])
      steam.add(new THREE.Mesh(new THREE.TubeGeometry(c, 20, 0.035, 6), glowMat(0xf04a2a, 1.6)))
    }
    ticks.push((t) => { steam.scale.set(1 + Math.sin(t * 2) * 0.15, 1 + Math.sin(t * 1.4) * 0.1, 1); steam.rotation.y = Math.sin(t * 0.7) * 0.5 })
  }

  // Node : un hexagone vert parmi les enseignes
  {
    const sign = new THREE.Group(); sign.position.set(79, 9.2, 35.28); fixed.add(sign)
    const hex = (r: number) => new THREE.CylinderGeometry(r, r, 0.14, 6).rotateX(Math.PI / 2)
    add(hex(1.35), glowMat(0x5fa04e, 1.7), 0, 0, 0, sign); add(hex(1.14), std(0x0c1a14, 0.1), 0, 0, -0.03, sign); add(hex(0.5), glowMat(0x8cc84b, 1.5), 0, 0, -0.06, sign)
  }

  // FastAPI : un éclair dans un rond, sur une armoire électrique
  {
    const { x, z } = STACK.electric, y = groundHeight(x, z + 2, 0.5)
    add(new THREE.BoxGeometry(0.6, 1.5, 1.1), std(0x2c3550, 0.2), x, y + 0.75, z); add(new THREE.BoxGeometry(0.7, 0.08, 1.2), std(0x59648a, 0.2), x, y + 1.53, z)
    const face = new THREE.Group(); face.position.set(x - 0.32, y + 0.95, z); face.rotation.y = -Math.PI / 2; fixed.add(face)
    add(new THREE.CircleGeometry(0.36, 28), glowMat(0x05998b, 1.3), 0, 0, 0, face)
    face.add(flat([[0.05, 0.25], [-0.16, -0.03], [-0.02, -0.03], [-0.05, -0.25], [0.16, 0.05], [0.02, 0.05]], glowMat(0xffffff, 1.2), 0.01))
  }

  // Tailwind : les deux vagues, en peinture passée sur le mur du half-pipe du port
  {
    const paint = new THREE.MeshStandardMaterial({ transparent: true, roughness: 0.95, emissive: 0x0b5a78, emissiveIntensity: 0.35, polygonOffset: true, polygonOffsetFactor: -2, map: canvasTexture(1024, 512, (c) => {
      // Une vague du logo, sur une grille de 54 par 33
      const wave = 'M27 0c-7.2 0-11.7 3.6-13.5 10.8 2.7-3.6 5.85-4.95 9.45-4.05 2.054.513 3.522 2.004 5.147 3.653C30.744 13.09 33.808 16.2 40.5 16.2c7.2 0 11.7-3.6 13.5-10.8-2.7 3.6-5.85 4.95-9.45 4.05-2.054-.513-3.522-2.004-5.147-3.653C36.756 3.11 33.692 0 27 0z'
      c.scale(16, 14); c.translate(5, 2); c.fillStyle = '#3aa9cf'; c.fill(new Path2D(wave)); c.translate(-13.5, 16.2); c.fill(new Path2D(wave))
    }) })
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(6, 3), paint); wall.position.set(DOCKS.x + 12.44, 1.75, DOCKS.z + 213); wall.rotation.y = -Math.PI / 2; group.add(wall)
  }

  group.add(mergeStatic(fixed))
  return { group, tick(t: number, bike: THREE.Vector3) { for (const f of ticks) f(t, bike) } }
}
