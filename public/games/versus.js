// Two visitors against each other, through the live relay (server/src/table.ts).
// The relay only passes lists of numbers: no names, no text, nothing stored.
// The address comes from the map around the game: opened on its own, a game has no online mode.
const versus = (() => {
  const base = (() => { try { return parent !== window && parent.liveUrl } catch { return '' } })() || ''
  const game = location.pathname.split('/').slice(-2)[0]
  let ws = null, beat
  // Tells the map, so that other riders see that somebody is waiting
  const tell = (state) => { if (parent !== window) parent.postMessage({ versus: state, game }, location.origin) }
  function stop() { const s = ws; ws = null; clearInterval(beat); s?.close(1000); tell('off') }
  return {
    ready: !!base, asked: !!base && location.search === '?online', stop,
    get on() { return !!ws },
    send(list) { if (ws?.readyState === 1) ws.send(JSON.stringify(list)) },
    /** on = { wait(), start(side), message(list), end(reason) } */
    join(on) {
      stop()
      const s = ws = new WebSocket(`${base}/play/${game}`)
      let met = false
      beat = setInterval(() => { if (ws === s && s.readyState === 1) s.send('[0]') }, 20000)
      const over = (code) => {
        if (s !== ws) return
        ws = null; clearInterval(beat); s.close(1000); tell('off')
        on.end(code === 4005 || met ? 'Your rival left.' : code === 4001 ? 'Too many players right now. Try again later.' : 'Online play is not available right now.')
      }
      s.onopen = () => s.send('[0]')
      s.onmessage = (e) => {
        if (s !== ws) return
        const m = JSON.parse(e.data)
        if (m[0] === 'wait') { tell('wait'); on.wait() }
        else if (m[0] === 'start') { met = true; tell('play'); on.start(m[1]) }
        else if (m[0] === 'left') over(4005)
        else on.message(m)
      }
      s.onclose = (e) => over(e.code)
    },
  }
})()
addEventListener('pagehide', () => versus.stop())
