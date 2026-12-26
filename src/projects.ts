import ball from './assets/projects/sus-ball.png'
import blue from './assets/projects/sus-blue.png'
import flappy from './assets/projects/flappy.png'
import peeky from './assets/projects/peeky.png'
import picchu from './assets/projects/picchu.png'
import red from './assets/projects/sus-red.png'

type C = CanvasRenderingContext2D
interface Link { url: string; label: string }
export interface Project {
  name: string
  /** Quelques mots sous le nom, sur l'écran. */
  tag: string
  /** Une phrase, dans la fiche. */
  text: string
  accent: string
  /** Page à ouvrir par-dessus la carte ; `h` : hauteur fixe en pixels. */
  play?: { page: string; label: string; h?: number }
  /** Le premier s'ouvre avec E, s'il n'y a pas de `play`. */
  links?: Link[]
  /** Images posées dans un carré de -1 à 1 : adresse, x, y, taille. */
  images?: [string, number, number, number][]
  /** Dessin dans le même carré. */
  draw?: (c: C) => void
}
const repo = (name: string): Link => ({ url: `https://github.com/thomas-chmt/${name}`, label: 'See the code' })
// Sur un téléphone, la bonne boutique passe en premier.
const site: Link = { url: 'https://peeky-app.com/', label: 'Visit the site' }
const android: Link = { url: 'https://play.google.com/store/apps/details?id=com.peeky.Peeky', label: 'Google Play' }
const iphone: Link = { url: 'https://apps.apple.com/app/id6803189689', label: 'App Store' }
const peekyLinks = /Android/i.test(navigator.userAgent) ? [android, site] : /iPhone|iPad/i.test(navigator.userAgent) ? [iphone, site] : [site, android, iphone]

/** Dans l'ordre des écrans de world/projects.ts : le studio, le port, puis la salle d'arcade. */
export const projects: Project[] = [
  { name: 'Peeky', tag: 'Go out. Meet. Repeat.', text: 'Find plans and people around you, and meet for real. Free on Android and iPhone.', accent: '#b45cff', links: peekyLinks, images: [[peeky, 0, 0, 1.9]] },
  { name: 'Picchu', tag: 'Life around you', text: 'A social network where posts are pinned to a map. The idea that later became Peeky.', accent: '#1fd07a', links: [{ url: 'https://thomas-chmt.github.io/Picchu-Web/html/login.html', label: 'Open the web app' }, repo('Picchu-Web')], images: [[picchu, 0, 0, 1.8]] },
  {
    name: 'Brand-Markets', tag: 'Opinion vs the stock market', text: 'Compares what people say about a brand with its stock price. Kafka, Spark and Streamlit.', accent: '#19e0ff', play: { page: 'brand-markets', label: 'Explore the data' }, links: [repo('brand-markets-fusion')],
    draw(c) {
      c.lineWidth = 0.05
      for (const [x, y, h, up] of [[-0.75, 0.3, 0.45, 1], [-0.38, 0.05, 0.5, 1], [0, 0.2, 0.4, 0], [0.38, -0.15, 0.6, 1], [0.75, -0.4, 0.5, 1]]) {
        c.strokeStyle = c.fillStyle = up ? '#19e0ff' : '#ff2e74'
        c.fillRect(x - 0.11, y - h / 2, 0.22, h); c.beginPath(); c.moveTo(x, y - h * 0.85); c.lineTo(x, y + h * 0.85); c.stroke()
      }
      c.strokeStyle = '#f4e52e'; c.lineWidth = 0.08; c.lineCap = 'round'
      c.beginPath(); c.moveTo(-0.95, 0.75); c.bezierCurveTo(-0.3, 0.2, 0.1, 0.9, 0.95, 0); c.stroke()
    },
  },
  { name: 'SUS Ball', tag: 'One-on-one space basketball', text: 'Basketball in space, made in Python by a team of six. Play the computer or a friend.', accent: '#ff4a4a', play: { page: 'sus-ball', label: 'Play' }, links: [repo('SUS-Basket')], images: [[red, -0.55, 0.25, 1.1], [blue, 0.55, 0.25, 1.1], [ball, 0, -0.6, 0.6]] },
  {
    name: 'Snake', tag: 'School project, 2020', text: "A 2020 school project in Tkinter (the worst possible library for a game, but young Thomas didn't know better).", accent: '#6dffb0', play: { page: 'snake', label: 'Play' },
    draw(c) { c.strokeStyle = '#6dffb0'; c.lineWidth = 0.26; c.lineJoin = 'round'; c.beginPath(); c.moveTo(-0.7, 0.5); c.lineTo(-0.7, -0.4); c.lineTo(0, -0.4); c.lineTo(0, 0.4); c.lineTo(0.6, 0.4); c.stroke(); c.fillStyle = '#ff2e74'; c.fillRect(0.5, -0.5, 0.26, 0.26) },
  },
  { name: 'Flappy header', tag: 'A game in a page header', text: 'Flappy Bird, stuck in the header of a web page. Click or press Space to fly.', accent: '#f4e52e', play: { page: 'flappy', label: 'Play', h: 390 }, links: [repo('flappy-bird')], images: [[flappy, 0, 0, 1.8]] },
  {
    name: 'Connect 4', tag: 'You vs the machine', text: 'Connect 4 in Python, with an AI to beat.', accent: '#9a6bff', play: { page: 'connect-4', label: 'Play' }, links: [repo('Connect-4')],
    draw(c) {
      c.fillStyle = '#2a2fb8'; c.fillRect(-0.95, -0.8, 1.9, 1.62)
      const rows = ['.....', '...y.', '.ryr.', 'ryrry']
      rows.forEach((row, j) => [...row].forEach((v, i) => { c.fillStyle = v === 'r' ? '#ff2e74' : v === 'y' ? '#f4e52e' : '#080a14'; c.beginPath(); c.arc(-0.74 + i * 0.37, -0.58 + j * 0.395, 0.15, 0, 7); c.fill() }))
    },
  },
]

/** Les tombes : vieux projets abandonnés ou dépassés. */
export const graves: (Project & { year: string })[] = [
  {
    name: 'Skymath', year: '2023', tag: '', text: 'A plane, some clouds, times tables. Never finished: the plane never took off.', accent: '#19e0ff',
    draw(c) { c.strokeStyle = '#19e0ff'; c.lineWidth = 0.24; c.lineCap = 'round'; c.beginPath(); c.moveTo(-0.5, -0.5); c.lineTo(0.5, 0.5); c.moveTo(0.5, -0.5); c.lineTo(-0.5, 0.5); c.stroke() },
  },
  {
    name: 'Board Game Rental', year: '2025', tag: '', text: 'A website to rent board games, with Node and MySQL.', accent: '#ff2e74', links: [repo('Board-Game-Rental')],
    draw(c) { c.strokeStyle = c.fillStyle = '#ff2e74'; c.lineWidth = 0.14; c.lineJoin = 'round'; c.strokeRect(-0.65, -0.65, 1.3, 1.3); for (const [x, y] of [[-0.32, -0.32], [0.32, -0.32], [0, 0], [-0.32, 0.32], [0.32, 0.32]]) { c.beginPath(); c.arc(x, y, 0.13, 0, 7); c.fill() } },
  },
]
