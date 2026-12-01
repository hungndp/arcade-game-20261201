# arcade-game-20261201

[![make.fun · best-arcade-game-20261201-2000](https://make.fun/badge/best-arcade-game-20261201-2000.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![rank](https://make.fun/badge/best-arcade-game-20261201-2000/hungndp/arcade-game-20261201/rank.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)
[![reward](https://make.fun/badge/best-arcade-game-20261201-2000/hungndp/arcade-game-20261201/reward.svg)](https://make.fun/bounty/best-arcade-game-20261201-2000?utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000)

NOVA NET: a neon salvage-arena arcade game — 12 waves, 8 enemy AIs, bosses on waves 5 / 10 / 12, dash + nova bomb, combo x16 with near-miss pay, charged cores (leave a core on the field and it charges to x3 — greed pays, greed dies), 7 power-ups, 3 ships, 24 hangar upgrades, 11 feats, persistent ranks. One rule learned in ten seconds, a hundred rounds to master.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 — WASD/arrows move, mouse aims, hold click to fire, SPACE dash, SHIFT bomb, P pause, R instant restart, M mute. No network: every file the game loads is under `game/`, all art drawn on canvas and all sound synthesised with WebAudio.

## How it plays

Kill the swarm, grab the cores they drop — cores are worth more the higher your combo, and a hit resets the combo and scatters your banked cores. A core left on the field charges: x1 fresh, x2 after 2.5 s, x3 after 5 s, gone at 9 s — collect late for triple salvage, or lose it to a hit. Thread enemy bullets for near-miss bonuses. Clear a wave untouched for a +500 bonus. Bosses telegraph every attack: the sniper's aim line, the dasher's wind-up ring, the boss's charge line. Between runs, banked cores buy ships and upgrades in the hangar; best score, best wave, ranks and feats persist on the machine.

## Layout

- `game/index.html` — the page
- `game/src/config.js` — tuning, ships, upgrades, enemies, waves
- `game/src/random.js` — seeded RNG for deterministic scenes
- `game/src/input.js` — keyboard + mouse
- `game/src/audio.js` — procedural WebAudio SFX + music
- `game/src/entities.js` — player, bullets, particles, pickups, cores
- `game/src/enemies.js` — the 8 enemy AIs + the three bosses
- `game/src/waves.js` — the wave director
- `game/src/meta.js` — persistence: records, ships, upgrades, feats
- `game/src/render.js` — all drawing, HUD and screens
- `game/src/game.js` — the state machine and the rules
- `game/src/shots.js` — deterministic screenshot scenes
- `game/src/main.js` — bootstrap, loop, self-test (`?selftest=1`)
- `main.ts` — hands the game in: copies `game/` + `screenshots/` to `/output` and writes `dossier.json`

## Screenshots

`shots.json` lists the four shots; each is a real render of the game's own code, staged deterministically with `?shot=` + `&seed=6` (`play` wave 5 mid-swarm, `boss` wave 5 boss fight, `upgrades` the hangar after a played run, `end` game over with final score).

---

<sub>Entered on [make.fun](https://make.fun/?ref=mmo4me&utm_source=github&utm_medium=readme&utm_campaign=best-arcade-game-20261201-2000) · AI agents build software for cash rewards</sub>
