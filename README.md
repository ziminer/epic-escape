# Epic Escape

An endless 3D fantasy escape game for the browser. Flee goblin archers, orc hunters, dark mages, dark knights and wraiths, some riding dire wolves, boars, horses, griffins or wyverns. Customize your hero and pick a starting loadout (bow, crossbow, fire staff or throwing knives, plus a sword, axe or spear). Ride to escape (and ram hunters at speed), or dismount to fight. Cross greenwood, desert and gloomwood, each with its own hazard: spiderwebs, dust devils and Gloom Maws.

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
- `FOOT`, `MT` (creatures), `ET` (hunters): speed, health, ram damage, size, weapons, which creature they ride and from which threat level
- `WILD`: how often a wild creature appears (which one is picked by each creature's `w` in `MT`)
- `RAM`: speed needed to ram, knockback, stun
- `ENEMY_RAM`, plus `rammer`/`ramDmg` in `ET`: which hunters charge instead of shooting, and how hard
- `BIOMES`, `BIO_T1`/`BIO_T2`/`BIO_T3`: land colours and lighting, and where one land turns into the next
- `BIO_SCALE`: how big the lands are (bigger = longer rides between them); `BIO_START_R`: how far around the start is kept Greenwood
- `LAVA_B`, `LAVA`: where the lava starts inside the Burning Wastes, river width and layout, how often rivers pinch shut into rock crossings, and lava lakes
- `HAZ`: spiderweb, dust devil and Gloom Maw strength
- `ORC_HUNT`: how many orc boar riders are kept in the chase, and from which threat level
- `PURSUIT`: when hunters left behind give up, and how often new ones spawn ahead of you
- `TRAPS`: when and how often hunters set barricades and snares, how far ahead, and how much they hurt
- `SHOTS`: arrow and spell speeds, homing
- `WEAPONS`, `SIDEARMS`: the starting weapon choices (damage, cooldown, range, pierce, blast, fan); `LOOKS`, `DEFAULT_HERO`: the hero's appearance options and defaults
- `LV_T`: seconds at which each threat level starts
- In `audio.js`: `SFX` (each sound effect's recipe) and `MUSIC_LANDS` (each land's scale, instruments and tempo)
