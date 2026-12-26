import * as THREE from 'three'
import { APE, buildings, WORM } from './layout'
import { clamp, damp, seeded, wrapAngle } from './math'
import { glowMat, NEON } from './neon'
import { terrainHeight } from './terrain'

/** Trois géants qui réagissent au vélo : ver des sables, œil de flammes, singe sur sa tour. */
export function giants(onRoar: (who: 'worm' | 'ape') => void) {
  const group = new THREE.Group(), ticks: ((t: number, dt: number, bike: THREE.Vector3) => void)[] = []
  const std = (color: number, extra: Partial<THREE.MeshStandardMaterialParameters> = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.75, flatShading: true, ...extra })
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x = 0, y = 0, z = 0, parent: THREE.Object3D = group) => {
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z); o.castShadow = o.receiveShadow = true
    parent.add(o)
    return o
  }

  // Dune : le ver sort de terre quand on approche
  {
    const y = terrainHeight(WORM.x, WORM.z), N = 26, R = 2.3
    const root = new THREE.Group(); root.position.set(WORM.x, y, WORM.z); group.add(root)
    const body = new THREE.InstancedMesh(new THREE.CylinderGeometry(R, R * 1.12, 1.25, 18), std(0x8a6a8f), N)
    const seams = new THREE.InstancedMesh(new THREE.TorusGeometry(R * 1.05, 0.05, 6, 28).rotateX(Math.PI / 2), glowMat(NEON.orange, 1.5), N)
    for (const m of [body, seams]) { m.frustumCulled = false; m.castShadow = m === body; root.add(m) }
    const head = new THREE.Group(); root.add(head)
    add(new THREE.CylinderGeometry(R * 0.98, R, 1.2, 18, 1, true), std(0x8a6a8f, { side: THREE.DoubleSide }), 0, 0.5, 0, head)
    add(new THREE.CircleGeometry(R * 0.95, 24).rotateX(-Math.PI / 2), glowMat(0xff4a12, 1.6), 0, 0.15, 0, head)
    const ivory = std(0xffe9c8, { emissive: 0x553a20, emissiveIntensity: 0.6 })
    for (const [r, n, l] of [[2, 22, 1], [1.45, 16, 0.8], [0.9, 10, 0.6]]) for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2, c = add(new THREE.ConeGeometry(0.11, l, 5), ivory, Math.cos(a) * r, 0.65, Math.sin(a) * r, head)
      c.rotation.set(-Math.sin(a) * 0.5, 0, Math.cos(a) * 0.5)
    }
    const lips: THREE.Object3D[] = []
    for (let i = 0; i < 3; i++) {
      const hinge = new THREE.Group(); hinge.rotation.y = (i * Math.PI * 2) / 3; head.add(hinge)
      const lip = new THREE.Group(); lip.position.set(0, 1, R * 0.9); hinge.add(lip)
      const g = new THREE.ConeGeometry(2, 2.7, 5, 1).scale(1, 1, 0.22)
      add(g, std(0x6d4f78), 0, 1.3, 0, lip)
      lips.push(lip)
    }
    // Cratère de rochers et de lueurs, visible même quand il dort
    const rnd = seeded(61)
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * Math.PI * 2, r = 3.5 + rnd() * 1, x = WORM.x + Math.cos(a) * r, z = WORM.z + Math.sin(a) * r
      add(new THREE.DodecahedronGeometry(0.5 + rnd() * 0.5), std(0x3b3358), x, terrainHeight(x, z) + 0.15, z).rotation.set(rnd() * 6, rnd() * 6, 0)
    }
    const o = new THREE.Object3D(), p = new THREE.Vector3(), q = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0)
    let rise = 0, yaw = 0, awake = false
    const curve = (u: number, t: number, out: THREE.Vector3) => {
      const a = u * 2.05
      return out.set(Math.sin(t * 0.9 + u * 3) * 0.9 * u, 13 * Math.sin(a) - (1 - rise) * 19 - 1.5, 6.5 * (1 - Math.cos(a)))
    }
    ticks.push((t, dt, bike) => {
      const d = Math.hypot(bike.x - WORM.x, bike.z - WORM.z), near = d < (awake ? 48 : 34)
      if (near && !awake) onRoar('worm')
      awake = near
      rise = damp(rise, near ? 1 : 0, near ? 2.6 : 1.2, dt)
      yaw += wrapAngle(Math.atan2(bike.x - WORM.x, bike.z - WORM.z) - yaw) * (1 - Math.exp(-1.6 * dt))
      root.rotation.y = yaw
      body.visible = seams.visible = head.visible = rise > 0.02
      if (rise <= 0.02) return
      for (let i = 0; i < N; i++) {
        const u = i / N
        curve(u, t, p); curve(u + 0.02, t, q)
        o.position.copy(p); o.quaternion.setFromUnitVectors(up, q.sub(p).normalize())
        const k = 1 - 0.14 * u + 0.05 * Math.sin(u * 22 - t * 5)
        o.scale.set(k, 1, k); o.updateMatrix(); body.setMatrixAt(i, o.matrix)
        o.position.addScaledVector(q, 0.6); o.updateMatrix(); seams.setMatrixAt(i, o.matrix)
      }
      body.instanceMatrix.needsUpdate = seams.instanceMatrix.needsUpdate = true
      curve(1, t, p); curve(1.02, t, q)
      head.position.copy(p); head.quaternion.setFromUnitVectors(up, q.sub(p).normalize()); head.scale.setScalar(0.92)
      const open = 0.75 + 0.35 * Math.sin(t * 2.3)
      for (const l of lips) l.rotation.x = open
    })
  }

  // L'œil de flammes entre deux cornes, sur la plus haute tour : il suit le vélo
  {
    const b = buildings[7], x = (b.x0 + b.x1) / 2, z = (b.z0 + b.z1) / 2, y = b.y + b.h
    const dark = std(0x10121f, { metalness: 0.4, roughness: 0.4 })
    add(new THREE.CylinderGeometry(1.6, 2.6, 5, 7), dark, x, y + 2.5, z)
    const mount = new THREE.Group(); mount.position.set(x, y + 5, z); group.add(mount)
    for (const s of [-1, 1]) {
      const pts = [[0.5, -0.4], [2.6, 0.8], [3.7, 3.2], [3.4, 6], [2.5, 8]].map(([a, h]) => new THREE.Vector3(s * a, h, 0))
      const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 24, 0.55, 7), pos = g.attributes.position
      // La corne s'affine vers la pointe
      const c = new THREE.CatmullRomCurve3(pts), v = new THREE.Vector3(), m = new THREE.Vector3()
      for (let i = 0; i < pos.count; i++) {
        const u = Math.floor(i / 8) / 24
        c.getPointAt(u, m); v.fromBufferAttribute(pos, i).sub(m).multiplyScalar(1 - u * 0.93).add(m); pos.setXYZ(i, v.x, v.y, v.z)
      }
      g.computeVertexNormals(); add(g, dark, 0, 0, 0, mount)
    }
    const fire = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide,
      uniforms: { t: { value: 0 }, look: { value: new THREE.Vector2() } },
      vertexShader: 'varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float t; uniform vec2 look; varying vec2 p;
        float n(vec2 v){ return sin(v.x * 5. + sin(v.y * 4. - t * 3.) * 1.3) * sin(v.y * 6. - t * 5. + sin(v.x * 3.)) * .5 + .5; }
        void main(){
          vec2 q = p * vec2(1.05, 1.5); float r = length(q), a = atan(q.y, q.x);
          float edge = .72 + .16 * n(vec2(a * 2., r * 2. - t)) + .14 * max(0., q.y) * n(vec2(p.x * 4., p.y * 2. - t * 1.5));
          float flame = 1. - smoothstep(edge - .3, edge, r);
          vec2 e = p - look * .16; float iris = 1. - smoothstep(.1, .5, length(e * vec2(1., 1.2)));
          float slit = smoothstep(.07, .12, abs(e.x) + pow(abs(e.y) * 1.15, 2.) * .16);
          vec3 c = mix(vec3(1.7, .13, .01), vec3(1.9, .62, .04), iris) * (.5 + .6 * n(p * 3.));
          gl_FragColor = vec4(c * mix(.0, 1., slit), flame);
          #include <colorspace_fragment>
        }`,
    })
    const eye = new THREE.Mesh(new THREE.PlaneGeometry(7.6, 6.2), fire); eye.position.y = 4.1; mount.add(eye)
    const beam = new THREE.Mesh(new THREE.ConeGeometry(5, 46, 24, 1, true).translate(0, -23, 0).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0xff5a1a, transparent: true, opacity: 0.05, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }))
    const aim = new THREE.Group(); aim.position.y = 4.1; mount.add(aim); aim.add(beam)
    const at = new THREE.Vector3(x, y + 9.1, z)
    ticks.push((t, dt, bike) => {
      fire.uniforms.t.value = t
      const dx = bike.x - at.x, dz = bike.z - at.z, want = Math.atan2(dx, dz), off = wrapAngle(want - mount.rotation.y)
      mount.rotation.y += off * (1 - Math.exp(-2.2 * dt))
      fire.uniforms.look.value.set(clamp(off * 1.6, -1, 1), clamp((bike.y - at.y) / 40, -1, 0.4))
      aim.rotation.x = Math.atan2(at.y - bike.y, Math.hypot(dx, dz))
      beam.visible = bike.y > -2 // son rayon ne traverse pas le sol
    })
  }

  // Le grand singe sur sa tour, à côté de la méga rampe
  {
    const fur = std(0x6a4a9c, { emissive: 0x4a2380, emissiveIntensity: 0.75 }), skin = std(0xd98ab0, { emissive: 0x8a3560, emissiveIntensity: 0.7 }), eyes = glowMat(NEON.pink, 3)
    const ape = new THREE.Group(); ape.position.set(APE.x, APE.y, APE.z); group.add(ape)
    const blob = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, parent: THREE.Object3D) => add(new THREE.IcosahedronGeometry(1, 1).scale(w, h, d), m, x, y, z, parent)
    const torso = new THREE.Group(); torso.position.y = 2.6; ape.add(torso)
    for (const s of [-1, 1]) { blob(0.95, 1.5, 1.15, s * 1.25, 1.2, 0.3, fur, ape); blob(0.8, 0.4, 1.2, s * 1.4, 0.35, 0.9, skin, ape) }
    blob(1.8, 1.7, 1.4, 0, 0.3, 0, fur, torso); blob(2.35, 1.9, 1.6, 0, 2.5, 0.1, fur, torso)
    for (const s of [-1, 1]) blob(1, 0.75, 0.5, s * 0.85, 2.6, 1.35, skin, torso)
    const head = new THREE.Group(); head.position.set(0, 4.7, 0.6); torso.add(head)
    blob(1.05, 1.2, 1, 0, 0.2, 0, fur, head); blob(0.75, 0.6, 0.6, 0, -0.2, 0.7, skin, head); blob(0.9, 0.28, 0.5, 0, 0.35, 0.65, fur, head)
    for (const s of [-1, 1]) add(new THREE.BoxGeometry(0.24, 0.13, 0.1), eyes, s * 0.33, 0.14, 1.1, head)
    const jaw = blob(0.62, 0.3, 0.55, 0, -0.62, 0.65, skin, head)
    const arms = [-1, 1].map((s) => {
      const shoulder = new THREE.Group(); shoulder.position.set(s * 2.2, 3.3, 0.2); torso.add(shoulder)
      blob(0.85, 1.7, 0.85, 0, -1.3, 0, fur, shoulder)
      const elbow = new THREE.Group(); elbow.position.y = -2.7; shoulder.add(elbow)
      blob(0.78, 1.6, 0.78, 0, -1.1, 0, fur, elbow); blob(0.72, 0.65, 0.72, 0, -2.6, 0.1, skin, elbow)
      return { s, shoulder, elbow }
    })
    let rage = 0, angry = false, yaw = Math.PI / 2
    ticks.push((t, dt, bike) => {
      const near = Math.hypot(bike.x - APE.x, bike.z - APE.z) < 45 && bike.y > 8
      if (near && !angry) onRoar('ape')
      angry = near
      rage = damp(rage, near ? 1 : 0, 3, dt)
      yaw += wrapAngle(Math.atan2(bike.x - APE.x, bike.z - APE.z) - yaw) * (1 - Math.exp(-1.5 * dt))
      ape.rotation.y = yaw
      torso.rotation.x = 0.22 - rage * 0.3 + Math.sin(t * 1.4) * 0.03
      torso.position.y = 2.6 + Math.sin(t * 1.4) * 0.06 + rage * 0.35
      head.rotation.set(-rage * 0.25 + Math.sin(t * 0.7) * 0.05, Math.sin(t * 0.5) * 0.25 * (1 - rage), 0)
      jaw.position.y = -0.62 - rage * (0.28 + Math.sin(t * 13) * 0.05)
      for (const a of arms) {
        const beat = 0.5 + 0.5 * Math.sin(t * 11 + (a.s > 0 ? Math.PI : 0))
        a.shoulder.rotation.set(-0.25 - rage * (0.55 + beat * 0.25), 0, a.s * (0.28 + rage * 0.4))
        a.elbow.rotation.set(-0.25 - rage * (1.5 + beat * 0.45), 0, -a.s * rage * (0.75 + beat * 0.3))
      }
    })
  }
  return { group, tick(t: number, dt: number, bike: THREE.Vector3) { for (const f of ticks) f(t, dt, bike) } }
}
