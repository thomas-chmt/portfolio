import * as THREE from 'three'
import type { BikePhysics } from './bike/physics'
import { clamp, damp, lerp, wrapAngle } from './world/math'
import { ceilingHeight, groundHeight, insideSolid } from './world/world'

/** Cadrages disponibles (touche C) : distance, hauteur, avance du regard, hauteur du regard. */
const VIEWS = {
  high: { dist: 8.6, height: 6.4, ahead: 2.6, look: 0.6 },
  close: { dist: 4.6, height: 2.2, ahead: 1.5, look: 1.15 },
}

/** Replis [distance, hauteur] si un mur masque le vélo : on passe d'abord par-dessus, puis on se rapproche. */
const FALLBACKS = [[1, 1], [1, 1.4], [0.75, 1.5], [0.5, 1.5], [0.3, 1.45], [0.15, 1.4], [0.06, 1.3]]

export class ChaseCamera {
  readonly camera = new THREE.PerspectiveCamera(55, 1, 0.3, 1200)
  private view: keyof typeof VIEWS = 'high'
  private yaw = 0
  private dist = 8
  private height = 6
  private baseY = 0
  private look = new THREE.Vector3()
  /** Décalage à la souris : angle autour du vélo, inclinaison, zoom. */
  private orbit = { yaw: 0, pitch: 0, zoom: 1 }
  private dragging = false
  private idle = 0
  private side = 0
  /** Léger trois-quarts demandé par le jeu (la boule du tunnel montre sa gueule). */
  swing = 0
  /** Taille du rider : géant, on recule. */
  size = 1
  private sized = 1
  private turned = 0
  /** 0 à 1 : gros plan de profil pour la scène de mort. */
  drama = 0
  private zoomed = 0
  /** Vrai face à un écran géant : la caméra descend et relève la tête pour le montrer en entier. */
  gaze = false
  private gazed = 0
  /** Vrai sous l'hélicoptère : on recule et on descend, pour voir la machine et la vallée. */
  aloft = false
  private lofted = 0
  /** Vrai en monoplace : la caméra suit la route de près, sans se soucier du relief (elle passe dans les tunnels). */
  race = false
  /** Part de la distance réellement utilisée (1 = aucun obstacle). */
  private pull = 1

  /** Glisser pour tourner autour du vélo, molette pour zoomer. */
  attach(el: HTMLElement) {
    el.style.cursor = 'grab'
    el.style.touchAction = 'none'
    el.addEventListener('pointerdown', (e) => {
      if (!e.isPrimary) return
      this.dragging = true
      el.setPointerCapture(e.pointerId)
      el.style.cursor = 'grabbing'
    })
    el.addEventListener('pointermove', (e) => {
      if (!this.dragging || !e.isPrimary) return
      this.orbit.yaw = wrapAngle(this.orbit.yaw - e.movementX * 0.006)
      this.orbit.pitch = clamp(this.orbit.pitch + e.movementY * 0.005, -1.2, 1.2)
    })
    const stop = () => { this.dragging = false; this.idle = 0; el.style.cursor = 'grab' }
    el.addEventListener('pointerup', stop)
    el.addEventListener('pointercancel', stop)
    el.addEventListener('contextmenu', (e) => e.preventDefault())
    el.addEventListener('wheel', (e) => {
      e.preventDefault()
      this.orbit.zoom = clamp(this.orbit.zoom * Math.exp(e.deltaY * 0.001), 0.5, 2.4)
    }, { passive: false })
  }

  toggleView() {
    this.view = this.view === 'high' ? 'close' : 'high'
  }

  snap(p: BikePhysics) {
    const v = VIEWS[this.view]
    this.yaw = p.yaw
    if (!this.dragging) this.orbit.yaw = this.orbit.pitch = 0
    this.dist = v.dist
    this.height = v.height
    this.baseY = p.y
    this.look.set(p.x, p.y + v.look, p.z)
    this.update(p, new THREE.Vector3(p.x, p.y, p.z), 1)
  }

  /** Le vélo est-il visible depuis ce point ? */
  private clear(pos: THREE.Vector3, sx: number, sz: number, dist: number, height: number) {
    const from = pos.y + 1.2
    for (let i = 1; i <= 16; i++) {
      const t = i / 16
      if (insideSolid(pos.x + sx * dist * t, lerp(from, pos.y + height, t), pos.z + sz * dist * t, 0.25)) return false
    }
    return true
  }

  /** Choisit le cadrage : le plus large qui voit le vélo, en passant sous les plafonds s'il y en a. */
  private frame(pos: THREE.Vector3, sx: number, sz: number, d: number, h: number): number[] {
    if (this.clear(pos, sx, sz, d, h)) return FALLBACKS[0]
    let roof = Infinity
    for (const t of [0, 0.35, 0.7, 1]) roof = Math.min(roof, ceilingHeight(pos.x + sx * d * t, pos.z + sz * d * t, pos.y + 1.7))
    const low = (roof - pos.y - 0.6) / h
    if (low < 1) for (const k of [1, 0.75, 0.5, 0.3]) if (this.clear(pos, sx, sz, d * k, h * low)) return [k, low]
    return FALLBACKS.find(([kd, kh]) => this.clear(pos, sx, sz, d * kd, h * kh)) ?? FALLBACKS[FALLBACKS.length - 1]
  }

  private follow(p: BikePhysics, pos: THREE.Vector3, dt: number) {
    const near = this.view === 'close', v = Math.abs(p.speed)
    // En dérapage, elle suit la trajectoire plus que le nez : on voit la voiture de travers
    this.yaw += wrapAngle(p.yaw - p.slip * 0.75 - this.yaw) * (1 - Math.exp(-7 * dt))
    this.idle += dt
    if (!this.dragging && this.idle > 0.6 && v > 2) { this.orbit.yaw = damp(this.orbit.yaw, 0, 3, dt); this.orbit.pitch = damp(this.orbit.pitch, 0, 3, dt) }
    const a = this.yaw + this.orbit.yaw, sx = -Math.sin(a), sz = -Math.cos(a), back = Math.min(7.4, (near ? 4.7 : 7) * clamp(this.orbit.zoom, 0.7, 1.2)), up = clamp((near ? 1.7 : 2.7) + this.orbit.pitch * 3, 0.8, 6)
    this.baseY = pos.y - Math.tan(p.pitch) * back * Math.cos(this.orbit.yaw)
    this.camera.position.set(pos.x + sx * back, this.baseY + up, pos.z + sz * back)
    this.look.set(pos.x - sx * 7, pos.y + Math.tan(p.pitch) * 7 * Math.cos(this.orbit.yaw) + 0.9, pos.z - sz * 7)
    this.camera.lookAt(this.look)
    this.camera.fov = damp(this.camera.fov, 58 + clamp(v / 50, 0, 1) * 20, 4, dt)
    this.camera.updateProjectionMatrix()
    this.dist = back; this.height = up; this.pull = 1
  }

  update(p: BikePhysics, pos: THREE.Vector3, dt: number) {
    if (this.race) return this.follow(p, pos, dt)
    const view = VIEWS[this.view]
    const v = p.grounded ? Math.abs(p.speed) : Math.hypot(p.vx, p.vz)
    // En l'air on suit la trajectoire, pas la rotation du vélo.
    const heading = !p.grounded && p.airTime > 0.2 && v > 1 ? Math.atan2(p.vx, p.vz) : p.yaw - (p.skis ? 0 : p.slip * 0.75)
    this.yaw += wrapAngle(heading - this.yaw) * (1 - Math.exp(-3.6 * dt))

    // Souris relâchée : la vue revient derrière le vélo dès qu'on roule, et reste libre à l'arrêt.
    this.idle += dt
    if (!this.dragging && this.idle > 0.9 && v > 2) {
      this.orbit.yaw = damp(this.orbit.yaw, 0, 2.6, dt)
      this.orbit.pitch = damp(this.orbit.pitch, 0, 2.6, dt)
    }
    // Dans le looping, la caméra passe sur le côté : derrière, le ruban cacherait le vélo.
    this.side = damp(this.side, p.loop >= 0 ? 1 : 0, 5, dt)
    const angle = this.yaw + this.orbit.yaw + this.side * 1.2 + (this.turned = damp(this.turned, lerp(this.swing, 0.75, this.drama), this.drama ? 5 : 3, dt))
    const sx = -Math.sin(angle), sz = -Math.cos(angle)

    this.gazed = damp(this.gazed, this.gaze ? 1 : 0, 2.6, dt)
    this.lofted = damp(this.lofted, this.aloft ? 1 : 0, 2, dt)
    const baseD = this.lofted * 6.5 + lerp(view.dist + Math.min(v, 34) * 0.16, 11 * clamp(1.05 / this.camera.aspect, 1, 1.9), this.gazed), baseH = lerp(lerp(view.height + Math.min(v, 34) * 0.05, 3.2, this.gazed), 4.6, this.lofted)
    this.zoomed = damp(this.zoomed, this.drama, dt >= 1 ? 99 : 5, dt)
    this.sized = damp(this.sized, 1 + (this.size - 1) * 0.6, 3, dt)
    const radius = Math.hypot(baseD, baseH) * this.sized * lerp(this.orbit.zoom, 0.52, this.zoomed)
    const tilt = clamp(Math.atan2(baseH, baseD) + this.orbit.pitch, 0.06, 1.45)
    const wantD = radius * Math.cos(tilt), wantH = radius * Math.sin(tilt)
    const [kd, kh] = this.frame(pos, sx, sz, wantD, wantH)
    const quick = this.dragging ? 18 : 2.5
    this.dist = damp(this.dist, wantD * kd, wantD * kd < this.dist ? Math.max(10, quick) : quick, dt)
    this.height = damp(this.height, wantH * kh, wantH * kh > this.height ? Math.max(10, quick) : quick, dt)
    this.baseY = damp(this.baseY, pos.y, 8, dt)

    let cx = pos.x + sx * this.dist, cz = pos.z + sz * this.dist
    let cy = this.baseY + this.height
    const ground = groundHeight(cx, cz, cy, 0.3) + 0.7
    if (ground - cy > 3) {
      // Encore dans un immeuble : on ne monte pas sur le toit, on se rapproche tout de suite.
      this.dist = wantD * kd
      cx = pos.x + sx * this.dist; cz = pos.z + sz * this.dist
    } else cy = Math.max(cy, ground)
    // Un obstacle entre la caméra et le vélo : on se rapproche vite, on recule doucement.
    const hy = pos.y + 1.2
    let free = 1
    for (let k = 2; k <= 20; k++) {
      const t = k / 20
      if (insideSolid(lerp(pos.x, cx, t), lerp(hy, cy, t), lerp(pos.z, cz, t), 0.12)) { free = Math.max(0.12, (k - 1.5) / 20); break }
    }
    this.pull = dt >= 1 ? free : damp(this.pull, free, free < this.pull ? 28 : 2.5, dt)
    cx = lerp(pos.x, cx, this.pull); cy = lerp(hy, cy, this.pull); cz = lerp(pos.z, cz, this.pull)
    // Dernier garde-fou : jamais dans un mur ni dans un plafond, on glisse vers le vélo.
    for (let i = 0; i < 12 && insideSolid(cx, cy, cz, 0.3); i++) {
      cx = lerp(cx, pos.x, 0.16); cz = lerp(cz, pos.z, 0.16); cy = lerp(cy, pos.y + 1.6, 0.16)
    }
    this.camera.position.set(cx, cy, cz)

    const ahead = view.ahead * Math.min(1, this.dist / view.dist)
    this.look.set(pos.x - sx * ahead, damp(this.look.y, pos.y + lerp(view.look, 2.5, this.gazed) + this.zoomed * 0.75 + this.lofted * 2.4, 11, dt), pos.z - sz * ahead)
    this.camera.lookAt(this.look)
    // Devant un écran, si un mur empêche de reculer (téléphone en portrait), on élargit le champ
    const blocked = clamp(2 * (1 - (this.dist * this.pull) / wantD), 0, 1)
    this.camera.fov = damp(this.camera.fov, 55 + clamp(v - 6, 0, 12) * 1.1 + clamp(v - 34, 0, 38) * 0.55 + 23 * this.gazed * blocked, 4, dt)
    this.camera.updateProjectionMatrix()
  }
}
