# VTT Portfolio

**[Jouer en ligne](https://thomas-chmt.github.io/portfolio/)**

Une map 3D à parcourir en VTT, dans le navigateur (Three.js + TypeScript, sans moteur physique externe).

```
npm install
npm run dev
npm run build
```

- `src/world/plan.ts` : le plan d'ensemble (docks, front de port, baie, limites de la map). `layout.ts` : ce qu'on y pose (rampes, bâtiments, trampolines, points de départ).
- `src/world/zones.ts` : les zones qui réagissent au passage du vélo. C'est là que les projets pourront se brancher.
- `src/world/easter.ts` et `crazy.ts` : clins d'œil et modules délirants.
- `src/world/infra.ts` : pont, néons du labyrinthe, méga rampe. `icons.ts` : les pictogrammes des enseignes.
- `src/world/harbor.ts` : le port (mer, grues, cargo, grande roue, kaiju).
- `src/projects.ts` : les projets (nom, texte, lien, dessin). `src/world/projects.ts` : leurs écrans par quartier (studio, port, arcade), les panneaux, le cimetière et les zones d'approche.
- `src/arcade.ts` : ouvre un jeu par-dessus la map et met le monde en pause.
- `public/games/` : les pages jouables (Flappy Bird, SUS Ball, Puissance 4, Snake, données de Brand-Markets, sécurité routière, migration du hêtre, pipeline de boutique, effaceur RGPD, Board Game Rental, Eco-pick, les cinq versions de Picchu). Les piques de Flappy sont dans `flappy/troll.js`.
- `src/world/games-ground.ts` : le plan du quartier arcade, au bord du circuit (entrée, rue des tuyaux, terrain de basket, Puissance 4, serpent au-dessus du tunnel). `park.ts` dessine les jeux, `layout.ts` pose ce qu'on heurte. Le mot d'entrée et les phrases d'accueil sont dans `index.html`.
- `src/world/holograms.ts` : baleine, dragon, méduses et VTT géants.
- `src/world/merge.ts` : regroupe le décor fixe pour limiter les appels de rendu.
- `src/world/giants.ts` : le ver, l'œil et le singe.
- `src/world/island-ground.ts` : le relief de l'île au milieu de la baie. `island.ts` : sa jungle, ses dinosaures, son volcan et les cinq œufs.
- `src/world/streets.ts` : les rues du haut de la ville (autour du casino), la route qui descend aux docks, la colline du pont, et les endroits où ces rues rejoignent le circuit.
- `src/world/circuit-ground.ts` : le tracé et le relief du circuit de Monaco (réduits à 55 %), ses tunnels et le terrain autour. `circuit.ts` : la route (12 m, une rue comme les autres à vélo ; vibreurs et barrières lumineuses n'apparaissent qu'en F1), la conduite de la monoplace (F près de la ligne de départ, dix secondes pour revenir quand on sort), les tours et la course. `town.ts` : où sont les immeubles, tribunes, yachts et panneaux du bord de piste, et ce qu'on heurte. `circuit-decor.ts` : leur dessin. `palm.ts` : les palmiers. `src/bike/f1.ts` : la monoplace. Le départ des courses entre visiteurs est donné par le relais (`referee`).
- `src/world/tyres.ts` : la gomme et la fumée des pneus en F1. Freinage, dérapage et temps d'attente après une coupe sont réglés en haut de `circuit.ts` (`CAR`, `DRIFT`, `FINE`).
- `src/world/snow-ground.ts` et `snow.ts` : le versant enneigé (pente, slalom, lac gelé, télésiège). `freeride.ts` : le hors-piste, tout le versant ouest sans bord fermé (barres à sauter et bosses au milieu, face ouverte à droite, combe et arête à gauche, replat du yéti) ; `heli.ts` : l'hélicoptère qui y dépose. Sur la neige on est à skis (`src/bike/ski.ts`) : seule la pente fait avancer.
- `src/world/subway-ground.ts`, `subway.ts` et `subway-train.ts` : le métro, ses quatre stations (lac gelé, centre-ville, départ du circuit, docks), le tunnel où l'on peut rouler et les rames.
- `src/world/fake.ts` : le faux tunnel peint.
- `src/bike/boat.ts` : le catamaran que devient le vélo dans l'eau du port (sa conduite est dans `physics.ts`, `stepBoat`) ; la baie et ses cales sont dans `plan.ts`.
- `graveyard/` : le code des vieux projets, lié depuis les tombes.
- `src/world/ghost.ts` : le fantôme d'arcade (dôme, yeux, bas en vagues).
- `src/world/landing.ts` : la réception de la méga rampe et les trois tunnels sous la montée du circuit (méga rampe, pont, avenue des docks). `mushroom.ts` : le bloc à champignon.
- `src/world/maze.ts`, `src/world/pacmaze.ts` et `src/bike/muncher.ts` : le labyrinthe sous la place, son plan, ses quatre fantômes et la conduite sur rails.
- `src/bike/car.ts` : la voiture au-delà de 88 km/h.
- `src/bike/moto.ts` et `src/world/sign.ts` : la moto de lumière secrète, que les autres riders voient aussi, et la pancarte perdue qui dit comment l'avoir.
- `src/bike/deuche.ts` : l'autre véhicule secret, une petite voiture toute ronde aux suspensions très molles. `secret.ts` : ce qu'il partage avec la moto, le mot à taper et les réglages de conduite.
- `src/world/circuit-room.ts` : la place autour de la piste, où la monoplace peut déborder avant d'être sortie. `contact.ts` : les chocs entre voitures ; on prédit où est l'autre malgré le retard du réseau, et chaque joueur ne déplace que la sienne. `sparks.ts` : les étincelles. `bumps.ts` : les mêmes chocs entre riders sur le reste de la carte ; ceux de la course et les autres ne se touchent pas.
- `src/world/neon.ts` : l'ambiance cyberpunk (palette, tubes néon, skyline, trafic, pluie, carpe hologramme, écrans).
- `src/render.ts` : le halo lumineux ; la résolution baisse toute seule si la machine ne suit pas.
- `src/bike/physics.ts` : la conduite ; tous les réglages sont dans `TUNING`.
- `src/bike/ragdoll.ts` : les chutes.
- `src/score.ts` : les figures, le combo et le total de points montré en ligne.
- `src/online.ts` et `src/riders.ts` : les autres visiteurs connectés (échanges, puis affichage) et le classement.
- `server/` : le relais (Cloudflare Worker). Il passe les positions entre visiteurs (`src/index.ts`) et met les joueurs face à face (`src/table.ts`). Il ne garde rien.
- `src/world/stack.ts` : les clins d'oeil aux outils utilisés (Google Cloud, Firebase, Vue, Android, Python, MySQL, Java, Node, FastAPI, Tailwind), sans texte.
- `src/world/regatta.ts` : la course du catamaran (portes, chrono, points). Le tracé est la liste `COURSE`.
- `public/games/versus.js` : le mode en ligne de Puissance 4 et SUS Ball. Pour SUS Ball, chaque écran calcule toute la partie et n'envoie que ses touches : rien d'aléatoire dans `step()` en ligne.

La physique et le rendu utilisent la même fonction de hauteur (`groundHeight`) : ajouter un module dans `layout.ts` suffit pour le voir et rouler dessus.

## Riders en direct

En local, lancer le relais à côté du jeu, puis des riders d'essai si besoin :

```
cd server
npm install
npm run dev
node bots.mjs 5 60
```

En ligne, le jeu reste solo tant que `VITE_LIVE_URL` (l'adresse `wss://` du relais) n'est pas définie au moment du build. Le relais et le site doivent être publiés ensemble : ils s'échangent dix valeurs par rider, et une autre longueur est refusée. Les points sont annoncés par le jeu, donc à titre d'affichage seulement.
