# VTT Portfolio

**[Jouer en ligne](https://thomas-chmt.github.io/portfolio/)**

Une map 3D à parcourir en VTT, dans le navigateur (Three.js + TypeScript, sans moteur physique externe).

```
npm install
npm run dev
npm run build
```

- `src/world/layout.ts` : le plan de la map (rampes, bâtiments, trampolines, points de départ).
- `src/world/zones.ts` : les zones qui réagissent au passage du vélo. C'est là que les projets pourront se brancher.
- `src/world/easter.ts` et `crazy.ts` : clins d'œil et modules délirants.
- `src/world/infra.ts` : pont, néons du labyrinthe, méga rampe. `icons.ts` : les pictogrammes des enseignes.
- `src/world/harbor.ts` : le port (mer, grues, cargo, grande roue, kaiju).
- `src/projects.ts` : les projets (nom, texte, lien, dessin). `src/world/projects.ts` : leurs écrans par quartier (studio, port, arcade), les panneaux, le cimetière et les zones d'approche.
- `src/arcade.ts` : ouvre un jeu par-dessus la map et met le monde en pause.
- `public/games/` : les pages jouables (Flappy Bird, SUS Ball, Puissance 4, Snake, données de Brand-Markets, sécurité routière, migration du hêtre, pipeline de boutique, effaceur RGPD, Board Game Rental, Eco-pick, les cinq versions de Picchu). Les piques de Flappy sont dans `flappy/troll.js`.
- `src/world/park.ts` : la salle d'arcade sous la ville et ses deux rampes, place et port (serpent à rouler, panier, Puissance 4 géant, tuyaux). Ses dimensions sont dans `terrain.ts` (`HALL`, `SHAFTS`). Son mot d'entrée et les phrases d'accueil du départ sont dans `index.html` (`#note`, `#talk`).
- `src/world/holograms.ts` : baleine, dragon, méduses et VTT géants.
- `src/world/merge.ts` : regroupe le décor fixe pour limiter les appels de rendu.
- `src/world/giants.ts` : le ver, l'œil et le singe.
- `src/world/island-ground.ts` : le relief de l'île au sud de la baie. `island.ts` : sa jungle, ses dinosaures, son volcan et les cinq œufs.
- `src/world/pass.ts` : la colline entre la ville et le port, aplanie à la hauteur du pont, et ses deux routes.
- `src/world/circuit-ground.ts` : le tracé et le relief du circuit de Monaco (réduits à 55 %), ses tunnels et le terrain autour. `circuit.ts` : la route, la conduite de la monoplace, les tours et la course. `circuit-decor.ts` : le port, le casino, les façades, les tribunes. `palm.ts` : les palmiers. `src/bike/f1.ts` : la monoplace. Le départ des courses entre visiteurs est donné par le relais (`referee`).
- `src/world/snow-ground.ts` et `snow.ts` : le versant enneigé (pente, slalom, lac gelé, télésiège).
- `src/world/subway-ground.ts`, `subway.ts` et `subway-train.ts` : le métro, ses trois stations (lac gelé, place, port), le tunnel où l'on peut rouler et les rames.
- `src/world/fake.ts` : le faux tunnel peint.
- `src/bike/boat.ts` : le catamaran que devient le vélo dans l'eau du port (sa conduite est dans `physics.ts`, `stepBoat`) ; la baie et ses pentes sont dans `terrain.ts`.
- `graveyard/` : le code des vieux projets, lié depuis les tombes.
- `src/world/ghost.ts` : le fantôme d'arcade (dôme, yeux, bas en vagues).
- `src/world/landing.ts` : la réception de la méga rampe et le tunnel qui file aux docks. `mushroom.ts` : le bloc à champignon.
- `src/world/maze.ts`, `src/world/pacmaze.ts` et `src/bike/muncher.ts` : le labyrinthe sous la place, son plan, ses quatre fantômes et la conduite sur rails.
- `src/bike/car.ts` : la voiture au-delà de 88 km/h.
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
