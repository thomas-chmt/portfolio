import ball from './assets/projects/sus-ball.png'
import blue from './assets/projects/sus-blue.png'
import eco from './assets/projects/eco-pick.png'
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
  /** Quelques lignes sur l'écran, entre le nom et `tag`. */
  lines?: string[]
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
/** Le code des projets enterrés est dans le dossier `graveyard/` de ce dépôt. */
const grave = (folder: string): Link => repo(`portfolio/tree/main/graveyard/${folder}`)
// Sur un téléphone, la bonne boutique passe en premier.
const site: Link = { url: 'https://peeky-app.com/', label: 'Visit the site' }
const android: Link = { url: 'https://play.google.com/store/apps/details?id=com.peeky.Peeky', label: 'Google Play' }
const iphone: Link = { url: 'https://apps.apple.com/app/id6803189689', label: 'App Store' }
const peekyLinks = /Android/i.test(navigator.userAgent) ? [android, site] : /iPhone|iPad/i.test(navigator.userAgent) ? [iphone, site] : [site, android, iphone]

const die = (c: C) => { c.strokeStyle = c.fillStyle = '#ff2e74'; c.lineWidth = 0.14; c.lineJoin = 'round'; c.strokeRect(-0.65, -0.65, 1.3, 1.3); for (const [x, y] of [[-0.32, -0.32], [0.32, -0.32], [0, 0], [-0.32, 0.32], [0.32, 0.32]]) { c.beginPath(); c.arc(x, y, 0.13, 0, 7); c.fill() } }

const bicycle = (c: C) => {
  c.lineWidth = 0.1; c.lineCap = c.lineJoin = 'round'
  c.strokeStyle = '#ff2e74'; for (const x of [-0.52, 0.52]) { c.beginPath(); c.arc(x, 0.28, 0.36, 0, 7); c.stroke() }
  c.strokeStyle = '#19e0ff'; c.beginPath()
  for (const [i, [x, y]] of [[-0.52, 0.28], [-0.2, -0.26], [0.34, -0.26], [-0.04, 0.28], [-0.52, 0.28]].entries()) i ? c.lineTo(x, y) : c.moveTo(x, y)
  c.moveTo(-0.04, 0.28); c.lineTo(-0.26, -0.42); c.moveTo(0.52, 0.28); c.lineTo(0.3, -0.5); c.lineTo(0.54, -0.58); c.stroke()
  c.strokeStyle = '#f4e52e'; c.beginPath(); c.moveTo(-0.42, -0.44); c.lineTo(-0.1, -0.44); c.stroke()
}
const toolbox = (c: C) => {
  c.lineWidth = 0.1; c.lineCap = c.lineJoin = 'round'
  c.strokeStyle = '#f4e52e'; c.strokeRect(-0.28, -0.52, 0.56, 0.32)
  c.strokeStyle = '#ff7a1a'; c.strokeRect(-0.78, -0.2, 1.56, 0.84); c.beginPath(); c.moveTo(-0.78, 0.14); c.lineTo(0.78, 0.14); c.stroke()
  c.fillStyle = '#f4e52e'; c.fillRect(-0.13, 0.02, 0.26, 0.26)
}

/** Dans l'ordre des écrans de world/projects.ts : le studio, le port, puis le quartier arcade. */
export const projects: Project[] = [
  { name: 'Peeky', tag: 'Go out. Meet. Repeat.', text: 'Find plans and people around you, and meet for real. Free on Android and iPhone.', accent: '#b45cff', links: peekyLinks, images: [[peeky, 0, 0, 1.9]] },
  { name: 'Picchu', tag: 'Life around you', text: 'A social network where posts are pinned to a map. The idea that later became Peeky.', accent: '#1fd07a', play: { page: 'picchu', label: 'Swipe through the versions' }, links: [{ url: 'https://thomas-chmt.github.io/Picchu-Web/html/login.html', label: 'Open the web app' }, repo('Picchu-Web')], images: [[picchu, 0, 0, 1.8]] },
  { name: 'Eco-pick', tag: 'Green click and collect', text: 'A web shop for eco-friendly products, built as a team with Firebase and plain JavaScript.', accent: '#7ae06e', play: { page: 'eco-pick', label: 'Open the shop' }, images: [[eco, 0, 0, 1.9]] },
  { name: 'Board Game Rental', tag: 'Pick a game, rent it', text: 'A website to rent board games, built by a team of three with Node and MySQL.', accent: '#ff2e74', play: { page: 'board-game-rental', label: 'Rent a game' }, links: [repo('Board-Game-Rental')], draw: die },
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
  {
    name: 'Road Safety', tag: 'France, 2024', text: 'Every road accident recorded in France in 2024, by place, month and light. From open government data.', accent: '#ffb84d', play: { page: 'road-safety', label: 'Explore the map' }, links: [{ url: 'https://data-integration-tp-secu-routiere-2024-2rauavedeceuj4n4kajfnj.streamlit.app/', label: 'Open the real dashboard' }, repo('Data-integration-tp-Secu-routiere-2024')],
    draw(c) {
      // Une route qui part vers l'horizon
      c.strokeStyle = '#ffb84d'; c.lineWidth = 0.1; c.lineCap = 'round'
      c.beginPath(); c.moveTo(-0.85, 0.8); c.lineTo(-0.16, -0.75); c.moveTo(0.85, 0.8); c.lineTo(0.16, -0.75); c.stroke()
      c.fillStyle = '#f4f0e0'; for (const [y, w, h] of [[0.45, 0.13, 0.35], [-0.08, 0.09, 0.28], [-0.5, 0.06, 0.2]]) c.fillRect(-w / 2, y, w, h)
    },
  },
  {
    name: 'Species Migration', tag: 'Where can beech trees live?', text: 'Three models learn which climate suits the beech tree. Warm the map up and see what is left.', accent: '#7ae06e', play: { page: 'species-migration', label: 'Warm it up' }, links: [repo('Species-migration-prediction')],
    draw(c) {
      // Une feuille de hêtre
      c.strokeStyle = '#7ae06e'; c.lineWidth = 0.1; c.lineCap = c.lineJoin = 'round'
      c.beginPath(); c.moveTo(0, 0.55); c.bezierCurveTo(-0.85, 0.3, -0.7, -0.5, 0, -0.9); c.bezierCurveTo(0.7, -0.5, 0.85, 0.3, 0, 0.55); c.moveTo(0, 0.92); c.lineTo(0, -0.6); c.stroke()
      c.lineWidth = 0.05; c.beginPath(); for (const y of [0.3, 0, -0.3]) for (const s of [-1, 1]) { c.moveTo(0, y); c.lineTo(s * 0.4, y - 0.24) } c.stroke()
    },
  },
  {
    name: 'Shop Pipeline', tag: 'Clicks, cleaned live', text: 'Follows every click in an online shop and cleans it on the way. A team project with Kafka, Spark and Delta Lake.', accent: '#9a8bff', play: { page: 'shop-pipeline', label: 'Run the pipeline' }, links: [repo('roku-nana-bigdata-project')],
    draw(c) {
      // Des messages en désordre, un filtre, une file propre
      c.fillStyle = '#9a8bff'; for (const [x, y] of [[-0.85, -0.55], [-0.62, 0.1], [-0.9, 0.45]]) c.fillRect(x, y, 0.24, 0.24)
      c.fillStyle = '#ff5f6d'; c.fillRect(-0.55, -0.32, 0.24, 0.24)
      c.strokeStyle = '#19e0ff'; c.lineWidth = 0.09; c.lineJoin = 'round'; c.beginPath(); c.moveTo(-0.2, -0.75); c.lineTo(0.15, -0.2); c.lineTo(0.15, 0.2); c.lineTo(-0.2, 0.75); c.closePath(); c.stroke()
      c.fillStyle = '#6dffb0'; for (const x of [0.3, 0.6]) c.fillRect(x, -0.12, 0.24, 0.24)
    },
  },
  {
    name: 'GDPR Eraser', tag: 'Delete me, everywhere', text: 'Finds one person in a whole database, then erases them. A team project of four: I wrote the eraser.', accent: '#ff5fa2', play: { page: 'gdpr-eraser', label: 'Erase someone' }, links: [repo('GDPR-Toolkit-Find-Protect-Erase-Roku-Nana')],
    draw(c) {
      // Une fiche dont le nom est barré
      c.strokeStyle = '#ff5fa2'; c.lineWidth = 0.09; c.lineJoin = 'round'; c.strokeRect(-0.9, -0.65, 1.8, 1.3)
      c.beginPath(); c.arc(-0.48, -0.12, 0.17, 0, 7); c.moveTo(-0.74, 0.38); c.arc(-0.48, 0.38, 0.26, Math.PI, 0); c.stroke()
      c.fillStyle = '#f4f0e0'; c.fillRect(0, -0.34, 0.66, 0.2); c.fillStyle = '#5a6080'; c.fillRect(0, 0.02, 0.66, 0.1); c.fillRect(0, 0.26, 0.42, 0.1)
    },
  },
  { name: 'SUS Ball', tag: 'One-on-one space basketball', text: 'Basketball in space, made in Python by a team of six. Play the computer or a friend.', accent: '#ff4a4a', play: { page: 'sus-ball', label: 'Play' }, links: [repo('SUS-Basket')], images: [[red, -0.55, 0.25, 1.1], [blue, 0.55, 0.25, 1.1], [ball, 0, -0.6, 0.6]] },
  {
    name: 'Snake', tag: 'Personal project, 2020', text: "A 2020 personal project in Tkinter (the worst possible library for a game, but young Thomas didn't know better).", accent: '#6dffb0', play: { page: 'snake', label: 'Play' },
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
  // Le grand immeuble de la place : ce site en façade, les outils derrière
  { name: 'This world', tag: 'Author: me & Opus 5.6 medium ;)', lines: ['My portfolio, but you ride through it.', 'Jump off roofs, sail the bay, go underground.', 'Play my projects and find the hidden stuff.'],
    text: 'My portfolio, but you ride through it. Play my projects, race the boat, run from the ghosts and find everything I hid. Author: me & Opus 5.6 medium ;)', accent: '#19e0ff', links: [repo('portfolio')], draw: bicycle },
  { name: 'My toolkit', tag: 'Explained once, never again', lines: ['The playbook I give Claude Code.', 'Security, design, privacy, going live:', 'every lesson becomes a rule it follows.'],
    text: 'A set of skills and checklists I wrote for Claude Code. It knows how I want a project started, secured, tested and put online, so I never explain it twice.', accent: '#ff7a1a', draw: toolbox },
]

/** Les tombes : vieux projets abandonnés. */
export const graves: (Project & { year: string })[] = [
  {
    name: 'Skymath', year: '2023', tag: '', text: 'A plane, some clouds, times tables. Never finished: the plane never took off.', accent: '#19e0ff', links: [grave('skymath')],
    draw(c) { c.strokeStyle = '#19e0ff'; c.lineWidth = 0.24; c.lineCap = 'round'; c.beginPath(); c.moveTo(-0.5, -0.5); c.lineTo(0.5, 0.5); c.moveTo(0.5, -0.5); c.lineTo(-0.5, 0.5); c.stroke() },
  },
  {
    name: 'micro:bit Snake', year: '2020-21', tag: '', text: "Snake on 25 LEDs, steered with a single button. Version three forgot to code 'up'.", accent: '#ff4d5e', links: [grave('microbit-snake')],
    draw(c) {
      // L'écran 5x5 : le serpent, le fruit et les LED éteintes
      const lit = ['1,3', '2,3', '2,2', '2,1', '3,1']
      for (let x = 0; x < 5; x++) for (let y = 0; y < 5; y++) {
        c.fillStyle = x === 4 && y === 3 ? '#ffe14d' : lit.includes(`${x},${y}`) ? '#ff4d5e' : '#4a2438'
        c.fillRect(-0.88 + x * 0.38, -0.88 + y * 0.38, 0.24, 0.24)
      }
    },
  },
  {
    name: 'Fruit Sorter', year: '2020-21', tag: '', text: 'Nine oranges, eight grapefruits, one classifier. It crashes before it looks at the first fruit.', accent: '#ff9a3d', links: [grave('fruit-sorter')],
    draw(c) {
      // Une petite orange et un gros pamplemousse coupés en deux
      for (const [x, y, r, color] of [[-0.5, 0.3, 0.38, '#ff9a3d'], [0.32, -0.1, 0.56, '#ff6b8f']] as const) {
        c.strokeStyle = color; c.lineWidth = 0.1; c.lineCap = 'round'
        c.beginPath(); c.arc(x, y, r, 0, Math.PI * 2); c.stroke()
        c.lineWidth = 0.06; c.beginPath()
        for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.3; c.moveTo(x, y); c.lineTo(x + Math.cos(a) * r * 0.7, y + Math.sin(a) * r * 0.7) }
        c.stroke()
      }
    },
  },
  {
    name: 'Hangman', year: '2021-22', tag: '', text: 'No word, no letters, no guesses. Press Enter nine times and you are hanged.', accent: '#5aa2ff',
    draw(c) {
      c.lineCap = c.lineJoin = 'round'; c.lineWidth = 0.13; c.strokeStyle = '#5aa2ff'
      c.beginPath(); c.moveTo(-0.85, 0.85); c.lineTo(-0.05, 0.85); c.moveTo(-0.45, 0.85); c.lineTo(-0.45, -0.85); c.lineTo(0.35, -0.85); c.lineTo(0.35, -0.62); c.stroke()
      c.fillStyle = c.strokeStyle = '#ff4d5e'; c.beginPath(); c.arc(0.35, -0.42, 0.2, 0, 7); c.fill()
      c.lineWidth = 0.1; c.beginPath(); c.moveTo(0.35, -0.22); c.lineTo(0.35, 0.3); c.moveTo(0.05, 0); c.lineTo(0.65, 0); c.moveTo(0.1, 0.65); c.lineTo(0.35, 0.3); c.lineTo(0.6, 0.65); c.stroke()
    },
  },
  {
    name: 'Secret Text', year: '2020-21', tag: '', text: 'Swaps every letter for a symbol: A is /, B is 5. The NSA was not worried.', accent: '#4dffb0', links: [grave('secret-text')],
    draw(c) {
      c.strokeStyle = '#4dffb0'; c.lineWidth = 0.15; c.beginPath(); c.arc(0, -0.25, 0.42, Math.PI, 0); c.lineTo(0.42, 0); c.moveTo(-0.42, -0.25); c.lineTo(-0.42, 0); c.stroke()
      c.fillStyle = '#4dffb0'; c.fillRect(-0.68, -0.02, 1.36, 0.92)
      c.strokeStyle = '#10132a'; c.lineCap = 'round'; c.beginPath(); c.moveTo(-0.16, 0.68); c.lineTo(0.16, 0.2); c.stroke()
    },
  },
  {
    name: 'Krunker Hacks', year: '2019', tag: '', text: 'Hacking this game is how I fell into computer science. A big thank you to them!', accent: '#ffd23d',
    draw(c) {
      // Un viseur
      c.strokeStyle = '#ffd23d'; c.lineWidth = 0.13; c.lineCap = 'round'; c.beginPath(); c.arc(0, 0, 0.6, 0, 7)
      for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(x * 0.36, y * 0.36); c.lineTo(x * 0.9, y * 0.9) }
      c.stroke(); c.fillStyle = '#ff4d5e'; c.beginPath(); c.arc(0, 0, 0.1, 0, 7); c.fill()
    },
  },
  {
    name: 'Krunker Maps', year: '2020', tag: '', text: 'Maps I built for Krunker. Nobody but me ever played them.', accent: '#c07bff', links: [grave('krunker-maps')],
    draw(c) {
      // Un cube de l'éditeur de maps
      c.strokeStyle = '#c07bff'; c.lineWidth = 0.13; c.lineJoin = c.lineCap = 'round'; c.beginPath()
      c.moveTo(0, -0.85); c.lineTo(0.75, -0.42); c.lineTo(0.75, 0.42); c.lineTo(0, 0.85); c.lineTo(-0.75, 0.42); c.lineTo(-0.75, -0.42); c.closePath()
      c.moveTo(-0.75, -0.42); c.lineTo(0, 0); c.lineTo(0.75, -0.42); c.moveTo(0, 0); c.lineTo(0, 0.85); c.stroke()
    },
  },
]
