import * as THREE from 'three'
import { damp } from './math'

export type Mood = 'hunt' | 'fear' | 'gloat' | 'eaten'
const SPARKS = 28

/** Le spectre du tunnel : capuche en lambeaux, gueule de néon, longues griffes. Tout vire au bleu quand il a peur. */
export class Ghost {
  readonly group = new THREE.Group()
  /** Braises laissées derrière lui, en coordonnées du monde. */
  readonly sparks: THREE.InstancedMesh
  mood: Mood = 'hunt'
  /** 0 à 1 : à quel point il est près de sa proie. */
  near = 0

  private u = { t: { value: 0 }, c: { value: new THREE.Color() }, fear: { value: 0 }, open: { value: 0 } }
  private figure = new THREE.Group()
  private arms: { s: number; shoulder: THREE.Group }[] = []
  private claw = new THREE.MeshBasicMaterial()
  private spark = new THREE.MeshBasicMaterial()
  private sleeve = new THREE.MeshStandardMaterial({ color: 0x0b0716, roughness: 0.6, side: THREE.DoubleSide, emissiveIntensity: 0.07 })
  private bits = Array.from({ length: SPARKS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0 }))
  private next = 0
  private wait = 0
  private o = new THREE.Object3D()
  private red = new THREE.Color(3.2, 0.16, 0.42)
  private blue = new THREE.Color(0.2, 0.62, 3.4)

  constructor() {
    const cloth = new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, side: THREE.DoubleSide,
      vertexShader: `uniform float t, fear; varying vec3 n, v; varying vec2 k; varying float a;
        void main(){
          vec3 p = position; a = atan(p.x, p.z);
          float low = smoothstep(1.9, 0., p.y);
          float w = sin(a * 5. + t * 6. + p.y * 3.) * .13 + sin(a * 9. - t * 9.) * .05;
          p.xz *= 1. + low * w;
          p.x += low * low * sin(t * 4. + p.y * 2.) * .16;
          p.z -= low * low * .55 * (1. - fear);
          p.x += fear * sin(t * 42.) * .035;
          k = vec2(a, p.y); vec4 m = modelViewMatrix * vec4(p, 1.);
          n = normalize(normalMatrix * normal); v = normalize(-m.xyz); gl_Position = projectionMatrix * m;
        }`,
      fragmentShader: `uniform float t; uniform vec3 c; varying vec3 n, v; varying vec2 k; varying float a;
        void main(){
          // Ourlet déchiré, chaque lambeau à sa longueur
          float strip = abs(fract(a * 1.7507) - .5) * 2., hem = .12 + .75 * strip * (.6 + .4 * sin(floor(a * 1.7507) * 2.4 + t * 3.));
          if (k.y < hem) discard;
          float rim = pow(1. - abs(dot(normalize(n), normalize(v))), 3.2);
          float fold = pow(.5 + .5 * sin(a * 11. + sin(k.y * 3. + t * 2.) * .8), 6.) * smoothstep(1.9, .6, k.y);
          float edge = 1. - smoothstep(0., .13, k.y - hem);
          gl_FragColor = vec4(c * (.035 + rim * .7 + fold * .07 + edge * .55), .95);
          #include <colorspace_fragment>
        }`,
    })
    const outline = [[0, 3.16], [0.16, 3.1], [0.42, 2.94], [0.72, 2.62], [0.86, 2.2], [0.78, 1.84], [0.86, 1.6], [1.08, 1.3], [1.16, 0.8], [1.3, 0.05]]
    const curve = new THREE.CatmullRomCurve3(outline.map(([r, y]) => new THREE.Vector3(r, y, 0)))
    const body = new THREE.Mesh(new THREE.LatheGeometry(curve.getPoints(40).map((q) => new THREE.Vector2(Math.max(0, q.x), q.y)), 72), cloth)
    this.figure.add(body)

    // Le visage : un trou noir sous la capuche, dessiné au shader
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.93, 28, 20, Math.PI / 2 - 0.88, 1.76, Math.PI / 2 - 0.82, 1.64), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true,
      vertexShader: 'varying vec2 p; void main(){ p = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float t, fear, open; uniform vec3 c; varying vec2 p;
        float in_(float d){ return 1. - smoothstep(-.012, .012, d); }
        void main(){
          float r = length(p); if (r > 1.) discard;
          float x = abs(p.x); vec2 e = vec2(x - .42, p.y - .2);
          // Colère : yeux taillés en biais. Peur : grands yeux ronds aux pupilles minuscules.
          float angry = in_(length(e * vec2(.85, 1.1)) - .27) * in_(e.y - .02 - e.x * .75);
          angry *= 1. - in_(length((e - vec2(-.02, -.09)) * vec2(2.4, 1.)) - .075);
          vec2 q = e - vec2(0., .02); float round_ = in_(length(q) - .28) * (1. - in_(length(q - vec2(sin(t * 23.), cos(t * 19.)) * .035) - .085));
          // Gueule : un sourire de scie qui s'ouvre, ou un rictus qui tremble
          float mid = -.4 + .5 * x * x, h = (.07 + .2 * open) * (1. - x * x / .5);
          float saw = abs(fract(p.x * 4.5) - .5) * 2.;
          float maw = in_(x - .68) * in_(abs(p.y - mid) - h * (.35 + .65 * saw));
          float lip = in_(x - .5) * in_(abs(p.y + .45 - .07 * sin(p.x * 17. + t * 14.)) - .045);
          float shape = mix(max(angry, maw), max(round_, lip), step(.5, fear));
          float ring = smoothstep(.86, .97, r);
          vec3 hot = mix(c, vec3(max(c.r, max(c.g, c.b))), .42) * .95;
          gl_FragColor = vec4(vec3(.004, .002, .01) + hot * shape + c * ring * .8, 1.);
          #include <colorspace_fragment>
        }`,
    }))
    face.scale.set(0.82, 1, 1); face.position.set(0, 2.2, 0.06)
    this.figure.add(face)

    const sleeve = new THREE.LatheGeometry([[0.12, 0], [0.17, 0.35], [0.24, 0.75], [0.36, 1.1]].map(([r, y]) => new THREE.Vector2(r, y)), 18).rotateX(Math.PI / 2)
    const talon = new THREE.ConeGeometry(0.06, 0.78, 6).translate(0, 0.39, 0).rotateX(Math.PI / 2)
    for (const s of [-1, 1]) {
      const shoulder = new THREE.Group(); shoulder.position.set(s * 0.85, 1.62, 0.25); this.figure.add(shoulder)
      const cuff = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.014, 6, 28), this.claw); cuff.position.z = 1.1
      shoulder.add(new THREE.Mesh(sleeve, this.sleeve), cuff)
      for (let i = 0; i < 4; i++) {
        const c = new THREE.Mesh(talon, this.claw); c.position.set((i - 1.5) * 0.13, 0.02, 1)
        c.rotation.set(0.28, (i - 1.5) * 0.2, 0); shoulder.add(c)
      }
      this.arms.push({ s, shoulder })
    }

    // Halo au sol
    const pool = new THREE.Mesh(new THREE.CircleGeometry(3, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4,
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 c; varying vec2 u; void main(){ float d = max(0., 1. - length(u)); gl_FragColor = vec4(c * d * d * .45, 1.); }',
    }))
    pool.position.y = 0.05
    this.group.add(this.figure, pool)
    this.sparks = new THREE.InstancedMesh(new THREE.OctahedronGeometry(0.1), this.spark, SPARKS)
    this.sparks.frustumCulled = false
    this.group.visible = false
  }

  update(t: number, dt: number) {
    const scared = this.mood === 'fear' || this.mood === 'eaten', on = this.group.visible
    this.u.t.value = t
    this.u.fear.value = scared ? 1 : 0
    // Sur la fin de la fuite rien ne change : la couleur dit toujours qui mange qui.
    this.u.c.value.lerp(scared ? this.blue : this.red, 1 - Math.exp(-14 * dt))
    this.claw.color.copy(this.u.c.value); this.spark.color.copy(this.u.c.value); this.sleeve.emissive.copy(this.u.c.value)
    const laugh = this.mood === 'gloat' ? Math.abs(Math.sin(t * 11)) : 0
    this.u.open.value = damp(this.u.open.value, this.mood === 'gloat' ? 0.35 + laugh * 0.65 : 0.15 + this.near * 0.85, 16, dt)

    this.figure.position.y = 0.12 + Math.sin(t * 5) * 0.09 + laugh * 0.12
    this.figure.rotation.x = damp(this.figure.rotation.x, scared ? -0.16 : this.mood === 'gloat' ? -0.1 : 0.12 + this.near * 0.22, 8, dt)
    this.figure.rotation.z = Math.sin(t * (scared ? 13 : 2.6)) * (scared ? 0.1 : 0.06)
    for (const { s, shoulder } of this.arms) {
      const swipe = Math.sin(t * 7 + s * 1.5)
      if (scared) shoulder.rotation.set(-1.25 + Math.sin(t * 19 + s) * 0.3, s * 0.35, 0)
      else if (this.mood === 'gloat') shoulder.rotation.set(-0.75 - laugh * 0.25, s * 0.75, 0)
      else shoulder.rotation.set(-0.35 - this.near * 0.45 + swipe * 0.3, s * (0.55 - this.near * 0.2), 0)
    }

    this.wait -= dt
    if (on && this.wait <= 0 && this.mood !== 'gloat') {
      this.wait = 0.035
      const b = this.bits[(this.next = (this.next + 1) % SPARKS)]
      b.p.copy(this.group.position).add(new THREE.Vector3((Math.random() - 0.5) * 2, 0.2 + Math.random() * 1.6, (Math.random() - 0.5) * 2))
      b.v.set((Math.random() - 0.5) * 0.6, 0.8 + Math.random(), (Math.random() - 0.5) * 0.6); b.life = 1
    }
    this.bits.forEach((b, i) => {
      b.life = Math.max(0, b.life - dt * 1.3); b.p.addScaledVector(b.v, dt)
      this.o.position.copy(b.p); this.o.rotation.set(t * 3 + i, t * 2, 0); this.o.scale.setScalar(Math.max(0.0001, b.life)); this.o.updateMatrix()
      this.sparks.setMatrixAt(i, this.o.matrix)
    })
    this.sparks.instanceMatrix.needsUpdate = true
  }
}
