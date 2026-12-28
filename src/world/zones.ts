import type { BikePhysics } from '../bike/physics'
import { load, save } from '../storage'
import { onIsland } from './island-ground'
import { inTunnel, roadUnder } from './circuit-ground'
import { DOCKS } from './plan'
import { SNOW_ZONE } from './snow-ground'
import { APE, KAIJU, MEGA, SHIP, SPOTS, TUNNEL, WHEEL, WORM } from './layout'

/**
 * Zones de la map : entrer dedans déclenche quelque chose.
 * Aujourd'hui ce sont des trouvailles ; les projets du portfolio pourront s'y brancher.
 */
export interface Zone { id: string; name: string; test: (b: BikePhysics) => boolean }
const near = (x: number, z: number, r: number, y0 = -99, y1 = 999) => (b: BikePhysics) => (b.x - x) ** 2 + (b.z - z) ** 2 < r * r && b.y > y0 && b.y < y1

export const zones: Zone[] = [
  { id: 'monolith', name: 'Le monolithe', test: near(SPOTS.monolith.x, SPOTS.monolith.z, 5) },
  // L'ancien identifiant reste : ceux qui avaient trouvé cet endroit le gardent
  { id: 'sword', name: 'Le lama', test: near(SPOTS.llama.x, SPOTS.llama.z, 4.8) },
  { id: 'bus', name: "L'arrêt de bus", test: near(SPOTS.busStop.x, SPOTS.busStop.z + 1, 5) },
  { id: 'ufo', name: 'La soucoupe', test: near(SPOTS.ufo.x, SPOTS.ufo.z, 6) },
  { id: 'booth', name: 'La cabine qui sonne', test: near(SPOTS.booth.x, SPOTS.booth.z, 3.5) },
  { id: 'shark', name: "Le panneau d'affichage", test: near(SPOTS.billboard.x, SPOTS.billboard.z - 4, 8) },
  { id: 'donut', name: 'À travers le donut', test: (b) => !b.grounded && Math.abs(b.z - (MEGA.gap0 + MEGA.gap1) / 2) < 1 && Math.hypot(b.x - MEGA.x, b.y + 0.8 - MEGA.lip - 5) < 4.4 },
  { id: '88', name: '88 km/h', test: (b) => Math.hypot(b.vx, b.vz) * 3.6 >= 88 || b.speed * 3.6 >= 88 },
  { id: 'pills', name: 'Pilule rouge ou bleue', test: (b) => b.y < 2 && b.z < -21 && b.z > TUNNEL.z[0] && b.x > TUNNEL.a[0] && b.x < TUNNEL.b[1] },
  { id: 'balloon', name: 'Le ballon rouge', test: near(-17.8, -47.8, 3, -1, 3) },
  // Débloqué dans le labyrinthe
  { id: 'ghost', name: 'Le fantôme croqué', test: () => false },
  { id: 'dream', name: 'La toupie', test: near(MEGA.x + 5.4, -76, 3.5, 40) },
  { id: 'house', name: 'La maison aux ballons', test: near(74, -112, 9) },
  { id: 'ship', name: 'Le cargo', test: (b) => b.grounded && b.y > 3.5 && b.x > SHIP.x0 + DOCKS.x && b.x < SHIP.x1 + DOCKS.x && b.z > SHIP.z0 + DOCKS.z && b.z < SHIP.z1 + DOCKS.z },
  { id: 'wheel', name: 'La grande roue', test: near(WHEEL.x + DOCKS.x, WHEEL.z + DOCKS.z, 9) },
  { id: 'kaiju', name: 'La bête de la baie', test: (b) => Math.abs(b.z - KAIJU.z - DOCKS.z) < 80 && Math.abs(b.x - KAIJU.x - DOCKS.x) < 34 },
  { id: 'worm', name: 'Le ver des sables', test: near(WORM.x, WORM.z, 15) },
  { id: 'eye', name: "L'œil", test: near(83.6, 1, 17) },
  { id: 'ape', name: 'Le grand singe', test: near(APE.x, APE.z, 24, 12) },
  { id: 'island', name: "L'île mystérieuse", test: (b) => !b.boat && b.grounded && onIsland(b.x, b.z) },
  { id: 'rainbow', name: 'Monaco', test: (b) => { const p = roadUnder(b.x, b.z); return !!p && inTunnel(p.s) && Math.abs(p.y - b.y) < 1 } },
  // Débloqué en montant à bord de la rame
  { id: 'subway', name: 'Le métro', test: () => false },
  { id: 'snow', name: 'Le versant enneigé', test: (b) => b.grounded && !b.rail && b.z < SNOW_ZONE },
  { id: 'loop', name: 'Le looping', test: (b) => b.loop > 5.5 },
]

export class Discoveries {
  private found = new Set<string>(load<string[]>('found', []).filter((id) => zones.some((z) => z.id === id)))
  onFind: (z: Zone) => void = () => {}
  get count() { return this.found.size }

  update(b: BikePhysics) {
    if (b.crashed > 0 || b.y < -3) return // sous la ville, on ne visite pas ce qu'il y a au-dessus
    for (const z of zones) {
      if (!this.found.has(z.id) && z.test(b)) this.unlock(z)
    }
  }

  unlock(z: Zone) {
    if (this.found.has(z.id)) return
    this.found.add(z.id)
    save('found', [...this.found])
    this.onFind(z)
  }
}
