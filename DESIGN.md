# Epic Escape — Prototype Design

An endless fantasy escape game. The hero flees bands of humanoid hunters. Riding creatures is how you escape (and ram hunters down), and your weapons are how you fight back, but only on foot. The land itself is dangerous too.

## Platform & tech
- Runs in the browser, built in 3D with Three.js. Serve the folder over http (see README).
- Low-poly 3D world seen from an angled chase camera tilted overhead, which zooms out a little at high speed.

## Controls (keyboard + mouse)
| Input | Action |
|---|---|
| WASD / Arrows | Move / steer: W/↑ up the screen, S/↓ down, A/← left, D/→ right. Riding, pressing against the way your creature is moving reins it in to a stop before it sets off the new way |
| Left click (hold) / Space | Fire your primary weapon toward the cursor / in the facing direction |
| Right click / F | Sidearm strike: backup melee that also cuts arrows and spells out of the air |
| Q | Your hero's ability |
| E | Mount / dismount a nearby creature |
| Shift | Dash on foot (brief i-frames) / gallop boost when mounted |
| P / Esc | Pause |
| M | Mute / unmute all sound |

## Core rule: no shooting from the saddle
- **Nobody shoots or swings a sword while mounted, neither the hero nor enemies.** To use weapons, you have to get off.
- **Two exceptions.** Orc Hunters and Dark Knights ram from their mounts, and Dark Mages drop spell-bombs from their giant bats (see Hunters). The hero can charge a mount into hunters to hurt them. The hit only lands above about half the creature's top speed. Damage scales with speed, so a gallop hits harder, and the target is knocked back and stunned briefly. Griffins and bats are too light to ram.
- Attacks on a rider hit the creature first. When a creature's health reaches zero, the rider is thrown off.

## Game loop: endless survival
- The threat level rises over time (6 tiers: Noticed → Hunted → Pursued → Besieged → Doomed → Legendary). Each tier spawns more enemies, spawns them faster, adds new hunter types, and puts more of them on mounts.
- There's a cap on hunters at once (rising with the threat level). Every unlocked hunter type always gets a turn: if one has nobody in the hunt and the cap is full, the farthest off-screen low-tier hunter quietly drops out to make room (or, if they're all close by, the newcomer squeezes in up to 2 over the cap). So new arrivals like Dark Knights and Wraiths always show up when their tier begins.
- Score = time survived + gold collected + kills. The best score is saved locally.
- A run ends when the hero's health reaches zero.

## Heroes
On the title screen you pick one of five named heroes (Bob, Ava, Gary, Albert or Freya); a turning 3D preview shows them, with their health, speed, ability and weapons. The choice is saved in the browser. After a death, **Change Hero** goes back to this screen, and **Ride Again** keeps the same hero. Each hero has their own look and headgear, built on the voxel hero model.

| Hero | Health | Foot speed | Weapons | Ability [Q] |
|---|---|---|---|---|
| **Bob**, Archer | 100 | 6.0 | Hunter's Bow, Sword | **Machine Gun Arrows** (20s, on foot): for 4s fires on its own, twice as fast as the bow, in rings of 12 arrows flying out in every direction at once. Each ring is turned a little so the gaps fill in |
| **Ava**, Shadow | 90 | 6.3 | Throwing Knives, Sword | **Invisibility** (20s, also while riding): invisible for 5s. She (and her mount) fade to a pale, see-through ghost. She can move but not attack. No hunter can see, track or follow her: they stop shooting, ramming, bombing, teleporting and shoving, homing spells lose her, new hunters don't spawn ahead of her, and everyone searches around where she vanished |
| **Gary**, Runner | 85 | 7.0 | Hunter's Bow, Spear | **Double Speed** (20s, also while riding): double top speed and acceleration for 5s, running straight through trees, rocks and barricades |
| **Albert**, Swordsman | 130 | 5.6 | Heavy Crossbow, Sword | **Bladestorm** (20s, on foot): spins for 5s with his sword out, slashing every hunter within reach 4 times a second, flyers and dragons included, (30 damage each, about 120 a second) and cutting down their shots. He moves 20% faster while spinning, but can't fire. No damage can touch him while spinning (lava and Gloom Maws still kill) |
| **Freya**, Sorceress | 90 | 5.8 | Frost Staff, Spear | **Freeze** (30s): a bright ring of frost sweeps out from Freya to 18 units in about half a second, throwing off ice shards and leaving an icy sheen. Every hunter is frozen solid in a block of ice for 10s the moment the wave reaches them (they can't move or attack, but can still be hurt), and enemy shots and spell-bombs it passes shatter. A glowing border marks the edge of the area for about a second, then fades |

- **Frost Staff** (Freya's weapon): icy bolts, 22 damage every 0.6s, that chill hunters to half speed for 2 seconds.
- Abilities marked "on foot" follow the no-attacking-from-the-saddle rule. Pressing Q while riding shows "Dismount with [E] to use …".
- A large round [Q] icon at the bottom of the screen shows the ability (see HUD).

## Weapons
Each hero carries a fixed primary weapon and sidearm. Primary weapons are aimed at the cursor; hold to keep firing. Trees, rocks and pillars block every shot.

| Primary | Damage | Fire rate | Special |
|---|---|---|---|
| Hunter's Bow | 24 | Fast (0.35s) | Balanced |
| Heavy Crossbow | 52 | Slow (0.95s) | Bolts fly fast and punch through up to 2 hunters (each one deals 25% less) |
| Fire Staff | 26 | Medium (0.75s) | Fireballs burst on impact, against cover or at the end of their flight, scorching everyone within 2.6 units for up to 18 more |
| Frost Staff | 22 | Medium (0.6s) | Icy bolts chill hunters to half speed for 2s |
| Throwing Knives | 18 × 2 | Fast (0.45s) | A pair of spinning knives in a narrow fan; short range (about 13 units) |

| Sidearm | Damage | Speed | Reach / arc |
|---|---|---|---|
| Sword | 40 | Quick (0.5s) | Medium reach, wide arc |
| Battle Axe | 70 | Slow (0.9s) | Short reach, widest arc, big knockback |
| Spear | 46 | Quick (0.55s) | Long reach (3.4), narrow thrust |

Every sidearm can also cut incoming arrows and spells out of the air within its arc.

## Creatures (anyone can ride any of them)
| Creature | Speed | Health | Ram (full speed) | Special | Where it comes from |
|---|---|---|---|---|---|
| Moonmane Horse | Fast | Low | 22 | — | Roams wild; Dark Knights ride them |
| War Boar | Slowest, and slow to turn (about 1s for a 90° turn at full speed; pivots much faster when slow, and orc riders ease off to wheel round) | High | 34 | Smashes through trees, rocks and webs at speed. Each smash costs it: a tree cuts its speed to about 60% and holds it to 70% for 0.4s; a rock cuts it to about 35% and holds it to 45% for 0.8s (and hurts the boar more) | Roams wild; Orc Hunters ride them |
| Griffin | Fast | Lowest | none | Walks on the ground; **[Shift] takes off for 10 seconds** (15s cooldown after landing; Shift again lands early), flying over terrain, lava, webs and Gloom Maws. A warning shows if it's about to land over lava | Rarely found wild (about 1 in 9 wild creatures) |
| Giant Bat | Fast | Lowest | none | Like the griffin: [Shift] flight for 10 seconds | Only from Dark Mage riders (steal one!) |
| Dragon | Slow (6.4, about walking pace) | Highest (260) | none | **Always flying**: it never lands, so lava, rocks and water don't matter. **[Shift] breathes fire**: a 16-unit wall of flame straight ahead (3s cooldown) that burns hunters and their mounts for 5 seconds (14 damage every 0.45s) but never you. Kills count as yours. Dismounting over lava is still fatal | Only on the island in a lava lake (see Lands). One roosts over each island; reach it by flying there on a griffin, bat or gargoyle |
| Dire Wolf | Fast | Low | 16 | — | Only from Goblin riders (steal one!) |
| Gargoyle | Fast | High | 44 | Living stone with bat wings. Flies; swoops to ram hunters on the ground too | Only from Wraith riders (steal one!) |

- Wild creatures roam the map. Walk up and press E to ride.
- When an enemy rider dismounts to attack, their creature stands nearby. You can steal it, and they'll run back to remount it if you get away.

## Hunters (humanoid, ranged and mounted, plus dragons at the end)
| Tier | Hunter | Weapon | Arrives on |
|---|---|---|---|
| 1 | Goblin Archers | Short bow | Dire Wolves |
| 2 | Orc Hunters | Their boar (ram); heavy bow once unhorsed | War Boars |
| 3 | Dark Mages | Spell-bombs dropped from the saddle; slow homing hexes once grounded | Giant Bats |
| 4 | Dark Knights | Couched lance (ram); crossbow once unhorsed | Horses |
| 5 | Wraiths | Spectral staff, cast from the saddle; slows you | Gargoyles |
| 6 | **Dragons** (no rider) | Fire breath that leaves a wall of fire | Their own wings |

- Every hunter arrives mounted and must dismount to shoot. Riders gallop toward you, dismount within range, then keep their distance, strafe, and shoot.
- **Outrunning the hunt:** while you're on the move, hunters left more than about 55 units behind you give up and vanish (anyone over 100 units away vanishes regardless). A fresh hunter appears ahead of you shortly after, and while you're running most new hunters spawn up ahead to cut you off rather than behind. Standing still, nobody gives up.
- From Hunted (level 2) on, at least two Orc Hunters on boars are always in the chase. A new one spawns whenever there are fewer, and because boars are slow, they spawn ahead of where you're heading so they can cut you off.
- **Orc Hunters and Dark Knights are the exception: they never get off.** They charge on their mounts and ram you (orcs about 16 damage, knights about 14, more at speed). They knock you aside, thunder past, then wheel round for another pass about every 2.5 seconds. A charge brings them up to the full top speed of their creature, as fast as you'd be on it, but never faster. Orc boars smash through trees on the way. Knight horses are faster, and knights carry lances that they hold raised while riding and level at you when they charge. Kill the mount and the rider falls back to its bow or crossbow. While charging they keep their heads down and don't swerve round obstacles. A rammer that crashes head-on into something it can't smash through (a pillar, a tree for a knight's horse, a rock for a boar that isn't at full tilt) is **dazed** for a second: it stops dead with stars circling its head, then recovers. Lure them into rocks!
- **Dark Mages stay on their giant bats too.** They circle about 6 units above you and every 2–3 seconds drop a spell-bomb. A purple ring marks where it will land (it leads your movement a little), and it lands about a second later in a 2.2-unit burst for 16 damage that knocks you back. Run out of the ring to dodge it. Flying doesn't save you: if you're in the air (on a griffin, bat or gargoyle, or tossed by a dust devil), the bomb bursts at your height instead, above the ring. Kill the bat and the mage casts homing hexes on foot.
- **Wraiths teleport.** Every 4.5–6.5 seconds, a wraith within about 22 units vanishes (gargoyle and all) and reappears 2–3.5 units from you. A frost ring 4 units across marks where it landed, and 0.75 seconds later an ice blast goes off there: 12 damage and half speed for 1.5 seconds. Move out of the ring!
- **Wraiths never dismount either.** Their gargoyles fly in, land within range (about 10 units) and crouch while the wraith casts spectral bolts from the saddle, backing off if you come too close. If you get away, the gargoyle takes off and flies after you. A hit slows you to 65% speed for half a second. Kill the gargoyle and the wraith drifts through terrain on foot.
- **Dragons (Legendary, the final threat level)** are great horned beasts with no rider. At least one is always on the wing from Legendary on (two at most). They fly about 4 units up, circling within range. Every 2.5–3.5 seconds, after a short wind-up where their jaws flare, they breathe a 22-unit line of fire from up to 18 units away, leading you by how fast you're moving (so galloping straight on doesn't outrun it). The line reaches full length in a quarter of a second. It lands as a **wall of fire** that burns for 5 seconds and scorches anyone on the ground who stands in it or passes through: you, hunters and their mounts (14 damage every 0.45s). Flyers are above it. Lure hunters through it! Dragons have 340 health; arrows, spells and Albert's Bladestorm reach them but sword swings don't, and they drop 6 coins and a potion when slain.
- Arrows and spells are deliberately slow, so you can read and dodge them.
- There's a short wind-up before each shot (the arm rises and staff orbs swell). That's your window to dodge or slash the shot.
- Hunters on foot also shove you if they touch you.

## Hunter traps
From threat level 2 (Hunted), about every 9–14 seconds (faster from level 4), the hunters barricade the way **24–30 units ahead of where you're running**. Traps only appear while hunters are around, and never while you're flying.
- **Barricades:** a line of spiked log barricades rises out of the ground across your path, with dust and a warning hint ("The hunters have barricaded the way ahead!"). They block everyone's movement and arrows. Crashing into one at speed costs 10 damage (your mount first). War boars smash straight through. Barricades fall apart after 40 seconds.
- **Snares:** one gap in each barricade line hides a steel snare. It bites for 10 damage and holds you for 1.3 seconds; dash or gallop to wrench free. Hunters know where their snares are, so only you can trigger them.
- On the minimap, barricades show as small brown dots. Snares don't appear there.

## World: four lands
The world is endless and procedurally generated. A single slow noise field decides the land, so the lands always come in the same order: **Greenwood → Scorched Sands → Gloomwood → Burning Wastes**. Each only borders its neighbours in that chain. Roughly 33% of the map is Greenwood, 21% Sands, 32% Gloomwood and 14% Burning Wastes. The lands are large: a typical straight ride across the Sands is about 160 units (roughly 14 seconds on a horse), the Gloomwood about 280, the Burning Wastes about 400 and the Greenwood about 550. The start area is always Greenwood, and the first border is usually a few hundred units away. The ground, sky, fog and light blend across each border, and a banner names each land as you enter it. Every run starts in the Greenwood.

| Land | Looks like | Hazard |
|---|---|---|
| The Greenwood | Meadows, forests, ponds, rocks, ruins | **Spiderwebs**: anyone who runs into one is stuck nearly still for 1.6s, then the web tears. Dash or gallop to break free at once. Boars barge straight through. |
| The Scorched Sands | Sand, cacti, sandstone, bones, rare oases | **Dust devils** wander the sands. They sweep up anyone they touch (32 damage), whirl them round the funnel high in the air for about a second, then toss them out spinning. You can't act while you're held, and you land wherever you're thrown, lava included. They also swallow arrows and spells that pass through. |
| The Gloomwood | Dark pines, dead trees, glowing mushrooms, bogs | **Gloom Maws** never move, but they turn their jaws toward anyone near and open wider as you approach. Touching one means being devoured outright, mount and all. Flyers pass over safely. |
| The Burning Wastes | An ash shore, then black volcanic rock cut by winding rivers and pools of glowing lava. The rivers and pools meander, with ragged, irregular shores full of small bays, points and the odd rock islet. Rivers are always a solid width (never shallow threads) and break off often where the rock forms natural causeways across, so there are many ways through (in sampled areas essentially all the rock is connected). Hexagonal basalt column clusters, crusted boulders along the banks, embers and rising sparks. Deeper in, the rivers widen and lakes appear (roughly 10–35% of the ground is lava, depending on the area). **Dragon lakes**: deep in the Wastes, a great round lake of lava (about 26 units out from its centre, with a wobbly shore) surrounds a rocky island (about 11 units across from the centre). There's at most one per 200×200 area, and only where the whole lake fits well inside the lava zone (about 6 in 10 such areas have one). The ring of lava always goes all the way round, and the island is always solid ground. A tame red dragon hovers over each island, wandering but never straying far from it. If it's lost or ridden away, a new one roosts there when you come back. | **Lava**: all lava is deadly, and only lava looks like lava. It's drawn with a hard edge exactly where it turns deadly, and anyone on the ground whose centre crosses that edge burns up instantly, mount and all. Flyers are safe, but dismounting over lava is fatal. Hunters never wander or get jostled in, but a ram knocks them in. |

- In the Burning Wastes the minimap shows the lava in orange at fine detail, so you can spot the rock crossings and plan a route. A hint warns "Lava below! Don't dismount here." while you fly over it.
- Hazards treat the hero and hunters the same, so you can lure hunters into webs, dust devils and maws. Kills by hazards count toward your score.
- Trees, cacti, rocks and pillars block movement and projectiles, so use them as cover. Water slows anyone on the ground.
- Pickups: gold coins and healing potions, plus drops from defeated hunters. Both bob, spin and glow: coins are chunky gold voxel coins on a golden ground ring, and potions are glass bottles of glowing red draught with a heart label, a pink ring and a faint beam of light so you can spot them from afar. (Apples on trees are scenery.)

## Missions
A short campaign, taken one at a time and in order. Progress is saved between runs (in the browser, like badges), so a mission you finish stays finished, and the next one starts at once, even mid-run.

| # | Mission | Goal | Hint shown |
|---|---|---|---|
| 1 | 💀 Survive the Hunt | Survive until threat level 3 ("Pursued") | Keep moving: grab a mount and stay ahead of the hunters |
| 2 | 🦅 Wings of Gold | Find a griffin and ride it | Griffins are rare; gold dots on the map are free creatures |
| 3 | 🐉 Dragon Tamer | Find a dragon and ride it | A dragon roosts on an island in a lava lake, in the middle of the Burning Wastes; you'll need wings to cross the lava |

- Only the current mission counts: riding a griffin while you're still on mission 1 doesn't finish mission 2.
- The title screen shows the current mission (or "All 3 missions complete!"). During a run it sits under your health bar with its hint, and disappears once every mission is done.
- Finishing one pops up "Mission complete" in the corner with a chime, then a banner names the next mission (shown just after any mount or threat-level banner, so neither is lost). The fall screen lists missions completed that run.

## Badges
Simple achievements, each earned within a single run and then kept in this browser (like the best score). A pop-up announces each one the first time it's earned, the game-over screen lists any earned that run, and the title screen shows the whole shelf (greyed out until earned; hover for details).

| Badge | For |
|---|---|
| 🗡️ First Blood | Defeat a hunter |
| ⚔️ Hunter Hunted / 💀 Legend of the Hunt | Defeat 10 / 100 hunters in one run |
| 👺 🐗 🔮 🛡️ 👻 🐉 | Defeat one of each hunter type (goblin, orc, mage, knight, wraith, dragon) |
| ✨ Signature Move | Use your hero's special ability |
| 🦅 Sky Rider | Ride a griffin |
| 🐉 Dragon Rider | Reach a lava lake island and ride its dragon |
| 🐺 Beast Thief | Ride off on a hunter's creature (dire wolf, bat or gargoyle) |
| 🏇 Stable Master | Ride 4 different kinds of creature in one run |
| 💥 Battering Ram | Defeat a hunter by ramming it |
| 🌋 Let the Land Do It | A hunter dies to lava, a Gloom Maw or dragon fire |
| 🧭 Explorer | Visit all four lands in one run |
| 💰 Treasure Hunter | Collect 50 gold in one run |
| 🔥 Pursued / 👑 Legendary | Reach threat level 3 / the final threat level |
| ⏳ Five Minutes / 🏆 Unstoppable | Survive 5 / 10 minutes |

## HUD
- Health bar, mount health bar, weapon line (your primary and sidearm, or riding status), and the current mission with its hint.
- Two large round icons at the bottom centre: [Q] for the hero's ability and [Shift] for dash (on foot), gallop (riding), flight (griffin, bat) or breathing fire (dragon). Each shows:
  - Ready: a green glow, with a pulse the moment it comes back.
  - Cooling down: a dark sweep and the seconds left.
  - Active: a gold glow and arc, with the seconds left.
  - Unavailable: dimmed with "On foot only" when an on-foot ability is used while riding.
- Threat meter (skulls) and a banner when new hunters or riders join.
- Small health bars float over any hunter you've hurt: red for the hunter, plus a gold bar for their mount once it has taken damage.
- Minimap, tinted by land: hunters on foot (red), mounted hunters (orange), free creatures (gold), potions (pink), dust devils (sand), Gloom Maws (purple).
- Hints such as "[E] Ride the Dire Wolf", "Dismount with [E] to attack", "Caught in a web! [Shift] to tear free" and "A Gloom Maw! Don't touch it".

## Art style
- Voxel look: the hero, hunters, creatures, trees, pines, bushes, flowers and mushrooms are all built from blocks, with faces, boots, belts, armour, saddles with stirrups, manes, tusks, feathers and spines.
- Each model's blocks are merged into one mesh (per moving part for characters), so the extra detail doesn't cost frame rate.
- Voxel grass blades cover the ground, coloured by land, and the ground has subtle colour variation. Filmic tone mapping softens the lighting.

## Graphics quality
Three tiers keep the game smooth on slower devices:

| Tier | Resolution | Shadows | Grass | Particles | Antialiasing |
|---|---|---|---|---|---|
| High | Up to 2× (sharp on high-DPI screens) | Soft, 2048 map | Full | 700 | On |
| Medium | Up to 1.25× | Hard, 1024 map | About half | 450 | On |
| Low | 0.8× | Off | None | 220 | Off (from the next load) |

- **Auto (the default):** while the title screen loads, the game times its frames. Below 50 fps it drops a tier and measures again. During a run, if the average over 5 seconds falls below 38 fps it drops a tier and briefly shows "Graphics lowered to … for smoother play". The detected tier is remembered, and each visit first retries one tier higher, in case the slowdown was a one-off. Frames from a hidden tab are ignored.
- The **Graphics** menu on the title and pause screens shows the current tier ("Auto (High)") and lets you pick High, Medium or Low yourself.
- **Always on, for every tier:**
  - **Shader warm-up:** at load, every hero, hunter, creature, projectile and effect, plus one map section of each land, is drawn once out of sight, so no shader compiles during play (these used to cause 50–60ms stalls the first time a fireball, dragon or new land appeared).
  - **Merged map sections:** each section's trees, rocks, cacti and pillars are merged into a couple of meshes, its decor (bushes, flowers, embers, glowing mushrooms) into a couple more, and its ground patches and ponds into one or two. When a boar smashes something, that section's obstacle mesh is rebuilt without it. This cut map draw calls by about two thirds.
  - **Pickups:** each coin or potion is one shared, pre-merged mesh instead of a dozen pieces, and doesn't cast a shadow.
  - **Model cache:** each hunter and creature model is built once and cloned for later spawns (about 10× faster), and tiny parts such as eyes and buckles don't cast shadows.
  - **Far objects:** pickups and riderless creatures more than 80 units away aren't drawn (they're off-screen anyway).
  - **Map building:** sections are built one per frame (more only if they fit a 3ms budget), nearest first. The minimap redraws 8–20 times a second instead of every frame (it samples thousands of lava points in the Burning Wastes). When the ground recentres, already-painted colours are reused (about 6× faster).

## Sound
All sound is synthesized live in the browser (Web Audio), so there are no audio files.
- **Music:** a generative fantasy loop (a i–VI–VII–i chord progression with a pad and an arpeggio) that changes with the land: a bright Dorian mode in the Greenwood, an exotic Phrygian-dominant mode with a reedy pluck in the Sands, a slow, dark Aeolian mode in the Gloomwood, and a heavy Phrygian mode in the Burning Wastes. As the threat rises it speeds up and adds layers: frame drums from level 2, a snare and bass line from 3, hi-hats from 4, and a wandering lead melody from 5. The title screen plays a calm version. The music is muffled while paused and stops when you fall.
- **Effects:** a different sound for each weapon and sidearm, parried shots, hits and kills, being hurt, rams, coins and potions, mounting and dismounting, dash and gallop, explosions (spell-bombs and fireballs), hunters' shots, webs, snares, barricades going up, smashed trees, dust devils, Gloom Maws, lava, the threat-level horn, and the run start and death. Sounds from hunters and hazards get quieter with distance.
- **Controls:** Music and Sound volume sliders on the title and pause screens (saved in the browser), and M to mute or unmute. A "Muted" tag shows under the minimap while everything is muted.

## Out of scope for now
Dragon mount, weapon upgrades, phone/touch controls.
