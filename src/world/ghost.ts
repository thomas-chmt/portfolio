import * as THREE from 'three'
import { damp } from './math'

export type Mood = 'hunt' | 'fear' | 'gloat' | 'eaten'
const SPARKS = 28

/** Le fantôme du tunnel, façon borne d'arcade : dôme rouge, grands yeux, bas en vagues. Bleu et bouche en zigzag quand il a peur. */
export class Ghost {
  readonly group = new THREE.Group()
  /** Braises laissées derrière lui, en coordonnées du monde. */
  readonly sparks: THREE.InstancedMesh
  mood: Mood = 'hunt'
  /** 0 à 1 : à quel point il est près de sa proie. */
  near = 0
  /** Croqué : il ne reste que les yeux. */
  eyes = false
  /** La peur s'achève : il clignote. */
  flash = false
  private body!: THREE.Mesh

  private u = { t: { value: 0 }, c: { value: new THREE.Color() }, fear: { value: 0 } }
  private figure = new THREE.Group()
  private calm = new THREE.Group()
  private scared = new THREE.Group()
  private pupils: THREE.Mesh[] = []
  private spark = new THREE.MeshBasicMaterial()
  private bits = Array.from({ length: SPARKS }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), life: 0 }))
  private next = 0
  private wait = 0
  private o = new THREE.Object3D()
  private blue = new THREE.Color(0.012, 0.03, 0.8)
  private white = new THREE.Color(0.75, 0.78, 0.95)

  constructor(private tint = new THREE.Color(0.62, 0.002, 0.006)) {
    const skin = new THREE.ShaderMaterial({
      uniforms: this.u, side: THREE.DoubleSide,
      vertexShader: `uniform float t, fear; varying vec3 n, v, q;
        void main(){
          vec3 p = position; q = p;
          p.xz *= 1. + smoothstep(1., 0., p.y) * .05 * sin(atan(p.x, p.z) * 6. - t * 9.);
          p.x += fear * sin(t * 42.) * .03;
          vec4 m = modelViewMatrix * vec4(p, 1.);
          n = normalize(normalMatrix * normal); v = normalize(-m.xyz); gl_Position = projectionMatrix * m;
        }`,
      fragmentShader: `uniform float t; uniform vec3 c; varying vec3 n, v, q;
        void main(){
          // Six pieds ronds qui ondulent, séparés par des creux
          float hem = .46 * (1. - abs(cos(atan(q.x, q.z) * 3. - t * 3.)));
          if (q.y < hem) discard;
          if (!gl_FrontFacing) { gl_FragColor = vec4(c * .12, 1.); }
          else {
            vec3 N = normalize(n); float light = .62 + .38 * dot(N, normalize(vec3(-.35, .75, .55)));
            float rim = pow(1. - max(0., dot(N, normalize(v))), 3.);
            gl_FragColor = vec4(c * (light + rim * .9), 1.);
          }
          #include <colorspace_fragment>
        }`,
    })
    const R = 1.2, top = 1.75, profile = [new THREE.Vector2(R, 0), new THREE.Vector2(R, 0.5), new THREE.Vector2(R, 1)]
    for (let i = 0; i <= 24; i++) { const a = (i / 24) * Math.PI / 2; profile.push(new THREE.Vector2(Math.max(0, Math.cos(a) * R), top + Math.sin(a) * R)) }
    this.body = new THREE.Mesh(new THREE.LatheGeometry(profile, 48), skin)
    this.figure.add(this.body, this.calm, this.scared)

    // Colère : grands yeux blancs, pupilles bleues qui suivent la proie
    const ball = new THREE.SphereGeometry(1, 24, 18), white = new THREE.MeshBasicMaterial({ color: 0xc4c8d8 }), iris = new THREE.MeshBasicMaterial({ color: 0x0a14a0 })
    const peach = new THREE.MeshBasicMaterial({ color: 0xffc9a0 })
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(ball, white); eye.position.set(s * 0.47, 1.98, 0.98); eye.scale.set(0.33, 0.44, 0.2); eye.rotation.y = s * 0.42
      const pupil = new THREE.Mesh(ball, iris); pupil.scale.set(0.17, 0.22, 0.1); this.pupils.push(pupil)
      this.calm.add(eye, pupil)
      // Peur : deux petits yeux ronds
      const dot = new THREE.Mesh(ball, peach); dot.position.set(s * 0.36, 2.08, 1.12); dot.scale.setScalar(0.14); this.scared.add(dot)
    }
    // Peur : la bouche en zigzag, plaquée sur le corps
    const zig = Array.from({ length: 7 }, (_, i) => { const a = (i - 3) * 0.2; return new THREE.Vector3(Math.sin(a) * 1.22, 1.38 + (i % 2 ? 0.1 : -0.1), Math.cos(a) * 1.22) })
    for (let i = 0; i < 6; i++) this.scared.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.LineCurve3(zig[i], zig[i + 1]), 1, 0.055, 8), peach))
    for (const z of zig) { const m = new THREE.Mesh(ball, peach); m.position.copy(z); m.scale.setScalar(0.055); this.scared.add(m) }

    // Halo au sol
    const pool = new THREE.Mesh(new THREE.CircleGeometry(3, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
      uniforms: this.u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4,
      vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: 'uniform vec3 c; varying vec2 u; void main(){ float d = max(0., 1. - length(u)); gl_FragColor = vec4(c * d * d * 1.8, 1.); }',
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
    this.u.c.value.lerp(scared ? (this.flash ? this.white : this.blue) : this.tint, 1 - Math.exp(-(this.flash ? 40 : 14) * dt))
    this.body.visible = !this.eyes
    this.spark.color.copy(this.u.c.value).multiplyScalar(4)
    this.calm.visible = !scared; this.scared.visible = scared
    const laugh = this.mood === 'gloat' ? Math.abs(Math.sin(t * 11)) : 0
    this.figure.position.y = 0.12 + Math.sin(t * 5) * 0.09 + laugh * 0.12
    this.figure.rotation.x = damp(this.figure.rotation.x, scared ? -0.16 : this.mood === 'gloat' ? -0.1 : 0.12 + this.near * 0.22, 8, dt)
    this.figure.rotation.z = Math.sin(t * (scared ? 13 : 2.6)) * (scared ? 0.1 : 0.06)
    // Le regard balaie le tunnel, puis se fixe sur le joueur quand il approche ; il baisse les yeux pour jubiler
    const look = Math.sin(t * 2.3) * 0.09 * (1 - this.near)
    this.pupils.forEach((p, i) => p.position.set((i ? 0.47 : -0.47) + (i ? -1 : 1) * 0.04 * this.near + look, 1.96 - (this.mood === 'gloat' ? 0.14 : 0.05 * this.near), 1.13))

    this.wait -= dt
    if (on && !this.eyes && this.wait <= 0 && this.mood !== 'gloat') {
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
