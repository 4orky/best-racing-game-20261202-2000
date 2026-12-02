# Dustline Dash — a desert circuit racer

[![make.fun](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/4orky/best-racing-game-20261202-2000/rank.svg)](https://make.fun/c/best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/4orky/best-racing-game-20261202-2000/reward.svg)](https://make.fun/c/best-racing-game-20261202-2000)

Built for the [Make the best racing game](https://make.fun/c/best-racing-game-20261202-2000) bounty on make.fun.

## The game

Three laps around the Dustline Circuit, a desert loop with a long main
straight, a climbing S through the top and a tight hairpin down the left
side. You race VEX, JUNO and ORIN — three rivals who follow the racing
line, lift off for the bends and find a little extra pace when you leave
them behind.

The car has real weight to it: accelerate, brake, steer, and the tail
steps out if you grab the handbrake. Sand off the asphalt drags you
down, the wall pushes you back, and the cyan chevrons on the straights
are boost pads — hit one and you surge. A lap only counts once you have
passed every checkpoint, so there is no cutting back across the line.
First across the line wins; the results table shows every car, every
lap time and your best lap.

## How to play

| Key | What it does |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake and reverse |
| ← → / A D | Steer |
| Space | Handbrake (drift) |
| Mouse drag | Hold left or right of your car to steer |
| Click | Start the race, resume, race again |
| P | Pause |
| M | Mute |
| R | Restart after a race |

Everything is drawn on one canvas and every sound is synthesised with
the Web Audio API. The game runs from its own files with no network
requests at all.

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080 in a desktop browser. To hand the
entry in, run:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That writes `out/dossier.json` next to the copied `game/` and
`screenshots/` folders.

## Layout

- `game/index.html` — the page, a 1280×720 canvas and nothing else
- `game/src/config.js` — the numbers: sizes, colours, tuning, boost pads
- `game/src/random.js` — the seeded random source behind the dressing
- `game/src/track.js` — the Dustline Circuit: spline, samples, checkpoints
- `game/src/input.js` — keyboard and pointer state, one frame at a time
- `game/src/audio.js` — synthesised engine, skids, beeps and fanfare
- `game/src/world.js` — the simulation: physics, rivals, laps, timing
- `game/src/render.js` — every pixel: desert, track, cars, HUD, panels
- `game/src/shots.js` — the four staged scenes the screenshots show
- `game/src/main.js` — the entry point and the frame loop
- `main.ts` — the hand-in program that builds the dossier
- `screenshots/` — four real renders of the game's own code
