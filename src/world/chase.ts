import * as THREE from 'three'
import type { BikePhysics } from '../bike/physics'
import { TUNNEL } from './layout'
import { Ghost } from './ghost'
import { clamp, damp } from './math'
import { glow, glowMat, NEON } from './neon'

type Phase = 'idle' | 'charge' | 'flee' | 'gloat' | 'done'
const ax = (TUNNEL.a[0] + TUNNEL.a[1]) / 2, bx = (TUNNEL.b[0] + TUNNEL.b[1]) / 2, cz = (TUNNEL.z[0] + TUNNEL.z[1]) / 2, mouth = -20
const LEG = mouth - cz, MID = bx - ax
/** Longueur du parcours, d'une bouche à l'autre. */
const LENGTH = LEG * 2 + MID

/** Point du tunnel à la distance `s` de la bouche rouge. */
function point(s: number, out: THREE.Vector3) {
  if (s < LEG) return out.set(ax, 0, mouth - s)
  if (s < LEG + MID) return out.set(ax + s - LEG, 0, cz)
  return out.set(bx, 0, cz + (s - LEG - MID))
}
function progress(x: number, z: number) {
  if (Math.abs(z - cz) < 3.2 && x > ax - 1 && x < bx + 1) return LEG + clamp(x - ax, 0, MID)
  return x < (ax + bx) / 2 ? clamp(mouth - z, 0, LEG) : LEG + MID + clamp(z - cz, 0, LEG)
}
const inTunnel = (b: BikePhysics) => b.y < 2.5 && b.z < mouth - 0.6 && b.z > TUNNEL.z[0] - 0.5 && b.x > TUNNEL.a[0] - 0.5 && b.x < TUNNEL.b[1] + 0.5

/**
 * La poursuite du tunnel. Après le premier virage un fantôme fonce sur le joueur ;
 * une grosse pastille l'attend avant l'impact : le fantôme bleuit, fait demi-tour, et on le rattrape.
 */
export class GhostChase {
  readonly group = new THREE.Group()
  inside = false
  phase: Phase = 'idle'
  onEat: (big: boolean) => void = () => {}
  onEnter: (on: boolean) => void = () => {}
  onPhase: (p: 'charge' | 'flee' | 'caught' | 'hit') => void = () => {}

  private forward = true
  private s = 0
  private pelletAt = 0
  private time = 0
  private pop = 0
  private power: THREE.Mesh
  private ghost = new Ghost()
  private swallow = 0
  private burst: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>
  private dots: THREE.InstancedMesh
  private path: THREE.Vector3[] = []
  private eaten: number[]
  private o = new THREE.Object3D()
  private p = new THREE.Vector3()
  private q = new THREE.Vector3()

  constructor() {
    for (let s = 2; s < LENGTH - 1; s += 2.2) this.path.push(point(s, new THREE.Vector3()).setY(0.75))
    this.eaten = this.path.map(() => -99)
    this.dots = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), glowMat(0xffe9b0, 1.6), this.path.length)
    this.dots.frustumCulled = false
    this.power = new THREE.Mesh(new THREE.SphereGeometry(0.5, 20, 16), glowMat(NEON.acid, 2.2))
    this.power.visible = false

    this.burst = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), new THREE.MeshBasicMaterial({ color: glow(0x3a6bff, 1.6), wireframe: true, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }))
    this.burst.visible = false
    this.group.add(this.dots, this.power, this.ghost.group, this.ghost.sparks, this.burst)
  }

  private end(phase: Phase) {
    this.phase = phase
    this.ghost.group.visible = this.power.visible = false
    this.ghost.group.scale.setScalar(1)
    this.swallow = 0
  }

  update(b: BikePhysics, dt: number) {
    this.time += dt
    const now = b.crashed <= 0 && inTunnel(b)
    if (now !== this.inside) {
      this.inside = now
      if (now) this.forward = b.x < (ax + bx) / 2
      this.end('idle')
      this.onEnter(now)
    }
    // Avancée depuis la bouche par laquelle on est entré
    const raw = progress(b.x, b.z), me = this.forward ? raw : LENGTH - raw
    const at = (s: number, out: THREE.Vector3) => point(this.forward ? s : LENGTH - s, out)

    if (now) {
      if (this.phase === 'idle' && me > LEG + 3 && me < LENGTH * 0.5) {
        this.phase = 'charge'
        this.pelletAt = me + 17; this.s = me + 44
        this.ghost.mood = 'hunt'
        this.ghost.group.visible = this.power.visible = true
        at(this.pelletAt, this.power.position).setY(0.95)
        this.onPhase('charge')
      } else if (this.phase === 'charge') {
        this.s -= 9 * dt
        if (me > this.pelletAt - 1.2) {
          this.phase = 'flee'
          this.power.visible = false
          this.s = Math.max(this.s, me + 5)
          this.ghost.mood = 'fear'
          this.onEat(true); this.onPhase('flee')
        } else if (this.s - me < 1.9) {
          this.phase = 'gloat'; this.ghost.mood = 'gloat'; this.power.visible = false
          this.onPhase('hit')
        }
      } else if (this.phase === 'flee') {
        this.s += 6.8 * dt
        if (this.s - me < 1.9) {
          this.phase = 'done'; this.ghost.mood = 'eaten'; this.swallow = 1
          this.onPhase('caught')
        } else if (this.s > LENGTH) this.end('done')
      }
    }

    const g = this.ghost.group
    if (g.visible) {
      if (this.phase === 'gloat') this.s = damp(this.s, me + 3.1, 5, dt)
      if (this.swallow > 0) {
        // Avalé : il s'étire et disparaît dans la gueule du joueur
        this.swallow -= dt * 3.2
        const k = Math.max(0, this.swallow)
        g.position.lerp(this.p.set(b.x, b.y + 0.6, b.z), 1 - Math.exp(-14 * dt))
        g.scale.set(k, k * (1 + (1 - k) * 0.8), k)
        if (k <= 0) { g.visible = false; this.pop = 1 }
      } else {
        // Il fait toujours face au joueur : il charge de face, et s'enfuit à reculons en le fixant.
        at(this.s, this.p); at(this.s - 0.8, this.q)
        g.position.set(damp(g.position.x, this.p.x, 14, dt), this.p.y, damp(g.position.z, this.p.z, 14, dt))
        if (g.position.distanceTo(this.p) > 8) g.position.copy(this.p)
        g.rotation.y = Math.atan2(this.q.x - this.p.x, this.q.z - this.p.z)
      }
    }
    this.ghost.near = clamp(1 - (this.s - me - 3) / 16, 0, 1)
    this.ghost.update(this.time, dt)
    this.power.scale.setScalar(1 + Math.sin(this.time * 8) * 0.16)
    this.pop = Math.max(0, this.pop - dt * 1.8)
    this.burst.visible = this.pop > 0
    if (this.burst.visible) this.burst.position.set(b.x, b.y + 1.3, b.z)
    this.burst.scale.setScalar(0.8 + (1 - this.pop) * 3.4); this.burst.material.opacity = this.pop

    this.path.forEach((p, i) => {
      if (now && this.time - this.eaten[i] > 8 && Math.hypot(p.x - b.x, p.z - b.z) < 1.5) { this.eaten[i] = this.time; this.onEat(false) }
      this.o.position.copy(p); this.o.scale.setScalar(clamp((this.time - this.eaten[i] - 8) * 2, 0.0001, 1)); this.o.updateMatrix()
      this.dots.setMatrixAt(i, this.o.matrix)
    })
    this.dots.instanceMatrix.needsUpdate = true
  }
}
