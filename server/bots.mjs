// Des riders d'essai : node bots.mjs [nombre] [secondes] [copie de la map]. Ils tournent sur la place, sur le relais local uniquement.
const n = Number(process.argv[2] ?? 3), life = Number(process.argv[3] ?? 60) * 1000, start = Date.now(), room = Number(process.argv[4] ?? 1)
const codes = {}
for (let i = 0; i < n; i++) {
  const ws = new WebSocket(`ws://localhost:8787/ride/${room}`, { headers: { origin: 'http://localhost:5199' } })
  let got = 0
  ws.onmessage = () => got++
  ws.onclose = (e) => { codes[e.code] = (codes[e.code] ?? 0) + 1; clearInterval(loop) }
  ws.onerror = () => {}
  const loop = setInterval(() => {
    if (ws.readyState !== 1) return
    const t = (Date.now() - start) / 1000, r = 7 + (i % 5) * 2.2, w = 7 / r, a = t * w + (i / n) * Math.PI * 2
    ws.send(JSON.stringify([Math.sin(a) * r, 6, -34 + Math.cos(a) * r, a + Math.PI / 2, 0, 0.3, 7, 0.4, 1 | 32, (i + 1) * 1000 + Math.floor(t / 5) * 100 * (i % 3)].map((v) => Math.round(v * 100) / 100)))
  }, 100)
  setTimeout(() => { if (i === 0) console.log('bot 0 a reçu', got, 'messages'); ws.close() }, life)
}
setTimeout(() => { console.log('fermetures', codes); process.exit() }, life + 1500)
