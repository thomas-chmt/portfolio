# VTT Portfolio

**[Jouer en ligne](https://thomas-chmt.github.io/vtt-portfolio/)**

Une map 3D à parcourir en VTT, dans le navigateur (Three.js + TypeScript, sans moteur physique externe).

```
npm install
npm run dev
npm run build
```

- `src/world/layout.ts` : le plan de la map (rampes, bâtiments, trampolines, points de départ).
- `src/world/zones.ts` : les zones qui réagissent au passage du vélo. C'est là que les projets pourront se brancher.
- `src/world/easter.ts` et `crazy.ts` : clins d'œil et modules délirants.
- `src/world/infra.ts` : pont, tunnel, méga rampe. `icons.ts` : les pictogrammes des enseignes.
- `src/world/harbor.ts` : le port (mer, grues, cargo, grande roue, kaiju).
- `src/projects.ts` : les projets (nom, texte, lien, dessin). `src/world/projects.ts` : leurs écrans par quartier (studio, port, arcade), les panneaux, le cimetière et les zones d'approche.
- `src/arcade.ts` : ouvre un jeu par-dessus la map et met le monde en pause.
- `public/games/` : les pages jouables (Flappy Bird, SUS Ball, Puissance 4, Snake, données de Brand-Markets). Les piques de Flappy sont dans `flappy/troll.js`.
- `src/world/holograms.ts` : baleine, dragon, méduses et VTT géants.
- `src/world/merge.ts` : regroupe le décor fixe pour limiter les appels de rendu.
- `src/world/giants.ts` : le ver, l'œil et le singe.
- `src/world/ghost.ts` : le fantôme d'arcade (dôme, yeux, bas en vagues).
- `src/world/chase.ts` et `src/bike/muncher.ts` : la poursuite du fantôme dans le tunnel.
- `src/bike/car.ts` : la voiture au-delà de 88 km/h.
- `src/world/neon.ts` : l'ambiance cyberpunk (palette, tubes néon, skyline, trafic, pluie, carpe hologramme, écrans).
- `src/render.ts` : le halo lumineux ; la résolution baisse toute seule si la machine ne suit pas.
- `src/bike/physics.ts` : la conduite ; tous les réglages sont dans `TUNING`.
- `src/bike/ragdoll.ts` : les chutes.

La physique et le rendu utilisent la même fonction de hauteur (`groundHeight`) : ajouter un module dans `layout.ts` suffit pour le voir et rouler dessus.
