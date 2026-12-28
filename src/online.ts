import type { BikePhysics } from './bike/physics'

/** Adresse du relais (dossier `server/`). Vide : le jeu reste solo. */
const URL_ = (import.meta.env.VITE_LIVE_URL as string | undefined) ?? (import.meta.env.DEV ? 'ws://localhost:8787' : '')
// Les jeux à deux, dans leur cadre, lisent l'adresse ici (public/games/versus.js)
Object.assign(window, { liveUrl: URL_ })
const EVERY = 100, ALIVE = 20_000, ROOMS = 10
/** Un onglet caché plus longtemps que ça quitte la map. */
const AWAY = 45_000

export const FLAG = { grounded: 1, boat: 2, munching: 4, crashed: 8, loop: 16, pedalling: 32, sliding: 64, driving: 512 }
/** Sur le circuit, le tour en cours tient sur trois bits. */
export const LAP_BIT = 10
/** Les véhicules secrets réemploient les deux premiers de ces bits, libres hors du circuit. */
export const MOTO = 1024, DEUCHE = 2048
/** Le véhicule secret du rider, ou 0. */
export const secretOf = (flags: number) => (flags & FLAG.driving ? 0 : flags & (MOTO | DEUCHE))
/** Un rider attend un adversaire à ce jeu (dossier de public/games). */
export const WAITING: Record<string, number> = { 'connect-4': 128, 'sus-ball': 256 }
/** x, y, z, cap, tangage, roulis, vitesse, guidon, drapeaux, points. */
export type State = number[]
/** Une ligne du classement ; `color` est celle que voient les autres. */
export interface Rank { place: number; color: number; points: number; me: boolean }
export interface Remote { id: number; color: number; track: { t: number; s: State }[] }

/** La connexion aux autres visiteurs. Si le relais ne répond pas, le jeu continue sans eux. */
export class Online {
  readonly riders = new Map<number, Remote>()
  onCount: (n: number) => void = () => {}
  /** Une course part dans `ms` entre ces riders. */
  onRace: (ms: number, ids: number[], me: number) => void = () => {}
  private ws: WebSocket | null = null
  private me = 0
  private room = 1
  private wait = 2000
  private last = ''
  private sent = 0
  private retry = 0
  private away = 0
  private count = 0
  private color = 0
  private waiting = 0

  start() {
    if (!URL_) return
    this.connect()
    const seen = () => {
      clearTimeout(this.away)
      if (document.hidden) this.away = window.setTimeout(() => this.stop(), AWAY)
      else if (!this.ws) { this.wait = 2000; this.connect() }
    }
    seen() // la page peut s'ouvrir dans un onglet caché
    document.addEventListener('visibilitychange', seen)
    // Signe de vie, sur une minuterie : le jeu est en pause pendant une partie d'arcade
    setInterval(() => this.push(), ALIVE)
  }

  private stop() { clearTimeout(this.retry); const ws = this.ws; this.ws = null; ws?.close(1000); this.clear() }
  private clear() { this.me = 0; this.riders.clear(); this.tell(0) }
  /** Prévient seulement quand le nombre change : les positions, elles, arrivent dix fois par seconde. */
  private tell(n: number) { if (n !== this.count) this.onCount((this.count = n)) }
  /** Envoie (ou renvoie) la dernière position connue. */
  private push() {
    if (!this.me || !this.last || this.ws?.readyState !== 1) return
    this.ws.send(this.last)
    this.sent = performance.now()
  }

  private connect() {
    clearTimeout(this.retry)
    let ws: WebSocket
    try { ws = new WebSocket(`${URL_}/ride/${this.room}`) } catch { return }
    this.ws = ws
    ws.onmessage = (e) => { if (ws === this.ws) this.read(e.data) }
    ws.onclose = (e) => {
      if (ws !== this.ws) return
      this.ws = null
      this.clear()
      if (e.code === 4001 && this.room < ROOMS) { this.room++; return this.connect() } // complet : copie suivante de la map
      this.room = 1
      if (document.hidden) return
      this.retry = window.setTimeout(() => this.connect(), this.wait)
      this.wait = Math.min(60_000, this.wait * 2)
    }
  }

  private read(data: unknown) {
    let m: [string, any, any]
    try { m = JSON.parse(String(data)) } catch { return }
    const [kind, a, b] = m
    if (kind === 'hi') { this.riders.clear(); this.me = a; this.wait = 2000; for (const r of b) this.put(r); this.push() }
    else if (kind === 'at') for (const r of a) this.put(r)
    else if (kind === 'bye') this.riders.delete(a)
    else { if (kind === 'race') this.onRace(a, b, this.me); return }
    this.tell(this.riders.size + 1)
  }

  private put([id, color, ...s]: number[]) {
    if (id === this.me) { this.color = color; return }
    let r = this.riders.get(id)
    if (!r) this.riders.set(id, (r = { id, color, track: [] }))
    r.color = color
    const t = performance.now(), prev = r.track[r.track.length - 1]
    // Après un arrêt, on repart de maintenant : sinon le rider glisserait au ralenti depuis son ancien point
    if (prev && t - prev.t > 400) r.track = [{ t: t - EVERY, s: prev.s }]
    r.track.push({ t, s })
    if (r.track.length > 12) r.track.shift()
  }

  /** Annonce aux autres qu'on attend un adversaire ; tout de suite, car la map est en pause pendant un jeu. */
  waitFor(game: string | null) {
    const flag = WAITING[game ?? ''] ?? 0
    if (flag === this.waiting) return
    this.waiting = flag
    if (!this.last) return
    const s: State = JSON.parse(this.last)
    s[8] = (s[8] & 127) | secretOf(s[8]) | flag
    this.last = JSON.stringify(s)
    this.push()
  }
  /** Les autres pilotes sur le circuit. */
  drivers() {
    return [...this.riders.values()].map((r) => ({ id: r.id, s: r.track[r.track.length - 1].s })).filter((r) => r.s[8] & FLAG.driving).map(({ id, s }) => ({ id, lap: s[8] >> LAP_BIT, x: s[0], z: s[2] }))
  }
  /** Le jeu auquel un autre rider attend quelqu'un. */
  invite() {
    for (const { track } of this.riders.values()) {
      const f = track[track.length - 1].s[8]
      for (const game in WAITING) if (f & WAITING[game]) return game
    }
    return null
  }

  /** Les cinq premiers, puis soi-même si on est plus loin. Vide quand on est seul. */
  ranking(points: number): Rank[] {
    if (!this.riders.size) return []
    const all = [...this.riders.values()].map((r) => ({ color: r.color, points: r.track[r.track.length - 1].s[9], me: false }))
    all.push({ color: this.color, points, me: true })
    return all.sort((a, b) => b.points - a.points).map((r, i) => ({ ...r, place: i + 1 })).filter((r) => r.place <= 5 || r.me)
  }

  /** À appeler à chaque image : n'envoie que ce qui a changé, dix fois par seconde au plus. */
  send(p: BikePhysics, munching: boolean, pedalling: boolean, points: number, lap = -1, secret = 0) {
    const now = performance.now()
    if (!this.me || this.ws?.readyState !== 1 || now - this.sent < EVERY) return
    const F = FLAG, r = (v: number) => Math.round(v * 100) / 100
    const flags = (p.grounded ? F.grounded : 0) | (p.boat ? F.boat : 0) | (munching ? F.munching : 0) | (p.crashed > 0 ? F.crashed : 0)
      | (p.loop >= 0 ? F.loop : 0) | (pedalling ? F.pedalling : 0) | (p.sliding > 0 ? F.sliding : 0) | this.waiting | (lap < 0 ? secret : F.driving | (lap << LAP_BIT))
    const speed = p.grounded ? p.speed : Math.hypot(p.vx, p.vz)
    const text = JSON.stringify([r(p.x), r(p.y), r(p.z), r(p.yaw), r(p.pitch), r(p.lean), r(speed), r(p.steer), flags, points])
    if (text === this.last) return
    this.last = text
    this.push()
  }
}
