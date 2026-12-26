import * as THREE from 'three'
import { PORTALS } from './layout'
import { glow } from './neon'
import { groundHeight } from './world'

/** Les portails du mur de la place : chacun montre en direct l'endroit où il mène. */
export class Portals {
  readonly group = new THREE.Group()
  private views: { rt: THREE.WebGLRenderTarget; cam: THREE.PerspectiveCamera; x: number; ring: THREE.Object3D }[] = []
  private wait = 0
  private first = 2

  constructor() {
    const colors = [0x2f9fff, 0xff8a1e]
    PORTALS.gates.forEach((g, i) => {
      const rt = new THREE.WebGLRenderTarget(384, 640, { type: THREE.HalfFloatType, samples: 2 })
      const cam = new THREE.PerspectiveCamera(62, 384 / 640, 0.3, 1200)
      const { x, z, yaw } = g.to, y = groundHeight(x, z)
      cam.position.set(x - Math.sin(yaw) * 3, y + 2.6, z - Math.cos(yaw) * 3)
      cam.lookAt(x + Math.sin(yaw) * 14, y - 0.5, z + Math.cos(yaw) * 14)

      const o = new THREE.Group(); o.position.set(g.x, 2.5, PORTALS.z + 0.05); this.group.add(o)
      const window = new THREE.Mesh(new THREE.CircleGeometry(1, 48).scale(1.45, 2.3, 1), new THREE.MeshBasicMaterial({ map: rt.texture, color: new THREE.Color(1.25, 1.25, 1.25), fog: false }))
      const ring = new THREE.Group(); ring.position.z = 0.04; o.add(window, ring)
      for (const [r, w, p] of [[1.02, 0.075, 2.6], [1.13, 0.03, 1.4]]) {
        const t = new THREE.Mesh(new THREE.TorusGeometry(1, w, 8, 64), new THREE.MeshBasicMaterial({ color: glow(colors[i], p) }))
        t.scale.set(1.45 * r, 2.3 * r, 1); ring.add(t)
      }
      // Reflet coloré au sol, pour les repérer de loin
      const c = new THREE.Color(colors[i])
      const floor = new THREE.Mesh(new THREE.CircleGeometry(3.4, 40).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({
        transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4, uniforms: { c: { value: c } },
        vertexShader: 'varying vec2 u; void main(){ u = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
        fragmentShader: 'uniform vec3 c; varying vec2 u; void main(){ float d = max(0., 1. - length(u)); gl_FragColor = vec4(c * d * d * 1.1, 1.); }',
      }))
      floor.position.set(0, -2.45, 2.6); floor.scale.set(0.9, 1, 0.75); o.add(floor)
      this.views.push({ rt, cam, x: g.x, ring })
    })
  }

  /** Une vue au départ, puis un rafraîchissement régulier quand on est à portée de regard. */
  update(renderer: THREE.WebGLRenderer, scene: THREE.Scene, bike: THREE.Vector3, t: number, dt: number) {
    for (const v of this.views) v.ring.scale.setScalar(1 + Math.sin(t * 3 + v.x) * 0.02)
    this.wait -= dt
    const near = bike.z > PORTALS.z && bike.z < 25 && bike.y < 8
    if (this.first <= 0 && (!near || this.wait > 0)) return
    this.wait = 0.25
    const v = this.first > 0 ? this.views[--this.first] : this.views.reduce((a, b) => (Math.abs(a.x - bike.x) < Math.abs(b.x - bike.x) ? a : b))
    const shadows = renderer.shadowMap.autoUpdate
    renderer.shadowMap.autoUpdate = false
    renderer.setRenderTarget(v.rt); renderer.render(scene, v.cam); renderer.setRenderTarget(null)
    renderer.shadowMap.autoUpdate = shadows
  }
}
