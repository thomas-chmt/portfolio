import '@fontsource/bungee/400.css'
import '@fontsource/chakra-petch/500.css'
import '@fontsource/chakra-petch/600.css'
import '@fontsource/chakra-petch/700.css'
import './style.css'
import * as THREE from 'three'
import { BikeModel } from './bike/model'
import { secretMoto } from './bike/moto'
import { secretDeuche } from './bike/deuche'
import { BikePhysics, CRASH_TIME, STEP } from './bike/physics'
import { ChaseCamera } from './camera'
import { sound } from './audio'
import { Score } from './score'
import { touchControls } from './touch'
import { Portals } from './world/portals'
import { PowerBlock } from './world/mushroom'
import { Island } from './world/island'
import { lostSign } from './world/sign'
import { slalomPoints, Snow } from './world/snow'
import { PacMaze } from './world/pacmaze'
import { SubwayView } from './world/subway'
import { inArcade } from './world/games-ground'
import { projectAt } from './world/projects'
import { Discoveries, zones } from './world/zones'
import { describe, setOffer, setOnline, setRanking, setInvite, acceptInvite, onJoin, MONACO, setRace, setStatus, onTalkClick, openCard, showTalk, talkCount, popFinds, setFinds, showCard, showFinale, showNote, setScore, setSpeed, setTurbo, showPlace, showTrick, toggleHelp } from './hud'
import { arcade, inGame } from './arcade'
import { DEUCHE, MOTO, Online } from './online'
import { Riders } from './riders'
import { Bumps } from './world/bumps'
import { AWAY, Circuit, lapPoints, LAPS } from './world/circuit'
import { racePoints, Regatta } from './world/regatta'
import { load, save } from './storage'
import { input, listen } from './input'
import { NeonRenderer } from './render'
import { FAKE, spawns } from './world/layout'
import { clamp, lerp } from './world/math'
import { buildScene } from './world/scene'

// Les graffs sont dessinés en canvas : la police doit être prête avant.
await Promise.all([document.fonts.load('170px Bungee'), document.fonts.load('600 100px "Chakra Petch"'), document.fonts.load('700 100px "Chakra Petch"')]).catch(() => {})
// « Hello world... » doit être à l'écran avant que la construction du monde occupe la page
await new Promise<void>((ok) => { requestAnimationFrame(() => setTimeout(ok)); setTimeout(ok, 150) })

const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
renderer.shadowMap.enabled = true
renderer.toneMapping = THREE.ACESFilmicToneMapping
document.getElementById('app')!.append(renderer.domElement)

const world = buildScene(renderer)
const bike = new BikePhysics()
const model = new BikeModel()
const chase = new ChaseCamera()
world.scene.add(model.root, model.streak.mesh, model.car.fire)
const block = new PowerBlock()
const ghost = new PacMaze()
const portals = new Portals()
const online = new Online(), riders = new Riders(), regatta = new Regatta(), island = new Island(world.ground)
const circuit = new Circuit()
world.scene.add(circuit.group)
world.scene.add(ghost.group, block.group, portals.group, riders.group, regatta.group, island.group)
const subway = new SubwayView(bike)
world.scene.add(subway.group)
const moto = secretMoto({ bike, model, sound, world, alone: () => deuche.set(false) }), deuche = secretDeuche({ world, bike, model, sound, other: moto })
const secret = () => (moto.on ? MOTO : deuche.on ? DEUCHE : 0)
world.scene.add(lostSign())
const bumps = new Bumps()
world.scene.add(bumps.sparks.mesh)
riders.mixed = bumps.mixed
bumps.onHit = (force) => { sound.clash(force); if (force > 9) showTrick('Crash!') }
const snow = new Snow(world.ground)
world.scene.add(snow.group)
online.onCount = setOnline
online.start()
arcade.onWait = (game) => online.waitFor(game)
model.onCar = (on) => { sound.timeJump(on); if (on) showTrick('88') }
const view = new NeonRenderer(renderer, world.scene, chase.camera)

const prev = new THREE.Vector3(), pos = new THREE.Vector3()
const score = new Score(), finds = new Discoveries()
let teleported = false
let project: ReturnType<typeof projectAt> = null
let acc = 0, helpOpen = false, ridden = 0, time = 0, rankLeft = 0

/** L'accueil : quelques phrases au départ, une seule fois, tant qu'on reste sur la place. */
const LINE = 4.6
let line = -1, lineLeft = 1.1
function say(n: number) { line = n; lineLeft = LINE; showTalk(n) }
function welcome(dt: number) {
  if (line >= talkCount) return
  if (Math.hypot(pos.x - spawns[0].x, pos.z - spawns[0].z) > 26) { say(talkCount); return }
  if ((lineLeft -= dt) <= 0) say(line + 1)
}
onTalkClick(() => say(line + 1))

/** Le mot d'entrée du quartier arcade : à chaque arrivée, mais pas deux fois en une minute. */
const NOTE = 9
let inPark = false, noteLeft = 0, noteAgain = 0
function parkNote(dt: number) {
  const inside = inArcade(pos.x, pos.z, pos.y) && !circuit.inCar
  noteAgain -= dt
  if (inside && !inPark && noteAgain <= 0) { noteLeft = NOTE; noteAgain = 60; showNote(true) }
  if (noteLeft > 0 && ((noteLeft -= dt) <= 0 || !inside)) { noteLeft = 0; showNote(false) }
  inPark = inside
}

/** Durée de la scène de mort dans le tunnel, puis de la réouverture de l'iris. */
const DEATH = 2.35, REOPEN = 0.45
const iris = document.getElementById('iris')!
let reopen = 0
function setIris(k: number) { iris.hidden = k >= 1; iris.style.setProperty('--open', String(Math.max(0, k) ** 2)) }

function sync() {
  model.revive()
  chase.drama = 0
  prev.set(bike.x, bike.y, bike.z)
  acc = 0
  chase.snap(bike)
}
function goTo(i: number) {
  score.reset()
  const s = spawns[i]
  bike.spawn(s.x, s.z, s.yaw, s.y)
  sync()
}

bike.onLand = (l) => {
  sound.land(bike.compress)
  const points = score.land(l), name = describe(l)
  if (name) showTrick(name)
  if (points) sound.trick(score.combo)
}
bike.onCrash = () => {
  sound.crash()
  score.reset()
  showTrick(Math.abs(bike.x - FAKE.x) < FAKE.half && bike.z < FAKE.z + 4 && bike.z > FAKE.z && bike.y < 3 ? 'Beep beep!' : 'Wipeout!')
}
/** Vrai dès qu'une course a démarré : l'astuce ne sert plus. */
let raced = false
bike.onEvent = (e) => {
  if (e === 'loop') {
    score.add(600, 'loop')
    sound.trick(score.combo)
    showTrick('Loop!')
  } else {
    sound[e]()
    if (e === 'portal') teleported = true
    if (e === 'splash') { showTrick('Splash!'); if (!raced) showPlace('Boat race: sail through any yellow gate') }
    if (e === 'ashore') showTrick('Ashore!')
  }
}
ghost.onEnter = (on) => { model.munching = on; chase.swing = 0 }
ghost.onEat = (big) => { sound.chomp(big); model.muncher.bite(big) }
ghost.onPhase = (p) => {
  sound.ghost(p)
  if (p === 'hit') { // croqué : sa scène de mort, puis retour à la place
    score.reset()
    bike.speed = bike.vx = bike.vy = bike.vz = 0
    model.die()
    chase.drama = 1
  }
  if (p === 'caught') {
    finds.unlock(zones.find((z) => z.id === 'ghost')!)
  }
}
block.onEvent = (e) => {
  sound.block(e)
  if (e === 'grow') { score.add(400, 'mushroom'); showTrick('Super size!') }
}
island.onEvent = (e) => {
  sound.island(e)
  if (e === 'chomp') showTrick('Chomp!')
  if (e === 'erupt') { score.add(500, 'erupt'); sound.trick(score.combo); showTrick('Eruption!') }
  if (e === 'hatch') { score.award(2000); showTrick('It hatched!') }
}
island.onEgg = (n, total) => { sound.trick(n); score.award(300); showTrick(`Egg ${n}/${total}`) }
subway.trains.onEvent = (e, near) => {
  sound.train(e, near)
  if (e === 'board') { showTrick('All aboard!'); showPlace('Jump to hop off'); finds.unlock(zones.find((z) => z.id === 'subway')!) }
  if (e === 'back') showTrick('Mind the train!')
  const t = subway.trains.train
  if (e === 'doors' && t.open && near > 0.5) showPlace(`Next stop: ${['the ice lake', 'the plaza', 'the F1 start line', 'the data docks'][t.stop + t.dir]}`)
}
snow.run.onGate = (n, clean) => { if (clean) sound.trick(n); else { sound.block('bump'); showTrick('Missed! +2 s') } }
snow.run.onFinish = (time, missed) => {
  const best = load('slalom-1', 0), record = !best || time < best
  // Le plein de points pour un record, le quart pour une descente de plus
  const points = Math.round((slalomPoints(time) * (record ? 1 : 0.25)) / 10) * 10
  score.award(points)
  if (record) save('slalom-1', Math.round(time * 100) / 100)
  sound.boost()
  showPlace(`${record && best ? 'New best! ' : missed ? '' : 'Clean run! '}${time.toFixed(1)} s: +${points.toLocaleString('en-US')}`)
}
snow.heli.onEvent = snow.lift.onEvent = (e) => sound.block(e === 'board' ? 'grow' : 'bump')
snow.onEvent = (e) => {
  if (e === 'roar') { sound.roar('ape'); return }
  sound.land(1)
  if (e === 'acorn') { score.award(1500); sound.found(); showTrick('Crack!') }
}
let pelted = 0
snow.onBlast = (x, z) => {
  const d = Math.hypot(bike.x - x, bike.z - z), fast = Math.abs(bike.speed) > 5
  if (d < 45) sound.land(1 - d / 60)
  if (d >= 3.6 || !bike.launch(10)) return
  showTrick('Snowball!')
  if (fast && time > pelted) { pelted = time + 30; score.add(300, 'snowball'); sound.trick(score.combo) }
}
ghost.onWrap = () => { sound.portal(); sync() }
ghost.onPoints = (points, what) => {
  score.award(points)
  if (what !== 'dot') showTrick(`+${points.toLocaleString('en-US')}`)
  if (what === 'clear') { sound.trick(6); showPlace(`Level ${ghost.level}`) }
}
world.setBlast((x, z) => {
  const d = Math.hypot(bike.x - x, bike.z - z)
  if (d < 45) sound.blast(1 - d / 60)
  if (d < 3.8 && !circuit.inCar && bike.launch(12)) { score.add(300, 'blast'); sound.trick(score.combo); showTrick('Blasted!') }
})
world.setGame((what) => {
  score.add(what === 'dunk' ? 500 : 300, what)
  sound.trick(score.combo)
  showTrick(what === 'dunk' ? 'Slam dunk!' : 'Crunch!')
})
world.setRoar((who) => sound.roar(who))
regatta.onGate = (n) => { raced = true; sound.trick(n) }
regatta.onFinish = (time) => {
  const points = racePoints(time), best = load('race-2', 0), record = !best || time < best
  score.award(points)
  if (record) save('race-2', Math.round(time * 100) / 100)
  sound.boost()
  showPlace(`${record && best ? 'New best! ' : ''}${time.toFixed(1)} s: +${points.toLocaleString('en-US')}`)
}
circuit.best = load('monaco-lap-4', 0)
let coached = false
circuit.onEvent = (e, force = 0) => {
  if (e === 'enter') { score.reset(); sound.block('grow'); sync(); if (!coached) { coached = true; showPlace(document.documentElement.classList.contains('touch') ? 'Brake before the corners! Brake + gas to drift' : 'Brake before the corners! Brake + accelerate to drift') } }
  if (e === 'leave') sound.block('shrink')
  // Sorti de la piste : on est à vélo, le temps de revenir
  if (e === 'off') { sound.block('shrink'); showTrick('Off track!'); showPlace(`Ride back on the track: ${AWAY} seconds`) }
  if (e === 'back') { sound.block('grow'); showTrick('Back in the race!') }
  if (e === 'cut') { sound.block('bump'); showTrick('Shortcut!') }
  if (e === 'lost') { sound.block('bump'); showPlace('Too late! Get a new F1 at the start line') }
  if (e === 'light') sound.light(false)
  if (e === 'go') { sound.light(true); showTrick('Go!') }
  if (e === 'boost') sound.boost()
  if (e === 'bump') sound.block('bump')
  if (e === 'hit') { sound.clash(force); if (force > 9) showTrick('Crash!') }
}
circuit.onLap = (time) => {
  const before = circuit.best, record = !before || time < before
  // Le plein de points pour un record, trois fois rien pour un tour de plus
  const points = record ? lapPoints(time) : 100
  score.award(points)
  if (record) save('monaco-lap-4', Math.round(time * 100) / 100)
  sound.trick(record ? 6 : 2)
  if (circuit.phase !== 'race') showPlace(`${record && before ? 'New best! ' : ''}${time.toFixed(1)} s: +${points.toLocaleString('en-US')}`)
}
circuit.onFinish = (place, total, time) => {
  const points = place === 1 ? 2000 : 500
  score.award(points)
  sound.found()
  showPlace(`${place === 1 ? 'You win!' : `P${place}/${total}`} ${LAPS} laps in ${time.toFixed(1)} s: +${points.toLocaleString('en-US')}`)
}
online.onRace = (ms, ids, me) => circuit.announce(ms, ids, me)
onJoin(() => { circuit.enter(bike); sync() })
const drive = () => { if (circuit.toggle(bike)) sync() }
score.onBank = (total, record) => { if (record) showPlace(`New record: ${total.toLocaleString('en-US')}`) }
finds.onFind = () => {
  sound.found()
  popFinds(finds.count, zones.length)
  if (finds.count === zones.length) showFinale('Congratulations, you visited the whole map!')
}
setFinds(finds.count, zones.length)
listen((code) => {
  const digit = /^(?:Digit|Numpad)(\d)$/.exec(code)
  if (digit) goTo((+digit[1] + 9) % 10) // la touche 0 est la dixième
  if (code === 'KeyG') goTo(spawns.findIndex((s) => s.name === 'The arcade'))
  if (code === 'KeyR') { if (circuit.driving) circuit.reset(bike); else bike.respawn(); sync() }
  if (code === 'KeyF') drive()
  if (code === 'KeyM') showPlace(sound.toggle() ? 'Sound off' : 'Sound on')
  if (code === 'KeyE') openCard()
  if (code === 'KeyJ') acceptInvite()
  if (code === 'KeyC') chase.toggleView()
  if (code === 'KeyH') toggleHelp((helpOpen = !helpOpen))
}, (on) => sound.pause(on))

chase.attach(renderer.domElement)
for (const t of ['keydown', 'pointerup']) addEventListener(t, () => sound.start())
let place = 0
touchControls(() => goTo((place = (place + 1) % spawns.length)))
for (const id of ['offer', 'unrace', 'quit']) document.getElementById(id)!.addEventListener('click', drive)
document.getElementById('hint')!.addEventListener('click', () => toggleHelp((helpOpen = true)))
document.getElementById('close')!.addEventListener('click', () => toggleHelp((helpOpen = false)))

function resize() {
  view.resize()
  chase.camera.aspect = innerWidth / innerHeight
  chase.camera.updateProjectionMatrix()
  if (inGame()) view.render(0) // en pause : redessine l'image figée
}
addEventListener('resize', resize)
resize()

function advance(real: number) {
  // Léger ralenti au moment de l'impact, pour qu'on voie le vol.
  const dt = bike.crashed > CRASH_TIME - 0.35 ? real * 0.4 : real
  acc += dt
  if (model.dying >= 0) { acc = 0; prev.set(bike.x, bike.y, bike.z) }
  while (acc >= STEP) {
    prev.set(bike.x, bike.y, bike.z)
    const wasDown = bike.crashed > 0
    bike.step(STEP, input)
    acc -= STEP
    if ((wasDown && bike.crashed <= 0) || teleported) { teleported = false; sync() } // déplacé d'un coup : pas d'interpolation
  }
  ghost.update(bike, dt)
  block.update(bike, dt)
  island.update(bike, dt)
  subway.update(bike, dt)
  if (circuit.driving) { circuit.rivals = online.drivers(); circuit.cars = [...riders.cars.list.values()] }
  circuit.update(bike, dt)
  deuche.skid(dt)
  bumps.update(bike, riders.others.list.values(), !circuit.driving && !bike.rail && bike.loop < 0 && bike.crashed <= 0, secret(), dt)
  model.racing = chase.race = circuit.inCar
  setOffer(circuit.near, circuit.driving)
  snow.update(bike, dt, chase.camera.position)
  model.root.scale.setScalar(block.size)
  chase.size = block.size
  const a = acc / STEP
  pos.set(lerp(prev.x, bike.x, a), lerp(prev.y, bike.y, a) + bike.stepOffset, lerp(prev.z, bike.z, a))
  model.update(bike, pos, input.forward, dt, chase.camera.position)
  if (model.falling) pos.copy(model.focus)
  chase.aloft = snow.heli.riding
  chase.update(bike, pos, dt)
  if (model.dying >= 0) {
    setIris(1 - (model.dying - 1.95) / 0.36)
    if (model.dying > DEATH) { goTo(0); pos.copy(prev); reopen = REOPEN }
  } else if (reopen > 0 || !iris.hidden) setIris(1 - (reopen = Math.max(0, reopen - dt)) / REOPEN)
  world.follow(pos)
  world.tick((time += dt), dt, pos, chase.camera.position)
  regatta.update(bike.boat, bike.x, bike.z, time, dt)
  setRace(regatta.time, regatta.next < 0 ? -1 : regatta.passed, regatta.total)
  if (circuit.driving) setStatus(circuit.status)
  if (snow.run.next >= 0) setRace(snow.run.time, snow.run.next, snow.run.total)
  const points = score.total(finds.count, zones.length)
  online.send(bike, model.munching, input.forward, points, circuit.inCar ? circuit.lap : -1, secret())
  if ((rankLeft -= dt) <= 0) { rankLeft = 0.5; setRanking(online.ranking(points)); setInvite(online.invite() ?? (!circuit.driving && online.drivers().length ? MONACO : null)) }
  riders.update(online.riders, pos, time, dt)
  welcome(dt)
  score.update(dt, bike.grounded)
  setScore(score)
  finds.update(bike)
  const facing = projectAt(bike.x, bike.y, bike.z)
  if (facing !== project) showCard((project = facing)?.project ?? null)
  parkNote(dt)
  const s = facing?.screen, dir = bike.yaw
  chase.gaze = !!s && bike.grounded && bike.crashed <= 0 && Math.sin(dir) * Math.sin(s.ry) + Math.cos(dir) * Math.cos(s.ry) < -0.6
  sound.update(bike, input.forward, dt, circuit.inCar)
  sound.chopper(bike.y < -4 ? 0 : clamp(1 - snow.heli.at.distanceTo(bike) / 60, 0, 1), dt)
  setSpeed(circuit.inCar ? bike.speed * 2 : deuche.shown(bike.grounded ? bike.speed : Math.hypot(bike.vx, bike.vz)))
  setTurbo(circuit.inCar ? null : deuche.left(), deuche.cooling())

  // L'aide se replie toute seule une fois qu'on roule.
  ridden += Math.abs(bike.speed) * dt
  if (helpOpen && ridden > 60) toggleHelp((helpOpen = false))
}

/** Le monde est dessiné : l'écran de chargement s'efface. */
const boot = document.getElementById('boot')
let drawn = 0
function reveal() {
  if (++drawn !== 3) return
  boot?.classList.add('done')
  setTimeout(() => boot?.remove(), 700)
}

let last = performance.now()
renderer.setAnimationLoop((now) => {
  const dt = Math.min(0.05, Math.max(0, (now - last) / 1000))
  last = now
  if (inGame()) return
  advance(dt)
  portals.update(renderer, world.scene, pos, time, dt)
  view.render(dt)
  reveal()
})

goTo(0)

// Accès de debug, absent du build de production.
if (import.meta.env.DEV) {
  const game = { bumps, snow, subway, circuit, online, riders, regatta, island, ghost, block, score, finds, sound, bike, model, chase, input, goTo, advance, renderer, world, render: () => view.render() }
  Object.assign(window, { game })
  // Essais gardés sur cette machine
  for (const load of Object.values(import.meta.glob<(g: typeof game) => void>('./local/*.ts', { import: 'default' }))) void load().then((run) => run(game))
}
