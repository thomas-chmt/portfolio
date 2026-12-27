import { DurableObject } from 'cloudflare:workers'

/** Visiteurs par jeu, en attente ou en partie. */
const MAX = 100
/** Messages par seconde et par joueur ; au-delà on coupe, car en sauter un fausserait la partie. */
const RATE = 60
/** Le jeu fait signe toutes les 20 s, moins souvent dans un onglet caché. */
const SILENT = 95_000
/** Seulement des nombres : les joueurs ne peuvent pas s'envoyer de texte. */
const NUMBERS = /^\[[\d,[\]-]{1,400}\]$/

/** `mate` : l'adversaire ; 0 en attente. */
interface Seat { id: number; mate: number; seen: number }

/** Met les visiteurs face à face, deux par deux, et passe leurs coups. Rien n'est stocké. */
export class GameTable extends DurableObject {
  private seats = new Map<WebSocket, Seat>()
  private meters = new Map<WebSocket, { from: number; count: number }>()

  constructor(ctx: DurableObjectState, env: object) {
    super(ctx, env as never)
    for (const ws of ctx.getWebSockets()) { const s = ws.deserializeAttachment() as Seat | null; if (s) this.seats.set(ws, s) }
  }

  fetch() {
    const { 0: client, 1: server } = new WebSocketPair(), now = Date.now()
    for (const [ws, s] of this.seats) if (now - s.seen > SILENT) this.drop(ws, 4004, 'silent')
    if (this.seats.size >= MAX) {
      server.accept(); server.close(4001, 'full')
      return new Response(null, { status: 101, webSocket: client })
    }
    this.ctx.acceptWebSocket(server)
    const ids = new Set([...this.seats.values()].map((s) => s.id))
    let id = 1; while (ids.has(id)) id++
    const seat: Seat = { id, mate: 0, seen: now }
    const host = [...this.seats].find(([, s]) => !s.mate)
    if (host) { seat.mate = host[1].id; host[1].mate = id; this.keep(host[0], host[1]) }
    this.keep(server, seat)
    if (host) { this.tell(host[0], ['start', 1]); this.tell(server, ['start', 2]) } else this.tell(server, ['wait'])
    return new Response(null, { status: 101, webSocket: client })
  }

  webSocketMessage(ws: WebSocket, data: string | ArrayBuffer) {
    const seat = this.seats.get(ws), now = Date.now()
    if (!seat) { try { ws.close(4000, 'unknown') } catch { /* déjà fermée */ } return }
    const m = this.meters.get(ws)
    if (!m || now - m.from > 1000) this.meters.set(ws, { from: now, count: 1 })
    else if (++m.count > RATE) return this.drop(ws, 4002, 'too fast')
    if (typeof data !== 'string' || !NUMBERS.test(data)) return this.drop(ws, 4003, 'bad message')
    if (now - seat.seen > 5000) { seat.seen = now; ws.serializeAttachment(seat) }
    if (data === '[0]' || !seat.mate) return // simple signe de vie
    const mate = this.mate(seat)
    if (mate) try { mate.send(data) } catch { /* sa fermeture arrive */ }
  }

  webSocketClose(ws: WebSocket) { this.leave(ws); try { ws.close(1000) } catch { /* déjà refermée */ } }
  webSocketError(ws: WebSocket) { this.leave(ws) }

  private mate(seat: Seat) { for (const [ws, s] of this.seats) if (s.id === seat.mate) return ws }
  private keep(ws: WebSocket, seat: Seat) { this.seats.set(ws, seat); ws.serializeAttachment(seat) }
  private tell(ws: WebSocket, message: unknown[]) { try { ws.send(JSON.stringify(message)) } catch { /* sa fermeture arrive */ } }
  private drop(ws: WebSocket, code: number, reason: string) { this.leave(ws); try { ws.close(code, reason) } catch { /* déjà fermée */ } }

  /** La partie s'arrête pour les deux : l'autre relancera une recherche s'il veut. */
  private leave(ws: WebSocket) {
    const seat = this.seats.get(ws)
    if (!seat) return
    this.seats.delete(ws); this.meters.delete(ws)
    try { ws.serializeAttachment(null) } catch { /* déjà fermée */ }
    const mate = seat.mate ? this.mate(seat) : undefined
    // Un message en plus : la fermeture seule n'arrive pas toujours tout de suite
    if (mate) { this.tell(mate, ['left']); this.drop(mate, 4005, 'rival left') }
  }
}
