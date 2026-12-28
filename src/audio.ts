import { TUNING, type BikePhysics } from './bike/physics'
import { clamp } from './world/math'
import { onPiste, SNOW } from './world/snow-ground'
import { load, save } from './storage'

/** Tous les sons sont synthétisés : aucun fichier à charger. */
class Sound {
  private ctx: AudioContext | null = null
  private out!: GainNode
  private noise!: AudioBuffer
  private roll!: { gain: GainNode; filter: BiquadFilterNode }
  private wind!: { gain: GainNode; filter: BiquadFilterNode }
  private rain!: GainNode
  private tyre!: { gain: GainNode; filter: BiquadFilterNode }
  private blades!: { gain: GainNode; filter: BiquadFilterNode }
  private chop = 0
  private engine!: { gain: GainNode; tones: OscillatorNode[]; filter: BiquadFilterNode }
  private click = 0
  private paused = false
  muted = load('muted', false)

  /** Les navigateurs n'autorisent le son qu'après un geste de l'utilisateur. */
  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended' && !document.hidden && !this.paused) void this.ctx.resume(); return }
    const ctx = (this.ctx = new AudioContext())
    this.out = ctx.createGain()
    this.out.gain.value = this.muted ? 0 : 0.6
    const limiter = ctx.createDynamicsCompressor()
    this.out.connect(limiter).connect(ctx.destination)
    this.noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate)
    const d = this.noise.getChannelData(0)
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1
    this.roll = this.layer('lowpass', 300)
    this.wind = this.layer('bandpass', 700)
    this.tyre = this.layer('bandpass', 1500)
    this.blades = this.layer('lowpass', 210)
    this.tyre.filter.Q.value = 7
    this.ambience()
    this.engine = this.motor()
    document.addEventListener('visibilitychange', () => void (document.hidden || this.paused ? ctx.suspend() : ctx.resume()))
  }

  /** Coupe le son du monde pendant qu'un jeu est ouvert. */
  pause(on: boolean) {
    this.paused = on
    if (this.ctx) void (on ? this.ctx.suspend() : this.ctx.resume())
  }

  /** Pluie continue et nappe grave, très bas dans le mixage. */
  private ambience() {
    const ctx = this.ctx!, t = ctx.currentTime
    this.rain = this.layer('highpass', 2600).gain
    this.rain.gain.setTargetAtTime(0.022, t, 1.5)
    this.layer('lowpass', 420).gain.gain.setTargetAtTime(0.05, t, 1.5)
    const pad = ctx.createBiquadFilter(), gain = ctx.createGain(), lfo = ctx.createOscillator(), sweep = ctx.createGain()
    pad.type = 'lowpass'; pad.frequency.value = 340; pad.Q.value = 3
    lfo.frequency.value = 0.06; sweep.gain.value = 170
    lfo.connect(sweep).connect(pad.frequency); lfo.start()
    gain.gain.value = 0; gain.gain.setTargetAtTime(0.045, t, 3)
    for (const f of [55, 55.3, 82.4, 110.4, 130.8]) {
      const o = ctx.createOscillator()
      o.type = 'sawtooth'; o.frequency.value = f; o.connect(pad); o.start()
    }
    pad.connect(gain).connect(this.out)
  }

  /** Le moteur de la monoplace, muet tant qu'on est à vélo. */
  private motor() {
    const ctx = this.ctx!, filter = ctx.createBiquadFilter(), gain = ctx.createGain()
    filter.type = 'lowpass'; filter.frequency.value = 900; filter.Q.value = 2; gain.gain.value = 0
    const tones = [1, 1.5, 2.01].map((k) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = 80 * k; o.connect(filter); o.start(); return o })
    filter.connect(gain).connect(this.out)
    return { gain, tones, filter }
  }

  toggle() {
    this.muted = !this.muted
    save('muted', this.muted)
    if (this.ctx) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.6, this.ctx.currentTime, 0.03)
    return this.muted
  }

  /** Les pales de l'hélicoptère, de 0 (loin) à 1 (dessous). */
  chopper(near: number, dt: number) {
    if (!this.ctx) return
    this.chop = (this.chop + dt * 11) % 1
    this.blades.gain.gain.setTargetAtTime(near * near * (this.chop < 0.4 ? 0.62 : 0.12), this.ctx.currentTime, 0.014)
  }

  private layer(type: BiquadFilterType, freq: number) {
    const src = this.ctx!.createBufferSource()
    src.buffer = this.noise; src.loop = true
    const filter = this.ctx!.createBiquadFilter(), gain = this.ctx!.createGain()
    filter.type = type; filter.frequency.value = freq; gain.gain.value = 0
    src.connect(filter).connect(gain).connect(this.out)
    src.start()
    return { gain, filter }
  }

  private burst(freq: number, length: number, volume: number, type: BiquadFilterType = 'lowpass', delay = 0) {
    if (!this.ctx) return
    const t = this.ctx.currentTime + delay
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain()
    src.buffer = this.noise
    f.type = type; f.frequency.value = freq
    g.gain.setValueAtTime(volume, t); g.gain.exponentialRampToValueAtTime(0.001, t + length)
    src.connect(f).connect(g).connect(this.out)
    src.start(t, Math.random()); src.stop(t + length)
  }
  private tone(from: number, to: number, length: number, volume: number, type: OscillatorType = 'sine', delay = 0) {
    if (!this.ctx) return
    const t = this.ctx.currentTime + delay
    const o = this.ctx.createOscillator(), g = this.ctx.createGain()
    o.type = type
    o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + length)
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(volume, t + 0.008); g.gain.exponentialRampToValueAtTime(0.001, t + length)
    o.connect(g).connect(this.out)
    o.start(t); o.stop(t + length)
  }

  land(impact: number) { this.burst(240, 0.18, clamp(impact, 0.1, 1) * 0.9); this.tone(95, 45, 0.16, clamp(impact, 0.1, 1) * 0.5) }
  crash() {
    this.burst(900, 0.4, 0.8); this.tone(120, 35, 0.35, 0.7)
    for (const [d, f] of [[0.12, 1900], [0.3, 1400], [0.44, 2300], [0.8, 1100]]) { this.tone(f, f * 0.8, 0.12, 0.1, 'triangle', d); this.burst(f, 0.1, 0.25, 'bandpass', d) }
  }
  /** Deux carrosseries qui se touchent. */
  clash(force: number) {
    const k = Math.min(1, 0.25 + force / 14)
    this.burst(700, 0.16, 0.7 * k); this.tone(150, 48, 0.2, 0.55 * k); this.burst(3400, 0.22, 0.4 * k, 'bandpass', 0.01)
    for (const f of [1480, 2210, 2960]) this.tone(f, f * 0.86, 0.14, 0.07 * k, 'triangle', 0.01)
  }
  hop() { this.burst(1200, 0.1, 0.16, 'bandpass') }
  bounce() { this.tone(130, 520, 0.38, 0.4); this.tone(260, 780, 0.3, 0.12, 'triangle') }
  boost() { this.burst(1500, 0.6, 0.35, 'bandpass'); this.tone(180, 720, 0.45, 0.14, 'sawtooth') }
  portal() { this.tone(880, 160, 0.4, 0.2); this.tone(240, 960, 0.4, 0.12, 'triangle', 0.05) }
  private chompUp = false
  chomp(big: boolean) {
    if (big) { for (let i = 0; i < 6; i++) this.tone(300 + i * 90, 700 + i * 90, 0.09, 0.14, 'square', i * 0.07); return }
    this.chompUp = !this.chompUp
    this.tone(this.chompUp ? 260 : 520, this.chompUp ? 520 : 260, 0.08, 0.09, 'square')
  }
  ghost(p: 'charge' | 'flee' | 'caught' | 'hit') {
    if (p === 'charge') for (let i = 0; i < 4; i++) { this.tone(420, 760, 0.16, 0.08, 'sawtooth', i * 0.32); this.tone(760, 420, 0.16, 0.08, 'sawtooth', i * 0.32 + 0.16) }
    if (p === 'caught') [330, 440, 660, 880, 1320].forEach((f, i) => this.tone(f, f * 1.2, 0.12, 0.15, 'square', i * 0.07))
    if (p === 'hit') {
      this.burst(300, 0.25, 0.6); this.tone(180, 50, 0.3, 0.4, 'sawtooth')
      // Une longue glissade qui hoquette, puis deux petits « plop »
      for (let i = 0; i < 9; i++) this.tone(900 - i * 85, 620 - i * 62, 0.12, 0.13, 'square', 0.55 + i * 0.13)
      for (const d of [1.78, 1.93]) this.tone(180, 620, 0.1, 0.18, 'square', d)
    }
  }
  roar(who: 'worm' | 'ape' | 'kaiju') {
    if (who === 'kaiju') { this.tone(120, 420, 0.5, 0.3, 'sawtooth'); this.tone(420, 55, 1.6, 0.35, 'sawtooth', 0.5); this.burst(500, 1.8, 0.5, 'bandpass', 0.4); return }
    if (who === 'worm') { this.burst(140, 2.2, 0.9); this.tone(48, 30, 2, 0.5, 'sawtooth'); this.burst(700, 1.1, 0.3, 'bandpass', 0.5); return }
    this.tone(170, 70, 0.9, 0.25, 'sawtooth'); this.burst(420, 0.9, 0.5, 'bandpass')
    for (let i = 0; i < 6; i++) this.tone(85, 50, 0.12, 0.45, 'sine', 0.7 + i * 0.14)
  }
  blast(near: number) { this.burst(180, 0.9, 0.9 * near); this.burst(1200, 0.25, 0.3 * near, 'bandpass'); this.tone(110, 32, 0.6, 0.45 * near) }
  ashore() { this.burst(700, 0.5, 0.4, 'bandpass'); this.tone(160, 420, 0.3, 0.16, 'triangle') }
  block(e: 'bump' | 'grow' | 'shrink') {
    if (e === 'bump') { this.tone(200, 90, 0.12, 0.3, 'square'); [520, 660, 780, 1040].forEach((f, i) => this.tone(f, f * 1.05, 0.09, 0.09, 'square', 0.1 + i * 0.07)) }
    else for (let i = 0; i < 6; i++) { const k = e === 'grow' ? i : 5 - i; this.tone(240 + k * 95, 330 + k * 120, 0.11, 0.12, 'square', i * 0.09) }
  }
  island(e: 'roar' | 'chomp' | 'erupt' | 'hatch') {
    if (e === 'roar') { this.tone(95, 210, 0.35, 0.35, 'sawtooth'); this.tone(210, 42, 1.3, 0.4, 'sawtooth', 0.3); this.burst(420, 1.5, 0.6, 'bandpass', 0.2) }
    if (e === 'chomp') { this.burst(300, 0.16, 0.8); this.tone(140, 45, 0.25, 0.5, 'square') }
    if (e === 'erupt') { this.burst(160, 1.4, 0.9); this.tone(70, 28, 1.1, 0.5); this.burst(900, 0.5, 0.3, 'bandpass') }
    if (e === 'hatch') { this.burst(2400, 0.12, 0.4, 'bandpass'); [660, 880, 990, 1320].forEach((f, i) => this.tone(f, f * 1.12, 0.14, 0.14, 'triangle', 0.15 + i * 0.12)) }
  }
  train(e: 'horn' | 'doors' | 'run' | 'board' | 'hit' | 'back', near: number) {
    if (e === 'horn') for (const d of [0, 0.42]) for (const f of [311, 392]) this.tone(f, f * 0.98, 0.34, 0.14 * near, 'sawtooth', d)
    if (e === 'doors') { [784, 659, 523].forEach((f, i) => this.tone(f, f, 0.3, 0.13 * near, 'triangle', i * 0.16)); this.burst(2600, 0.5, 0.16 * near, 'highpass', 0.5) }
    if (e === 'run') { this.burst(230, 0.26, 0.42 * near); this.burst(1700, 0.05, 0.12 * near, 'bandpass'); this.burst(1700, 0.05, 0.1 * near, 'bandpass', 0.08) }
    if (e === 'board') this.tone(440, 880, 0.25, 0.16, 'triangle')
    if (e === 'hit') { this.burst(500, 0.4, 0.8); this.tone(311, 120, 0.5, 0.3, 'sawtooth') }
  }
  /** Les feux : trois bips graves, puis un aigu. */
  light(go: boolean) { this.tone(go ? 880 : 440, go ? 880 : 440, go ? 0.7 : 0.22, 0.22, 'square') }
  splash() { this.burst(900, 0.7, 0.5, 'bandpass'); this.burst(260, 0.5, 0.6); this.tone(420, 90, 0.35, 0.2) }
  timeJump(on: boolean) {
    if (!on) { this.tone(520, 90, 0.45, 0.16, 'sawtooth'); return }
    this.tone(70, 1400, 0.55, 0.16, 'sawtooth'); this.tone(1760, 2640, 0.5, 0.08, 'triangle', 0.35); this.burst(2600, 0.7, 0.4, 'bandpass', 0.3); this.tone(60, 38, 0.7, 0.5, 'sine', 0.35)
  }
  trick(combo: number) { const f = 440 * 2 ** (Math.min(combo, 8) / 6); this.tone(f, f, 0.14, 0.16, 'triangle'); this.tone(f * 1.5, f * 1.5, 0.24, 0.16, 'triangle', 0.08) }
  found() { [523, 659, 784, 1047].forEach((f, i) => this.tone(f, f, 0.32, 0.16, 'triangle', i * 0.1)) }

  update(p: BikePhysics, pedalling: boolean, dt: number, driving = false) {
    if (!this.ctx) return
    const t = this.ctx.currentTime
    const { gain, tones, filter } = this.engine, pace = Math.abs(p.speed), gear = Math.min(5, Math.floor(pace / 8)), rev = 70 + gear * 9 + ((pace - gear * 8) / 8) * 75
    gain.gain.setTargetAtTime(driving ? 0.05 + (pedalling ? 0.035 : 0) : 0, t, 0.08)
    if (driving) { [1, 1.5, 2.01].forEach((k, i) => tones[i].frequency.setTargetAtTime(rev * k, t, 0.04)); filter.frequency.setTargetAtTime(500 + rev * (pedalling ? 9 : 4), t, 0.06) }
    // Les pneus crient quand la monoplace glisse
    const slide = (driving || (p.grounded && !p.skis && TUNING.drift)) && pace > 6 ? clamp((Math.abs(p.slip) - 0.1) / 0.4, 0, 1) : 0
    this.tyre.gain.gain.setTargetAtTime(slide * 0.34, t, 0.05); this.tyre.filter.frequency.setTargetAtTime(1150 + pace * 16 + slide * 250, t, 0.06)
    this.rain.gain.setTargetAtTime(p.z < SNOW.line - 6 ? 0.004 : 0.022, t, 0.8) // la neige étouffe tout
    const riding = p.crashed <= 0
    const v = !riding ? 0 : p.grounded ? Math.abs(p.speed) : Math.hypot(p.vx, p.vy, p.vz)
    const dirtTrack = p.z < -62 ? 1 : 0
    this.roll.gain.gain.setTargetAtTime(p.grounded && riding ? Math.min(0.32, v * (0.012 + dirtTrack * 0.01)) : 0, t, 0.04)
    this.roll.filter.frequency.setTargetAtTime(160 + v * (dirtTrack ? 34 : 55), t, 0.05)
    this.wind.gain.gain.setTargetAtTime(clamp((v - 5) * 0.011, 0, 0.26) * (p.grounded ? 0.7 : 1.2), t, 0.12)
    this.wind.filter.frequency.setTargetAtTime(350 + v * 45, t, 0.12)
    // Cliquetis de la roue libre (à skis, il n'y a plus de roue)
    if (riding && !pedalling && !driving && v > 1 && !onPiste(p.x, p.y, p.z)) {
      this.click += v * dt * 1.6
      if (this.click > 1) { this.click %= 1; this.burst(4200, 0.018, 0.09, 'highpass') }
    }
  }
}
export const sound = new Sound()
