import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'

/** Rendu avec halo néon. La qualité baisse d'un cran si la machine ne suit pas. */
export class NeonRenderer {
  private composer: EffectComposer
  private slow = 0
  private level = 0
  private mean = 1 / 60
  private before = 0
  private trial = 0
  private locked = false
  private readonly ratios: number[]

  constructor(private renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const phone = matchMedia('(pointer: coarse)').matches
    this.ratios = phone ? [1.25, 1, 0.8] : [1.5, 1, 0.75]
    this.composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: phone ? 2 : 4 }))
    this.composer.addPass(new RenderPass(scene, camera))
    this.composer.addPass(new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.55, 0.85))
    this.composer.addPass(new OutputPass())
  }

  resize(w = innerWidth, h = innerHeight) {
    const ratio = Math.min(devicePixelRatio, this.ratios[this.level])
    this.renderer.setPixelRatio(ratio); this.renderer.setSize(w, h)
    this.composer.setPixelRatio(ratio); this.composer.setSize(w, h)
  }

  render(dt = 0) {
    this.composer.render(dt)
    // Deux secondes nettement sous 45 i/s : on réduit la résolution, puis on vérifie que ça a servi.
    // Sinon c'est le navigateur qui bride la cadence, et on rend la netteté.
    if (this.locked) return
    this.mean += (dt - this.mean) * 0.03
    if (this.trial > 0) {
      this.trial -= dt
      if (this.trial <= 0 && this.mean > this.before * 0.88) { this.level--; this.locked = true; this.resize() }
      return
    }
    this.slow = dt > 1 / 45 ? this.slow + dt : Math.max(0, this.slow - dt * 2)
    if (this.slow > 2 && this.level < 2) { this.before = this.mean; this.level++; this.slow = 0; this.trial = 3; this.resize() }
  }
}
