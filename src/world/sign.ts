import * as THREE from 'three'
import { glowMat } from './neon'
import { posts } from './layout'
import { groundHeight } from './world'

/** La pancarte perdue, façon Minecraft, au fond du trou derrière la tour de la méga rampe. */
// Entre les deux tours, une face à l'est, l'autre à l'ouest : la question du côté du couloir, la moto seulement une fois passé derrière
const AT = { x: -108.2, z: -40.5, turn: Math.PI / 2 }

// Petite police 5x7 : chaque lettre est une liste de lignes en base 32
const FONT: Record<string, string> = {
  W: '10001 10001 10001 10101 10101 11011 10001', E: '11111 10000 11100 10000 10000 10000 11111',
  h: '10000 10000 10110 11001 10001 10001 10001', a: '00000 00000 01110 00001 01111 10001 01111', t: '010 010 111 010 010 010 001',
  r: '00000 00000 10110 11001 10000 10000 10000', e: '00000 00000 01110 10001 11111 10000 01111', y: '00000 00000 10001 10001 10001 01111 00001 11110',
  o: '00000 00000 01110 10001 10001 10001 01110', u: '00000 00000 10001 10001 10001 10001 01111', d: '00001 00001 01101 10011 10001 10001 01111',
  i: '1 0 1 1 1 1 1', n: '00000 00000 11110 10001 10001 10001 10001', g: '00000 00000 01111 10001 10001 01111 00001 11110',
  m: '00000 00000 11010 10101 10101 10001 10001', s: '00000 00000 01111 10000 01110 00001 11110', b: '10000 10000 10110 11001 10001 10001 11110',
  k: '1000 1000 1001 1010 1100 1010 1001', '?': '01110 10001 00001 00010 00100 00000 00100', ' ': '000',
}
const width = (s: string) => [...s].reduce((w, c) => w + FONT[c].split(' ')[0].length + 1, -1)

const PLANKS = ['#b08d56', '#9f7f4b', '#ba9862', '#a68550']
function wood(w: number, h: number, lines: string[]) {
  const c = document.createElement('canvas'); c.width = w; c.height = h
  const g = c.getContext('2d')!
  // De gros pixels de chêne (4 par 4), une rainure tous les quatre
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  for (let y = 0; y < h; y += 4) for (let x = 0; x < w; x += 4) {
    g.fillStyle = y % 16 === 12 ? '#947544' : PLANKS[Math.floor(rnd() * 4)]; g.fillRect(x, y, 4, 4)
  }
  g.fillStyle = '#1a120a'
  lines.forEach((line, i) => {
    let x = Math.round((w - width(line)) / 2)
    const y = Math.round(h / 2 - lines.length * 5 + i * 10 + 1)
    for (const ch of line) {
      const rows = FONT[ch].split(' ')
      rows.forEach((row, j) => [...row].forEach((bit, k) => { if (bit === '1') g.fillRect(x + k, y + j, 1, 1) }))
      x += rows[0].length + 1
    }
  })
  const map = new THREE.CanvasTexture(c); map.magFilter = THREE.NearestFilter; map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8
  // Un peu lumineuse : il fait noir au fond du trou
  return new THREE.MeshStandardMaterial({ map, roughness: 1, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.22 })
}

export function lostSign() {
  const sign = new THREE.Group(), plain = wood(96, 8, []), y = groundHeight(AT.x, AT.z, 40)
  const board = new THREE.Mesh(new THREE.BoxGeometry(2, 1, 0.16), [
    plain, plain, plain, plain, wood(76, 38, ['What are you', 'doing here?']), wood(76, 38, ['Enter thomas', 'to get a', 'motorbike']),
  ])
  const post = new THREE.Mesh(new THREE.BoxGeometry(0.16, 1.4, 0.16), wood(8, 56, []))
  board.position.y = 1.5; post.position.y = 0.4
  // La torche, pour la trouver
  const stick = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.5, 0.1), wood(8, 24, [])), fire = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.11, 0.11), glowMat(0xffb03a, 3))
  stick.position.set(0.8, 2.2, 0); fire.position.set(0.8, 2.5, 0)
  for (const m of [board, post, stick]) m.castShadow = true
  sign.add(board, post, stick, fire); sign.position.set(AT.x, y, AT.z); sign.rotation.y = AT.turn; sign.scale.setScalar(1)
  posts.push({ x: AT.x, z: AT.z, y, r: 0.1, kind: 'lamp', scale: 1 })
  return sign
}
