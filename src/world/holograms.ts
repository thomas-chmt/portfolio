import * as THREE from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'
import { NEON } from './neon'

type P3 = [number, number, number]
/** Matière commune : contour lumineux, lignes de balayage, motif. `bend` déforme `p` (repos : `q`) dans le vertex shader. */
export function holo(a: number, b: number, bend: string, pattern: string, power = 1) {
  return new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending,
    uniforms: { t: { value: 0 }, a: { value: new THREE.Color(a) }, b: { value: new THREE.Color(b) } },
    vertexShader: `uniform float t; varying vec3 q, n, v;
      void main(){ q = position; vec3 p = position; ${bend}
        vec4 m = modelViewMatrix * vec4(p, 1.); n = normalMatrix * normal; v = -m.xyz; gl_Position = projectionMatrix * m; }`,
    fragmentShader: `uniform float t; uniform vec3 a, b; varying vec3 q, n, v;
      void main(){ float rim = pow(1. - abs(dot(normalize(n), normalize(v))), 1.6), mixer = 0., detail = 0.; ${pattern}
        float scan = .65 + .35 * sin(gl_FragCoord.y * .9 - t * 7.);
        gl_FragColor = vec4(mix(a, b, clamp(mixer, 0., 1.)) * (.12 + rim * .8 + detail) * scan * ${power.toFixed(2)}, .8);
        #include <colorspace_fragment>
      }`,
  })
}
function fan(pts: P3[]) {
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pts.flat(), 3))
  g.setIndex(Array.from({ length: pts.length - 2 }, (_, i) => [0, i + 1, i + 2]).flat())
  return g
}
function merge(parts: THREE.BufferGeometry[]) {
  const g = mergeGeometries(parts.map((p) => {
    const o = p.index ? p.toNonIndexed() : p.clone()
    for (const k of Object.keys(o.attributes)) if (k !== 'position' && k !== 'normal') o.deleteAttribute(k)
    if (!o.attributes.normal) o.computeVertexNormals()
    return o
  }))!
  g.computeBoundingSphere(); g.boundingSphere!.radius *= 1.4
  return g
}

/** Hologrammes géants au-dessus de la ville, en plus de la carpe. */
export function holograms() {
  const group = new THREE.Group(), ticks: ((t: number) => void)[] = []
  const place = (g: THREE.BufferGeometry, m: THREE.ShaderMaterial, move: (o: THREE.Mesh, t: number) => void) => {
    const o = new THREE.Mesh(g, m); group.add(o)
    ticks.push((t) => { m.uniforms.t.value = t; move(o, t) })
  }

  // Baleine : elle tourne lentement au-dessus de la baie
  {
    const body = new THREE.SphereGeometry(1, 44, 28).rotateX(Math.PI / 2), pos = body.attributes.position
    for (let i = 0; i < pos.count; i++) {
      const z = pos.getZ(i), y = pos.getY(i), k = z > 0 ? 1 : 1 - 0.8 * Math.pow(-z, 1.5)
      pos.setXYZ(i, pos.getX(i) * 6.2 * k, y * (y < 0 ? 5.6 : 4.6) * k + (z < 0 ? z * z * 2.4 : 0), z * 24)
    }
    body.computeVertexNormals()
    const parts: THREE.BufferGeometry[] = [body]
    for (const s of [-1, 1]) {
      parts.push(fan([[0, 2.4, -22], [s * 10, 3.4, -31], [s * 6, 2.8, -30], [0, 2.4, -27]]))
      parts.push(fan([[s * 5, -2, 9], [s * 16, -6, 1], [s * 14, -6, -1.5], [s * 4.6, -2.4, 4]]))
    }
    parts.push(fan([[0, 4, -7], [0, 7, -12], [0, 3.8, -13]]))
    const m = holo(NEON.cyan, NEON.violet, 'float k = (16. - p.z) / 44.; p.y += sin(t * .9 + p.z * .07) * 5. * k * k;',
      'mixer = smoothstep(-1., -3., q.y); detail = step(q.y, -1.2) * step(-4., q.z) * smoothstep(.55, .9, sin(q.x * 4.5)) * .35 + smoothstep(.86, .98, sin(q.x * 1.3 + q.z * .7) * sin(q.z * .9 - q.y)) * .5; detail += step(length(vec2(q.z - 15., q.y + .8)), .55) * 3.;', 1.05)
    place(merge(parts), m, (o, t) => {
      const a = t * 0.045 + 2.4
      o.position.set(18 + Math.cos(a) * 78, 50 + Math.sin(t * 0.25) * 4, 268 + Math.sin(a) * 58); o.rotation.set(0, -a, Math.sin(t * 0.3) * 0.12)
    })
  }

  // Dragon : il serpente autour de la montagne
  {
    const L = 74, thick = (u: number) => 2.3 * Math.min(1, u * 5 + 0.12) * (u > 0.93 ? 1 - (u - 0.93) * 4 : 1)
    const body = new THREE.CylinderGeometry(1, 1, L, 16, 110, true).rotateX(Math.PI / 2), pos = body.attributes.position
    for (let i = 0; i < pos.count; i++) { const r = thick(pos.getZ(i) / L + 0.5); pos.setXYZ(i, pos.getX(i) * r, pos.getY(i) * r, pos.getZ(i)) }
    body.computeVertexNormals()
    const parts: THREE.BufferGeometry[] = [body]
    for (let i = 2; i < 36; i++) { const z = -L / 2 + i * 2, r = thick(i * 2 / L); parts.push(fan([[0, r * 0.9, z + 0.9], [0, r + 1.7, z - 1.1], [0, r * 0.9, z - 0.9]])) }
    const h = L / 2
    parts.push(new THREE.SphereGeometry(2.7, 18, 12).scale(1, 0.9, 1.25).translate(0, 0.5, h + 1), new THREE.SphereGeometry(1.7, 16, 10).scale(1.05, 0.6, 2).translate(0, 0.5, h + 5), new THREE.SphereGeometry(1.4, 14, 8).scale(1, 0.4, 2).rotateX(0.32).translate(0, -1.5, h + 4))
    for (const s of [-1, 1]) {
      const horn = new THREE.CatmullRomCurve3([[s, 2.4, h], [s * 2, 4.6, h - 2.6], [s * 2.6, 5.4, h - 6]].map((p) => new THREE.Vector3(...(p as P3))))
      const beard = new THREE.CatmullRomCurve3([[s * 1.4, 0.4, h + 7.6], [s * 4.6, 1.4, h + 6], [s * 6, -0.6, h + 1], [s * 5, -1.4, h - 5]].map((p) => new THREE.Vector3(...(p as P3))))
      parts.push(new THREE.TubeGeometry(horn, 10, 0.32, 6), new THREE.TubeGeometry(beard, 18, 0.13, 5))
      for (const z of [14, -14]) parts.push(new THREE.ConeGeometry(0.7, 4.6, 6).rotateX(Math.PI - 0.6).rotateZ(s * 0.7).translate(s * 2.9, -2.8, z))
    }
    const m = holo(NEON.acid, NEON.pink, 'float k = smoothstep(46., -20., p.z) * .75 + .25; p.x += sin(t * 1.3 + p.z * .13) * 7. * k; p.y += cos(t * 1. + p.z * .1) * 4.5 * k;',
      'vec2 s = vec2(q.z * .9, atan(q.x, q.y) * 3.2 + step(1., mod(q.z * .9, 2.)) * .5); detail = smoothstep(.36, .5, length(fract(s) - .5)) * .22; mixer = smoothstep(.2, 2.6, q.y) * .75 + smoothstep(20., -37., q.z) * .5; detail += step(length(vec2(q.z - 41.2, q.y - 1.7)), .5) * 3.;', 0.95)
    place(merge(parts), m, (o, t) => {
      const a = -t * 0.085 + 1
      o.position.set(Math.cos(a) * 74, 62 + Math.sin(t * 0.35) * 6, -122 + Math.sin(a) * 52); o.rotation.set(Math.sin(t * 0.35) * -0.08, Math.PI - a, 0)
    })
  }

  // Méduses : elles palpitent au-dessus du skatepark et du port
  {
    const bell = new THREE.LatheGeometry([[0, 4.6], [2.2, 4.2], [4, 2.8], [4.9, 0.8], [4.6, -0.3], [3.8, 0.3], [2, 1.2], [0, 1.5]].map(([r, y]) => new THREE.Vector2(r, y)), 32), parts: THREE.BufferGeometry[] = [bell]
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2, r = i % 3 ? 4.1 : 1.3, l = i % 3 ? 11 : 15
      parts.push(new THREE.CylinderGeometry(i % 3 ? 0.12 : 0.42, 0.03, l, 5, 22, true).translate(Math.cos(a) * r, -l / 2, Math.sin(a) * r))
    }
    const g = merge(parts)
    const spots: [number, number, number, number, number, number][] = [[-72, 34, 44, 1.25, NEON.pink, NEON.violet], [-40, 44, 66, 0.8, NEON.violet, NEON.cyan], [-20, 36, 30, 0.65, NEON.cyan, NEON.pink], [66, 42, 196, 1.1, NEON.pink, NEON.orange], [40, 34, 224, 0.7, NEON.cyan, NEON.violet]]
    spots.forEach(([x, y, z, k, c1, c2], i) => {
      const m = holo(c1, c2, 'float beat = sin(t * 2.2 + p.y * .25); p.xz *= 1. + .1 * beat; float d = max(0., -p.y); p.x += sin(t * 1.4 + p.y * .5) * d * .13; p.z += cos(t * 1.1 + p.y * .42) * d * .13;',
        'mixer = smoothstep(3., -8., q.y); detail = smoothstep(.8, 1., sin(atan(q.x, q.z) * 8.)) * step(0., q.y) * .35 + step(q.y, -.4) * .5;')
      place(g, m, (o, t) => { o.position.set(x + Math.sin(t * 0.13 + i) * 7, y + Math.sin(t * 0.55 + i * 2) * 2.6, z + Math.cos(t * 0.11 + i * 1.7) * 7); o.rotation.set(Math.sin(t * 0.3 + i) * 0.14, t * 0.1, Math.cos(t * 0.27 + i) * 0.14); o.scale.setScalar(k) })
    })
  }

  // VTT géant qui tourne sur lui-même au-dessus de la place
  {
    const tube = (p: P3, q: P3, r: number) => new THREE.TubeGeometry(new THREE.LineCurve3(new THREE.Vector3(...p), new THREE.Vector3(...q)), 1, r, 8)
    const wheel = (x: number) => {
      const w: THREE.BufferGeometry[] = [new THREE.TorusGeometry(3.7, 0.42, 10, 40).translate(x, 0, 0), new THREE.TorusGeometry(3.1, 0.1, 6, 40).translate(x, 0, 0)]
      for (let i = 0; i < 10; i++) { const a = (i / 10) * Math.PI * 2; w.push(tube([x, 0, 0], [x + Math.cos(a) * 3.2, Math.sin(a) * 3.2, 0], 0.05)) }
      return w
    }
    const rear: P3 = [-5.6, 0, 0], front: P3 = [6, 0, 0], crank: P3 = [-0.9, -0.3, 0], seat: P3 = [-2.4, 4.8, 0], neck: P3 = [3.5, 5, 0]
    const parts = [...wheel(rear[0]), ...wheel(front[0]), tube(rear, crank, 0.22), tube(rear, [-2.2, 4, 0], 0.2), tube(crank, seat, 0.28), tube(crank, neck, 0.38), tube([-2.2, 4, 0], neck, 0.3), tube([3.1, 6.4, 0], front, 0.28), tube([2.9, 6.6, -2.4], [2.9, 6.6, 2.4], 0.18), new THREE.BoxGeometry(2.6, 0.4, 0.9).translate(-2.6, 5.1, 0), new THREE.TorusGeometry(0.95, 0.14, 8, 24).translate(...crank)]
    const m = holo(NEON.cyan, NEON.pink, '', 'mixer = smoothstep(-1., 4.5, q.y) * .9; detail = .28;', 1.05)
    place(merge(parts), m, (o, t) => { o.position.set(-22, 33 + Math.sin(t * 0.6) * 1.2, -45); o.rotation.y = t * 0.35; o.scale.setScalar(1.35) })
  }
  return { group, tick(t: number) { for (const f of ticks) f(t) } }
}
