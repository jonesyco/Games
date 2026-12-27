# BattleFrame source

TypeScript and [three.js](https://threejs.org/), built into one file: `../battleframe.html`. Edit the source, not that file.

## Build

You need [Node.js](https://nodejs.org/) 24 or later. The browser test also needs Chrome.

```
npm install
npm run build     # writes ../battleframe.html
npm run dev       # serves http://localhost:8123 and rebuilds on each reload
```

## Test

| Command | What it does |
| --- | --- |
| `npm run check` | Checks types |
| `npm test` | Tests the rules, and has a simulated pilot win every mission type in every landscape |
| `npm run browser` | Plays the built page in Chrome with real keys and mouse |
| `npm run balance` | Beginner, decent and expert pilots play whole campaigns in each tank, to show how hard the game is |
| `node test/listen.ts` | Records the game's sound in Chrome and prints how loud each gun is |
| `node test/shoot.ts` | Takes pictures of every screen and landscape into `shots/` |

## Where things are

The rules in `sim/` never touch the screen or sound. They report what happened as events, and `render/` and `audio/` show it.

| Part | File |
| --- | --- |
| Tanks, weapons, enemies, upgrades, landscapes and missions, as data | `src/config/` |
| One battle, step by step | `src/sim/world.ts` |
| Vehicle physics | `src/sim/physics.ts` |
| Weapons and projectiles | `src/sim/weapons.ts` |
| Damage, and shields | `src/sim/damage.ts`, `src/sim/shields.ts` |
| Enemy behaviour, and bosses | `src/sim/enemyAI.ts`, `src/sim/boss.ts` |
| Pathfinding, and terrain | `src/sim/navigation.ts`, `src/sim/terrain.ts` |
| Who attacks, when and from where | `src/sim/director.ts` |
| Mission goals | `src/sim/missions.ts` |
| Campaign map, salvage and upgrades | `src/sim/campaign.ts` |
| Screens and battles | `src/game/gameState.ts`, `src/ui/ui.ts` |
| Controls, settings and saves | `src/game/` |
| Drawing, cockpit and effects | `src/render/` |
| Guns and explosions, sample by sample | `src/audio/blasts.ts` |
| Mixer, other sounds and music | `src/audio/audio.ts` |

To add a weapon, enemy or upgrade, start with its entry in `src/config/`.
