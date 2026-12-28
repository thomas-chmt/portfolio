import { DurableObject } from 'cloudflare:workers'
import type { GameTable } from './table'
export { GameTable } from './table'

interface Env { MAPS: DurableObjectNamespace<MapRoom>; TABLES: DurableObjectNamespace<GameTable>; ORIGINS: string }

/** Riders par copie de la map ; au-delà, le jeu essaie la suivante. */
const MAX = 30
const ROOMS = 10
/** Un envoi groupé à tout le monde, au plus toutes les 50 ms : plus court que le rythme du jeu (100 ms), sinon des positions se perdent. */
const TICK = 50
/** Messages acceptés par seconde et par rider (le jeu en envoie 10). */
const RATE = 20
/** Sans nouvelle depuis ce temps, on considère le rider parti (le jeu fait signe toutes les 20 s). */
const SILENT = 65_000
const COLORS = 8
/** Limites de chaque valeur : x, y, z, cap, tangage, roulis, vitesse, guidon, drapeaux, points. Voir src/online.ts. */
const RANGE: [number, number][] = [[-420, 420], [-25, 120], [-600, 640], [-1e4, 1e4], [-1e4, 1e4], [-4, 4], [-60, 60], [-1, 1], [0, 8191], [0, 99_999_999]]
/** La course du circuit, lue dans les drapeaux : 512 quand on y roule, puis le tour en cours sur 3 bits (3 : arrivé). */
const FLAGS = 8, DRIVING = 512, FINISHED = 3
/** Délai avant le départ, pause entre deux courses, durée au plus. */
const NOTICE = 8000, BREAK = 12_000, LONGEST = 300_000, SETTLE = 12_000
/** Un pilote sorti de la piste a dix secondes pour y revenir : sa course l'attend un peu plus longtemps. */
const RETURN = 11_000
/** Les points sont annoncés par le jeu, sans preuve : à afficher seulement. */
const POINTS = 9

interface Rider { id: number; color: number; state: number[] | null; seen: number }
interface Meter { from: number; count: number }

export default {
  fetch(request, env) {
    const path = new URL(request.url).pathname, room = Number(/^\/ride\/(\d{1,2})$/.exec(path)?.[1])
    const game = /^\/play\/(connect-4|sus-ball)$/.exec(path)?.[1]
    if (!game && !(room >= 1 && room <= ROOMS)) return new Response('Not found', { status: 404 })
    if (request.headers.get('Upgrade') !== 'websocket') return new Response('WebSocket only', { status: 426 })
    const origin = request.headers.get('Origin') ?? ''
    const local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/
    const here = local.test(`http://${new URL(request.url).host}`) // le jeu en local ne parle qu'au relais en local
    if (!env.ORIGINS.split(',').includes(origin) && !(here && local.test(origin))) return new Response('Forbidden', { status: 403 })
    if (game) return env.TABLES.get(env.TABLES.idFromName(game)).fetch(request)
    return env.MAPS.get(env.MAPS.idFromName(`map-${room}`)).fetch(request)
  },
} satisfies ExportedHandler<Env>

/** Une copie de la map. Rien n'est stocké : ni adresse, ni nom, ni trajet. */
export class MapRoom extends DurableObject<Env> {
  private riders = new Map<WebSocket, Rider>()
  private meters = new Map<WebSocket, Meter>()
  private changed = new Set<WebSocket>()
  private race: { ids: number[]; from: number; seen: Map<number, number> } | null = null
  private again = 0
  private timer: ReturnType<typeof setTimeout> | null = null

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env)
    // Au réveil, on retrouve chacun grâce à ce qui est attaché à sa connexion
    for (const ws of ctx.getWebSockets()) { const r = ws.deserializeAttachment() as Rider | null; if (r) this.riders.set(ws, r) }
  }

  fetch() {
    const { 0: client, 1: server } = new WebSocketPair()
    this.sweep()
    if (this.riders.size >= MAX) {
      server.accept(); server.close(4001, 'full')
      return new Response(null, { status: 101, webSocket: client })
    }
    this.ctx.acceptWebSocket(server)
    const used = Array(COLORS).fill(0), ids = new Set<number>()
    for (const r of this.riders.values()) { used[r.color]++; ids.add(r.id) }
    let id = 1; while (ids.has(id)) id++
    const rider: Rider = { id, color: used.indexOf(Math.min(...used)), state: null, seen: Date.now() }
    server.send(JSON.stringify(['hi', id, [...this.riders.values()].filter((r) => r.state).map(line)]))
    this.riders.set(server, rider)
    server.serializeAttachment(rider)
    return new Response(null, { status: 101, webSocket: client })
  }

  webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const rider = this.riders.get(ws), now = Date.now()
    if (!rider) return this.drop(ws, 4000, 'unknown')
    const m = this.meters.get(ws)
    if (!m || now - m.from > 1000) this.meters.set(ws, { from: now, count: 1 })
    else if (++m.count > RATE) return m.count > RATE * 10 ? this.drop(ws, 4002, 'too fast') : undefined
    const state = parse(data)
    if (!state) return this.drop(ws, 4003, 'bad message')
    rider.state = state; rider.seen = now
    ws.serializeAttachment(rider)
    this.changed.add(ws)
    this.timer ??= setTimeout(() => this.flush(), TICK)
  }

  /** On répond à la fermeture, sinon le navigateur l'attend. */
  webSocketClose(ws: WebSocket) { this.leave(ws); try { ws.close(1000) } catch { /* déjà refermée */ } }
  webSocketError(ws: WebSocket) { this.leave(ws) }

  private flush() {
    this.timer = null
    this.sweep()
    const list = [...this.changed].map((ws) => this.riders.get(ws)).filter((r) => !!r).map(line)
    this.changed.clear()
    if (list.length) this.send(['at', list])
    this.referee()
  }

  /** Dès que deux pilotes sont sur le circuit, une course part ; puis une autre quand tout le monde est arrivé. */
  private referee() {
    const now = Date.now(), driving = [...this.riders.values()].filter((r) => r.state && r.state[FLAGS] & DRIVING)
    if (this.race) {
      const { ids, from, seen } = this.race, lap = (r: Rider) => r.state![FLAGS] >> 10
      // Toujours au tour 0 bien après le départ : ce pilote est ressorti puis revenu, il ne court plus
      const still = driving.filter((r) => ids.includes(r.id) && (now < from + SETTLE || (lap(r) > 0 && lap(r) < FINISHED)))
      for (const r of still) seen.set(r.id, now)
      const back = [...this.riders.values()].some((r) => r.state && !(r.state[FLAGS] & DRIVING) && now - (seen.get(r.id) ?? 0) < RETURN)
      if ((still.length || back) && now < from + LONGEST) return
      this.race = null; this.again = now + BREAK
    }
    if (driving.length < 2 || now < this.again) return
    // L'ordre sur la grille change à chaque fois
    const ids = driving.map((r) => r.id).sort(() => Math.random() - 0.5)
    this.race = { ids, from: now + NOTICE, seen: new Map() }
    this.send(['race', NOTICE, ids])
  }

  private send(message: unknown[]) {
    const text = JSON.stringify(message)
    for (const ws of this.riders.keys()) try { ws.send(text) } catch { /* sa fermeture arrive */ }
  }

  private sweep() {
    for (const [ws, r] of this.riders) if (Date.now() - r.seen > SILENT) this.drop(ws, 4004, 'silent')
  }

  private drop(ws: WebSocket, code: number, reason: string) {
    this.leave(ws)
    try { ws.close(code, reason) } catch { /* déjà fermée */ }
  }

  private leave(ws: WebSocket) {
    const rider = this.riders.get(ws)
    if (!rider) return
    this.riders.delete(ws); this.meters.delete(ws); this.changed.delete(ws)
    // Son numéro peut resservir : le suivant n'est pas dans la course
    if (this.race) { this.race.ids = this.race.ids.filter((id) => id !== rider.id); this.race.seen.delete(rider.id) }
    // Une connexion pas encore refermée est toujours là au réveil : sans ça, le rider reviendrait en fantôme
    try { ws.serializeAttachment(null) } catch { /* déjà fermée */ }
    this.send(['bye', rider.id])
  }
}

const line = (r: Rider) => [r.id, r.color, ...r.state!]

/** N'accepte qu'un tableau de nombres de la bonne longueur, ramenés dans leurs limites. */
function parse(data: string | ArrayBuffer): number[] | null {
  if (typeof data !== 'string' || data.length > 200) return null
  try {
    const v: unknown = JSON.parse(data)
    if (!Array.isArray(v) || v.length !== RANGE.length || !v.every((n) => typeof n === 'number' && Number.isFinite(n))) return null
    if (!Number.isInteger(v[POINTS]) || v[POINTS] < 0) return null
    return v.map((n: number, i) => Math.min(RANGE[i][1], Math.max(RANGE[i][0], n)))
  } catch { return null }
}
