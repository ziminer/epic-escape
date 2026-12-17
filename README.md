# Epic Escape

An endless 3D fantasy escape game for the browser. Flee goblin archers, orc hunters, dark mages, dark knights and wraiths, some riding dire wolves, boars, horses, griffins, giant bats or gargoyles, plus riderless dragons at the end. Deep in the Burning Wastes, a dragon you can ride roosts on an island in a lava lake. Pick one of five heroes, each with their own weapons and ability. Ride to escape (and ram hunters at speed), or dismount to fight. Cross greenwood, desert and gloomwood, each with its own hazard: spiderwebs, dust devils and Gloom Maws.

## Run it
Start a local web server from this folder. Browsers block ES modules from `file://`, so opening `index.html` directly won't work.

```bash
python3 -m http.server 8000
```

Then open http://localhost:8000. You need an internet connection because Three.js loads from a CDN.

## Files
- `index.html`: page, HUD and menus
- `game.js`: all game code (world generation, mounts, enemies, combat, camera, HUD)
- `audio.js`: music and sound effects, synthesized with the Web Audio API (no audio files)
- `DESIGN.md`: the prototype spec

## Tuning
The gameplay numbers are near the top of `game.js`:
- `REIN`: when pressing against your mount's direction brakes it, and how hard
- `FOOT`, `MT` (creatures), `ET` (hunters): speed, health, ram damage, size, weapons, which creature they ride and from which threat level
- `WILD`: how often a wild creature appears (which one is picked by each creature's `w` in `MT`)
- `RAM`: speed needed to ram, knockback, stun
- `SMASH`: how much boars slow down (and how long they stay slowed) when smashing through trees and rocks
- `DAZE`: how long charging rammers are dazed after crashing into an obstacle, and how fast and square-on the crash must be
- `ENEMY_RAM`, plus `rammer`/`ramDmg` in `ET`: which hunters charge instead of shooting, and how hard
- `BIOMES`, `BIO_T1`/`BIO_T2`/`BIO_T3`: land colours and lighting, and where one land turns into the next
- `BIO_SCALE`: how big the lands are (bigger = longer rides between them); `BIO_START_R`: how far around the start is kept Greenwood
- `LAVA_B`, `LAVA`: where the lava starts inside the Burning Wastes, river width (and minimum width) and layout, how often rock causeways cut the rivers (`gap`), lava lakes, and how wavy and ragged the shores are (`warp`, `rough`, `fine`). Lava is wherever `lavaF` > 0; the drawn lava and the deadly lava always use that same line
- `LAKE`: dragon lakes (lava ring round an island with a rideable dragon): grid `cell` size, island and lake radii (`ri`, `ro`), how often a qualifying area gets one (`chance`), and how far inside the lava zone it must sit (`inside`)
- `HAZ`: spiderweb, dust devil and Gloom Maw strength
- `ORC_HUNT`: how many orc boar riders are kept in the chase, and from which threat level
- `WRAITH`: how often wraiths teleport, how close to you they land, and their ice blast
- `DRAGON`: dragon count, fire-line length, how long the fire walls burn and how much they hurt (dragon stats are in `ET.dragon`)
- `RETIRE`: how far away a hunter must be before it can drop out to make room for a hunter type that's missing from the hunt
- `PURSUIT`: when hunters left behind give up, and how often new ones spawn ahead of you
- `TRAPS`: when and how often hunters set barricades and snares, how far ahead, and how much they hurt
- `SHOTS`: arrow and spell speeds, homing
- `CHARACTERS`: the heroes (look, health, foot speed, weapons, ability); `ABILITIES`: what each ability does and its cooldown
- `ICE_WAVE`: timing of Freya's freeze wave (how fast it spreads, how long the border shows, how long it fades)
- `BADGES`: the badge list (add one there, then call `award('id')` where it's earned)
- `WEAPONS`, `SIDEARMS`: weapon stats (damage, cooldown, range, pierce, blast, fan)
- `LV_T`: seconds at which each threat level starts
- `QUALITY`, `AUTO_Q`: graphics tiers (resolution, shadows, grass, particles) and when Auto steps down
- In `audio.js`: `SFX` (each sound effect's recipe) and `MUSIC_LANDS` (each land's scale, instruments and tempo)

## Checking models for flicker
Voxel models stack many boxes, and two faces in exactly the same plane flicker (z-fighting). Every box is grown by a tiny amount and `deZFight` nudges any remaining tied faces apart after a model is built. After changing a model, open the browser console and run `epic.checkFlicker()`: every hero, hunter and creature should report `0`.

## Profiling
In the browser console, `epic.prof.on = true`, play for a while, then read `epic.prof.sec`: total and worst time per part of the frame (enemies, chunks, render...), plus `epic.prof.worst` / `worstAt` for the slowest frame. `epic.render` shows draw calls and triangles for the last frame.

To clear your badges while testing, run `epic.resetBadges()` in the console. To start the missions over, run `epic.resetMissions()`.
