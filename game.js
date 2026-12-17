// Epic Escape — endless fantasy escape game (Three.js prototype)
import * as THREE from 'three';
import { sfx, music, audioSettings, setVolume } from './audio.js';
window.__epicLoaded = true;

// ======================================================================
// Helpers
// ======================================================================
const TAU = Math.PI * 2;
const rand = (a, b) => a + Math.random() * (b - a);
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const hyp = Math.hypot;
function angDiff(a, b) {
  let d = (b - a) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}
function hash(x, y, s) {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263) + Math.imul(s | 0, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
function mulberry(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const s = (t) => t * t * (3 - 2 * t);
  const a = hash(xi, yi, SEED), b = hash(xi + 1, yi, SEED), c = hash(xi, yi + 1, SEED), d = hash(xi + 1, yi + 1, SEED);
  const u = s(xf), v = s(yf);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function pickWeighted(list, wfn) {
  let tot = 0;
  for (const it of list) tot += wfn(it);
  let r = Math.random() * tot;
  for (const it of list) { r -= wfn(it); if (r <= 0) return it; }
  return list[list.length - 1];
}

// ======================================================================
// Game data
// ======================================================================
const FOOT = { speed: 6.0, accel: 50, r: 0.45 }; // speed is set per character
// Riding: pressing more than `angle` radians away from where the creature is heading reins it in
// (brakes at `brake` x its acceleration) until it has nearly stopped; then it sets off the new way.
const REIN = { angle: 2.2, brake: 1.6 };

// Rideable creatures. Anyone (hero or enemy) can ride any of them.
// flyAbility: when the hero rides it, it walks, and [Shift] takes off for `dur` s, then `cd` s before it can again
// turn: max turning rate at full speed (radians/second; none = turns freely). Slower creatures pivot faster.
// w = how often it roams wild; wolves and gargoyles only arrive under enemy riders (steal them!).
// ram = damage dealt when the hero charges into a hunter at full speed (scales with speed; griffins can't ram).
const MT = {
  horse:   { name: 'Moonmane Horse', plural: 'Horses',      speed: 11.6, accel: 19, hp: 90,  r: 0.85, w: 5, ram: 22 },
  boar:    { name: 'War Boar',       plural: 'War Boars',   speed: 8.2,  accel: 14, hp: 170, r: 0.95, w: 3, ram: 34, smash: true, turn: 1.5 },
  griffin: { name: 'Griffin',        plural: 'Griffins',    speed: 10.2, accel: 17, hp: 70,  r: 0.85, w: 1, ram: 0, fly: true, flyAbility: { dur: 10, cd: 15 } },
  bat:     { name: 'Giant Bat',      plural: 'Giant Bats',  speed: 10.6, accel: 18, hp: 55,  r: 0.8,  w: 0, ram: 0, fly: true, flyAbility: { dur: 10, cd: 15 } },
  // the island dragon: never found wild elsewhere, always aloft (it can't land), slow, and [Shift] breathes a wall of fire
  drake:   { name: 'Dragon',         plural: 'Dragons',     speed: 6.4, accel: 9,  hp: 260, r: 1.3,  w: 0, ram: 0, fly: true, lair: true, breath: { cd: 3, len: 16 } },
  wolf:    { name: 'Dire Wolf',      plural: 'Dire Wolves', speed: 10.8, accel: 21, hp: 60,  r: 0.7,  w: 0, ram: 16 },
  gargoyle: { name: 'Gargoyle',      plural: 'Gargoyles',   speed: 11.4, accel: 13, hp: 190, r: 1.05, w: 0, ram: 44, fly: true }, // living stone: tough, hits hardest
};
// minSpeed: fraction of the creature's top speed needed to ram. Galloping (x1.5 speed) hits harder.
const RAM = { minSpeed: 0.45, knock: 14, cd: 0.5, stun: 0.5 };
// Hunters that ram (see ET.rammer): charge speed boost inside chargeR, knockback on the hero, time between hits
// Charging rammers (orc boars, knights' horses) that crash head-on into something they can't smash
// through are dazed: they stop dead for `time` seconds with stars round their head. `minSpeed` is a
// share of the mount's top speed; `head` is how square-on the hit must be (1 = dead on); `cd` stops
// them being dazed again straight after recovering.
const DAZE = { time: 1.0, minSpeed: 0.55, head: 0.5, cd: 2 };
const ENEMY_RAM = { chargeR: 12, boost: 1.25, knock: 12, cd: 2.5, pass: 1.1, cap: 1 };
const ENEMY_RIDE_SPEED = 0.92; // enemy riders are slightly slower than the hero on the same beast

// Projectile types
const SHOTS = {
  arrow:     { kind: 'arrow', speed: 12, color: '#c23b2b' },
  heavy:     { kind: 'arrow', speed: 10, color: '#3a2a1a', scale: 1.5 },
  bolt:      { kind: 'arrow', speed: 15, color: '#b3202a' },
  hex:       { kind: 'orb',   speed: 7,  color: '#c070ff', size: 0.32, homing: 1.0 },
  soul:      { kind: 'orb',   speed: 9,  color: '#bff7f4', size: 0.26, homing: 0.7 },
  heroArrow: { kind: 'arrow', speed: 19, color: '#f2c641' },
  heroBolt:  { kind: 'arrow', speed: 26, color: '#7fd0ff', scale: 1.25 },
  fireball:  { kind: 'orb',   speed: 14, color: '#ff8a2a', size: 0.3 },
  frostbolt: { kind: 'orb',   speed: 15, color: '#9fe0ff', size: 0.26 },
  knife:     { kind: 'knife', speed: 22, color: '#dfe7ee' },
};

// All enemies are humanoids and every one arrives mounted. They can only attack on foot,
// so they gallop in, dismount within range, then shoot.
// shot/sdmg/range/cd/aim: their ranged attack (aim = wind-up before firing, a dodge window).
// dmg: melee shove when touching you on foot. ride: the creature they arrive on.
// bomber: never dismounts while its creature lives. It circles overhead and drops spell-bombs that fall
// onto a marked spot and burst (bomb.r radius, bomb.fall seconds to land). On foot it casts normally.
// rammer: never dismounts while its creature lives. It charges and rams for ramDmg (scaled by speed),
// thunders past, then wheels round for another pass. On foot (creature killed) it falls back to its bow.
const ET = {
  goblin: { name: 'Goblin Archers', one: 'Goblin Archer', lvl: 1, hp: 20,  speed: 6.2, dmg: 5,  r: 0.4,  w: 10, weapon: 'bow',   shot: 'arrow', sdmg: 6,  range: 13, cd: [1.6, 2.4], aim: 0.45, ride: 'wolf' },
  orc:    { name: 'Orc Hunters',    one: 'Orc Hunter',    lvl: 2, hp: 110, speed: 5.6, dmg: 14, r: 0.7,  w: 8,  weapon: 'bow',   shot: 'heavy', sdmg: 14, range: 14, cd: [2.4, 3.2], aim: 0.6,  ride: 'boar', rammer: true, ramDmg: 16 },
  mage:   { name: 'Dark Mages',     one: 'Dark Mage',     lvl: 3, hp: 45,  speed: 6.0, dmg: 6,  r: 0.45, w: 3,  weapon: 'staff', shot: 'hex',   sdmg: 14, range: 16, cd: [2.0, 3.0], aim: 0.6,  ride: 'bat', bomber: true, bomb: { dmg: 16, r: 2.2, fall: 1.1, cd: [2.2, 3.2], orbit: 6 } },
  knight: { name: 'Dark Knights',   one: 'Dark Knight',   lvl: 4, hp: 150, speed: 7.0, dmg: 16, r: 0.6,  w: 4,  weapon: 'crossbow', shot: 'bolt', sdmg: 12, range: 15, cd: [1.5, 2.2], aim: 0.4, ride: 'horse', rammer: true, ramDmg: 14 },
  wraith: { name: 'Wraiths',        one: 'Wraith',        lvl: 5, hp: 55,  speed: 7.6, dmg: 10, r: 0.5,  w: 3,  weapon: 'staff', shot: 'soul',  sdmg: 10, range: 14, cd: [1.6, 2.4], aim: 0.4,  ride: 'gargoyle', ghost: true, hover: 0.35, saddleShot: true, slow: { t: 0.5, k: 0.65 }, blink: true },
  // beast: no rider, no mount; it flies by itself at `hover` and attacks with `breath` (see DRAGON)
  dragon: { name: 'Dragons',        one: 'Dragon',        lvl: 6, hp: 340, speed: 7.8, dmg: 18, r: 1.5,  w: 2,  weapon: 'none',  shot: null,    sdmg: 0,  range: 18, cd: [2.6, 3.6], aim: 0.55, beast: true, fly: true, hover: 4.4 },
};
// Dragons (final threat level): at most `max` at once. They breathe a line of fire `len` long toward
// the hero; it lands as `segs` burning patches that stay alight for `burn` seconds and scorch anyone
// on the ground passing through them (`dmg` every `tick` seconds). `loot`: coins dropped on death.
// Wraiths blink: every `cd` seconds, when within `range` of the hero, a wraith (and its gargoyle)
// vanishes and reappears `near` units from the hero. A frost ring marks the spot and after `warn` seconds
// an ice blast of radius `r` goes off there: `dmg` damage and slowed to `slow.k` speed for `slow.t` s.
const WRAITH = { cd: [4.5, 6.5], range: 22, near: [2, 3.5], warn: 0.75, r: 4, dmg: 12, slow: { t: 1.5, k: 0.5 } };
const DRAGON = { max: 2, len: 22, segs: 18, sweep: 0.25, lead: 0.35, burn: 5, r: 1.05, dmg: 14, tick: 0.45, loot: 6 }; // sweep: seconds for the fire to reach full length
const ET_LIST = Object.keys(ET);
const LV_T = [0, 25, 55, 90, 135, 190];
// Orc boar riders: from this threat level, keep at least `min` charging at you; slow boars spawn within `spread` radians of your heading
// Wild creatures: chance a map chunk has one (which creature is picked by each MT entry's `w`)
const WILD = { chance: 0.12 };
const ORC_HUNT = { minLevel: 2, min: 2, spread: 1.0 };
// Outrunning the hunt: while you move faster than `speed`, hunters more than `behind` units back (and behind you)
// give up and vanish, and fresh ones spawn ahead (within `spread` radians of your heading, `ahead` of the time).
// Anyone beyond `far` vanishes regardless. `respawn`: seconds until a replacement after one gives up.
const PURSUIT = { speed: 4, behind: 55, far: 100, spread: 1.1, ahead: 0.8, respawn: 0.8 };
const LV_NAME = ['Noticed', 'Hunted', 'Pursued', 'Besieged', 'Doomed', 'Legendary'];

// Starting loadout, picked on the title screen. Primary weapons (on foot only):
// shot: projectile type; pierce: hunters a shot passes through; blast: splash on impact; fan: angle offsets of a multi-shot
const WEAPONS = {
  bow:      { name: "Hunter's Bow",    desc: 'Quick arrows. Hold to keep firing.',                    shot: 'heroArrow', dmg: 24, cd: 0.35, life: 1.3, knock: 4 },
  crossbow: { name: 'Heavy Crossbow',  desc: 'Slow to reload. Bolts hit hard and punch through.',     shot: 'heroBolt',  dmg: 52, cd: 0.95, life: 1.1, knock: 9, pierce: 2 },
  staff:    { name: 'Fire Staff',      desc: 'Fireballs burst on impact, scorching everyone nearby.', shot: 'fireball',  dmg: 26, cd: 0.75, life: 1.3, knock: 6, blast: { r: 2.6, dmg: 18 } },
  frost:    { name: 'Frost Staff',     desc: 'Icy bolts that chill hunters, slowing them to half speed for 2 seconds.', shot: 'frostbolt', dmg: 22, cd: 0.6, life: 1.3, knock: 3, chill: 2 },
  knives:   { name: 'Throwing Knives', desc: 'A pair of spinning knives. Short range.', shot: 'knife',     dmg: 18, cd: 0.45, life: 0.6, knock: 3, fan: [-0.1, 0.1] },
};
// Sidearms: melee swing that also cuts arrows and spells out of the air
const SIDEARMS = {
  sword: { name: 'Sword',      desc: 'Balanced, quick slash.',      dmg: 40, reach: 2.1, arc: 1.25, cd: 0.5,  swing: 0.22, knock: 10 },
  axe:   { name: 'Battle Axe', desc: 'Slow, wide and crushing.',    dmg: 70, reach: 2.0, arc: 1.6,  cd: 0.9,  swing: 0.32, knock: 16 },
  spear: { name: 'Spear',      desc: 'Long reach, narrow thrust.',  dmg: 46, reach: 3.4, arc: 0.55, cd: 0.55, swing: 0.2,  knock: 12 },
};
// Playable characters. Each has a fixed look (built on the hero model's appearance options), a
// loadout from WEAPONS/SIDEARMS, health, foot speed and one ability on [Q].
const DEFAULT_HERO = { skin: '#e8c39e', hair: '#6b3d1c', style: 'short', beard: false, tunic: '#2f56b0', cloak: '#2f7a3a', extra: null, weapon: 'bow', sidearm: 'sword' };
// dur: how long the ability lasts; foot: on foot only (abilities that attack follow the
// no-attacking-from-the-saddle rule)
const ABILITIES = {
  rapid:  { name: 'Machine Gun Arrows', icon: '\u{1F3F9}', desc: 'For 4 seconds, fires rings of arrows in every direction at once, all on its own.', cd: 20, dur: 4, foot: true, rate: 2, ring: 12 },
  invis:  { name: 'Invisibility', icon: '\u{1F47B}', desc: 'Turns invisible for 5 seconds. You can move (even riding) but not attack. Hunters can\'t see or follow you, and search where you vanished.', cd: 20, dur: 5 },
  haste:  { name: 'Double Speed', icon: '\u26A1', desc: 'Runs (or rides) at double speed for 5 seconds, straight through trees, rocks and barricades.', cd: 20, dur: 5, speed: 2 },
  storm:  { name: 'Bladestorm', icon: '\u{1F300}', desc: 'Spins for 5 seconds, slashing every hunter around and cutting down their shots. Invincible while spinning, and you move 20% faster.', cd: 20, dur: 5, foot: true, speed: 1.2, tick: 0.25, dmg: 30, reach: 1.6, knock: 9 },
  freeze: { name: 'Freeze', icon: '\u2744\uFE0F', desc: 'Freezes every hunter within 18 units solid for 10 seconds, and shatters their shots and spell-bombs.', cd: 30, dur: 0, r: 18, time: 10 },
};
const CHARACTERS = {
  bob:    { name: 'Bob',    title: 'Archer',     hp: 100, speed: 6.0, weapon: 'bow',    sidearm: 'sword', ability: 'rapid',
            blurb: 'Never met a problem that enough arrows couldn\'t solve.',
            look: { skin: '#e8c39e', hair: '#6b3d1c', style: 'short', beard: true, tunic: '#2f7a3a', cloak: '#4a3a2a', extra: 'feather' } },
  ava:    { name: 'Ava',    title: 'Shadow',     hp: 90,  speed: 6.3, weapon: 'knives', sidearm: 'sword', ability: 'invis',
            blurb: 'Here one moment, gone the next.',
            look: { skin: '#f1d2b4', hair: '#2a1d14', style: 'ponytail', tunic: '#3a3a40', cloak: '#1e1e24', extra: 'mask' } },
  gary:   { name: 'Gary',   title: 'Runner',     hp: 85,  speed: 7.0, weapon: 'bow',    sidearm: 'spear', ability: 'haste',
            blurb: 'The fastest legs in the land, and he knows it.',
            look: { skin: '#9a6a44', hair: '#2a1d14', style: 'short', tunic: '#c9a227', cloak: '#a8302a', extra: 'headband' } },
  albert: { name: 'Albert', title: 'Swordsman',  hp: 130, speed: 5.6, weapon: 'crossbow', sidearm: 'sword', ability: 'storm',
            blurb: 'A blade for every hunter, and a few to spare.',
            look: { skin: '#e8c39e', hair: '#d8b25a', style: 'short', beard: true, tunic: '#2f56b0', cloak: '#6b2a24', extra: 'knighthelm' } },
  freya:  { name: 'Freya',  title: 'Sorceress',  hp: 90,  speed: 5.8, weapon: 'frost',  sidearm: 'spear', ability: 'freeze',
            blurb: 'Winter follows wherever she walks.',
            look: { skin: '#f1d2b4', hair: '#e8e4f0', style: 'long', tunic: '#4a7ab8', cloak: '#d9e6f2', extra: 'circlet' } },
};
const heroOf = (id) => { const C = CHARACTERS[id]; return { ...DEFAULT_HERO, ...C.look, weapon: C.weapon, sidearm: C.sidearm }; };
let charId = 'bob';
try { const c = localStorage.getItem('epicEscapeChar'); if (CHARACTERS[c]) charId = c; } catch (e) { /* ignore */ }
const hero = heroOf(charId);
const CHAR = () => CHARACTERS[charId], ABIL = () => ABILITIES[CHAR().ability];
// Is the hero's timed ability `kind` running right now?
const abilOn = (kind) => !!player && player.abilT > 0 && CHAR().ability === kind;
const W = () => WEAPONS[hero.weapon], SIDE = () => SIDEARMS[hero.sidearm];
const FLY_ALT = 3.0;

// Biomes come from one slow noise field: low = greenwood, middle = sands, high = gloomwood.
// So the greenwood only ever borders the sands, and the sands border the gloomwood.
const BIOMES = {
  forest: { name: 'The Greenwood',      tip: 'Spiderwebs hide between the trees. Dash to tear free.',             ground: '#4f8a3c', sky: 0xa9cfe3, hemi: 1.35, sun: 2.3, fogNear: 62, fogFar: 140, map: 'rgba(40, 62, 30, 0.9)' },
  desert: { name: 'The Scorched Sands', tip: 'Dust devils batter and fling anyone they catch.',                   ground: '#d2b47a', sky: 0xe3cfa2, hemi: 1.45, sun: 2.6, fogNear: 58, fogFar: 135, map: 'rgba(122, 100, 58, 0.9)' },
  dark:   { name: 'The Gloomwood',      tip: 'Gloom Maws never chase, but they devour anything that touches them.', ground: '#2f3b2c', sky: 0x4a4660, hemi: 0.8,  sun: 1.15, fogNear: 42, fogFar: 112, map: 'rgba(30, 26, 42, 0.92)' },
};
BIOMES.volcanic = { name: 'The Burning Wastes', tip: 'Rivers of lava! Cross where the rock narrows them to a span. One misstep is death.', ground: '#2a2422', sky: 0x4d2a20, hemi: 0.95, sun: 1.5, fogNear: 46, fogFar: 120, map: 'rgba(58, 34, 26, 0.92)' };
const BIO_KEYS = ['forest', 'desert', 'dark', 'volcanic'];
const BIO_T1 = 0.42, BIO_T2 = 0.525, BIO_T3 = 0.695, BIO_W = 0.012; // thresholds and blend width (Gloomwood band widened)
// BIO_SCALE: size of the lands (world units per noise cell; bigger = longer rides between them).
// BIO_START_R: radius around the start that is pushed toward the greenwood.
const BIO_SCALE = 750, BIO_START_R = 260;
// Volcanic: past BIO_T3 is an ash shore; past LAVA_B, winding lava rivers and lakes cut the rock.
// lavaF is a signed field: lava exactly where it's > 0. What you see is what kills you: the lava sheet
// is drawn with a hard edge on that same line, and anyone whose centre is over it burns.
// Rivers follow a noise contour and are never thinner than minW (no shallow-looking threads). Where a
// second noise drops below `gap` the river simply stops, leaving a clean rock causeway across; rivers
// also start a little way in from the shore (`start`). Deeper in, rivers widen and lakes appear.
// scale/width/minW: river layout and half-width (noise units); ramp: how fast the land deepens past
// the shore; gap*: where rock causeways cut the rivers; lake*: size and threshold of lava lakes.
const LAVA_B = BIO_T3 + 0.006;
const LAVA = { scale: 30, width: 0.08, minW: 0.035, ramp: 0.03, start: 0.12, gapScale: 13, gap: 0.66, lakeScale: 42, lake: 0.9, lakeStart: 0.35,
  // shape detail: `warp` units of meander (at `warpScale`), plus a ragged edge from two finer noises
  warp: 10, warpScale: 16, rough: 0.05, roughScale: 3.6, fine: 0.018, fineScale: 1.4 };

// Hazards hit the hero and hunters alike.
// Traps the hunters set in your path (from threat level minLevel): a spiked barricade across the way,
// with a snare hidden in one gap. Barricades block everyone and stab whoever crashes into them;
// boars smash through. Snares bite and hold the hero (hunters know where they are).
const TRAPS = { minLevel: 2, every: [9, 14], ahead: [24, 30], segs: [4, 7], life: 40, spikeDmg: 10, snareDmg: 10, snareHold: 1.3 };

const HAZ = {
  web:     { hold: 1.6, slow: 0.15 },                                            // forest: stuck, dash to tear free
  tornado: { r: 2.3, dmg: 32, fling: 15, spin: 10, stun: 0.7, speed: 2.6, n: 3, hold: 1.0, lift: 3.4, orbit: 1.3 }, // desert: sweep up, hold aloft, toss; blocks shots
  maw:     { r: 1.25, chew: 5 },                                                 // gloomwood: touch it and you're eaten
};

// ======================================================================
// Renderer, scene, lights
// ======================================================================
// Graphics quality. ratio: max render resolution (x CSS pixels); shadows: shadow map size (0 = off);
// grass: share of grass blades; parts: max particles; mapHz: minimap redraws per second.
const QUALITY = {
  high:   { label: 'High',   ratio: 2,    shadows: 2048, soft: true,  grass: 1,    parts: 700, mapHz: 20 },
  medium: { label: 'Medium', ratio: 1.25, shadows: 1024, soft: false, grass: 0.45, parts: 450, mapHz: 12 },
  low:    { label: 'Low',    ratio: 0.8,  shadows: 0,    soft: false, grass: 0,    parts: 220, mapHz: 8 },
};
const Q_ORDER = ['high', 'medium', 'low'];
// 'auto' mode: while the title screen loads, frames are timed (after `warm` seconds, over `sample`
// seconds); below `fps` it drops a tier and measures again. In play, if the average over `playWin`
// seconds falls below `playFps`, it drops a tier. The detected tier is remembered; each new visit
// first retries one tier higher, in case the slowdown was a one-off.
const AUTO_Q = { fps: 50, warm: 1.2, sample: 2.0, playFps: 38, playWin: 5 };
const gfx = { mode: 'auto', detected: 'high' };
try { Object.assign(gfx, JSON.parse(localStorage.getItem('epicEscapeGfx') || '{}')); } catch (e) { /* ignore */ }
if (gfx.mode !== 'auto' && !QUALITY[gfx.mode]) gfx.mode = 'auto';
if (!QUALITY[gfx.detected]) gfx.detected = 'high';
let qName = gfx.mode === 'auto' ? Q_ORDER[Math.max(0, Q_ORDER.indexOf(gfx.detected) - 1)] : gfx.mode;
let Q = QUALITY[qName];

const canvas = document.getElementById('view');
// Antialiasing can only be chosen when the renderer is created, so it follows the remembered tier
const renderer = new THREE.WebGLRenderer({ canvas, antialias: (gfx.mode === 'auto' ? gfx.detected : gfx.mode) !== 'low', powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.ratio));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = Q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
const SKY = 0xa9cfe3;
scene.background = new THREE.Color(SKY);
scene.fog = new THREE.Fog(SKY, 62, 140);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 300);
addEventListener('resize', () => {
  renderer.setSize(innerWidth, innerHeight);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
});

const hemi = new THREE.HemisphereLight(0xe2f2ff, 0x3d5a2a, 1.35);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff0d0, 2.3);
sun.castShadow = Q.shadows > 0;
sun.shadow.mapSize.set(Q.shadows || 1024, Q.shadows || 1024);
Object.assign(sun.shadow.camera, { left: -58, right: 58, top: 58, bottom: -58, near: 1, far: 160 });
sun.shadow.bias = -0.0006;
sun.shadow.normalBias = 0.03;
scene.add(sun, sun.target);
const SUN_OFF = new THREE.Vector3(18, 40, 14);
const SUN_Z = SUN_OFF.clone().normalize();
const SUN_X = new THREE.Vector3(0, 1, 0).cross(SUN_Z).normalize();
const SUN_Y = SUN_Z.clone().cross(SUN_X);
let SHADOW_TEXEL = 116 / (Q.shadows || 1024);

// ======================================================================
// Geometry & material caches + mesh helpers
// ======================================================================
const matCache = new Map();
function M(color, o = {}) {
  const k = color + JSON.stringify(o);
  let m = matCache.get(k);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color, flatShading: true, roughness: 0.88, metalness: 0, ...o });
    matCache.set(k, m);
  }
  return m;
}
const geoCache = new Map();
function geo(key, fn) {
  let g = geoCache.get(key);
  if (!g) { g = fn(); geoCache.set(key, g); }
  return g;
}
function mk(g, m, cast = true) { const o = new THREE.Mesh(g, m); o.castShadow = cast; return o; }
const boxM = (w, h, d, m) => mk(geo(`b${w},${h},${d}`, () => new THREE.BoxGeometry(w, h, d)), m);
const sphM = (r, m, det = 0) => mk(geo(`s${r},${det}`, () => new THREE.IcosahedronGeometry(r, det)), m);
const coneM = (r, h, seg, m) => mk(geo(`c${r},${h},${seg}`, () => new THREE.ConeGeometry(r, h, seg)), m);
const cylM = (rt, rb, h, seg, m) => mk(geo(`y${rt},${rb},${h},${seg}`, () => new THREE.CylinderGeometry(rt, rb, h, seg)), m);
function at(o, x, y, z, parent) { o.position.set(x, y, z); parent.add(o); return o; }
const DISC = new THREE.CircleGeometry(1, 20).rotateX(-Math.PI / 2);
const GLOW = (c) => M(c, { emissive: c, emissiveIntensity: 1.6 });

// ======================================================================
// Character models (built from primitives; all face +X)
// ======================================================================
function weapon(type, wp, glow) {
  if (type === 'sword') {
    at(boxM(1.05, 0.07, 0.13, M('#dfe7ee', { metalness: 0.5, roughness: 0.35, emissive: glow || '#000000' })), 0.68, 0, 0, wp);
    at(boxM(0.1, 0.1, 0.42, M('#c9a227', { metalness: 0.6, roughness: 0.4 })), 0.13, 0, 0, wp);
    at(boxM(0.24, 0.08, 0.08, M('#4a2f1d')), 0, 0, 0, wp);
  } else if (type === 'bow' || type === 'crossbow') {
    // Held flat so its curve reads from the overhead camera
    const wood = M(type === 'crossbow' ? '#2b2d36' : glow ? '#8a5a2b' : '#5a3d24');
    if (type === 'crossbow') at(boxM(0.7, 0.1, 0.1, M('#3a2a1a')), 0.15, 0, 0, wp);
    at(boxM(0.09, 0.09, 0.3, wood), 0.15, 0, 0, wp);
    for (const s of [-1, 1]) {
      const limb = at(boxM(0.07, 0.07, 0.5, wood), 0.06, 0, s * 0.36, wp);
      limb.rotation.y = s * 0.5;
    }
    at(boxM(0.02, 0.02, 0.88, M('#efe6d2')), -0.11, 0, 0, wp).castShadow = false;
    if (glow) at(boxM(0.05, 0.05, 0.12, GLOW(glow)), 0.15, 0.05, 0, wp);
  } else if (type === 'axe') {
    at(boxM(1.1, 0.08, 0.08, M('#5a3d24')), 0.4, 0, 0, wp);
    at(boxM(0.26, 0.06, 0.4, M('#c9d2da', { metalness: 0.5, roughness: 0.35 })), 0.85, 0, 0.12, wp);
    at(boxM(0.1, 0.07, 0.14, M('#8a949c', { metalness: 0.5, roughness: 0.4 })), 0.85, 0, -0.12, wp);
    at(boxM(0.08, 0.1, 0.1, M('#c9a227', { metalness: 0.6, roughness: 0.4 })), 0.7, 0, 0, wp);
  } else if (type === 'spear') {
    at(boxM(1.9, 0.06, 0.06, M('#6b4a2a')), 0.55, 0, 0, wp);
    at(coneM(0.09, 0.36, 4, M('#dfe7ee', { metalness: 0.5, roughness: 0.35 })), 1.66, 0, 0, wp).rotation.z = -Math.PI / 2;
    at(boxM(0.08, 0.09, 0.09, M('#c9a227', { metalness: 0.6, roughness: 0.4 })), 1.47, 0, 0, wp);
    at(boxM(0.06, 0.12, 0.02, M('#d9473a')), 1.4, -0.06, 0, wp);
  } else if (type === 'knife') {
    at(boxM(0.36, 0.04, 0.09, M('#dfe7ee', { metalness: 0.5, roughness: 0.35 })), 0.3, 0, 0, wp);
    at(boxM(0.04, 0.075, 0.2, M('#c9a227', { metalness: 0.6, roughness: 0.4 })), 0.1, 0, 0, wp);
    at(boxM(0.14, 0.06, 0.06, M('#3b2615')), 0.02, 0, 0, wp);
  } else if (type === 'staff') {
    at(cylM(0.04, 0.04, 1.6, 5, M('#4a2f1d')), 0.05, 0.35, 0, wp);
    return at(sphM(0.14, GLOW(glow || '#c070ff')), 0.05, 1.2, 0, wp);
  }
  return null;
}

// Baking: merge a group's plain, opaque child meshes into ONE vertex-coloured mesh. Keeps all the
// voxel detail but cuts draw calls massively. Glowing, metallic, transparent and decal meshes stay
// separate, and sub-groups (animated limbs, toggled weapons) are baked on their own.
const BAKED_MAT = new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88, metalness: 0 });
const _bv = new THREE.Vector3();
function bakeable(c) {
  const m = c.material;
  return c.isMesh && !c.isInstancedMesh && m && m.isMeshStandardMaterial && !m.vertexColors && !m.transparent &&
    m.depthWrite !== false && c.renderOrder === 0 && m.metalness < 0.2 && m.emissive.getHex() === 0 && !m.map && c.visible;
}
function bakeGroup(grp) {
  const meshes = grp.children.filter(bakeable);
  if (meshes.length < 2) return;
  let nv = 0, ni = 0;
  for (const m of meshes) { const g = m.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
  const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
  let vo = 0, io = 0, cast = false;
  for (const m of meshes) {
    m.updateMatrix();
    const g = m.geometry, P = g.attributes.position, c = m.material.color;
    for (let i = 0; i < P.count; i++) {
      _bv.fromBufferAttribute(P, i).applyMatrix4(m.matrix);
      const k = (vo + i) * 3;
      pos[k] = _bv.x; pos[k + 1] = _bv.y; pos[k + 2] = _bv.z;
      col[k] = c.r; col[k + 1] = c.g; col[k + 2] = c.b;
    }
    if (g.index) for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo;
    else for (let i = 0; i < P.count; i++) idx[io + i] = vo + i;
    io += g.index ? g.index.count : P.count;
    vo += P.count;
    if (m.castShadow) cast = true;
    grp.remove(m);
  }
  const geo2 = new THREE.BufferGeometry();
  geo2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo2.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo2.setIndex(new THREE.BufferAttribute(idx, 1));
  geo2.computeVertexNormals();
  geo2.computeBoundingSphere();
  const mesh = new THREE.Mesh(geo2, BAKED_MAT);
  mesh.castShadow = cast;
  mesh.receiveShadow = true;
  grp.add(mesh);
}
// Chunk merging: collapse a whole subtree into as few meshes as possible (one for shadow-casting
// solids, one for non-casting solids, one for glowing bits) to cut draw calls. Anything that can't be
// merged (transparent, textured, metallic, instanced, decals) is kept as is, re-parented to `root`.
// Glowing parts become unlit vertex colours, brightened to match their emissive look.
const PERF = { merge: true }; // dev switch for A/B timing
const FAR_HIDE = 80; // pickups and wild creatures farther than this from the hero aren't drawn (all off-screen)
const GLOW_BAKED_MAT = new THREE.MeshBasicMaterial({ vertexColors: true });
const GLOW_BOOST = 1.9;
const _mm = new THREE.Matrix4(), _mInv = new THREE.Matrix4();
function mergeKind(o) {
  if (!o.isMesh || o.isInstancedMesh || !o.visible || o.renderOrder !== 0) return null;
  const m = o.material;
  if (!m || Array.isArray(m) || m.transparent || m.depthWrite === false || m.map) return null;
  if (m === BAKED_MAT) return o.castShadow ? 'cast' : 'flat';
  if (!m.isMeshStandardMaterial || m.vertexColors || m.metalness >= 0.2) return null;
  if (m.emissive.getHex() !== 0) return m.emissiveIntensity >= 1 ? 'glow' : null;
  return o.castShadow ? 'cast' : 'flat';
}
function mergeDeep(root) {
  root.updateMatrixWorld(true);
  _mInv.copy(root.matrixWorld).invert();
  const lists = { cast: [], flat: [], glow: [] }, keep = [];
  root.traverse((o) => {
    if (o === root || !o.isMesh) return;
    const k = mergeKind(o);
    if (k) lists[k].push(o); else keep.push(o);
  });
  for (const o of keep) if (o.parent !== root) root.attach(o);
  for (const [kind, list] of Object.entries(lists)) {
    if (!list.length) continue;
    let nv = 0, ni = 0;
    for (const o of list) { const g = o.geometry; nv += g.attributes.position.count; ni += g.index ? g.index.count : g.attributes.position.count; }
    const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni);
    let vo = 0, io = 0;
    for (const o of list) {
      _mm.multiplyMatrices(_mInv, o.matrixWorld);
      const g = o.geometry, P = g.attributes.position, C = g.attributes.color, m = o.material;
      const base = kind === 'glow' ? m.emissive.clone().multiplyScalar(GLOW_BOOST) : m.color;
      for (let i = 0; i < P.count; i++) {
        _bv.fromBufferAttribute(P, i).applyMatrix4(_mm);
        const k3 = (vo + i) * 3;
        pos[k3] = _bv.x; pos[k3 + 1] = _bv.y; pos[k3 + 2] = _bv.z;
        if (C && m.vertexColors) { col[k3] = C.getX(i); col[k3 + 1] = C.getY(i); col[k3 + 2] = C.getZ(i); }
        else { col[k3] = base.r; col[k3 + 1] = base.g; col[k3 + 2] = base.b; }
      }
      if (g.index) for (let i = 0; i < g.index.count; i++) idx[io + i] = g.index.getX(i) + vo;
      else for (let i = 0; i < P.count; i++) idx[io + i] = vo + i;
      io += g.index ? g.index.count : P.count;
      vo += P.count;
      o.parent.remove(o);
      if (m === BAKED_MAT) g.dispose(); // baked geometry was unique to that mesh
    }
    const geo2 = new THREE.BufferGeometry();
    geo2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo2.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo2.setIndex(new THREE.BufferAttribute(idx, 1));
    geo2.computeVertexNormals();
    geo2.computeBoundingSphere();
    const mesh = new THREE.Mesh(geo2, kind === 'glow' ? GLOW_BAKED_MAT : BAKED_MAT);
    mesh.castShadow = kind === 'cast';
    mesh.receiveShadow = kind !== 'glow';
    root.add(mesh);
  }
  // drop now-empty sub-groups
  for (const c of [...root.children]) if (!c.isMesh && !c.children.length) root.remove(c);
  return root;
}
// Flat ground decals (dirt patches, pond rims, water) for a chunk merged into vertex-coloured meshes,
// one per material. Within a mesh, triangles draw in index order, so discs are added lowest layer first.
const DECAL_BAKED = { ground: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.88, metalness: 0, depthWrite: false }),
  water: new THREE.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: 0.15, metalness: 0.2, depthWrite: false }) };
function mergeDecals(discs, g) {
  for (const layer of ['ground', 'water']) {
    const list = discs.filter((d) => d.layer === layer).sort((a, b) => a.order - b.order);
    if (!list.length) continue;
    const P = DISC.attributes.position, I = DISC.index, nv = P.count * list.length, ni = I.count * list.length;
    const pos = new Float32Array(nv * 3), col = new Float32Array(nv * 3), idx = new Uint32Array(ni), c = new THREE.Color();
    list.forEach((d, n) => {
      c.set(d.col);
      for (let i = 0; i < P.count; i++) {
        const k3 = (n * P.count + i) * 3;
        pos[k3] = d.x + P.getX(i) * d.sx; pos[k3 + 1] = d.y; pos[k3 + 2] = d.z + P.getZ(i) * d.sz;
        col[k3] = c.r; col[k3 + 1] = c.g; col[k3 + 2] = c.b;
      }
      for (let i = 0; i < I.count; i++) idx[n * I.count + i] = I.getX(i) + n * P.count;
    });
    const geo2 = new THREE.BufferGeometry();
    geo2.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    geo2.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo2.setIndex(new THREE.BufferAttribute(idx, 1));
    geo2.computeVertexNormals();
    geo2.computeBoundingSphere();
    const m = new THREE.Mesh(geo2, DECAL_BAKED[layer]);
    m.receiveShadow = true;
    m.renderOrder = layer === 'ground' ? 1 : 2.4;
    g.add(m);
  }
}

function bakeTree(root) {
  const groups = [];
  root.traverse((o) => { if (!o.isMesh) groups.push(o); });
  for (const g of groups) bakeGroup(g);
  return root;
}

// Voxel helper: a box of size (w,h,d) at (x,y,z) in parent
// Every voxel box is grown by a tiny amount (about 1-9mm). Voxel models stack many boxes, and where two
// faces landed on exactly the same plane they z-fought (flickered). Smaller boxes (details) grow more,
// so they sit just proud of the bigger part they're on, plus a little cycling jitter so equal-sized
// neighbours differ too. Coinciding faces then always sit a fraction of a millimetre apart.
// VXJ: the jitter cycle, chosen so every hero, hunter and creature model checks out clean
// (run epic.checkFlicker() in the console after changing a model).
let vxN = 0;
const VXJ = { mul: 7, mod: 13, step: 0.00035 };
function vx(parent, w, h, d, col, x, y, z, shadow = true) {
  const e = 0.001 + 0.004 * (1 - clamp(Math.max(w, h, d) / 1.2, 0, 1)) + ((vxN++ * VXJ.mul) % VXJ.mod) * VXJ.step;
  const m = at(boxM(w + e, h + e, d + e, typeof col === 'string' ? M(col) : col), x, y, z, parent);
  if (!shadow) m.castShadow = false;
  return m;
}
// Shade a hex colour lighter (k > 0) or darker (k < 0)
function shade(hex, k) {
  const c = new THREE.Color(hex);
  if (k > 0) c.lerp(new THREE.Color('#ffffff'), k); else c.multiplyScalar(1 + k);
  return '#' + c.getHexString();
}

// Humanoid built from voxels; faces +X. Options: colours for body/legs/head(skin)/arm(sleeve)
// plus boots, belt, trim, hair, eyes (glowing) or pupils (plain), and per-type extras added later.
function humanoid(o) {
  const g = new THREE.Group(), root = new THREE.Group();
  g.add(root);
  const sc = o.scale || 1;
  root.scale.setScalar(sc);
  const boots = o.boots || shade(o.legs, -0.35), skin = o.hand || o.head, trim = o.trim || shade(o.body, -0.3);
  const legs = [];
  for (const s of [-1, 1]) {
    const piv = at(new THREE.Group(), 0, 0.62, s * 0.13, root);
    vx(piv, 0.2, 0.44, 0.2, o.legs, 0, -0.2, 0);
    vx(piv, 0.24, 0.2, 0.22, boots, 0.02, -0.52, 0);            // boot
    vx(piv, 0.08, 0.08, 0.2, shade(boots, -0.25), 0.15, -0.58, 0); // toe cap
    legs.push(piv);
  }
  // torso: tunic, darker side panels, belt with buckle, collar
  vx(root, 0.38, 0.62, 0.54, o.body, 0, 0.95, 0);
  vx(root, 0.4, 0.5, 0.12, shade(o.body, -0.12), 0, 0.98, 0.22, false);
  vx(root, 0.4, 0.5, 0.12, shade(o.body, -0.12), 0, 0.98, -0.22, false);
  vx(root, 0.42, 0.14, 0.58, trim, 0, 1.22, 0, false);           // shoulders / collar band
  vx(root, 0.42, 0.09, 0.57, o.belt || '#3a2616', 0, 0.7, 0, false);
  vx(root, 0.05, 0.1, 0.12, o.buckle || '#d9b84a', 0.22, 0.7, 0, false);
  vx(root, 0.4, 0.14, 0.56, shade(o.body, -0.2), 0, 0.6, 0, false); // tunic hem
  // head with a face
  const head = at(new THREE.Group(), 0.02, 1.46, 0, root);
  vx(head, 0.36, 0.36, 0.36, o.head, 0, 0, 0);
  vx(head, 0.06, 0.07, 0.07, shade(o.head, -0.12), 0.2, -0.02, 0, false);   // nose
  vx(head, 0.03, 0.03, 0.12, shade(o.head, -0.35), 0.185, -0.11, 0, false);   // mouth
  for (const s of [-1, 1]) {
    if (o.eyes) vx(head, 0.04, 0.06, 0.07, GLOW(o.eyes), 0.18, 0.04, s * 0.09, false);
    else {
      vx(head, 0.03, 0.06, 0.08, '#f4f0e6', 0.18, 0.04, s * 0.09, false);
      vx(head, 0.035, 0.05, 0.04, o.pupil || '#2a2a33', 0.185, 0.04, s * 0.1, false); // shorter than the white: no shared faces
    }
    vx(head, 0.03, 0.03, 0.1, o.brow || shade(o.hair || o.head, -0.3), 0.185, 0.1, s * 0.09, false); // brow
  }
  if (o.hair && o.style !== 'bald') {
    vx(head, 0.4, 0.1, 0.4, o.hair, -0.01, 0.2, 0);
    vx(head, 0.1, 0.3, 0.4, o.hair, -0.17, 0.05, 0);
    for (const s of [-1, 1]) vx(head, 0.24, 0.14, 0.06, o.hair, -0.07, 0.12, s * 0.19, false); // ends past the head's back face
    vx(head, 0.08, 0.06, 0.3, shade(o.hair, 0.12), 0.17, 0.17, 0.02, false); // fringe
    if (o.style === 'long') {
      vx(head, 0.12, 0.42, 0.42, o.hair, -0.19, -0.16, 0);                 // falls to the shoulders
      for (const s of [-1, 1]) vx(head, 0.16, 0.3, 0.06, o.hair, -0.11, -0.08, s * 0.2, false);
    } else if (o.style === 'ponytail') {
      vx(head, 0.1, 0.1, 0.13, shade(o.hair, -0.2), -0.23, 0.08, 0, false);  // tie
      vx(head, 0.1, 0.36, 0.12, o.hair, -0.275, -0.14, 0);
      vx(head, 0.1, 0.1, 0.1, shade(o.hair, 0.1), -0.27, -0.36, 0, false); // (0.1 deep: a 0.08 tip ended exactly on the cloak's back face)
    }
  }
  if (o.beard) {
    const bc = o.hair || '#4a3a2a';
    vx(head, 0.08, 0.16, 0.34, bc, 0.17, -0.12, 0, false);
    vx(head, 0.08, 0.09, 0.16, bc, 0.17, -0.255, 0, false);
    vx(head, 0.03, 0.04, 0.16, shade(bc, -0.2), 0.2, -0.055, 0, false); // moustache
  }
  // arms with sleeves, cuffs and hands
  const sleeve = o.arm || o.body;
  const armL = at(new THREE.Group(), 0, 1.2, -0.35, root);
  vx(armL, 0.16, 0.42, 0.16, sleeve, 0, -0.18, 0);
  vx(armL, 0.18, 0.08, 0.18, shade(sleeve, -0.25), 0, -0.4, 0, false);
  vx(armL, 0.14, 0.14, 0.14, skin, 0, -0.5, 0);
  // Right arm reaches forward holding the weapon; rotating it about Y points/sweeps the weapon
  const armR = at(new THREE.Group(), 0, 1.15, 0.35, root);
  const a = vx(armR, 0.4, 0.16, 0.16, sleeve, 0.16, -0.08, 0);
  a.rotation.z = -0.45;
  const cuff = vx(armR, 0.08, 0.18, 0.18, shade(sleeve, -0.25), 0.33, -0.17, 0, false);
  cuff.rotation.z = -0.45;
  vx(armR, 0.14, 0.14, 0.14, skin, 0.4, -0.22, 0);
  const wp = at(new THREE.Group(), 0.42, -0.22, 0, armR);
  const orb = weapon(o.weapon, wp, o.glow);
  return { g, root, legs, armL, armR, head, wp, orb, hip: 0.62 * sc, kind: 'hum' };
}

// Four-legged creature built from voxels; faces +X.
function quad(o) {
  const g = new THREE.Group(), root = new THREE.Group();
  g.add(root);
  const by = o.legH + o.bodyH / 2, legT = o.legT || 1;
  const belly = o.belly || shade(o.body, 0.18), dark = shade(o.body, -0.18);
  vx(root, o.len, o.bodyH, o.width, o.body, 0, by, 0);
  vx(root, o.len * 0.7, o.bodyH * 0.25, o.width * 0.86, belly, 0, by - o.bodyH * 0.45, 0, false); // belly
  vx(root, o.len * 0.3, o.bodyH * 1.06, o.width * 1.04, o.chest || dark, o.len * 0.32, by + o.bodyH * 0.02, 0); // chest / shoulders
  vx(root, o.len * 0.3, o.bodyH * 0.9, o.width * 1.02, shade(o.body, -0.08), -o.len * 0.32, by + o.bodyH * 0.02, 0, false); // haunches
  const legs = [];
  for (const [lx, lz] of [[1, -1], [1, 1], [-1, -1], [-1, 1]]) {
    const piv = at(new THREE.Group(), lx * o.len * 0.36, o.legH + 0.05, lz * o.width * 0.32, root);
    const lh = o.legH + 0.05, front = lx > 0;
    vx(piv, 0.24 * legT, lh * 0.45, 0.24 * legT, front ? (o.legsF || o.legs) : (o.legs), 0, -lh * 0.22, 0);   // upper leg
    vx(piv, 0.18 * legT, lh * 0.45, 0.18 * legT, shade(front ? (o.legsF || o.legs) : o.legs, -0.08), 0, -lh * 0.66, 0); // lower leg
    vx(piv, 0.24 * legT, 0.12, 0.22 * legT, o.feet || '#2a2420', 0.03, -lh + 0.06, 0);  // hoof / paw
    if (o.claws && front) for (const cz of [-0.06, 0.06]) vx(piv, 0.1, 0.05, 0.04, '#f2ead2', 0.15, -lh + 0.03, cz * legT, false);
    legs.push(piv);
  }
  const head = at(new THREE.Group(), o.len / 2 + (o.neck || 0.15), by + (o.headUp ?? o.bodyH * 0.35), 0, root);
  const hl = o.headL || 0.5, hh = o.headH || 0.4, hw = o.headW || 0.4;
  vx(head, hl, hh, hw, o.head || o.body, hl / 2 - 0.1, 0, 0);
  if (o.snout !== false) vx(head, hl * 0.4, hh * 0.6, hw * 0.75, o.snout || shade(o.head || o.body, -0.15), hl - 0.02, -hh * 0.15, 0); // muzzle
  if (o.nose) vx(head, 0.06, 0.08, hw * 0.4, o.nose, hl * 1.2 - 0.02, -hh * 0.05, 0, false);
  const tail = at(new THREE.Group(), -o.len / 2, by + o.bodyH * 0.2, 0, root);
  const tl = o.tailL || 0.5, seg = o.tailSeg || 2;
  for (let i = 0; i < seg; i++) {
    const t = 0.14 * (o.tailT || 1) * (1 - i * 0.18);
    vx(tail, tl / seg + 0.02, t, t, i === seg - 1 && o.tailTip ? o.tailTip : (o.tail || o.body), -(i + 0.5) * (tl / seg), -0.05 - i * 0.02, 0);
  }
  tail.rotation.z = o.tailDroop ?? 0.5;
  return { g, root, legs, head, tail, by, seat: o.legH + o.bodyH, kind: 'quad', hl, hh, hw };
}

// Saddle with blanket, straps and stirrups
function saddle(r, len, width, col, blanket, trim) {
  const y = r.seat;
  vx(r.root, len * 1.1, 0.04, width + 0.08, blanket, -0.02, y + 0.005, 0, false);
  vx(r.root, len * 1.1 + 0.02, 0.05, 0.04, trim, -0.02, y - 0.01, (width + 0.08) / 2, false);
  vx(r.root, len * 1.1 + 0.02, 0.05, 0.04, trim, -0.02, y - 0.01, -(width + 0.08) / 2, false);
  vx(r.root, len * 0.75, 0.1, width * 0.7, col, 0, y + 0.06, 0);
  vx(r.root, 0.1, 0.18, width * 0.55, shade(col, -0.2), len * 0.33, y + 0.12, 0); // pommel
  vx(r.root, 0.08, 0.16, width * 0.65, shade(col, -0.2), -len * 0.33, y + 0.1, 0); // cantle
  for (const s of [-1, 1]) {
    vx(r.root, 0.05, 0.36, 0.03, '#2a1d12', 0.02, y - 0.17, s * (width / 2 + 0.06), false);
    vx(r.root, 0.12, 0.04, 0.08, '#9aa3ad', 0.02, y - 0.36, s * (width / 2 + 0.07), false);
  }
}

function addWings(rig, x, y, span, chord, color, membrane) {
  rig.wings = [];
  for (const s of [-1, 1]) {
    const piv = at(new THREE.Group(), x, y, s * 0.25, rig.root);
    const w = at(new THREE.Group(), 0, 0, 0, piv);
    if (membrane) {
      // bat-like: a bony arm with finger spars and a membrane
      vx(w, 0.14, 0.12, span, shade(color, -0.25), 0.1, 0.02, s * span / 2);
      vx(w, chord, 0.04, span * 0.92, color, -chord * 0.4, 0, s * span * 0.48);
      for (let i = 0; i < 3; i++) {
        const f = vx(w, chord * 1.05, 0.06, 0.06, shade(color, -0.35), -chord * 0.45, 0.03, s * span * (0.35 + i * 0.27), false);
        f.rotation.y = s * (0.15 + i * 0.12);
      }
      vx(w, 0.1, 0.1, 0.16, '#e8dccb', 0.14, 0.04, s * span, false); // claw
    } else {
      // feathered: three tiers of feathers, darker toward the tips
      vx(w, chord * 0.5, 0.08, span, color, 0, 0.02, s * span / 2);
      vx(w, chord * 0.35, 0.06, span * 0.95, shade(color, -0.1), -chord * 0.4, 0, s * span * 0.5);
      for (let i = 0; i < 5; i++) {
        const f = vx(w, chord * (0.55 + i * 0.08), 0.04, span * 0.2, shade(color, -0.18 - i * 0.04), -chord * 0.72, -0.01, s * span * (0.18 + i * 0.19), false);
        f.rotation.y = s * i * 0.06;
      }
    }
    piv.userData.side = s;
    rig.wings.push(piv);
  }
}

function eyes(rig, x, y, z, c, size = 0.06) {
  for (const s of [-1, 1]) vx(rig.head, size, size, size, GLOW(c), x, y, s * z, false);
}
function plainEyes(rig, x, y, z, size = 0.07) {
  for (const s of [-1, 1]) {
    vx(rig.head, size * 0.6, size, size * 1.3, '#f4f0e6', x, y, s * z, false);
    vx(rig.head, size * 0.7, size * 0.8, size * 0.6, '#1a1a22', x + 0.01, y, s * (z + size * 0.25), false);
  }
}
function ears(rig, x, y, z, w, h, col, tilt = 0.2) {
  for (const s of [-1, 1]) {
    const e = vx(rig.head, w * 0.6, h, w, col, x, y + h / 2, s * z);
    e.rotation.x = s * tilt;
    vx(rig.head, w * 0.62, h * 0.6, w * 0.5, shade(col, 0.25), x + 0.01, y + h * 0.4, s * z, false).rotation.x = s * tilt;
  }
}

// Ghost look for Ava's invisibility: k = 0 (normal) .. 1 (pale and see-through). Works on any rig:
// the first time, its materials are cloned (mounts share materials) and their colours remembered.
const GHOST = { opacity: 0.22, pale: new THREE.Color('#dfe8f5'), wash: 0.5 };
function ghostify(rig, k) {
  rig.ghost = k;
  rig.g.traverse((o) => {
    if (!o.material) return;
    if (!o.userData.ghostMats) {
      o.material = Array.isArray(o.material) ? o.material.map((mt) => mt.clone()) : o.material.clone();
      o.userData.ghostMats = [].concat(o.material).map((mt) => ({ color: mt.color ? mt.color.clone() : null, emissive: mt.emissive ? mt.emissive.clone().multiplyScalar(mt.emissiveIntensity ?? 1) : null, opacity: mt.opacity }));
    }
    [].concat(o.material).forEach((mt, i) => {
      const og = o.userData.ghostMats[i];
      if (mt.color && og.color) mt.color.copy(og.color).multiplyScalar(1 - GHOST.wash * k);          // washed out...
      if (mt.emissive && og.emissive) { mt.emissive.copy(og.emissive).lerp(GHOST.pale, GHOST.wash * k); mt.emissiveIntensity = 1; } // ...and pale
      mt.opacity = og.opacity * (1 - (1 - GHOST.opacity) * k);
      mt.transparent = k > 0 || og.opacity < 1;
      mt.depthWrite = k < 0.5;
    });
  });
}

// Signature headgear for each character
function heroExtra(r, lk) {
  const h = r.head;
  if (lk.extra === 'feather') {
    const f = at(new THREE.Group(), -0.1, 0.26, 0.17, h); f.rotation.x = 0.5; f.rotation.z = 0.5;
    vx(f, 0.05, 0.34, 0.04, '#d9473a', 0, 0.12, 0, false);
    vx(f, 0.06, 0.12, 0.05, '#f2ead2', 0, 0.3, 0, false);
  } else if (lk.extra === 'knighthelm') {
    const steel = M('#b8c2ca', { metalness: 0.6, roughness: 0.35 });
    vx(h, 0.46, 0.18, 0.46, steel, -0.01, 0.19, 0);
    vx(h, 0.05, 0.22, 0.05, steel, 0.2, 0.04, 0, false);                // nose guard
    for (const s of [-1, 1]) vx(h, 0.2, 0.22, 0.04, steel, 0.02, 0.02, s * 0.215, false); // cheek guards (outside the hair)
    vx(h, 0.1, 0.1, 0.1, '#c9a227', -0.02, 0.32, 0, false);             // crest mount
    vx(h, 0.36, 0.12, 0.08, '#c0302a', -0.12, 0.4, 0, false);           // red plume
    vx(h, 0.16, 0.1, 0.07, '#e0473a', -0.32, 0.34, 0, false);
  } else if (lk.extra === 'mask') {
    // domino mask round the eyes (built in strips around them, so nothing overlaps the eyes)
    const mk = '#2a2a30';
    vx(h, 0.05, 0.03, 0.38, mk, 0.172, -0.005, 0, false);                  // under the eyes
    vx(h, 0.05, 0.08, 0.1, mk, 0.172, 0.04, 0, false);                     // bridge between them
    for (const s of [-1, 1]) vx(h, 0.05, 0.09, 0.06, mk, 0.172, 0.045, s * 0.16, false); // sides
    vx(h, 0.47, 0.08, 0.47, '#2b3a5a', -0.01, 0.17, 0, false);         // headband (wider than the hair, no z-fighting)
    vx(h, 0.1, 0.06, 0.2, '#2b3a5a', -0.24, 0.12, 0.05, false);        // tails
  } else if (lk.extra === 'headband') {
    vx(h, 0.47, 0.08, 0.47, '#e0473a', -0.01, 0.13, 0, false); // wider than the hair (0.44) so faces don't z-fight
    vx(h, 0.08, 0.06, 0.06, '#e0473a', -0.26, 0.1, 0.06, false);       // tails streaming back
    vx(h, 0.14, 0.05, 0.05, '#e0473a', -0.365, 0.06, 0.1, false);
  } else if (lk.extra === 'circlet') {
    vx(h, 0.43, 0.05, 0.43, '#dfe7ee', -0.01, 0.15, 0, false);
    at(boxM(0.07, 0.1, 0.07, GLOW('#9fe0ff')), 0.21, 0.17, 0, h);      // ice gem
    for (const s of [-1, 1]) at(boxM(0.04, 0.06, 0.04, GLOW('#cdeeff')), 0.175, 0.18, s * 0.13, h);
  }
}

// Building a voxel model (hundreds of boxes, baking, de-z-fighting) takes 0.5-2ms, which made a stutter
// on every spawn. Each model is now built once per type (and look) and later copies are clones that
// share its geometry and materials. Rig references (legs, arms, wings...) are re-pointed into the clone.
const modelCache = new Map();
function rigPath(root, obj) { const p = []; for (let o = obj; o && o !== root; o = o.parent) p.push(o.parent.children.indexOf(o)); return p.reverse(); }
function rigAt(root, path) { let o = root; for (const i of path) o = o.children[i]; return o; }
function makeModel(type, look) {
  const key = type + (look ? JSON.stringify(look) : '');
  let tpl = modelCache.get(key);
  if (!tpl) {
    const rig = buildModel(type, look);
    const refs = {};
    for (const [k, v] of Object.entries(rig)) {
      if (v && v.isObject3D) refs[k] = rigPath(rig.g, v);
      else if (Array.isArray(v) && v.length && v[0] && v[0].isObject3D) refs[k] = v.map((o) => rigPath(rig.g, o));
    }
    tpl = { rig, refs };
    modelCache.set(key, tpl);
  }
  const g = tpl.rig.g.clone(true);
  const r = { ...tpl.rig, g };
  for (const [k, path] of Object.entries(tpl.refs)) r[k] = Array.isArray(path[0]) ? path.map((p) => rigAt(g, p)) : rigAt(g, path);
  return r;
}
function buildModel(type, look) {
  vxN = 0; // same box offsets every time a model is built
  let r;
  switch (type) {
    case 'hero': {
      const lk = { ...DEFAULT_HERO, ...(look || {}) };
      const wpn = { bow: 'bow', crossbow: 'crossbow', staff: 'staff', frost: 'staff', knives: 'knife' }[lk.weapon] || 'bow';
      const glow = { bow: '#7fd0ff', crossbow: '#7fd0ff', staff: '#ff8a2a', frost: '#9fe0ff', knives: null }[lk.weapon];
      r = humanoid({ body: lk.tunic, legs: '#5a4630', head: lk.skin, arm: shade(lk.tunic, -0.12), trim: '#c9a227', boots: '#3b2615', hair: lk.hair, style: lk.style, beard: lk.beard, brow: shade(lk.hair, -0.3), pupil: '#2a5a9a', weapon: wpn, glow });
      // ranger cloak
      vx(r.root, 0.1, 0.82, 0.6, lk.cloak, -0.24, 0.9, 0);
      vx(r.root, 0.12, 0.2, 0.64, shade(lk.cloak, -0.1), -0.22, 1.3, 0);
      for (let i = 0; i < 4; i++) vx(r.root, 0.1, 0.12, 0.14, shade(lk.cloak, -0.15), -0.25, 0.5, -0.21 + i * 0.14, false); // ragged hem
      vx(r.root, 0.05, 0.36, 0.08, '#6b3d1c', 0.2, 1.0, -0.12, false); // chest strap
      vx(r.root, 0.05, 0.08, 0.08, '#c9a227', 0.22, 1.18, -0.16, false); // cloak clasp
      if (lk.weapon === 'bow' || lk.weapon === 'crossbow') {
        // quiver with fletchings (or bolts)
        const quiver = at(new THREE.Group(), -0.3, 1.1, -0.15, r.root);
        quiver.rotation.x = 0.4;
        vx(quiver, 0.16, 0.6, 0.16, '#6b3d1c', 0, 0, 0);
        vx(quiver, 0.18, 0.06, 0.18, '#c9a227', 0, 0.2, 0, false);
        const fl = lk.weapon === 'bow' ? ['#f2ead2', '#d9473a', '#f2ead2'] : ['#2b2d36', '#7fd0ff', '#2b2d36'];
        // fletchings: spaced apart and at different heights, so no two faces share a plane (that flickers)
        for (const [fx, fz, c, fh] of [[0.035, 0.035, fl[0], 0.16], [-0.035, -0.01, fl[1], 0.13], [0.005, -0.05, fl[2], 0.19]]) vx(quiver, 0.04, fh, 0.04, c, fx, 0.3 + fh / 2, fz, false);
      } else if (lk.weapon === 'knives') {
        // bandolier of knives across the chest
        vx(r.root, 0.44, 0.08, 0.08, '#3b2615', 0.02, 1.02, 0.1, false).rotation.x = 0.7;
        for (let i = 0; i < 4; i++) vx(r.root, 0.04, 0.14, 0.04, '#dfe7ee', 0.24, 0.9 + i * 0.07, -0.08 + i * 0.07, false);
      } else {
        // satchel of embers (fire staff) or frost crystals (frost staff)
        vx(r.root, 0.18, 0.2, 0.14, '#6b3d1c', -0.06, 0.72, 0.3, false);
        at(boxM(0.06, 0.06, 0.06, GLOW(lk.weapon === 'frost' ? '#9fe0ff' : '#ff8a2a')), -0.02, 0.84, 0.36, r.root);
      }
      heroExtra(r, lk);
      // Sidearm: carried on the back, drawn only while swinging
      const side = lk.sidearm || 'sword';
      r.sword = at(new THREE.Group(), r.wp.position.x, r.wp.position.y, 0, r.armR);
      weapon(side, r.sword, side === 'sword' ? '#2a4a7a' : null);
      r.sword.visible = false;
      r.sheath = at(new THREE.Group(), -0.3, 1.05, 0.18, r.root);
      r.sheath.rotation.x = -0.5;
      if (side === 'sword') {
        vx(r.sheath, 0.1, 0.9, 0.12, '#4a2f1d', 0, 0, 0);
        vx(r.sheath, 0.12, 0.06, 0.14, '#c9a227', 0, -0.4, 0, false);
        vx(r.sheath, 0.06, 0.16, 0.06, '#3b2615', 0, 0.52, 0, false); // hilt
        vx(r.sheath, 0.08, 0.04, 0.24, '#c9a227', 0, 0.44, 0, false);  // guard
      } else if (side === 'axe') {
        vx(r.sheath, 0.08, 1.0, 0.08, '#5a3d24', 0, 0, 0);
        vx(r.sheath, 0.06, 0.24, 0.36, '#c9d2da', 0, 0.42, 0.1, false);
      } else {
        r.sheath.rotation.x = -0.3;
        vx(r.sheath, 0.06, 1.7, 0.06, '#6b4a2a', 0, 0.15, 0);
        vx(r.sheath, 0.08, 0.3, 0.08, '#dfe7ee', 0, 1.1, 0, false);
      }
      break;
    }
    case 'goblin': {
      r = humanoid({ scale: 0.72, body: '#6a5432', legs: '#4d3d26', head: '#6fae3f', arm: '#6fae3f', belt: '#2e2416', buckle: '#8a8a80', trim: '#5a4428', weapon: 'bow', eyes: '#ffd23a' });
      for (const s of [-1, 1]) {
        const e = at(new THREE.Group(), -0.02, 0.06, s * 0.18, r.head);
        e.rotation.x = s * -0.35;
        vx(e, 0.08, 0.1, 0.34, '#6fae3f', 0, 0, s * 0.15);
        vx(e, 0.06, 0.06, 0.2, '#8cc458', 0.02, 0, s * 0.15, false);
      }
      vx(r.head, 0.12, 0.08, 0.1, '#5e9a33', 0.24, -0.02, 0, false);       // big nose
      vx(r.head, 0.04, 0.05, 0.16, '#2a3a1a', 0.19, -0.12, 0, false);       // grin
      for (const s of [-1, 1]) vx(r.head, 0.03, 0.05, 0.03, '#f2ead2', 0.2, -0.1, s * 0.05, false); // fangs
      vx(r.root, 0.42, 0.34, 0.58, '#4a3a22', 0, 1.02, 0, false);           // leather vest
      vx(r.root, 0.06, 0.06, 0.06, '#c9c9bf', 0.22, 1.1, 0.1, false);      // rivets
      vx(r.root, 0.06, 0.06, 0.06, '#c9c9bf', 0.22, 0.95, -0.1, false);
      vx(r.root, 0.14, 0.5, 0.14, '#5a4428', -0.26, 1.05, 0.12, false);    // small quiver
      break;
    }
    case 'orc': {
      r = humanoid({ scale: 1.35, body: '#5a3d26', legs: '#3a2a1a', head: '#5d7a33', arm: '#5d7a33', belt: '#2a1c10', buckle: '#d8d0c0', boots: '#2a1d12', weapon: 'bow', eyes: '#ff3b2b' });
      r.wp.scale.setScalar(1.3);
      for (const s of [-1, 1]) {
        vx(r.head, 0.06, 0.14, 0.06, '#f2ead2', 0.2, -0.12, s * 0.1, false);  // tusks
        vx(r.head, 0.04, 0.06, 0.04, '#f2ead2', 0.21, -0.02, s * 0.1, false);
        // shoulder plates with spikes
        vx(r.root, 0.3, 0.16, 0.22, '#7d7468', 0, 1.3, s * 0.32);
        vx(r.root, 0.06, 0.14, 0.06, '#cfc8bc', 0, 1.43, s * 0.36, false);
      }
      vx(r.head, 0.1, 0.06, 0.38, '#46602a', 0.17, 0.1, 0, false);            // heavy brow
      vx(r.head, 0.14, 0.18, 0.12, '#1a1410', -0.04, 0.24, 0, false);         // topknot
      vx(r.head, 0.1, 0.06, 0.1, '#8a2a22', -0.04, 0.33, 0, false);
      vx(r.root, 0.42, 0.18, 0.58, '#4a3220', 0, 1.06, 0, false);             // chest strap
      vx(r.root, 0.1, 0.12, 0.12, '#e8e0d0', 0.22, 0.72, 0, false);          // skull buckle
      vx(r.root, 0.04, 0.04, 0.04, '#1a1410', 0.27, 0.74, 0.03, false);
      vx(r.root, 0.04, 0.04, 0.04, '#1a1410', 0.27, 0.74, -0.03, false);
      break;
    }
    case 'knight': {
      r = humanoid({ scale: 1.12, body: '#2b2d36', legs: '#1f2128', head: '#4a4d5a', arm: '#3a3d48', trim: '#6a6e7c', belt: '#1a1a20', buckle: '#b3202a', boots: '#3a3d48', hand: '#2b2d36', weapon: 'crossbow', eyes: '#ff2a1a' });
      // great helm: visor slit, rivets, plume
      vx(r.head, 0.4, 0.4, 0.4, '#4a4d5a', 0, 0, 0);
      vx(r.head, 0.03, 0.05, 0.3, '#0e0e12', 0.205, 0.04, 0, false);
      for (const s of [-1, 1]) vx(r.head, 0.035, 0.035, 0.05, GLOW('#ff2a1a'), 0.21, 0.04, s * 0.08, false);
      vx(r.head, 0.03, 0.2, 0.04, '#6a6e7c', 0.205, -0.08, 0, false);
      for (const s of [-1, 1]) vx(r.head, 0.03, 0.03, 0.03, '#9aa3ad', 0.205, -0.1, s * 0.14, false);
      vx(r.head, 0.42, 0.05, 0.42, '#6a6e7c', 0, 0.2, 0, false);
      for (let i = 0; i < 4; i++) vx(r.head, 0.1, 0.12, 0.08, i % 2 ? '#8a1a22' : '#b3202a', -0.12 + i * 0.03, 0.3 + i * 0.03, 0, false);
      // breastplate, pauldrons, tabard
      vx(r.root, 0.42, 0.36, 0.5, '#4a4d5a', 0, 1.05, 0);
      vx(r.root, 0.03, 0.32, 0.05, '#6a6e7c', 0.215, 1.05, 0, false);
      vx(r.root, 0.43, 0.3, 0.2, '#8a1a22', 0, 0.72, 0, false);
      for (const s of [-1, 1]) { vx(r.root, 0.32, 0.12, 0.24, '#5a5e6c', 0, 1.3, s * 0.33); vx(r.root, 0.28, 0.08, 0.2, '#6a6e7c', 0, 1.22, s * 0.36, false); }
      vx(r.root, 0.08, 0.85, 0.62, '#4a0d12', -0.24, 0.9, 0);  // dark cape
      // Crossbow on foot, lance in the saddle
      r.xbow = new THREE.Group();
      for (const ch of [...r.wp.children]) r.xbow.add(ch);
      r.wp.add(r.xbow);
      r.lance = at(new THREE.Group(), -0.2, 0, 0, r.wp);
      const steel = M('#9aa3ad', { metalness: 0.6, roughness: 0.35 });
      const shaft = at(coneM(0.08, 3.0, 6, M('#3a2a1a')), 1.3, 0, 0, r.lance);
      shaft.rotation.z = -Math.PI / 2;
      for (let i = 0; i < 4; i++) vx(r.lance, 0.06, 0.13 - i * 0.015, 0.13 - i * 0.015, '#b3202a', 0.4 + i * 0.6, 0, 0, false); // painted bands
      at(coneM(0.06, 0.45, 5, steel), 2.95, 0, 0, r.lance).rotation.z = -Math.PI / 2;      // tip
      at(coneM(0.24, 0.4, 8, steel), 0.05, 0, 0, r.lance).rotation.z = -Math.PI / 2;      // hand guard
      at(cylM(0.06, 0.06, 0.5, 5, M('#2a1d12')), -0.35, 0, 0, r.lance).rotation.z = Math.PI / 2; // grip
      vx(r.lance, 0.5, 0.26, 0.02, '#b3202a', 2.35, 0.16, 0, false);                        // pennant
      vx(r.lance, 0.25, 0.13, 0.025, '#1a1a20', 2.25, 0.16, 0, false);
      break;
    }
    case 'mage':
    case 'wraith': {
      const wraith = type === 'wraith';
      const g = new THREE.Group(), root = new THREE.Group(); g.add(root);
      const robeCol = wraith ? '#9fe3e0' : '#3b1d52';
      const robe = wraith
        ? M('#9fe3e0', { transparent: true, opacity: 0.72, emissive: '#1f7a74', emissiveIntensity: 0.8 })
        : M(robeCol);
      // stepped voxel robe, widening toward the hem
      const tiers = 5;
      for (let i = 0; i < tiers; i++) {
        const k = i / (tiers - 1), w = 0.36 + (1 - k) * 0.42, y = wraith ? 0.35 + i * 0.25 : 0.14 + i * 0.25;
        const ww = wraith ? 0.36 + k * 0.42 : w;
        const b = vx(root, ww * 0.85, 0.26, ww, wraith ? robe : M(shade(robeCol, -0.06 * (i % 2))), 0, y, 0, !wraith);
        if (wraith) b.castShadow = false;
      }
      if (wraith) for (let i = 0; i < 6; i++) { const a = (i / 6) * TAU; vx(root, 0.1, 0.4, 0.1, robe, Math.cos(a) * 0.2, 0.1, Math.sin(a) * 0.2, false); } // tattered wisps
      else {
        vx(root, 0.5, 0.06, 0.62, '#c9a227', 0, 0.62, 0, false);          // golden sash
        vx(root, 0.06, 0.7, 0.08, '#c9a227', 0.3, 0.55, 0, false);         // trim down the front
        vx(root, 0.86, 0.06, 0.86, shade(robeCol, 0.15), 0, 0.03, 0, false); // hem
      }
      const head = at(new THREE.Group(), 0.03, 1.45, 0, root);
      // hood with a shadowed face opening
      vx(head, 0.44, 0.44, 0.44, wraith ? robe : M('#2e1540'), 0, 0, 0, !wraith);
      vx(head, 0.3, 0.3, 0.3, wraith ? robe : M('#3b1d52'), -0.05, 0.25, 0, false);
      vx(head, 0.16, 0.16, 0.16, wraith ? robe : M('#3b1d52'), -0.14, 0.42, 0, false); // drooping tip
      vx(head, 0.03, 0.3, 0.32, '#0a0610', 0.215, -0.02, 0, false);
      r = { g, root, head, hip: 0.45, kind: 'robe' };
      eyes(r, 0.23, 0.0, 0.08, wraith ? '#e8ffff' : '#d58cff', 0.05);
      // sleeves and hands
      for (const s of [-1, 1]) vx(root, 0.22, 0.34, 0.18, wraith ? robe : M('#2e1540'), 0.05, 1.05, s * 0.36, !wraith);
      const armR = at(new THREE.Group(), 0.1, 0.55, 0.36, root);
      r.orb = weapon('staff', armR, wraith ? '#bff7f4' : '#c070ff');
      vx(armR, 0.07, 0.07, 0.12, '#c9a227', 0.05, 1.05, 0, false);       // staff collar
      r.armR = armR;
      break;
    }
    case 'wolf': {
      r = quad({ len: 1.35, legH: 0.6, bodyH: 0.5, width: 0.5, body: '#7d828c', legs: '#6b7079', belly: '#b8bcc4', chest: '#9aa0aa', feet: '#3d4048', head: '#6b7079', headL: 0.55, headH: 0.34, headW: 0.34, nose: '#141418', tailL: 0.7, tailSeg: 3, tailT: 1.4, tailTip: '#c9ccd2', tailDroop: 0.35, claws: true });
      ears(r, 0.0, 0.17, 0.11, 0.12, 0.2, '#5c6068', 0.15);
      vx(r.head, 0.2, 0.06, 0.24, '#e8e0d0', 0.42, -0.15, 0, false);  // bared teeth
      vx(r.root, 0.36, 0.56, 0.6, '#9aa0aa', 0.62, r.by + 0.06, 0);  // shaggy ruff
      for (let i = 0; i < 4; i++) vx(r.root, 0.14, 0.12, 0.16, '#5c6068', 0.3 - i * 0.28, r.seat + 0.02, 0, false); // dark back stripe
      saddle(r, 0.48, 0.5, '#3d3020', '#5a2a22', '#2a1d12');
      eyes(r, 0.29, 0.07, 0.1, '#ff3b2b', 0.06);
      break;
    }
    case 'horse': {
      r = quad({ len: 1.75, legH: 0.95, bodyH: 0.68, width: 0.58, body: '#ebe2d2', legs: '#e0d6c4', belly: '#f6f0e6', chest: '#e2d8c6', feet: '#4a4038', head: '#ebe2d2', snout: '#cfc4b0', nose: '#3a3430', headL: 0.75, headH: 0.36, headW: 0.32, neck: 0.1, headUp: 0.75, tail: '#7f98c9', tailTip: '#a8bce0', tailL: 0.9, tailSeg: 3, tailT: 1.3, tailDroop: 0.9 });
      // neck with a voxel mane running down it
      const neck = at(new THREE.Group(), 1.75 / 2 - 0.05, r.by + 0.42, 0, r.root);
      neck.rotation.z = -0.5;
      vx(neck, 0.36, 0.78, 0.3, '#ebe2d2', 0, 0, 0);
      for (let i = 0; i < 5; i++) vx(neck, 0.14, 0.18, 0.12, i % 2 ? '#7f98c9' : '#a8bce0', -0.2, 0.32 - i * 0.16, 0, false);
      vx(r.head, 0.2, 0.2, 0.12, '#7f98c9', 0.02, 0.24, 0, false);     // forelock
      ears(r, -0.02, 0.17, 0.1, 0.1, 0.16, '#e2d8c6', 0.1);
      // bridle and reins
      vx(r.head, 0.04, 0.38, 0.34, '#6b3d1c', 0.38, -0.02, 0, false);
      vx(r.head, 0.5, 0.04, 0.34, '#6b3d1c', 0.2, 0.12, 0, false);
      for (const s of [-1, 1]) vx(r.head, 0.06, 0.06, 0.06, '#c9a227', 0.38, -0.08, s * 0.18, false);
      // feathered fetlocks
      for (const l of r.legs) vx(l, 0.26, 0.12, 0.26, '#d4c9b4', 0.03, -0.86, 0, false);
      saddle(r, 0.62, 0.58, '#6b3d1c', '#2f56b0', '#c9a227');
      plainEyes(r, 0.26, 0.08, 0.16, 0.07);
      break;
    }
    case 'boar': {
      r = quad({ len: 1.6, legH: 0.48, bodyH: 0.85, width: 0.9, body: '#6e4b34', legs: '#4d3524', belly: '#8a6a52', chest: '#5e3f2b', feet: '#221810', head: '#5e3f2b', snout: '#c98a7a', nose: '#3a2018', headL: 0.6, headH: 0.55, headW: 0.6, neck: 0.05, headUp: 0.05, tailL: 0.3, legT: 1.4 });
      for (const s of [-1, 1]) {
        // curved voxel tusks
        vx(r.head, 0.08, 0.08, 0.08, '#f4ecd8', 0.55, -0.16, s * 0.24, false);
        vx(r.head, 0.08, 0.14, 0.07, '#f4ecd8', 0.6, -0.06, s * 0.27, false);
        vx(r.head, 0.06, 0.08, 0.06, '#e8dcc0', 0.63, 0.06, s * 0.28, false);
        vx(r.head, 0.03, 0.05, 0.05, '#2a1810', 0.67, -0.06, s * 0.07, false); // nostril
      }
      ears(r, -0.05, 0.27, 0.24, 0.14, 0.18, '#4d3524', 0.5);
      // bristle crest of uneven spikes down the spine
      for (let i = 0; i < 7; i++) vx(r.root, 0.14, 0.14 + (i % 2) * 0.1 + (i < 3 ? 0.06 : 0), 0.14, i % 2 ? '#3a271a' : '#2a1c12', 0.6 - i * 0.2, r.seat + 0.06 + (i % 2) * 0.03, 0, false);
      // iron-studded barding on the flanks
      for (const s of [-1, 1]) {
        vx(r.root, 0.8, 0.4, 0.04, '#5a5e6c', 0.1, r.by - 0.05, s * 0.47);
        for (let i = 0; i < 3; i++) vx(r.root, 0.06, 0.06, 0.04, '#cfc8bc', -0.15 + i * 0.25, r.by + 0.05, s * 0.5, false);
      }
      saddle(r, 0.6, 0.9, '#8a2a22', '#3a271a', '#cfc8bc');
      eyes(r, 0.3, 0.12, 0.2, '#ff9a3b', 0.06);
      break;
    }
    case 'griffin': {
      r = quad({ len: 1.45, legH: 0.6, bodyH: 0.65, width: 0.62, body: '#c99b45', legs: '#b48536', legsF: '#e8c84a', belly: '#e8cf8a', chest: '#f2efe6', feet: '#e8c84a', head: '#f2efe6', snout: false, headL: 0.5, headH: 0.45, headW: 0.42, headUp: 0.55, tail: '#b48536', tailTip: '#6b4a1c', tailL: 0.8, tailSeg: 3, tailDroop: 0.6, claws: true });
      // hooked beak
      vx(r.head, 0.2, 0.16, 0.2, '#f1c232', 0.46, 0.0, 0);
      vx(r.head, 0.12, 0.14, 0.14, '#f1c232', 0.6, -0.06, 0);
      vx(r.head, 0.08, 0.08, 0.1, '#d9a21c', 0.66, -0.13, 0, false);
      // feathered crest and neck ruff
      for (let i = 0; i < 3; i++) vx(r.head, 0.12, 0.12 + i * 0.04, 0.3 - i * 0.06, shade('#f2efe6', -0.06 * i), -0.08 - i * 0.1, 0.24 + i * 0.03, 0, false);
      vx(r.root, 0.36, 0.6, 0.7, '#f2efe6', 0.6, r.by + 0.2, 0);
      saddle(r, 0.48, 0.62, '#6b3d1c', '#8a2a22', '#c9a227');
      addWings(r, 0.25, r.seat - 0.05, 1.5, 0.75, '#efe3c6');
      plainEyes(r, 0.25, 0.1, 0.17, 0.07);
      break;
    }
    case 'bat': {
      // a giant bat: dark fur, pug snout, tall ears, glowing red eyes, huge membrane wings
      const fur = '#3a2e38', dark = '#251d24';
      r = quad({ len: 1.25, legH: 0.42, bodyH: 0.6, width: 0.62, body: fur, legs: dark, belly: '#5a4652', chest: shade(fur, 0.08), feet: '#151015', head: fur, snout: '#4a3a44', headL: 0.42, headH: 0.42, headW: 0.44, headUp: 0.35, tail: dark, tailL: 0.3, tailSeg: 1, tailDroop: 0.5, claws: true });
      for (const s of [-1, 1]) {
        const e = at(new THREE.Group(), -0.02, 0.2, s * 0.14, r.head);
        e.rotation.x = s * -0.25;
        vx(e, 0.1, 0.34, 0.14, fur, 0, 0.17, 0);                       // tall ears
        vx(e, 0.04, 0.24, 0.08, '#8a5a6a', 0.04, 0.17, 0, false);       // pink inner ear
        vx(r.head, 0.04, 0.06, 0.04, '#f2ead2', 0.42, -0.16, s * 0.06, false); // fangs
      }
      vx(r.head, 0.08, 0.12, 0.2, '#2a1f28', 0.38, -0.02, 0, false);     // pug nose
      vx(r.root, 0.4, 0.3, 0.68, shade(fur, 0.12), 0.45, r.by + 0.16, 0); // furry ruff
      saddle(r, 0.42, 0.58, '#2a1a2a', '#3b1d52', '#c070ff');
      addWings(r, 0.2, r.seat - 0.05, 2.1, 0.95, '#2e2430', true);
      eyes(r, 0.24, 0.06, 0.12, '#ff3b4a', 0.07);
      break;
    }
    case 'dragon': {
      // no saddle: a great horned dragon, bigger than any mount, with a glowing furnace of a mouth
      r = quad({ len: 2.6, legH: 0.6, bodyH: 0.9, width: 0.95, body: '#2c2838', legs: '#221e2c', belly: '#c99a3c', chest: '#3a3448', feet: '#14121a', head: '#3a3448', snout: '#2c2838', headL: 1.05, headH: 0.5, headW: 0.5, neck: 0.55, headUp: 0.55, tailL: 2.4, tailSeg: 5, tailT: 1.6, tailDroop: 0.25, claws: true });
      r.root.scale.setScalar(1.35);
      for (const s of [-1, 1]) {
        const h = at(new THREE.Group(), -0.15, 0.24, s * 0.17, r.head);
        h.rotation.z = 1.0; h.rotation.x = s * -0.3;
        vx(h, 0.1, 0.26, 0.1, '#d8ccb0', 0, 0.12, 0);
        vx(h, 0.07, 0.22, 0.07, '#e8dcc0', -0.04, 0.34, 0, false);
        vx(r.head, 0.06, 0.08, 0.06, '#e8dcc0', 0.92, -0.2, s * 0.14, false); // fangs
      }
      vx(r.head, 0.6, 0.08, 0.36, '#221e2c', 0.45, -0.24, 0, false); // jaw
      r.orb = at(boxM(0.14, 0.1, 0.22, GLOW('#ff8a2a')), 1.02, -0.14, 0, r.head); // fire in the jaws
      for (let i = 0; i < 10; i++) vx(r.root, 0.14, 0.24 - (i % 2) * 0.08, 0.1, '#c99a3c', 1.05 - i * 0.24, 1.55, 0, false); // back spines
      for (let i = 0; i < 5; i++) vx(r.tail, 0.12, 0.16, 0.08, '#c99a3c', -0.2 - i * 0.46, 0.1, 0, false);
      const tip = at(new THREE.Group(), -2.4, -0.1, 0, r.tail);
      vx(tip, 0.3, 0.08, 0.4, '#c99a3c', 0, 0, 0);
      for (let i = 0; i < 5; i++) vx(r.root, 0.32, 0.05, 0.72, '#d8a84a', 0.8 - i * 0.4, 0.62, 0, false); // belly plates
      addWings(r, 0.35, 1.45, 3.4, 1.5, '#4a2a3a', true);
      eyes(r, 0.42, 0.1, 0.2, '#ff8a2a', 0.08);
      r.barY = 3.4;
      break;
    }
    case 'drake': {
      // the rideable island dragon: a red-and-bronze cousin of the wild dragons, a little smaller, saddled
      const hide = '#7a2a1e', dark = '#5a1e16', gold = '#d8a84a';
      r = quad({ len: 2.4, legH: 0.6, bodyH: 0.85, width: 0.9, body: hide, legs: dark, belly: gold, chest: '#8a3424', feet: '#2a1410', head: '#8a3424', snout: hide, headL: 1.0, headH: 0.48, headW: 0.48, neck: 0.5, headUp: 0.55, tailL: 2.2, tailSeg: 5, tailT: 1.5, tailDroop: 0.25, claws: true });
      const sc = 1.2;
      r.root.scale.setScalar(sc);
      for (const s of [-1, 1]) {
        const h = at(new THREE.Group(), -0.15, 0.24, s * 0.17, r.head);
        h.rotation.z = 1.0; h.rotation.x = s * -0.3;
        vx(h, 0.1, 0.24, 0.1, '#e8dcc0', 0, 0.12, 0);
        vx(h, 0.07, 0.2, 0.07, '#f4ead2', -0.04, 0.32, 0, false);
        vx(r.head, 0.06, 0.08, 0.06, '#f4ead2', 0.88, -0.2, s * 0.14, false); // fangs
      }
      vx(r.head, 0.56, 0.08, 0.34, dark, 0.43, -0.23, 0, false); // jaw
      r.orb = at(boxM(0.14, 0.1, 0.22, GLOW('#ffb02a')), 0.98, -0.13, 0, r.head); // fire in the jaws
      for (let i = 0; i < 10; i++) { const x = 1.05 - i * 0.24; if (Math.abs(x) > 0.6) vx(r.root, 0.14, 0.22 - (i % 2) * 0.07, 0.1, gold, x, r.seat + 0.05, 0, false); } // back spines, clear of the saddle
      for (let i = 0; i < 5; i++) vx(r.tail, 0.12, 0.15, 0.08, gold, -0.2 - i * 0.42, 0.1, 0, false);
      const tip = at(new THREE.Group(), -2.2, -0.1, 0, r.tail);
      vx(tip, 0.3, 0.08, 0.4, gold, 0, 0, 0);
      for (let i = 0; i < 5; i++) vx(r.root, 0.32, 0.05, 0.68, '#e8b85a', 0.8 - i * 0.4, 0.6, 0, false); // belly plates
      saddle(r, 0.7, 0.86, '#3a1a12', '#1e2a4a', gold);
      addWings(r, 0.35, r.seat - 0.05, 3.1, 1.4, '#a8422c', true);
      eyes(r, 0.4, 0.1, 0.19, '#ffd36a', 0.08);
      r.seat *= sc; // the rider sits on the scaled-up back
      break;
    }
    case 'gargoyle': {
      // a crouching beast of living stone: heavy brow, curled horns, stubby tail, stone bat wings
      const stone = '#7c7a82', dark = '#5e5c66', light = '#9a98a0';
      r = quad({ len: 1.9, legH: 0.55, bodyH: 0.8, width: 0.85, body: stone, legs: dark, belly: light, chest: shade(stone, -0.08), feet: '#3e3c44', head: stone, snout: dark, headL: 0.7, headH: 0.5, headW: 0.52, neck: 0.3, headUp: 0.25, tailL: 1.1, tailSeg: 3, tailT: 1.3, tailDroop: 0.35, claws: true });
      vx(r.head, 0.16, 0.1, 0.56, dark, 0.22, 0.2, 0, false);                 // heavy brow
      for (const s of [-1, 1]) {
        const h = at(new THREE.Group(), -0.05, 0.24, s * 0.2, r.head);
        h.rotation.x = s * -0.6;
        vx(h, 0.1, 0.22, 0.1, '#4a4852', 0, 0.1, 0);
        vx(h, 0.08, 0.08, 0.16, '#4a4852', -0.04, 0.22, s * 0.06, false);   // curl
        vx(r.head, 0.05, 0.08, 0.05, '#e8e4dc', 0.6, -0.2, s * 0.12, false); // tusks
      }
      for (let i = 0; i < 5; i++) vx(r.root, 0.14, 0.08, 0.5, i % 2 ? dark : light, 0.7 - i * 0.34, r.seat + 0.02, 0, false); // cracked stone plates
      for (let i = 0; i < 3; i++) vx(r.root, 0.06, 0.06, 0.06, GLOW('#7fe3ff'), 0.5 - i * 0.5, r.seat - 0.3, (i % 2 ? 1 : -1) * 0.44, false); // glowing cracks
      saddle(r, 0.55, 0.7, '#2a2a32', '#1a1a20', '#4fb6c8');
      addWings(r, 0.25, r.seat - 0.05, 2.0, 1.0, '#64626c', true);
      eyes(r, 0.33, 0.1, 0.16, '#7fe3ff', 0.08);
      break;
    }
  }
  bakeTree(r.g);
  deZFight(r.g);
  // tiny separate parts (eyes, buckles, gems...) don't need to cast shadows: fewer shadow draw calls
  r.g.traverse((o) => { if (o.isMesh && o.castShadow) { if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere(); if (o.geometry.boundingSphere.radius < 0.16) o.castShadow = false; } });
  return r;
}

// Final safety net against flicker: after a model is built, find box faces that still lie in the same
// plane as an overlapping face of a different colour, and push the smaller one out by under a
// millimetre so the two never tie in the depth buffer. Faces are bucketed by plane, so it's quick.
function deZFight(root) {
  root.updateMatrixWorld(true);
  const buckets = new Map(), _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
  const quads = [];
  root.traverse((o) => {
    if (!o.isMesh || o.isInstancedMesh) return;
    const g = o.geometry, pos = g.attributes.position, idx = g.index, col = g.attributes.color;
    const n = idx ? idx.count : pos.count;
    if (n % 6) return;
    for (let t = 0; t < n; t += 6) {
      const ids = [...new Set([0, 1, 2, 3, 4, 5].map((k) => (idx ? idx.getX(t + k) : t + k)))];
      if (ids.length !== 4) continue;
      const w = ids.map((i) => new THREE.Vector3(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld));
      _a.subVectors(w[1], w[0]); _b.subVectors(w[2], w[0]);
      const nrm = _c.crossVectors(_a, _b).normalize().clone();
      if (Math.abs(nrm.x) < 0.999 && Math.abs(nrm.y) < 0.999 && Math.abs(nrm.z) < 0.999) continue; // axis-aligned faces only
      const ax = Math.abs(nrm.x) > 0.9 ? ['y', 'z'] : Math.abs(nrm.y) > 0.9 ? ['x', 'z'] : ['x', 'y'];
      const box = [Math.min(...w.map((p) => p[ax[0]])), Math.max(...w.map((p) => p[ax[0]])), Math.min(...w.map((p) => p[ax[1]])), Math.max(...w.map((p) => p[ax[1]]))];
      const q = { o, ids, nrm, d: nrm.dot(w[0]), box, area: (box[1] - box[0]) * (box[3] - box[2]), c: col ? col.getX(ids[0]) + ',' + col.getY(ids[0]) + ',' + col.getZ(ids[0]) : o.material.uuid };
      quads.push(q);
      const key = Math.round(nrm.x) + ',' + Math.round(nrm.y) + ',' + Math.round(nrm.z) + '|' + Math.round(q.d / 0.0005);
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(q);
    }
  });
  const moved = new Set();
  for (const q of quads) {
    const k0 = Math.round(q.nrm.x) + ',' + Math.round(q.nrm.y) + ',' + Math.round(q.nrm.z) + '|';
    const kd = Math.round(q.d / 0.0005);
    for (const dk of [-1, 0, 1]) for (const r of buckets.get(k0 + (kd + dk)) || []) {
      if (r === q || r.c === q.c || Math.abs(r.d - q.d) > 0.00025 || moved.has(q) || moved.has(r)) continue;
      const ox = Math.min(q.box[1], r.box[1]) - Math.max(q.box[0], r.box[0]), oy = Math.min(q.box[3], r.box[3]) - Math.max(q.box[2], r.box[2]);
      if (ox <= 0.004 || oy <= 0.004) continue;
      const s = q.area <= r.area ? q : r; // the detail sits on top
      // baked meshes own their geometry; plain ones share cached geometry, so copy before editing
      if (!s.o.geometry.attributes.color && !s.o.userData.ownGeo) { s.o.geometry = s.o.geometry.clone(); s.o.userData.ownGeo = true; }
      const pos = s.o.geometry.attributes.position;
      const inv = new THREE.Matrix3().getNormalMatrix(s.o.matrixWorld).invert();
      const ln = s.nrm.clone().applyMatrix3(inv).normalize().multiplyScalar(0.0008);
      for (const i of s.ids) pos.setXYZ(i, pos.getX(i) + ln.x, pos.getY(i) + ln.y, pos.getZ(i) + ln.z);
      pos.needsUpdate = true;
      s.d += 0.0008;
      moved.add(s);
    }
  }
}

function animRig(rig, phase, moving, t) {
  if (rig.legs) {
    const n = rig.legs.length;
    rig.legs.forEach((l, i) => {
      const off = n === 2 ? (i ? Math.PI : 0) : (i === 0 || i === 3 ? 0 : Math.PI);
      l.rotation.z = moving * Math.sin(phase + off) * 0.75;
    });
  }
  if (rig.armL) rig.armL.rotation.z = -moving * Math.sin(phase) * 0.6;
  if (rig.tail) rig.tail.rotation.y = Math.sin(t * 6) * 0.25;
  if (rig.kind === 'robe') rig.root.position.y = Math.sin(t * 3) * 0.08;
  if (rig.orb) rig.orb.scale.setScalar(1 + Math.sin(t * 8) * 0.15);
}

function seatLegs(rig, seated) {
  if (!rig.legs || rig.kind !== 'hum') return;
  if (seated) { rig.legs[0].rotation.set(-0.9, 0, 0.6); rig.legs[1].rotation.set(0.9, 0, 0.6); }
  else for (const l of rig.legs) l.rotation.x = 0;
}

function flapWings(rig, flying, t, speed = 9) {
  if (!rig.wings) return;
  const f = flying ? Math.sin(t * speed) * 0.7 + 0.15 : -1.15;
  for (const w of rig.wings) w.rotation.x = -w.userData.side * f;
}

// ======================================================================
// World generation (endless chunks)
// ======================================================================
const CH = 24, VIEW_R = 3;
let SEED = 1;
const chunks = new Map();
const built = new Set();
const PATCH_BY = {
  forest: ['#5a8f42', '#4a7d38', '#68a04b', '#43733a', '#7a9a48', '#8a7a4e'],
  desert: ['#d9c08a', '#c9a868', '#e2cd98', '#bf9e62', '#d4b47c', '#b89466'],
  dark:   ['#29352a', '#33402f', '#2a2838', '#3a4433', '#24302a', '#3b3346'],
  volcanic: ['#332b28', '#2a2321', '#3d3330', '#2f2826', '#45302a', '#5a2a1a'],
};
const TREE_COLS = ['#3f7a35', '#4c8a3a', '#356b2f', '#5a9440'];
const ROCK_BY = { forest: ['#8c8c86', '#7a7a75', '#9a968c'], desert: ['#c9a66b', '#b8925a', '#d4b27a'], dark: ['#4a4a52', '#3e3e46', '#55525c'], volcanic: ['#2e2a2a', '#3a3333', '#463c38'] };
const PILLAR_BY = { forest: ['#b3ab98', '#a39b88', '#6f8f4a'], desert: ['#d8c08c', '#c4aa74', '#b8925a'], dark: ['#5a5866', '#4a4856', '#33402f'], volcanic: ['#3a3333', '#2e2a2a', '#5a2a1a'] };
const FLOWER_COLS = ['#f2d14b', '#e86fa0', '#e8553a', '#8fb4ff'];
const POND_BY = {
  forest: ['#b8a878', '#3f86bf', '#6fb0dc'],
  desert: ['#c9b27a', '#3f9fbf', '#7fcbe0'], // rare oasis
  dark:   ['#3a3a2e', '#2f4a44', '#4f6e66'], // murky bog
};

const sstep = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
function biomeB(x, z) {
  const S = BIO_SCALE;
  let b = 0.75 * vnoise(x / S + 31.7, z / S - 12.3) + 0.25 * vnoise(x / (S * 0.38) - 7.1, z / (S * 0.38) + 54.9);
  const d = hyp(x, z), R0 = BIO_START_R;
  if (d < R0) b -= Math.max(0, b - 0.3) * sstep(R0, R0 * 0.3, d); // every run starts in the greenwood
  return b;
}
function biomeKind(x, z) { const b = biomeB(x, z); return b < BIO_T1 ? 'forest' : b < BIO_T2 ? 'desert' : b < BIO_T3 ? 'dark' : 'volcanic'; }
// Blend weights [forest, desert, dark, volcanic] for smooth colour transitions
function biomeMix(b) {
  const s1 = sstep(BIO_T1 - BIO_W, BIO_T1 + BIO_W, b), s2 = sstep(BIO_T2 - BIO_W, BIO_T2 + BIO_W, b), s3 = sstep(BIO_T3 - BIO_W, BIO_T3 + BIO_W, b);
  return [1 - s1, s1 - s2, s2 - s3, s3];
}

// Signed "lava-ness": > 0 is molten (the bigger, the deeper into a river or lake)
// Lava lakes (deep in the Burning Wastes): a ring of lava round an island where a wild dragon roosts.
// At most one per `cell`-sized square of the world, only where the whole lake sits well inside the lava
// zone. ri/ro: island and lake radii (they wobble round the shore); k: field slope per unit.
const LAKE = { cell: 200, margin: 46, ri: 11, ro: 26, k: 0.02, chance: 0.8, inside: 0.012 };
const lakeCache = new Map();
function lakeSite(gx, gz) {
  const key = gx + ',' + gz + ',' + SEED;
  let L = lakeCache.get(key);
  if (L !== undefined) return L;
  L = null;
  const h = (i) => (hash(gx * 7 + i, gz * 13 - i, SEED ^ 0x1a6e) >>> 0) / 4294967296;
  const span = LAKE.cell - LAKE.margin * 2;
  const x = gx * LAKE.cell + LAKE.margin + h(1) * span, z = gz * LAKE.cell + LAKE.margin + h(2) * span;
  if (h(3) < LAKE.chance && biomeB(x, z) > LAVA_B + LAKE.inside) {
    let ok = true;
    for (let i = 0; i < 12 && ok; i++) { const a = (i / 12) * TAU, d = LAKE.ro * 1.35 + 4; if (biomeB(x + Math.cos(a) * d, z + Math.sin(a) * d) < LAVA_B + LAKE.inside * 0.4) ok = false; }
    if (ok) L = { x, z, p1: h(4) * TAU, p2: h(5) * TAU, p3: h(6) * TAU, p4: h(7) * TAU, dragon: null };
  }
  lakeCache.set(key, L);
  return L;
}
function lakeAt(x, z) { return lakeSite(Math.floor(x / LAKE.cell), Math.floor(z / LAKE.cell)); }
// island and lake shore radius in direction a (wobbly, so neither is a circle)
const lakeRi = (L, a) => LAKE.ri * (1 + 0.16 * Math.sin(3 * a + L.p1) + 0.08 * Math.sin(5 * a + L.p2));
const lakeRo = (L, a) => LAKE.ro * (1 + 0.14 * Math.sin(2 * a + L.p3) + 0.07 * Math.sin(5 * a + L.p4));

function lavaF(x, z) {
  const b = biomeB(x, z);
  if (b < LAVA_B) return -1;
  const depth = clamp((b - LAVA_B) / LAVA.ramp, 0, 1), S = LAVA.scale;
  // warp the coordinates so the big shapes meander instead of following smooth, straight-ish curves
  const ws = LAVA.warpScale, x0 = x, z0 = z;
  x += (vnoise(x0 / ws + 5.1, z0 / ws - 2.3) - 0.5) * 2 * LAVA.warp;
  z += (vnoise(x0 / ws - 41.7, z0 / ws + 13.9) - 0.5) * 2 * LAVA.warp;
  const n = 0.65 * vnoise(x / S + 211.3, z / S - 87.1) + 0.35 * vnoise(x / (S * 0.45) - 19.7, z / (S * 0.45) + 143.2);
  // min() of signed fields = their overlap, so rivers end in clean, full-width edges rather than tapering
  const band = LAVA.minW + (LAVA.width - LAVA.minW) * depth - Math.abs(n - 0.5);
  const gap = (vnoise(x / LAVA.gapScale + 57.5, z / LAVA.gapScale + 9.9) - LAVA.gap) * 0.35;
  // the depth cut-offs wobble, so rivers and lakes don't end along long straight lines
  const dw = depth + (vnoise(x / 11 - 33.3, z / 11 + 71.9) - 0.5) * 0.5;
  const river = Math.min(band, gap, (dw - LAVA.start) * 0.4);
  const lake = Math.min((vnoise(x / LAVA.lakeScale - 301.1, z / LAVA.lakeScale + 77.7) - (LAVA.lake - 0.1 * depth)) * 0.6, (dw - LAVA.lakeStart) * 0.4);
  // ragged shoreline: small bays and points along every edge
  const rs = LAVA.roughScale, fs = LAVA.fineScale;
  const rough = (vnoise(x0 / rs + 71.3, z0 / rs - 18.4) - 0.5) * LAVA.rough + (vnoise(x0 / fs - 9.7, z0 / fs + 33.1) - 0.5) * LAVA.fine;
  let f = Math.max(river, lake);
  // a dragon's island lake: lava all round the ring, and the island itself always solid ground
  const L = lakeAt(x0, z0);
  if (L) {
    const dx = x0 - L.x, dz = z0 - L.z, d = hyp(dx, dz);
    if (d < LAKE.ro * 1.35) {
      const a = Math.atan2(dz, dx), ri = lakeRi(L, a);
      const ring = Math.min(lakeRo(L, a) - d, d - ri) * LAKE.k;
      f = d < ri ? ring : Math.max(f, ring);
    }
  }
  return f + rough;
}
// Is this spot molten lava? Exactly where it's drawn (judged at a unit's centre)
function lavaAt(x, z) { return lavaF(x, z) > 0; }

function getChunk(cx, cy) {
  const k = cx + ',' + cy;
  let c = chunks.get(k);
  if (!c) { c = genChunk(cx, cy); chunks.set(k, c); }
  return c;
}

function genChunk(cx, cy) {
  const R = mulberry((Math.imul(cx, 73856093) ^ Math.imul(cy, 19349663) ^ SEED) >>> 0);
  const x0 = cx * CH, z0 = cy * CH;
  const forest = vnoise(cx * 0.3 + 10.5, cy * 0.3 + 3.2);
  const rocky = vnoise(cx * 0.27 - 40.1, cy * 0.27 + 17.7);
  const ruinN = vnoise(cx * 0.21 + 77.3, cy * 0.21 - 9.1);
  const home = biomeKind(x0 + CH / 2, z0 + CH / 2);
  // anything placed in the lava zone keeps clear of the molten edges (and the crossings stay open)
  const volc = [[0, 0], [CH, 0], [0, CH], [CH, CH], [CH / 2, CH / 2]].some(([a, b]) => biomeB(x0 + a, z0 + b) > LAVA_B - 0.02);
  const lavaSafe = (x, z, r) => {
    if (biomeB(x, z) < LAVA_B - 0.005) return true;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * TAU, d = r + 1.8;
      if (lavaF(x + Math.cos(a) * d, z + Math.sin(a) * d) > -0.01) return false;
    }
    return lavaF(x, z) < -0.02;
  };
  const c = { cx, cy, home, obs: [], ponds: [], patches: [], decor: [], webs: [], maws: [], group: null };
  c.volc = volc;
  const nearStart = (x, z, r) => x * x + z * z < (10 + r) * (10 + r);
  const free = (x, z, r, pad = 1) =>
    !nearStart(x, z, r) &&
    !c.obs.some((o) => hyp(o.x - x, o.z - z) < o.r + r + pad) &&
    !c.ponds.some((p) => hyp(p.x - x, p.z - z) < p.r + r + 0.5) &&
    !c.webs.some((w) => hyp(w.x - x, w.z - z) < w.r + r + 0.3) &&
    !c.maws.some((w) => hyp(w.x - x, w.z - z) < w.r + r + 1.5) &&
    !(volc && (lavaAt(x, z) || !lavaSafe(x, z, r)));
  const spot = (r, pad) => {
    for (let i = 0; i < 8; i++) {
      const x = x0 + R() * CH, z = z0 + R() * CH;
      if (free(x, z, r, pad)) return [x, z];
    }
    return null;
  };

  if (R() < (home === 'desert' ? 0.04 : home === 'dark' ? 0.2 : home === 'volcanic' ? 0 : 0.17)) {
    const r = 3 + R() * 4, s = spot(r, 0);
    if (s) c.ponds.push({ x: s[0], z: s[1], r, bio: biomeKind(s[0], s[1]) });
  }
  if (ruinN > 0.7 && R() < 0.75) {
    const rx = x0 + CH / 2, rz = z0 + CH / 2;
    if (!nearStart(rx, rz, 8)) {
      const n = 5 + Math.floor(R() * 4), rr = 4 + R() * 2.5;
      for (let i = 0; i < n; i++) {
        if (R() > 0.85) continue;
        const a = (i / n) * TAU, x = rx + Math.cos(a) * rr, z = rz + Math.sin(a) * rr;
        if (free(x, z, 0.75, 0.2)) c.obs.push({ type: 'pillar', x, z, r: 0.8, h: 1.2 + R() * 2.6, rot: R() * TAU, bio: biomeKind(x, z) });
      }
    }
  }
  // Trees, cacti and rocks: each spot picks by the biome under it, so borders follow the noise
  const rock = () => ({ type: 'rock', r: 0.6 + R() * 1.1, tone: R(), rot: R() * TAU, sy: 0.5 + R() * 0.4 });
  for (let i = 0; i < 36; i++) {
    const x = x0 + R() * CH, z = z0 + R() * CH, bio = biomeKind(x, z), roll = R();
    let o = null;
    if (bio === 'forest') {
      const pT = forest * forest * 0.62;
      if (roll < pT) {
        const pine = forest > 0.55 && R() < 0.55;
        o = { type: pine ? 'pine' : 'tree', r: pine ? 0.7 + R() * 0.4 : 0.9 + R() * 0.6, h: 0.8 + R() * 0.6, tone: R() };
      } else if (roll < pT + rocky * rocky * 0.12) o = rock();
    } else if (bio === 'desert') {
      if (roll < 0.09) o = { type: 'cactus', r: 0.55, h: 0.8 + R() * 0.7, rot: R() * TAU, arms: 1 + Math.floor(R() * 2.6) };
      else if (roll < 0.14 + rocky * 0.1) o = rock();
    } else if (bio === 'volcanic') {
      if (roll < 0.07) o = { type: 'basalt', r: 1.0 + R() * 0.5, h: 0.7 + R() * 0.8, rot: R() * TAU, n: 3 + Math.floor(R() * 4), seed: Math.floor(R() * 1e6) };
      else if (roll < 0.14) o = rock(); // hardened boulders
    } else {
      if (roll < 0.42) {
        const dead = R() < 0.45;
        o = { type: dead ? 'deadtree' : 'darkpine', r: dead ? 0.6 + R() * 0.3 : 0.7 + R() * 0.4, h: 0.9 + R() * 0.6, tone: R(), rot: R() * TAU };
      } else if (roll < 0.47) o = rock();
    }
    if (o && free(x, z, o.r, o.type === 'rock' ? 0.6 : 0.8)) { o.x = x; o.z = z; o.bio = bio; c.obs.push(o); }
  }
  for (let i = 0; i < 4; i++) {
    const x = x0 + R() * CH, z = z0 + R() * CH, pal = PATCH_BY[biomeKind(x, z)];
    c.patches.push({ x, z, r: 3 + R() * 6, col: R() < 0.1 ? pal[5] : pal[Math.floor(R() * 5)] });
  }
  for (let i = 0; i < 9; i++) {
    const x = x0 + R() * CH, z = z0 + R() * CH, bio = biomeKind(x, z), kr = R();
    const kind = bio === 'forest' ? (kr < 0.5 ? 'grass' : kr < 0.85 ? 'flower' : 'shroom')
      : bio === 'desert' ? (kr < 0.5 ? 'bush' : kr < 0.75 ? 'pebble' : 'bones')
      : bio === 'volcanic' ? (kr < 0.55 ? 'ember' : 'ash')
      : (kr < 0.55 ? 'dgrass' : 'glow');
    if (!(volc && lavaAt(x, z))) c.decor.push({ x, z, kind, col: FLOWER_COLS[Math.floor(R() * 4)], rot: R() * TAU });
  }
  // Crusted black rock along the lava banks, so rivers and their rock spans read as rock formations
  if (volc) {
    for (let i = 0; i < 70; i++) {
      const x = x0 + R() * CH, z = z0 + R() * CH, f = lavaF(x, z);
      if (f > -0.03 && f < -0.004) c.decor.push({ x, z, kind: 'crust', rot: R() * TAU, s: 0.35 + R() * 0.55, tone: R() });
    }
  }

  // Hazards that live in the chunk: spiderwebs (greenwood) and Gloom Maws (gloomwood)
  const nWeb = Math.floor(forest * 3.2 * R() + 0.3);
  for (let i = 0; i < nWeb; i++) {
    const r = 1.4 + R() * 0.6, s = spot(r, 0.3);
    if (s && biomeKind(s[0], s[1]) === 'forest') c.webs.push({ x: s[0], z: s[1], r, rot: R() * TAU, tearT: 0, dead: false });
  }
  if (home === 'dark') {
    const n = 1 + (R() < 0.45 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const s = spot(HAZ.maw.r, 1.5);
      if (s && biomeKind(s[0], s[1]) === 'dark') c.maws.push({ x: s[0], z: s[1], r: HAZ.maw.r, rot: R() * TAU, chew: 0, open: 0 });
    }
  }

  // Loot and wild mounts (global lists, despawned when far away)
  const nCoins = Math.floor(R() * 3);
  for (let i = 0; i < nCoins; i++) { const s = spot(0.4, 0.3); if (s) addPickup('coin', s[0], s[1]); }
  if (R() < 0.1) { const s = spot(0.4, 0.3); if (s) addPickup('potion', s[0], s[1]); }
  if (R() < WILD.chance) {
    const s = spot(1, 0.5);
    if (s) addMount(pickWeighted(Object.keys(MT), (k) => MT[k].w), s[0], s[1]);
  }
  return c;
}

function obsMesh(o) {
  const g = new THREE.Group();
  g.position.set(o.x, 0, o.z);
  if (o.type === 'tree') {
    // voxel oak: square trunk with bark stripes and roots, canopy of stacked leaf blocks
    const R = mulberry(Math.floor(o.x * 131 + o.z * 977) ^ SEED);
    const h = 1.6 * o.h, bark = '#6b4a2b';
    vx(g, 0.4, h, 0.4, bark, 0, h / 2, 0);
    vx(g, 0.42, h * 0.6, 0.12, shade(bark, -0.2), 0, h * 0.35, 0.1, false);
    for (let i = 0; i < 4; i++) { const a = (i / 4) * TAU + o.tone; vx(g, 0.34, 0.22, 0.2, shade(bark, -0.1), Math.cos(a) * 0.3, 0.1, Math.sin(a) * 0.3).rotation.y = -a; }
    const ci = Math.floor(o.tone * 4), r = o.r, cy = h + r * 0.55;
    vx(g, r * 2.1, r * 1.2, r * 2.1, TREE_COLS[ci], 0, cy, 0);
    vx(g, r * 1.5, r * 0.8, r * 1.5, TREE_COLS[(ci + 1) % 4], R() * 0.3, cy + r * 0.85, R() * 0.3);
    for (let i = 0; i < 5; i++) {
      const a = R() * TAU, d = r * (0.7 + R() * 0.35), s2 = r * (0.6 + R() * 0.4);
      vx(g, s2, s2 * 0.8, s2, TREE_COLS[(ci + i) % 4], Math.cos(a) * d, cy + (R() - 0.3) * r * 0.6, Math.sin(a) * d);
    }
    for (let i = 0; i < 4; i++) vx(g, r * 0.35, r * 0.3, r * 0.35, shade(TREE_COLS[ci], 0.1), (R() - 0.5) * r * 1.2, cy + r * 1.3, (R() - 0.5) * r * 1.2, false); // sunlit tops
    if (o.tone > 0.75) for (let i = 0; i < 4; i++) vx(g, 0.14, 0.14, 0.14, '#d9473a', (R() - 0.5) * r * 2, cy - r * 0.3 + R() * r * 0.8, (R() > 0.5 ? 1 : -1) * r * 1.06, false); // apples
  } else if (o.type === 'pine' || o.type === 'darkpine') {
    // voxel pine: square tiers turned against each other, narrowing to a tip
    const dark = o.type === 'darkpine', s0 = o.r * 1.5;
    vx(g, 0.3, 1.2, 0.3, dark ? '#2e2520' : '#5a3d24', 0, 0.6, 0);
    const n = 4;
    for (let i = 0; i < n; i++) {
      const k = 1 - i * 0.22, y = 1.1 + i * 0.85 * o.h;
      const col = dark ? (i % 2 ? '#1f2d2b' : '#26323a') : (i % 2 ? '#2f5e3a' : '#28543a');
      const t1 = vx(g, s0 * 1.6 * k, 0.55 * o.h, s0 * 1.6 * k, col, 0, y, 0);
      t1.rotation.y = i * 0.5;
      vx(g, s0 * 1.1 * k, 0.4 * o.h, s0 * 1.1 * k, shade(col, 0.12), 0, y + 0.4 * o.h, 0, false).rotation.y = i * 0.5 + 0.78;
    }
    vx(g, 0.24, 0.5, 0.24, dark ? '#26323a' : '#2f5e3a', 0, 1.1 + n * 0.85 * o.h, 0, false);
  } else if (o.type === 'deadtree') {
    const h = 2.6 * o.h;
    at(cylM(0.16, 0.34, h, 6, M('#3b2f2a')), 0, h / 2, 0, g);
    for (let i = 0; i < 4; i++) {
      const a = o.rot + i * 1.7, b = at(cylM(0.05, 0.1, 1.3, 4, M('#3b2f2a')), Math.cos(a) * 0.4, h * (0.55 + i * 0.12), Math.sin(a) * 0.4, g);
      b.rotation.set(Math.sin(a) * 0.9, 0, -Math.cos(a) * 0.9);
    }
    const leaf = at(sphM(0.5, M('#3d2f4a')), 0.2, h + 0.2, -0.1, g);
    leaf.scale.set(1, 0.6, 1);
  } else if (o.type === 'cactus') {
    const h = 2.2 * o.h, green = M('#5f8f3a'), dark = M('#4c7a30');
    at(cylM(0.3, 0.36, h, 7, green), 0, h / 2, 0, g);
    at(sphM(0.3, green), 0, h, 0, g).scale.set(1, 0.6, 1);
    for (let i = 0; i < o.arms; i++) {
      const side = i % 2 ? -1 : 1, y = h * (0.4 + i * 0.18), len = 0.5;
      at(cylM(0.14, 0.14, len, 6, dark), side * (0.3 + len / 2), y, 0, g).rotation.z = Math.PI / 2;
      at(cylM(0.14, 0.16, 0.8, 6, dark), side * (0.3 + len), y + 0.4, 0, g);
    }
    g.rotation.y = o.rot;
  } else if (o.type === 'rock') {
    const cols = ROCK_BY[o.bio] || ROCK_BY.forest;
    const m = at(mk(geo('rock', () => new THREE.DodecahedronGeometry(1, 0)), M(cols[Math.floor(o.tone * 3)])), 0, o.r * o.sy * 0.55, 0, g);
    m.scale.set(o.r * 1.05, o.r * o.sy, o.r * 0.9);
    m.rotation.y = o.rot;
    m.receiveShadow = true;
    const cap = { forest: '#5f8f3a', dark: '#3a5a3a', desert: '#e0c890', volcanic: '#ff6a1a' }[o.bio] || '#5f8f3a';
    if (o.bio !== 'volcanic') vx(g, o.r * 0.9, 0.1, o.r * 0.7, cap, 0, o.r * o.sy * 1.02, 0, false).rotation.y = o.rot;
    for (let i = 0; i < 3; i++) {
      const a = o.rot + i * 2.1, d = o.r * 1.1;
      at(mk(geo('rock', () => new THREE.DodecahedronGeometry(1, 0)), M(cols[(i + 1) % 3])), Math.cos(a) * d, 0.08, Math.sin(a) * d, g).scale.setScalar(0.14 + (i % 2) * 0.08);
    }
  } else if (o.type === 'basalt') {
    // cluster of hexagonal basalt columns, glowing where they meet the ground
    const R = mulberry(o.seed);
    for (let i = 0; i < o.n; i++) {
      const a = R() * TAU, d = i === 0 ? 0 : o.r * (0.35 + R() * 0.45), h = (1.2 + R() * 2.2) * o.h, w = 0.32 + R() * 0.2;
      const col = at(cylM(w, w * 1.08, 1, 6, M(BASALT[i % 3])), Math.cos(a) * d, h / 2, Math.sin(a) * d, g);
      col.scale.y = h;
      col.rotation.y = R();
      col.receiveShadow = true;
    }
    // dark crust at the foot with a few small embers (nothing that could pass for a lava pool)
    at(cylM(o.r * 0.9, o.r * 1.1, 0.1, 7, M('#221d1c')), 0, 0.02, 0, g).castShadow = false;
    for (let i = 0; i < 3; i++) {
      const a = R() * TAU, d = o.r * (0.6 + R() * 0.35);
      at(boxM(0.12, 0.06, 0.12, CRACK), Math.cos(a) * d, 0.08, Math.sin(a) * d, g).castShadow = false;
    }
    g.rotation.y = o.rot;
  } else if (o.type === 'barricade') {
    // cheval de frise: a log bristling with sharpened stakes, log runs across the blocked path
    const wood = M('#7a5a36'), tip = M('#d9cfb0');
    at(cylM(0.15, 0.15, 1.9, 6, M('#5e4328')), 0, 0.6, 0, g).rotation.x = Math.PI / 2;
    for (let i = 0; i < 3; i++) {
      const z = -0.6 + i * 0.6;
      for (const s of [-1, 1]) {
        const st = at(new THREE.Group(), 0, 0.6, z, g);
        st.rotation.z = s * 0.75;
        at(cylM(0.05, 0.07, 1.4, 5, wood), 0, 0.1, 0, st);
        at(coneM(0.06, 0.25, 5, tip), 0, 0.92, 0, st);
      }
    }
    g.rotation.y = o.rot;
  } else if (o.type === 'pillar') {
    const cols = PILLAR_BY[o.bio] || PILLAR_BY.forest;
    const m = at(boxM(1.1, 1, 1.1, M(cols[0])), 0, o.h / 2, 0, g);
    m.scale.y = o.h;
    m.receiveShadow = true;
    if (o.h > 2.4) at(boxM(1.45, 0.28, 1.45, M(cols[1])), 0, o.h + 0.14, 0, g);
    else at(boxM(0.6, 0.4, 0.7, M(cols[1])), 0.9, 0.2, 0.4, g);
    at(boxM(1.14, 0.3, 1.14, M(cols[2])), 0, 0.15, 0, g); // moss / sand band
    g.rotation.y = o.rot;
  }
  bakeTree(g);
  o.mesh = g;
  return g;
}

const decalMats = new Map();
function DECAL(col, extra = {}) {
  const key = col + JSON.stringify(extra);
  if (!decalMats.has(key)) decalMats.set(key, new THREE.MeshStandardMaterial({ color: col, flatShading: true, roughness: 0.88, metalness: 0, depthWrite: false, ...extra }));
  return decalMats.get(key);
}
function hash01(x, z) {
  const v = Math.sin(x * 127.1 + z * 311.7) * 43758.5453;
  return v - Math.floor(v);
}

// Spiderweb: a radial web drawn once to a canvas
const WEB_MAT = (() => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 256;
  const g = cv.getContext('2d');
  g.strokeStyle = 'rgba(245, 245, 240, 0.92)';
  g.lineWidth = 3;
  const C = 128, spokes = 10;
  for (let i = 0; i < spokes; i++) {
    const a = (i / spokes) * TAU;
    g.beginPath(); g.moveTo(C, C); g.lineTo(C + Math.cos(a) * 124, C + Math.sin(a) * 124); g.stroke();
  }
  g.lineWidth = 2;
  for (let ring = 1; ring <= 6; ring++) {
    g.beginPath();
    for (let i = 0; i <= spokes; i++) {
      const a = (i / spokes) * TAU, r = ring * 19 + (i % 2) * 4;
      if (i === 0) g.moveTo(C + Math.cos(a) * r, C + Math.sin(a) * r); else g.lineTo(C + Math.cos(a) * r, C + Math.sin(a) * r);
    }
    g.stroke();
  }
  const tex = new THREE.CanvasTexture(cv);
  tex.colorSpace = THREE.SRGBColorSpace;
  return new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
})();
const WEB_GEO = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);

function webMesh(w) {
  const g = new THREE.Group();
  g.position.set(w.x, 0, w.z);
  g.rotation.y = w.rot;
  const m = at(mk(WEB_GEO, WEB_MAT, false), 0, 0.07, 0, g);
  m.scale.set(w.r, 1, w.r);
  m.renderOrder = 4;
  // the spider
  const sp = new THREE.Group();
  at(sphM(0.16, M('#1b1b1f')), 0, 0, 0, sp);
  at(sphM(0.1, M('#1b1b1f')), 0.2, 0, 0, sp);
  at(sphM(0.035, GLOW('#ff3030')), 0.28, 0.05, 0.04, sp);
  at(sphM(0.035, GLOW('#ff3030')), 0.28, 0.05, -0.04, sp);
  for (let i = 0; i < 4; i++) for (const s of [-1, 1]) {
    const l = at(boxM(0.03, 0.03, 0.32, M('#1b1b1f')), 0.1 - i * 0.07, 0, s * 0.18, sp);
    l.rotation.y = (i - 1.5) * 0.35 * s;
  }
  sp.position.set(w.r * 0.25, 0.14, -w.r * 0.2);
  g.add(sp);
  bakeTree(g);
  w.mesh = g;
  return g;
}

// Gloom Maw: a buried mouth with glowing eyes. The jaw opens as anyone gets near.
function mawMesh(w) {
  const g = new THREE.Group();
  g.position.set(w.x, 0, w.z);
  g.rotation.y = w.rot;
  const stain = at(mk(DISC, DECAL('#15111b'), false), 0, 0.03, 0, g);
  stain.scale.set(w.r * 1.9, 1, w.r * 1.9);
  stain.renderOrder = 3.5;
  const body = at(sphM(1, M('#2a2233')), 0, 0.1, 0, g);
  body.scale.set(w.r * 1.15, 0.5, w.r * 1.15);
  at(sphM(1, M('#8a1024', { emissive: '#7a0a1c', emissiveIntensity: 1.2 })), 0.15, 0.36, 0, g).scale.set(w.r * 0.85, 0.18, w.r * 0.8);
  const tooth = M('#f4ecd8');
  for (let i = 0; i < 9; i++) {
    const a = -1.4 + (i / 8) * 2.8;
    at(coneM(0.11, 0.42, 4, tooth), Math.cos(a) * w.r * 0.85, 0.5, Math.sin(a) * w.r * 0.85, g);
  }
  const jaw = new THREE.Group();
  jaw.position.set(-w.r * 0.75, 0.42, 0);
  g.add(jaw);
  const top = at(sphM(1, M('#3a2d47')), w.r * 0.75, 0, 0, jaw);
  top.scale.set(w.r * 1.05, 0.42, w.r);
  for (let i = 0; i < 8; i++) {
    const a = -1.3 + (i / 7) * 2.6;
    at(coneM(0.11, 0.42, 4, tooth), w.r * 0.75 + Math.cos(a) * w.r * 0.8, -0.14, Math.sin(a) * w.r * 0.8, jaw).rotation.x = Math.PI;
  }
  const eye = GLOW('#ffd23a');
  for (const [ex, ez] of [[0.95, -0.35], [0.95, 0.35], [0.7, 0]]) at(sphM(0.1, eye), w.r * ex, 0.34, ez * w.r, jaw);
  bakeTree(g);
  w.jaw = jaw;
  w.mesh = g;
  return g;
}

// Lava: a scrolling, glowing, tileable canvas texture
const LAVA_TEX = (() => {
  const S = 128, cv = document.createElement('canvas');
  cv.width = cv.height = S;
  const g = cv.getContext('2d');
  g.fillStyle = '#c9300a';
  g.fillRect(0, 0, S, S);
  const R = mulberry(7);
  const blob = (x, y, r, inner, outer) => {
    for (const ox of [-S, 0, S]) for (const oy of [-S, 0, S]) {
      const gr = g.createRadialGradient(x + ox, y + oy, 0, x + ox, y + oy, r);
      gr.addColorStop(0, inner); gr.addColorStop(1, outer);
      g.fillStyle = gr; g.beginPath(); g.arc(x + ox, y + oy, r, 0, TAU); g.fill();
    }
  };
  for (let i = 0; i < 14; i++) blob(R() * S, R() * S, 10 + R() * 18, 'rgba(70, 18, 6, 0.85)', 'rgba(70, 18, 6, 0)');
  for (let i = 0; i < 26; i++) blob(R() * S, R() * S, 6 + R() * 14, 'rgba(255, 214, 90, 0.9)', 'rgba(255, 120, 20, 0)');
  const t = new THREE.CanvasTexture(cv);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(2, 2);
  return t;
})();
// alphaTest gives the lava a hard edge exactly on the lavaF = 0 line (see lavaSheet)
const LAVA_MAT = new THREE.MeshStandardMaterial({ map: LAVA_TEX, emissive: '#ff5a14', emissiveMap: LAVA_TEX, emissiveIntensity: 1.25, vertexColors: true, transparent: true, alphaTest: 0.5, depthWrite: false, roughness: 0.6 });
const BASALT = ['#2b2626', '#363030', '#413836'], CRACK = GLOW('#ff6a1a');

// One lava sheet per volcanic chunk. Vertex alpha is 0.5 exactly where lavaF = 0 and changes linearly
// either side, so with alphaTest 0.5 the drawn edge follows the deadly edge (to within the 0.5-unit grid).
function lavaSheet(c, g) {
  const N = 48, geo2 = new THREE.PlaneGeometry(CH, CH, N, N).rotateX(-Math.PI / 2);
  const pos = geo2.attributes.position, col = new Float32Array(pos.count * 4);
  const ox = c.cx * CH + CH / 2, oz = c.cy * CH + CH / 2;
  let any = false;
  for (let i = 0; i < pos.count; i++) {
    const a = clamp(0.5 + lavaF(pos.getX(i) + ox, pos.getZ(i) + oz) / 0.01, 0, 1);
    col.set([1, 1, 1, a], i * 4);
    if (a > 0) any = true;
  }
  if (!any) return;
  geo2.setAttribute('color', new THREE.BufferAttribute(col, 4));
  const m = at(new THREE.Mesh(geo2, LAVA_MAT), ox, 0.04, oz, g);
  m.renderOrder = 6;
}

// Voxel grass: one instanced mesh of thin blades per chunk, coloured by land
const GRASS_GEO = new THREE.BoxGeometry(0.07, 0.4, 0.07).translate(0, 0.2, 0);
const GRASS_MAT = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 });
const GRASS_COL = { forest: ['#5f9e40', '#6fb24a', '#4f8a36', '#86c05a'], desert: ['#c9ad6a', '#bfa060', '#d4bb7a', '#a88a4a'], dark: ['#2e4a33', '#3a5a3a', '#26402c', '#4a3a5a'], volcanic: ['#3a3333', '#4a3a30', '#5a2a1a', '#2e2a2a'] };
const GRASS_N = { forest: 1, desert: 0.08, dark: 0.7, volcanic: 0.1 };
const _gm = new THREE.Matrix4(), _gq = new THREE.Quaternion(), _gs = new THREE.Vector3(), _gp = new THREE.Vector3(), _gc = new THREE.Color(), _ge = new THREE.Euler();
function grassField(c, g) {
  const R = mulberry((c.cx * 92821) ^ (c.cy * 68917) ^ SEED ^ 0x5bd1);
  const x0 = c.cx * CH, z0 = c.cy * CH, MAX = Math.round(260 * Q.grass);
  if (!MAX) return;
  const mesh = new THREE.InstancedMesh(GRASS_GEO, GRASS_MAT, MAX);
  let n = 0;
  for (let i = 0; i < MAX * 2 && n < MAX; i++) {
    const x = x0 + R() * CH, z = z0 + R() * CH, kind = biomeKind(x, z);
    if (R() > GRASS_N[kind]) continue;
    if (c.ponds.some((p) => hyp(p.x - x, p.z - z) < p.r * 1.1)) continue;
    if (c.volc && lavaF(x, z) > -0.01) continue;
    // tufts of 3 blades
    const cols = GRASS_COL[kind], col = cols[Math.floor(R() * cols.length)];
    for (let k = 0; k < 3 && n < MAX; k++) {
      _gp.set(x + (R() - 0.5) * 0.25, 0, z + (R() - 0.5) * 0.25);
      _ge.set((R() - 0.5) * 0.5, R() * TAU, (R() - 0.5) * 0.5);
      _gq.setFromEuler(_ge);
      const hgt = 0.6 + R() * 0.9;
      _gs.set(1, hgt, 1);
      _gm.compose(_gp, _gq, _gs);
      mesh.setMatrixAt(n, _gm);
      mesh.setColorAt(n, _gc.set(col).multiplyScalar(0.85 + R() * 0.3));
      n++;
    }
  }
  mesh.count = n;
  mesh.castShadow = false;
  mesh.receiveShadow = true;
  if (n) g.add(mesh);
}

function buildChunk(c) {
  const g = new THREE.Group();
  // Flat ground decals (patches, ponds) overlap across chunks, so they never write depth
  // and are layered by a fixed per-decal renderOrder instead. Otherwise coplanar discs z-fight.
  // (all of a chunk's discs end up in one or two merged meshes, see mergeDecals)
  const discs = [];
  const decal = (col, layer, x, y, z, order, sx, sz = sx) => discs.push({ col, layer, x, y, z, order, sx, sz });
  for (const p of c.patches) decal(p.col, 'ground', p.x, 0.02, p.z, 1 + hash01(p.x, p.z) * 0.9, p.r);
  for (const p of c.ponds) {
    const o = hash01(p.x, p.z) * 0.3, cols = POND_BY[p.bio] || POND_BY.forest;
    decal(cols[0], 'ground', p.x, 0.03, p.z, 2 + o, p.r * 1.12);
    decal(cols[1], 'water', p.x, 0.04, p.z, 2.4 + o, p.r);
    decal(cols[2], 'water', p.x - p.r * 0.25, 0.05, p.z - p.r * 0.25, 2.8 + o, p.r * 0.35, p.r * 0.2);
  }
  mergeDecals(discs, g);
  const deco = (o) => { o.castShadow = false; return o; };
  for (const d of c.decor) {
    if (d.kind === 'grass' || d.kind === 'dgrass') {
      // small leafy voxel bush
      const c0 = d.kind === 'grass' ? '#4f8a36' : '#26402c';
      vx(g, 0.5, 0.3, 0.45, c0, d.x, 0.15, d.z, false).rotation.y = d.rot;
      vx(g, 0.32, 0.22, 0.3, shade(c0, 0.2), d.x + 0.05, 0.36, d.z, false).rotation.y = d.rot + 0.5;
    } else if (d.kind === 'flower') {
      vx(g, 0.04, 0.3, 0.04, '#4f8a36', d.x, 0.15, d.z, false);
      vx(g, 0.1, 0.06, 0.16, '#4f8a36', d.x + 0.06, 0.12, d.z, false).rotation.y = d.rot; // leaf
      // cross of petals around a centre
      vx(g, 0.26, 0.06, 0.1, d.col, d.x, 0.32, d.z, false).rotation.y = d.rot;
      vx(g, 0.26, 0.06, 0.1, d.col, d.x, 0.32, d.z, false).rotation.y = d.rot + Math.PI / 2;
      vx(g, 0.09, 0.08, 0.09, d.col === '#f2d14b' ? '#8a4a1c' : '#f2d14b', d.x, 0.35, d.z, false);
    } else if (d.kind === 'shroom' || d.kind === 'glow') {
      const glow = d.kind === 'glow', capM = glow ? GLOW(d.col === FLOWER_COLS[0] ? '#7fe0ff' : '#c07aff') : M('#c8352b');
      vx(g, 0.1, 0.24, 0.1, glow ? '#cfc6e0' : '#efe6d2', d.x, 0.12, d.z, false);
      vx(g, 0.34, 0.1, 0.34, capM, d.x, 0.28, d.z, false).rotation.y = d.rot;
      vx(g, 0.2, 0.08, 0.2, capM, d.x, 0.36, d.z, false).rotation.y = d.rot;
      if (!glow) for (const [ox, oz] of [[0.08, 0.06], [-0.07, -0.05]]) vx(g, 0.05, 0.04, 0.05, '#f4f0e6', d.x + ox, 0.34, d.z + oz, false); // spots
    } else if (d.kind === 'bush') deco(at(sphM(0.28, M('#8a6d3b')), d.x, 0.15, d.z, g)).scale.set(1, 0.6, 1);
    else if (d.kind === 'pebble') deco(at(sphM(0.14, M('#b08f5a')), d.x, 0.06, d.z, g));
    else if (d.kind === 'ember') deco(at(sphM(0.1, GLOW('#ff7a2a')), d.x, 0.16, d.z, g));
    else if (d.kind === 'ash') deco(at(sphM(0.2, M('#4a4240')), d.x, 0.12, d.z, g)).scale.set(1, 0.5, 1);
    else if (d.kind === 'crust') {
      const m = at(mk(geo('rock', () => new THREE.DodecahedronGeometry(1, 0)), M(BASALT[Math.floor(d.tone * 3)])), d.x, 0.05, d.z, g);
      m.scale.set(d.s * 1.4, d.s * 0.45, d.s);
      m.rotation.y = d.rot;
      m.receiveShadow = true;
    }
    else if (d.kind === 'bones') {
      deco(at(boxM(0.5, 0.07, 0.07, M('#eee6d0')), d.x, 0.05, d.z, g)).rotation.y = d.rot;
      deco(at(sphM(0.12, M('#eee6d0')), d.x + 0.3, 0.1, d.z, g));
    }
  }
  if (c.volc) lavaSheet(c, g);
  if (PERF.merge) mergeDeep(g); else bakeGroup(g); // all of this chunk's decor in a few meshes
  grassField(c, g);
  buildObstacles(c, g);
  for (const w of c.webs) if (!w.dead) g.add(webMesh(w));
  for (const w of c.maws) g.add(mawMesh(w));
  c.group = g;
  scene.add(g);
}

// A chunk's trees, rocks, cacti and pillars are merged into a few meshes. Smashing one (boars) marks
// the chunk so its obstacle meshes are rebuilt without it on the next frame. Barricades stay separate
// (they rise out of the ground and fall apart on their own).
function buildObstacles(c, g) {
  if (c.obsG) { g.remove(c.obsG); c.obsG.traverse((o) => { if (o.isMesh && (o.material === BAKED_MAT || o.material === GLOW_BAKED_MAT)) o.geometry.dispose(); }); }
  const og = new THREE.Group();
  for (const o of c.obs) {
    if (o.dead) continue;
    if (o.type === 'barricade') { if (!o.mesh || !o.mesh.parent) g.add(obsMesh(o)); continue; }
    og.add(obsMesh(o));
    if (PERF.merge) { o.mesh = null; o.merged = c; }
  }
  if (PERF.merge) mergeDeep(og);
  c.obsG = og;
  g.add(og);
  c.obsDirty = false;
}
const dirtyChunks = new Set();

// Chunk meshes are built a couple per frame, nearest first, instead of a whole row at once when you
// cross a chunk border (that caused a stutter). Collision data doesn't wait: it's generated with the chunk.
let lastChunkKey = '';
const buildQ = [];
const CHUNK_BUDGET = 3; // ms per frame spent building chunk meshes (at least one chunk is always built)
let chunkBuildMs = 2;   // running average build time
function disposeChunk(g) {
  // merged meshes own their geometry; shared, cached geometry (pieces kept as is) is left alone
  g.traverse((o) => {
    if (o.isInstancedMesh) o.dispose(); // instance buffers (the blade geometry itself is shared)
    else if (o.isMesh && (o.material === BAKED_MAT || o.material === GLOW_BAKED_MAT || o.material === DECAL_BAKED.ground || o.material === DECAL_BAKED.water || o.material === LAVA_MAT)) o.geometry.dispose();
  });
}
function unbuildChunk(c) {
  if (c.group) { scene.remove(c.group); disposeChunk(c.group); }
  c.group = null; c.obsG = null;
  for (const o of c.obs) o.mesh = null;
  for (const w of c.webs) w.mesh = null;
  for (const w of c.maws) { w.mesh = null; w.jaw = null; }
  built.delete(c);
}
function updateChunks(x, z, all = false) {
  const pcx = Math.floor(x / CH), pcy = Math.floor(z / CH);
  const key = pcx + ',' + pcy;
  if (key !== lastChunkKey) {
    lastChunkKey = key;
    for (let dx = -VIEW_R; dx <= VIEW_R; dx++)
      for (let dy = -VIEW_R; dy <= VIEW_R; dy++) {
        const c = getChunk(pcx + dx, pcy + dy);
        if (!c.group && !c.queued) { c.queued = true; buildQ.push(c); }
      }
    buildQ.sort((a, b) => Math.max(Math.abs(a.cx - pcx), Math.abs(a.cy - pcy)) - Math.max(Math.abs(b.cx - pcx), Math.abs(b.cy - pcy)));
    for (const c of [...built]) if (Math.max(Math.abs(c.cx - pcx), Math.abs(c.cy - pcy)) > VIEW_R + 1) unbuildChunk(c);
  }
  // rebuild obstacle meshes of chunks where something was smashed
  for (const c of dirtyChunks) if (c.group) buildObstacles(c, c.group);
  dirtyChunks.clear();
  // build queued chunks: one per frame, plus more only while they're fitting well inside the budget
  // (each build is timed, so a slow device naturally builds one per frame)
  const t0 = performance.now();
  let n = 0;
  while (buildQ.length && (all || n === 0 || performance.now() - t0 + chunkBuildMs < CHUNK_BUDGET)) {
    const c = buildQ.shift();
    c.queued = false;
    if (c.group || Math.max(Math.abs(c.cx - pcx), Math.abs(c.cy - pcy)) > VIEW_R) continue;
    const tb = performance.now();
    buildChunk(c); built.add(c); n++;
    chunkBuildMs = chunkBuildMs * 0.8 + (performance.now() - tb) * 0.2;
  }
}

const tmpObs = [];
function nearObs(x, z) {
  tmpObs.length = 0;
  const cx = Math.floor(x / CH), cy = Math.floor(z / CH);
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) {
      const c = getChunk(cx + dx, cy + dy);
      for (const o of c.obs) if (!o.dead) tmpObs.push(o);
    }
  return tmpObs;
}
function inWater(x, z) {
  const c = getChunk(Math.floor(x / CH), Math.floor(z / CH));
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) {
      const k = chunks.get((c.cx + dx) + ',' + (c.cy + dy));
      if (k) for (const p of k.ponds) if (hyp(p.x - x, p.z - z) < p.r) return true;
    }
  return false;
}

// Push a circle out of solid obstacles. onHit(o) returning true means "ignore this obstacle".
function collideObs(e, r, onHit) {
  for (const o of nearObs(e.x, e.z)) {
    const dx = e.x - o.x, dz = e.z - o.z, d = hyp(dx, dz), min = o.r + r;
    if (d < min && d > 1e-4) {
      if (onHit && onHit(o)) continue;
      const nx = dx / d, nz = dz / d;
      e.x = o.x + nx * min;
      e.z = o.z + nz * min;
      const vn = e.vx * nx + e.vz * nz;
      if (vn < 0) { e.vx -= vn * nx; e.vz -= vn * nz; }
    }
  }
}

// Run fn on each generated chunk around (x, z)
function forNearChunks(x, z, fn) {
  const cx = Math.floor(x / CH), cy = Math.floor(z / CH);
  for (let dx = -1; dx <= 1; dx++)
    for (let dy = -1; dy <= 1; dy++) {
      const k = chunks.get((cx + dx) + ',' + (cy + dy));
      if (k) fn(k);
    }
}
function nearMaw(x, z, pad) {
  let hit = false;
  forNearChunks(x, z, (c) => { for (const w of c.maws) if (hyp(w.x - x, w.z - z) < w.r + pad) hit = true; });
  return hit;
}

// Ground: one big plane, vertex-coloured by biome and repainted whenever it re-centres
const GROUND_S = 400, GROUND_N = 160;
const groundGeo = new THREE.PlaneGeometry(GROUND_S, GROUND_S, GROUND_N, GROUND_N).rotateX(-Math.PI / 2);
groundGeo.setAttribute('color', new THREE.BufferAttribute(new Float32Array(groundGeo.attributes.position.count * 3), 3));
const ground = mk(groundGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, flatShading: true }), false);
ground.receiveShadow = true;
scene.add(ground);
const BIO_GROUND = BIO_KEYS.map((k) => new THREE.Color(BIOMES[k].ground));
let groundKey = '';
// When the ground recentres, most vertices land on spots already painted, so their colours are
// copied over and only the newly uncovered strips are computed.
let groundPrev = null;
function paintGround() {
  const key = ground.position.x + ',' + ground.position.z + ',' + SEED;
  if (key === groundKey) return;
  groundKey = key;
  const pos = groundGeo.attributes.position, col = groundGeo.attributes.color, N1 = GROUND_N + 1, step = GROUND_S / GROUND_N;
  const old = groundPrev && groundPrev.seed === SEED ? groundPrev : null;
  const sx = old ? Math.round((ground.position.x - old.x) / step) : 0, sz = old ? Math.round((ground.position.z - old.z) / step) : 0;
  const prevCol = old ? col.array.slice() : null;
  groundPrev = { x: ground.position.x, z: ground.position.z, seed: SEED };
  for (let i = 0; i < pos.count; i++) {
    if (prevCol) {
      const ix = (i % N1) + sx, iy = Math.floor(i / N1) + sz;
      if (ix >= 0 && ix < N1 && iy >= 0 && iy < N1) {
        const j = (iy * N1 + ix) * 3;
        col.setXYZ(i, prevCol[j], prevCol[j + 1], prevCol[j + 2]);
        continue;
      }
    }
    const w = biomeMix(biomeB(pos.getX(i) + ground.position.x, pos.getZ(i) + ground.position.z));
    let r = 0, g = 0, b = 0;
    for (let k = 0; k < w.length; k++) { r += BIO_GROUND[k].r * w[k]; g += BIO_GROUND[k].g * w[k]; b += BIO_GROUND[k].b * w[k]; }
    // small per-vertex tint variation so the ground isn't one flat colour
    const wx = pos.getX(i) + ground.position.x, wz = pos.getZ(i) + ground.position.z;
    const j = 1 + (hash(Math.round(wx / 2.5), Math.round(wz / 2.5), SEED + 9) - 0.5) * 0.12 + (vnoise(wx / 9, wz / 9) - 0.5) * 0.14;
    col.setXYZ(i, r * j, g * j, b * j);
  }
  col.needsUpdate = true;
}

// Sky, fog and light drift toward the biome under the camera
const envW = [1, 0, 0, 0];
const BIO_SKY = BIO_KEYS.map((k) => new THREE.Color(BIOMES[k].sky));
function updateEnv(dt, x, z) {
  const w = biomeMix(biomeB(x, z)), k = Math.min(1, dt * 1.2);
  for (let i = 0; i < envW.length; i++) envW[i] += (w[i] - envW[i]) * k;
  const mix = (f) => BIO_KEYS.reduce((s, key, i) => s + BIOMES[key][f] * envW[i], 0);
  scene.background.setRGB(0, 0, 0);
  for (let i = 0; i < envW.length; i++) {
    scene.background.r += BIO_SKY[i].r * envW[i];
    scene.background.g += BIO_SKY[i].g * envW[i];
    scene.background.b += BIO_SKY[i].b * envW[i];
  }
  scene.fog.color.copy(scene.background);
  scene.fog.near = mix('fogNear');
  scene.fog.far = mix('fogFar');
  hemi.intensity = mix('hemi');
  sun.intensity = mix('sun');
}

// ======================================================================
// Particles (one instanced mesh)
// ======================================================================
const PMAX = 700;
const pMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshBasicMaterial({ color: 0xffffff }), PMAX);
pMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
pMesh.frustumCulled = false;
scene.add(pMesh);
const parts = [];
const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _col = new THREE.Color();
for (let i = 0; i < PMAX; i++) pMesh.setColorAt(i, _col.set(0xffffff));

function burst(x, y, z, color, n, speed = 5, size = 0.18, up = 4, life = 0.7) {
  for (let i = 0; i < n; i++) {
    if (parts.length >= Q.parts) parts.shift();
    const a = Math.random() * TAU, s = Math.random() * speed;
    parts.push({ x, y, z, vx: Math.cos(a) * s, vy: Math.random() * up, vz: Math.sin(a) * s, life: life * rand(0.6, 1.2), max: life, size: size * rand(0.6, 1.3), color });
  }
}
function updateParticles(dt) {
  for (let i = parts.length - 1; i >= 0; i--) {
    const p = parts[i];
    p.life -= dt;
    if (p.life <= 0) { parts.splice(i, 1); continue; }
    p.vy -= 12 * dt;
    p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
    if (p.y < 0.05) { p.y = 0.05; p.vy *= -0.3; p.vx *= 0.7; p.vz *= 0.7; }
  }
  for (let i = 0; i < PMAX; i++) {
    const p = parts[i];
    if (p) {
      const k = p.size * Math.min(1, p.life / (p.max * 0.5));
      _m4.compose(_v.set(p.x, p.y, p.z), _q, _s.set(k, k, k));
      pMesh.setColorAt(i, _col.set(p.color));
    } else _m4.makeScale(0, 0, 0);
    pMesh.setMatrixAt(i, _m4);
  }
  pMesh.instanceMatrix.needsUpdate = true;
  pMesh.instanceColor.needsUpdate = true;
}

// Sword slash effect
const stormGeo = { ring: null, saved: null }; // full-circle slash ring for Bladestorm
const slashGeo = (S) => new THREE.RingGeometry(0.9, S.reach + 0.5, 20, 1, -S.arc, S.arc * 2).rotateX(-Math.PI / 2);
const slash = new THREE.Mesh(
  slashGeo(SIDEARMS.sword),
  new THREE.MeshBasicMaterial({ color: 0xdff4ff, transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false })
);
scene.add(slash);

// ======================================================================
// Entities
// ======================================================================
let state = 'menu';
let player = null;
const mounts = [], enemies = [], projs = [], pickups = [];
let gtime = 0, level = 1, spawnT = 0, gold = 0, kills = 0, shake = 0, hurtFlash = 0, menuT = 0;
let lastHitBy = '', deathMsg = '';
let best = 0;
try { best = +localStorage.getItem('epicEscapeBest') || 0; } catch (e) { /* storage unavailable */ }

// Pickups: a bobbing, spinning voxel item wrapped in a soft additive glow, with a glowing ring on the
// ground. Potions (rarer, they heal) also send up a faint beam so you can spot them from afar.
const GLOW_TEX = (() => {
  const cv = document.createElement('canvas');
  cv.width = cv.height = 64;
  const g = cv.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.35, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(cv);
})();
const PICK = {
  coin:   { glow: '#ffc93a', ring: '#ffb000', halo: 1.3, size: 1.35 },
  potion: { glow: '#ff3a5a', ring: '#ff3a6a', halo: 1.6, size: 1.3, beam: true },
};
const additive = (c, o = 1) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, fog: false });
// Each pickup type's voxel item is built once and merged into one shared geometry (plus one for
// glass), so a coin or potion is a single draw call instead of a dozen. Glowing parts keep their
// glow: the merged colour is the surface colour plus its emissive light, drawn unlit.
const PICK_MAT = new THREE.MeshBasicMaterial({ vertexColors: true });
const PICK_GLASS = new THREE.MeshStandardMaterial({ color: '#cfeaff', transparent: true, opacity: 0.38, roughness: 0.1, depthWrite: false });
const pickGeo = {};
function pickupGeometry(type) {
  if (pickGeo[type]) return pickGeo[type];
  const tmp = new THREE.Group();
  buildPickupItem(type, tmp);
  tmp.updateMatrixWorld(true);
  const parts = { solid: [], glass: [] };
  tmp.traverse((o) => { if (o.isMesh) parts[o.material.transparent ? 'glass' : 'solid'].push(o); });
  const out = {};
  for (const [k, list] of Object.entries(parts)) {
    if (!list.length) continue;
    const pos = [], col = [], c = new THREE.Color();
    for (const o of list) {
      const m = o.material, P = o.geometry.attributes.position, I = o.geometry.index, base = pos.length / 3;
      c.copy(m.color).multiplyScalar(0.75);
      if (m.emissive) c.add(m.emissive.clone().multiplyScalar(m.emissiveIntensity));
      for (let i = 0; i < P.count; i++) { _bv.fromBufferAttribute(P, i).applyMatrix4(o.matrixWorld); pos.push(_bv.x, _bv.y, _bv.z); col.push(c.r, c.g, c.b); }
      out[k + 'Idx'] = (out[k + 'Idx'] || []).concat(Array.from(I.array, (v) => v + base));
    }
    const g2 = new THREE.BufferGeometry();
    g2.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g2.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g2.setIndex(out[k + 'Idx']);
    g2.computeVertexNormals(); g2.computeBoundingSphere();
    out[k] = g2;
  }
  return (pickGeo[type] = out);
}
function addPickup(type, x, z) {
  const P = PICK[type], g = new THREE.Group(), item = at(new THREE.Group(), 0, 0.75, 0, g);
  const G = pickupGeometry(type);
  item.add(new THREE.Mesh(G.solid, PICK_MAT));
  if (G.glass) item.add(new THREE.Mesh(G.glass, PICK_GLASS));
  finishPickup(type, x, z, g, item);
}
function buildPickupItem(type, item) {
  const P = PICK[type];
  const body = at(new THREE.Group(), 0, 0, 0, item);
  body.scale.setScalar(P.size);
  if (type === 'coin') body.rotation.z = 1.1; // tip the coin's face up toward the camera
  const box = (...a) => vx(body, ...a);
  if (type === 'coin') {
    // chunky voxel coin with a raised rim and a star stamped in the middle
    const gold = M('#f2c641', { emissive: '#c98a00', emissiveIntensity: 0.9, roughness: 0.35 });
    const rim = M('#ffd86a', { emissive: '#e0a000', emissiveIntensity: 1.0, roughness: 0.3 });
    box(0.08, 0.56, 0.4, gold, 0, 0, 0);
    box(0.08, 0.4, 0.56, gold, 0, 0, 0);
    for (const [yy, zz, w, h] of [[0.27, 0, 0.3, 0.06], [-0.27, 0, 0.3, 0.06], [0, 0.27, 0.06, 0.3], [0, -0.27, 0.06, 0.3]]) box(0.1, h === 0.06 ? 0.06 : 0.3, h === 0.06 ? 0.3 : 0.06, rim, 0, yy, zz, false);
    box(0.12, 0.18, 0.06, rim, 0, 0, 0, false);
    box(0.12, 0.06, 0.18, rim, 0, 0, 0, false);
  } else {
    // glass bottle of glowing red healing draught, with a cork and a white heart label
    const glass = M('#cfeaff', { transparent: true, opacity: 0.38, roughness: 0.1 });
    const liquid = M('#ff2a4a', { emissive: '#ff1a3a', emissiveIntensity: 1.2, roughness: 0.3 });
    box(0.4, 0.42, 0.4, glass, 0, 0, 0, false);
    box(0.32, 0.3, 0.32, liquid, 0, -0.04, 0);
    box(0.16, 0.16, 0.16, glass, 0, 0.29, 0, false);
    box(0.12, 0.1, 0.12, liquid, 0, 0.25, 0, false);
    box(0.18, 0.1, 0.18, '#8a5a2b', 0, 0.41, 0);
    for (const s of [-1, 1]) {
      box(0.03, 0.06, 0.06, '#ffffff', 0.21, 0.02, s * 0.035, false);
      box(0.03, 0.06, 0.06, '#ffffff', -0.21, 0.02, s * 0.035, false);
    }
    box(0.03, 0.05, 0.05, '#ffffff', 0.21, -0.03, 0, false);
    box(0.03, 0.05, 0.05, '#ffffff', -0.21, -0.03, 0, false);
  }
}
function finishPickup(type, x, z, g, item) {
  const P = PICK[type];
  const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: GLOW_TEX, color: P.glow, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, fog: false, opacity: 0.42 }));
  halo.scale.setScalar(P.halo);
  item.add(halo);
  const ring = at(new THREE.Mesh(BOMB_FILL, additive(P.ring, 0.35)), 0, 0.06, 0, g);
  ring.scale.setScalar(0.65);
  ring.renderOrder = 9;
  let beam = null;
  if (P.beam) {
    beam = at(new THREE.Mesh(geo('beam', () => new THREE.CylinderGeometry(0.12, 0.22, 7, 8, 1, true)), additive(P.ring, 0.18)), 0, 3.5, 0, g);
    beam.renderOrder = 9;
  }
  g.position.set(x, 0, z);
  scene.add(g);
  pickups.push({ type, x, z, g, item, halo, ring, beam, t: Math.random() * TAU });
}

// A creature. rider: null (wild) | player | an enemy object
function addMount(type, x, z) {
  const S = MT[type];
  const rig = makeModel(type);
  scene.add(rig.g);
  const m = { type, x, z, vx: 0, vz: 0, face: Math.random() * TAU, hp: S.hp, maxhp: S.hp, rider: null, wt: 0, wdir: 0, wspd: 0, phase: 0, y: 0, rig };
  mounts.push(m);
  return m;
}

function removeEntity(list, e) {
  if (e.halo) { e.halo.material.dispose(); e.ring.material.dispose(); if (e.beam) e.beam.material.dispose(); }
  const i = list.indexOf(e);
  if (i >= 0) list.splice(i, 1);
  if (e.bar) { scene.remove(e.bar.g); e.bar = null; }
  const g = e.rig ? e.rig.g : e.g;
  if (g) scene.remove(g);
}

function newPlayer() {
  const rig = makeModel('hero', hero);
  rig.g.traverse((o) => { if (o.material) o.material = Array.isArray(o.material) ? o.material.map((m) => m.clone()) : o.material.clone(); });
  scene.add(rig.g);
  const C = CHAR();
  return { x: 0, z: 0, vx: 0, vz: 0, face: -Math.PI / 2, hp: C.hp, maxhp: C.hp, abilCd: 0, abilT: 0, lastX: 0, lastZ: 0, noAbilT: 0, invisMsgT: 0, stormTick: 0, ghost: 0, lastMountRig: null, flyT: 0, flyCd: 0, mount: null, atkCd: 0, swing: 0, swingDir: 0, aimT: 0, aimDir: 0, dashCd: 0, dashT: 0, inv: 0, phase: 0, y: 0, noAtkT: 0, webT: 0, webImm: 0, stunT: 0, tornCd: 0, knockT: 0, spikeT: 0, trapMsgT: 0, holdBy: '', rig };
}

function clearWorld() {
  for (const c of built) scene.remove(c.group);
  built.clear();
  chunks.clear();
  lakeCache.clear();
  buildQ.length = 0;
  lastChunkKey = '';
  barricades.length = 0; trapT = 8;
  for (const f of firewalls) scene.remove(f.g);
  firewalls.length = 0;
  for (const n of novas) scene.remove(n.g);
  novas.length = 0;
  for (const w of iceWaves) scene.remove(w.g);
  iceWaves.length = 0;
  for (const list of [mounts, enemies, projs, pickups, twisters, snares, bombs]) {
    for (const e of list) { scene.remove(e.rig ? e.rig.g : e.g); if (e.bar) scene.remove(e.bar.g); }
    list.length = 0;
  }
  if (player) scene.remove(player.rig.g);
  player = null;
  parts.length = 0;
}

// Distance from the hero (for sound falloff)
const dP = (x, z) => (player ? hyp(x - player.x, z - player.z) : 0);

// Radius of a unit (bigger while riding)
function unitR(u) {
  if (u.mount) return MT[u.mount.type].r;
  return u === player ? FOOT.r : ET[u.type].r;
}
// Heavy creatures can't wheel round on the spot: bend the wanted velocity (wx, wz) at most
// `turn` radians/second away from the current heading. Nearly stopped, they can pivot ~3.5x faster.
function limitTurn(u, wx, wz, turn, top, dt) {
  const sp = hyp(u.vx, u.vz), wl = hyp(wx, wz);
  if (!turn || sp < 2 || wl < 0.01) return [wx, wz]; // nearly stopped: turns freely
  const cur = Math.atan2(u.vz, u.vx), want = Math.atan2(wz, wx);
  const max = turn * dt * (1 + 2.5 * clamp(1 - sp / top, 0, 1));
  const d = angDiff(cur, want);
  if (Math.abs(d) <= max) return [wx, wz];
  const a = cur + Math.sign(d) * max;
  return [Math.cos(a) * wl, Math.sin(a) * wl];
}
function flying(u) {
  if (u.mount) {
    const S = MT[u.mount.type];
    if (!S.fly || u.landed) return false;
    return u === player && S.flyAbility ? u.flyT > 0 : true; // the hero's griffin or bat only flies on [Shift]
  }
  return u !== player && !!(ET[u.type] && ET[u.type].fly);
}
const playerR = () => unitR(player);

// ======================================================================
// Input
// ======================================================================
const keys = {};
const mouse = { x: 0, y: 0, down: false };
addEventListener('keydown', (e) => {
  if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
  if (keys[e.code] && e.repeat) return;
  keys[e.code] = true;
  onKey(e.code);
});
addEventListener('keyup', (e) => { keys[e.code] = false; });
addEventListener('blur', () => { for (const k in keys) keys[k] = false; mouse.down = false; if (state === 'play') setPause(true); });
canvas.addEventListener('mousemove', (e) => { mouse.x = e.clientX; mouse.y = e.clientY; });
canvas.addEventListener('mousedown', (e) => {
  mouse.x = e.clientX; mouse.y = e.clientY;
  if (state !== 'play') return;
  if (e.button === 0) { mouse.down = true; shoot(aimAngle()); }
  if (e.button === 2) swordSwing(aimAngle());
});
addEventListener('mouseup', (e) => { if (e.button === 0) mouse.down = false; });
canvas.addEventListener('contextmenu', (e) => e.preventDefault());

const raycaster = new THREE.Raycaster();
const groundPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
const _ndc = new THREE.Vector2(), _hit = new THREE.Vector3();
function aimAngle() {
  _ndc.set((mouse.x / innerWidth) * 2 - 1, -(mouse.y / innerHeight) * 2 + 1);
  raycaster.setFromCamera(_ndc, camera);
  groundPlane.constant = -1.2; // aim at chest height
  if (!raycaster.ray.intersectPlane(groundPlane, _hit)) return player.face;
  return Math.atan2(_hit.z - player.z, _hit.x - player.x);
}

function onKey(code) {
  if (code === 'KeyM') return toggleMute();
  if (state === 'menu' && (code === 'Enter' || code === 'Space')) return startGame();
  if (state === 'over' && code === 'Enter') return startGame();
  if (code === 'KeyP' || code === 'Escape') {
    if (state === 'play') setPause(true);
    else if (state === 'paused') setPause(false);
    return;
  }
  if (state !== 'play') return;
  if (code === 'Space') shoot(player.face);
  if (code === 'KeyF') swordSwing(mouse.x || mouse.y ? aimAngle() : player.face);
  if (code === 'KeyE') toggleMount();
  if (code === 'KeyQ') useAbility();
  if (code === 'ShiftLeft' || code === 'ShiftRight') dash();
}

// ======================================================================
// Player actions
// ======================================================================
function inputDir() {
  let ix = (keys.KeyD || keys.ArrowRight ? 1 : 0) - (keys.KeyA || keys.ArrowLeft ? 1 : 0);
  let iz = (keys.KeyS || keys.ArrowDown ? 1 : 0) - (keys.KeyW || keys.ArrowUp ? 1 : 0);
  const l = hyp(ix, iz);
  if (l) { ix /= l; iz /= l; }
  return [ix, iz, l > 0];
}

// Nobody attacks from the saddle
function canAttack() {
  if (abilOn('invis') || abilOn('storm')) { if (abilOn('invis')) player.invisMsgT = 1.2; return false; }
  if (player.mount) { if (player.noAtkT <= 0) sfx('noAttack'); player.noAtkT = 1.6; return false; }
  return player.atkCd <= 0;
}

function shoot(dir) {
  if (!canAttack()) return;
  const p = player;
  const Wp = W();
  p.atkCd = Wp.cd / (abilOn('rapid') ? ABILITIES.rapid.rate : 1);
  sfx({ bow: 'bow', crossbow: 'crossbow', staff: 'fire', frost: 'frost', knives: 'knives' }[hero.weapon]);
  p.aimT = 0.35;
  p.aimDir = dir;
  // Machine Gun Arrows: a whole ring of arrows at once, each ring turned so the gaps fill in
  const R = abilOn('rapid') && ABILITIES.rapid;
  if (R) p.ringA = ((p.ringA || 0) + 2.39996) % (Math.PI * 2); // golden angle
  const offs = R ? Array.from({ length: R.ring }, (_, i) => p.ringA + (i / R.ring) * Math.PI * 2 - dir) : Wp.fan || [0];
  for (const off of offs) {
    const a = dir + off;
    const sx = p.x + Math.cos(a) * 0.6, sz = p.z + Math.sin(a) * 0.6;
    const pr = fireProjectile(Wp.shot, true, sx, sz, p.y + 1.2, a, Wp.dmg, null, Wp.life);
    pr.knock = Wp.knock; pr.pierce = Wp.pierce || 0; pr.blast = Wp.blast || null; pr.chill = Wp.chill || 0; pr.hits = [];
  }
}

function swordSwing(dir) {
  if (!canAttack()) return;
  const p = player, Sd = SIDE();
  sfx(hero.sidearm === 'sword' ? 'swing' : hero.sidearm);
  p.atkCd = Sd.cd;
  p.swing = Sd.swing;
  p.swingDir = dir;
  p.aimT = Sd.swing + 0.05;
  p.aimDir = dir;
  const reach = Sd.reach + playerR();
  for (const e of [...enemies]) {
    const dx = e.x - p.x, dz = e.z - p.z, d = hyp(dx, dz);
    if (d < reach + unitR(e) && Math.abs(angDiff(dir, Math.atan2(dz, dx))) < Sd.arc) damageEnemy(e, Sd.dmg, dir, Sd.knock);
  }
  // Slash enemy projectiles out of the air
  for (const pr of [...projs]) {
    if (pr.friendly) continue;
    const dx = pr.x - p.x, dz = pr.z - p.z;
    if (hyp(dx, dz) < reach + 0.5 && Math.abs(angDiff(dir, Math.atan2(dz, dx))) < Sd.arc) {
      burst(pr.x, pr.y, pr.z, SHOTS[pr.type].color, 8, 4);
      sfx('parry');
      removeEntity(projs, pr);
    }
  }
}

// ---------- character abilities [Q] ----------
const ICE_MAT = new THREE.MeshStandardMaterial({ color: '#cdeeff', emissive: '#2a6a90', emissiveIntensity: 0.5, transparent: true, opacity: 0.5, roughness: 0.15, metalness: 0.1, depthWrite: false });
function freezeEnemy(e, time) {
  e.frozenT = time; e.aimT = 0; e.charging = false; e.vx = 0; e.vz = 0;
  if (e.ice && e.ice.parent) e.ice.parent.remove(e.ice);
  // a block of ice round the hunter (and their mount)
  const host = e.mount ? e.mount.rig.g : e.rig.g;
  const w = (e.mount ? MT[e.mount.type].r : ET[e.type].r) * 2.4 + 0.3;
  const h = e.mount ? e.mount.rig.seat + 2.1 * (e.rig.root.scale.x || 1) : 2.1 * (e.rig.root.scale.x || 1);
  e.ice = new THREE.Mesh(new THREE.BoxGeometry(w * 1.25, h, w), ICE_MAT);
  e.ice.position.y = h / 2;
  e.ice.renderOrder = 7;
  host.add(e.ice);
  burst(e.x, 1 + e.y, e.z, '#dff6ff', 14, 3, 0.16, 2);
}
function thaw(e) {
  e.frozenT = 0;
  if (e.ice) { if (e.ice.parent) e.ice.parent.remove(e.ice); e.ice.geometry.dispose(); e.ice = null; }
  burst(e.x, 1 + e.y, e.z, '#cdeeff', 16, 4, 0.16, 3);
}

function useAbility() {
  const p = player, A = ABIL();
  if (!p || p.abilCd > 0 || p.sweptT > 0) return;
  if (A.foot && p.mount) { if (p.noAbilT <= 0) sfx('noAttack'); p.noAbilT = 1.6; return; }
  const kind = CHAR().ability;
  p.abilT = A.dur;
  if (kind === 'rapid') {
    p.atkCd = 0;
    burst(p.x, 1.2, p.z, '#f2c641', 16, 4, 0.12, 2);
    sfx('rapid');
  } else if (kind === 'invis') {
    p.lastX = p.x; p.lastZ = p.z;
    for (const e of enemies) { e.seekX = rand(-7, 7); e.seekZ = rand(-7, 7); e.aimT = 0; }
    burst(p.x, 1, p.z, '#8a8a90', 26, 4, 0.35, 2, 1.0);
    sfx('veil');
  } else if (kind === 'haste') {
    burst(p.x, 0.4, p.z, '#f2e6c0', 18, 5, 0.2, 2);
    sfx('haste');
  } else if (kind === 'storm') {
    p.stormTick = 0;
    p.swing = 0;
    sfx('warcry');
  } else if (kind === 'freeze') {
    shake = Math.min(1, shake + 0.3);
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; burst(p.x + Math.cos(a) * 0.8, 0.6 + p.y, p.z + Math.sin(a) * 0.8, i % 2 ? '#dff6ff' : '#9fe0ff', 1, 5, 0.22, 2, 0.5); }
    startIceWave(p.x, p.z, A.r, A.time); // hunters, shots and bombs freeze as the wave reaches them
    sfx('freeze');
  }
  p.abilCd = A.cd;
  award('ability');
}

// Freeze: a ring of frost sweeps out to the edge of the area (freezing hunters, shots and spell-bombs
// the moment it reaches them), leaving an icy sheen on the ground and a glowing border that marks the
// edge for a moment before everything fades.
const ICE_WAVE = { grow: 0.55, hold: 1.1, fade: 0.8 }; // seconds: wave travel, border shown, fade out
const ICE_RING_GEO = new THREE.RingGeometry(0.9, 1, 96).rotateX(-Math.PI / 2);
const ICE_EDGE_GEO = new THREE.RingGeometry(0.975, 1, 128).rotateX(-Math.PI / 2);
const ICE_DISC_GEO = new THREE.CircleGeometry(1, 96).rotateX(-Math.PI / 2);
const iceWaves = [];
function startIceWave(x, z, r, time) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const front = at(new THREE.Mesh(ICE_RING_GEO, additive('#bfefff', 0.9)), 0, 0.14, 0, g);
  const glow = at(new THREE.Mesh(ICE_RING_GEO, additive('#6fc8ff', 0.35)), 0, 0.12, 0, g); // soft halo behind the front
  const sheen = at(new THREE.Mesh(ICE_DISC_GEO, new THREE.MeshBasicMaterial({ color: '#cfeeff', transparent: true, opacity: 0, depthWrite: false })), 0, 0.1, 0, g);
  const edge = at(new THREE.Mesh(ICE_EDGE_GEO, additive('#e8f8ff', 0)), 0, 0.16, 0, g);
  edge.scale.setScalar(r);
  for (const m of [front, glow, sheen, edge]) m.renderOrder = 9;
  scene.add(g);
  iceWaves.push({ x, z, r, time, t: 0, g, front, glow, sheen, edge, hit: new Set() });
}
function updateIceWaves(dt) {
  const W = ICE_WAVE;
  for (const w of [...iceWaves]) {
    w.t += dt;
    const k = Math.min(1, w.t / W.grow), ease = 1 - (1 - k) * (1 - k); // fast out, slowing at the edge
    const rad = Math.max(0.3, w.r * ease);
    // the travelling wavefront
    w.front.scale.setScalar(rad);
    w.glow.scale.setScalar(rad * 1.04);
    w.front.material.opacity = 0.9 * (k < 1 ? 1 : Math.max(0, 1 - (w.t - W.grow) / 0.25));
    w.glow.material.opacity = 0.35 * (k < 1 ? 1 : Math.max(0, 1 - (w.t - W.grow) / 0.25));
    // the frosted ground behind it, and the border once the wave arrives
    const fadeK = Math.max(0, 1 - Math.max(0, w.t - W.grow - W.hold) / W.fade);
    w.sheen.scale.setScalar(rad);
    w.sheen.material.opacity = 0.16 * fadeK;
    w.edge.material.opacity = (k < 1 ? 0.35 * k : 0.75 + Math.sin(w.t * 9) * 0.15) * fadeK;
    if (k < 1) {
      // ice shards thrown off along the front
      for (let i = 0; i < 10; i++) {
        const a = Math.random() * TAU;
        burst(w.x + Math.cos(a) * rad, 0.25, w.z + Math.sin(a) * rad, Math.random() < 0.5 ? '#ffffff' : '#9fe0ff', 1, 2.5, 0.16, 3, 0.45);
      }
      // freeze whatever the front has reached
      for (const e of enemies) if (!w.hit.has(e) && hyp(e.x - w.x, e.z - w.z) < rad + unitR(e)) { w.hit.add(e); freezeEnemy(e, w.time); }
      for (const pr of [...projs]) if (!pr.friendly && hyp(pr.x - w.x, pr.z - w.z) < rad) { burst(pr.x, pr.y, pr.z, '#dff6ff', 6, 2); removeEntity(projs, pr); }
      for (const b of [...bombs]) if (hyp(b.x - w.x, b.z - w.z) < rad) { burst(b.orb.position.x, b.orb.position.y, b.orb.position.z, '#dff6ff', 10, 3); removeEntity(bombs, b); b.ring.material.dispose(); b.fill.material.dispose(); }
    } else if (w.t - W.grow < dt * 1.5) {
      // a burst of frost all round the border as the wave lands
      for (let i = 0; i < 48; i++) { const a = (i / 48) * TAU; burst(w.x + Math.cos(a) * w.r, 0.3, w.z + Math.sin(a) * w.r, i % 2 ? '#e8f8ff' : '#9fe0ff', 1, 1.5, 0.2, 2, 0.8); }
    }
    if (w.t > W.grow + W.hold + W.fade) {
      scene.remove(w.g);
      for (const m of [w.front, w.glow, w.sheen, w.edge]) m.material.dispose();
      iceWaves.splice(iceWaves.indexOf(w), 1);
    }
  }
}

// Bladestorm: while spinning, slash everyone in reach a few times a second and cut down shots
function bladestorm(dt) {
  const p = player, A = ABILITIES.storm, reach = SIDE().reach + A.reach + playerR();
  p.inv = Math.max(p.inv, 0.1); // invincible
  p.stormTick -= dt;
  if (p.stormTick > 0) return;
  p.stormTick = A.tick;
  sfx('swing');
  for (const e of [...enemies]) {
    const dx = e.x - p.x, dz = e.z - p.z;
    if (hyp(dx, dz) < reach + unitR(e)) damageEnemy(e, A.dmg, Math.atan2(dz, dx), A.knock);
  }
  for (const pr of [...projs]) if (!pr.friendly && hyp(pr.x - p.x, pr.z - p.z) < reach + 0.5) { burst(pr.x, pr.y, pr.z, SHOTS[pr.type].color, 6, 3); removeEntity(projs, pr); }
  for (let i = 0; i < 6; i++) { const a = Math.random() * TAU; burst(p.x + Math.cos(a) * reach * 0.8, 1, p.z + Math.sin(a) * reach * 0.8, '#dff4ff', 1, 3, 0.12, 1, 0.3); }
}

function toggleMount() {
  const p = player;
  if (p.mount) {
    dismount(p);
    sfx('dismount');
    p.x += Math.cos(p.face + Math.PI / 2) * 1.3;
    p.z += Math.sin(p.face + Math.PI / 2) * 1.3;
    p.vx *= 0.3; p.vz *= 0.3;
    p.inv = Math.max(p.inv, 0.3);
    return;
  }
  const m = nearestMount(3.2);
  if (m) {
    mountUp(p, m);
    noteRide(m.type);
    sfx('mount');
    burst(m.x, 1, m.z, '#f4ead2', 12, 3);
    showBanner(MT[m.type].name, mountTip(m.type), 2.2);
  }
}

function mountUp(u, m) {
  u.mount = m;
  u.landed = false;
  m.rider = u;
  u.x = m.x; u.z = m.z;
  u.face = m.face;
  u.vx = m.vx; u.vz = m.vz;
}
function dismount(u) {
  const m = u.mount;
  if (!m) return;
  m.rider = null;
  m.vx = u.vx * 0.5; m.vz = u.vz * 0.5;
  m.wt = rand(1, 2); m.wspd = 0;
  u.mount = null;
  u.y = 0;
}

function mountTip(type) {
  return {
    horse: 'Swift but fragile. Ram hunters at a gallop!',
    boar: 'Tough as stone. Smash through trees and ram hunters hard!',
    griffin: '[Shift] to take off and soar for 10s over forests, rocks, water and Gloom Maws! (Too light to ram.)',
    bat: 'A stolen giant bat! [Shift] to take off for 10s. (Too light to ram.)',
    wolf: 'A stolen dire wolf. Quick and nimble, with a light ram.',
    gargoyle: 'A stolen gargoyle! Living stone that flies, and rams harder than anything.',
    drake: 'You tamed a dragon! Slow, but always aloft. [Shift] breathes a wall of fire. Don\'t dismount over lava!',
  }[type] + ' (Dismount to shoot.)';
}

function nearestMount(maxD) {
  let best = null, bd = maxD;
  for (const m of mounts) {
    if (m.rider) continue;
    const d = hyp(m.x - player.x, m.z - player.z) - MT[m.type].r;
    if (d < bd) { bd = d; best = m; }
  }
  return best;
}

function dash() {
  const p = player;
  if (p.mount && MT[p.mount.type].breath) { if ((p.breathCd || 0) <= 0 && !p.breath) heroBreath(); return; } // the dragon breathes fire
  if (p.dashCd > 0 && !(p.mount && MT[p.mount.type].flyAbility)) return;
  if (p.webT > 0) { p.webT = 0; burst(p.x, 0.6, p.z, '#f4f4ee', 12, 4, 0.12, 2); sfx('tear'); } // tear free
  const FA = p.mount && MT[p.mount.type].flyAbility;
  if (FA) {
    // a griffin or bat takes off for a while; [Shift] again lands early
    if (p.flyT > 0) { p.flyT = 0.01; return; }
    if (p.flyCd > 0) return;
    p.flyT = FA.dur;
    sfx('gallop');
    burst(p.x, 0.3, p.z, '#efe3c6', 16, 5, 0.22, 3);
    return;
  }
  sfx(p.mount ? 'gallop' : 'dash');
  if (p.mount) {
    p.dashT = 0.8;
    p.dashCd = p.dashMax = 3.2;
  } else {
    const [ix, iz, has] = inputDir();
    const a = has ? Math.atan2(iz, ix) : p.face;
    p.vx = Math.cos(a) * 17; p.vz = Math.sin(a) * 17;
    p.dashT = 0.2;
    p.dashCd = p.dashMax = 1.6;
    p.inv = Math.max(p.inv, 0.3);
  }
  burst(p.x, 0.3, p.z, '#d9cfa8', 10, 4, 0.2, 2);
}

// Damage to a rider hits the creature first; when it dies the rider is thrown.
// Returns true if the hit was absorbed by the mount.
function hitMount(u, dmg) {
  const m = u.mount;
  if (!m) return false;
  m.hp -= dmg;
  burst(m.x, m.y + 1.2, m.z, '#ffdd88', 6, 3);
  if (m.hp <= 0) {
    burst(m.x, m.y + 1, m.z, '#7a1010', 26, 6, 0.22);
    u.mount = null;
    u.y = 0;
    removeEntity(mounts, m);
    if (u === player) {
      showBanner(`Your ${MT[m.type].name} has fallen!`, 'Run! Find another mount.', 2.2);
      player.inv = 1.0;
    }
  }
  return true;
}

function hurtPlayer(dmg, by) {
  const p = player;
  if (p.inv > 0 || state !== 'play') return;
  shake = Math.min(1, shake + 0.35);
  sfx('hurt');
  if (hitMount(p, dmg)) { p.inv = Math.max(p.inv, 0.2); return; }
  p.hp -= dmg;
  p.inv = 0.35;
  hurtFlash = 1;
  lastHitBy = by;
  burst(p.x, 1, p.z, '#c0182a', 10, 4);
  if (p.hp <= 0) { p.hp = 0; gameOver(); }
}

// Small floating health bars over hunters once they've been hurt: red for the hunter, gold for
// their mount (shown once the mount has taken damage). Always drawn on top, always facing the camera.
const BAR_GEO = new THREE.PlaneGeometry(1, 1);
const BAR_W = 1.1, BAR_H = 0.13;
const barMat = (c) => new THREE.MeshBasicMaterial({ color: c, depthTest: false, depthWrite: false, fog: false, transparent: true });
const BAR_BG = barMat('#1a1210'), BAR_HP = barMat('#e0473a'), BAR_MT = barMat('#e8c46a');
function barRow(g, mat, y) {
  const bg = new THREE.Mesh(BAR_GEO, BAR_BG);
  bg.scale.set(BAR_W + 0.08, BAR_H + 0.06, 1);
  bg.position.y = y;
  const fill = new THREE.Mesh(BAR_GEO, mat);
  fill.scale.set(BAR_W, BAR_H, 1);
  fill.position.set(0, y, 0.001);
  bg.renderOrder = 20; fill.renderOrder = 21;
  g.add(bg, fill);
  return { bg, fill };
}
function ensureBar(e) {
  if (e.bar) return e.bar;
  const g = new THREE.Group();
  e.bar = { g, hp: barRow(g, BAR_HP, 0), mt: barRow(g, BAR_MT, BAR_H + 0.1) };
  scene.add(g);
  return e.bar;
}
function setFill(row, frac, show) {
  row.bg.visible = row.fill.visible = show;
  const f = clamp(frac, 0, 1);
  row.fill.scale.x = Math.max(0.001, BAR_W * f);
  row.fill.position.x = -(BAR_W * (1 - f)) / 2;
}
function updateBar(e) {
  const b = e.bar;
  if (!b) return;
  const T = ET[e.type], m = e.mount, sc = e.rig.root.scale.x || 1;
  const top = m ? m.y + m.rig.seat + 1.75 * sc : e.y + (e.rig.barY || 1.85 * sc);
  b.g.position.set(e.x, top + 0.35, e.z);
  b.g.quaternion.copy(camera.quaternion);
  setFill(b.hp, e.hp / T.hp, true);
  setFill(b.mt, m ? m.hp / m.maxhp : 0, !!m && m.hp < m.maxhp);
}

function damageEnemy(e, dmg, dir, knock) {
  ensureBar(e);
  sfx('hit', { d: dP(e.x, e.z) });
  e.vx += Math.cos(dir) * knock;
  e.vz += Math.sin(dir) * knock;
  if (hitMount(e, dmg)) { e.remountCd = 3; return; }
  const T = ET[e.type];
  e.hp -= dmg;
  e.hitT = 0.15;
  burst(e.x, 1 + e.y, e.z, e.type === 'wraith' ? '#bff7f4' : '#8a1a1a', 7, 4);
  if (e.hp <= 0) {
    noteKill(e, dmgSrc);
    if (e.ice) thaw(e);
    if (T.beast) { for (let i = 0; i < DRAGON.loot; i++) addPickup('coin', e.x + rand(-2, 2), e.z + rand(-2, 2)); addPickup('potion', e.x, e.z); sfx('roar', { d: dP(e.x, e.z), vol: 0.7 }); }
    sfx('kill', { d: dP(e.x, e.z) });
    burst(e.x, 0.8 + e.y, e.z, T.ghost ? '#9fe3e0' : '#5a3a2a', 18, 6, 0.24);
    if (Math.random() < 0.45) addPickup('coin', e.x, e.z);
    else if (Math.random() < 0.08) addPickup('potion', e.x, e.z);
    removeEntity(enemies, e);
  }
}

function smash(o) {
  o.dead = true;
  sfx('smash', { d: dP(o.x, o.z), vol: 0.7 });
  if (o.mesh && o.mesh.parent) o.mesh.parent.remove(o.mesh);
  if (o.merged && o.merged.group) dirtyChunks.add(o.merged);
  const col = o.type === 'rock' ? (ROCK_BY[o.bio] || ROCK_BY.forest)[0] : o.type === 'basalt' ? '#363030' : o.type === 'cactus' ? '#5f8f3a'
    : o.type === 'deadtree' || o.type === 'barricade' ? '#5e4328' : o.type === 'darkpine' ? '#26323a' : '#4c8a3a';
  burst(o.x, 1.2, o.z, col, 22, 7, 0.3, 6, 0.9);
  if (o.type !== 'rock' && o.type !== 'cactus') burst(o.x, 0.6, o.z, '#6b4a2b', 8, 5, 0.25, 4);
  if (player && hyp(o.x - player.x, o.z - player.z) < 25) shake = Math.min(1, shake + 0.3);
}

// Boars bulldoze trees and rocks when charging, but it costs them: speed is cut on impact (keep =
// share of speed kept) and held down for a moment (bog: seconds, at `slow` x top speed). Rocks are
// much harder going than trees. Pillars can't be smashed at all.
const SMASH = {
  minSpeed: 7,
  tree: { keep: 0.6,  bog: 0.4, slow: 0.7, dmg: 2 },
  rock: { keep: 0.35, bog: 0.8, slow: 0.45, dmg: 4 },
};
const SMASH_ROCKS = new Set(['rock', 'basalt']);
function smasher(u, sp) {
  if (!u.mount || !MT[u.mount.type].smash) return null;
  return (o) => {
    if (sp > SMASH.minSpeed && o.type !== 'pillar') {
      const K = SMASH_ROCKS.has(o.type) ? SMASH.rock : SMASH.tree;
      smash(o);
      u.vx *= K.keep; u.vz *= K.keep;
      u.bogT = K.bog; u.bogSlow = K.slow;
      u.mount.hp -= K.dmg;
      sp *= K.keep; // a second obstacle this frame needs the reduced speed to break too
      return true;
    }
    return false;
  };
}

// ======================================================================
// Projectiles (arrows & spells, both sides)
// ======================================================================
function projMesh(type) {
  const S = SHOTS[type];
  if (S.kind === 'orb') {
    const g = sphM(S.size, GLOW(S.color));
    g.castShadow = false;
    return g;
  }
  const g = new THREE.Group();
  if (S.kind === 'knife') {
    at(boxM(0.4, 0.04, 0.1, M('#eef3f6', { emissive: '#3a4a5a' })), 0.12, 0, 0, g);
    at(boxM(0.16, 0.06, 0.07, M('#3b2615')), -0.16, 0, 0, g);
    return g;
  }
  at(boxM(0.8, 0.05, 0.05, M('#8a6a44')), 0, 0, 0, g);
  at(coneM(0.06, 0.16, 4, M('#cfd6dc', { metalness: 0.5 })), 0.46, 0, 0, g).rotation.z = -Math.PI / 2;
  at(boxM(0.18, 0.02, 0.16, (type === 'heroArrow' || type === 'heroBolt') ? GLOW(S.color) : M(S.color)), -0.36, 0, 0, g);
  if (S.scale) g.scale.setScalar(S.scale);
  return g;
}

function fireProjectile(type, friendly, x, z, y, dir, dmg, target, life = 3) {
  const S = SHOTS[type];
  const g = projMesh(type);
  scene.add(g);
  let y1 = y, dist0 = 1;
  if (target) { y1 = target.y + 1.2 + (target.mount ? target.mount.rig.seat - 0.4 : 0); dist0 = Math.max(1, hyp(target.x - x, target.z - z)); }
  projs.push({ type, friendly, x, z, y, y0: y, y1, dist0, trav: 0, vx: Math.cos(dir) * S.speed, vz: Math.sin(dir) * S.speed, life, dmg, g, target, by: '' });
  return projs[projs.length - 1];
}

// Fire staff fireballs burst, scorching every hunter in range (the direct hit already took full damage)
function heroBlast(pr, direct) {
  const B = pr.blast;
  sfx('boom', { vol: 0.6 });
  burst(pr.x, Math.max(0.4, pr.y), pr.z, '#ff8a2a', 26, 6, 0.22, 4);
  burst(pr.x, Math.max(0.4, pr.y), pr.z, '#ffd36a', 12, 3.5, 0.16, 3);
  shake = Math.max(shake, 0.15);
  for (const e of [...enemies]) {
    if (e === direct) continue;
    const dx = e.x - pr.x, dz = e.z - pr.z, d = hyp(dx, dz);
    if (d < B.r + unitR(e)) damageEnemy(e, B.dmg * (1 - 0.5 * d / (B.r + unitR(e))), Math.atan2(dz, dx), 6);
  }
}

function updateProjs(dt) {
  const p = player;
  for (const pr of [...projs]) {
    const S = SHOTS[pr.type];
    pr.life -= dt;
    if (S.homing && pr.target && !(pr.target === player && abilOn('invis'))) {
      const want = Math.atan2(pr.target.z - pr.z, pr.target.x - pr.x), cur = Math.atan2(pr.vz, pr.vx);
      const a = cur + clamp(angDiff(cur, want), -S.homing * dt, S.homing * dt);
      pr.vx = Math.cos(a) * S.speed; pr.vz = Math.sin(a) * S.speed;
    }
    pr.x += pr.vx * dt; pr.z += pr.vz * dt;
    pr.trav += S.speed * dt;
    pr.y = pr.y0 + (pr.y1 - pr.y0) * clamp(pr.trav / pr.dist0, 0, 1);
    pr.g.position.set(pr.x, pr.y, pr.z);
    if (S.kind === 'arrow') pr.g.rotation.y = -Math.atan2(pr.vz, pr.vx);
    else if (S.kind === 'knife') pr.g.rotation.y += dt * 22;
    else if (Math.random() < dt * 30) burst(pr.x, pr.y, pr.z, S.color, 1, 0.6, 0.14, 0.5, 0.4);
    if (pr.life <= 0) { if (pr.blast) heroBlast(pr, null); removeEntity(projs, pr); continue; }
    if (twisters.some((t) => hyp(t.x - pr.x, t.z - pr.z) < HAZ.tornado.r)) { burst(pr.x, pr.y, pr.z, '#cdb37c', 6, 3, 0.12); removeEntity(projs, pr); continue; }
    // Trees, rocks and pillars block shots (unless they're flying high overhead)
    if (pr.y < 2.8) {
      let blocked = false;
      for (const o of nearObs(pr.x, pr.z)) if (hyp(o.x - pr.x, o.z - pr.z) < o.r * 0.85) { blocked = true; break; }
      if (blocked) { if (pr.blast) heroBlast(pr, null); else burst(pr.x, pr.y, pr.z, S.kind === 'orb' ? S.color : '#8a6a44', 6, 2.5, 0.12); removeEntity(projs, pr); continue; }
    }
    if (pr.friendly) {
      for (const e of enemies) {
        if (hyp(e.x - pr.x, e.z - pr.z) < unitR(e) + 0.25) {
          if (pr.hits && pr.hits.includes(e)) continue;
          damageEnemy(e, pr.dmg, Math.atan2(pr.vz, pr.vx), pr.knock ?? 4);
          if (pr.chill) { e.chillT = pr.chill; burst(e.x, 1 + e.y, e.z, '#cfefff', 8, 2.5, 0.14, 1.5); }
          if (pr.blast) { heroBlast(pr, e); removeEntity(projs, pr); break; }
          if (pr.pierce > 0) { pr.pierce--; pr.hits.push(e); pr.dmg *= 0.75; burst(pr.x, pr.y, pr.z, S.color, 5, 3, 0.1); continue; }
          removeEntity(projs, pr);
          break;
        }
      }
    } else if (hyp(p.x - pr.x, p.z - pr.z) < playerR() + (S.size || 0.15)) {
      burst(pr.x, pr.y, pr.z, S.color, 10, 4);
      removeEntity(projs, pr);
      // wraith magic saps your strength: slowed for a moment
      if (pr.slow && p.inv <= 0) { p.slowT = pr.slow.t; p.slowK = pr.slow.k; }
      hurtPlayer(pr.dmg, pr.by);
    }
  }
}

// ======================================================================
// Update: player
// ======================================================================
function updatePlayer(dt) {
  const p = player, m = p.mount, S = m ? MT[m.type] : FOOT;
  const [ix, iz, has] = inputDir();
  // flight timer for a griffin or bat: when it runs out, land and start the cooldown
  if (p.flyT > 0) { p.flyT -= dt; if (p.flyT <= 0 || !m || !MT[m.type].flyAbility) { p.flyT = 0; p.flyCd = MT.griffin.flyAbility.cd; } }
  else p.flyCd = (p.flyCd || 0) - dt;
  p.breathCd = (p.breathCd || 0) - dt;
  if (p.breath) { if (m && MT[m.type].breath) breathStep(p, dt); else p.breath = null; }
  p.dashCd -= dt; p.dashT -= dt; p.atkCd -= dt; p.swing -= dt; p.inv -= dt; p.aimT -= dt; p.noAtkT -= dt;
  p.webT -= dt; p.webImm -= dt; p.stunT -= dt; p.tornCd -= dt; p.knockT -= dt; p.spikeT -= dt; p.trapMsgT -= dt;
  p.abilCd -= dt; p.abilT -= dt; p.noAbilT -= dt; p.invisMsgT -= dt;
  if (abilOn('storm')) bladestorm(dt);
  if (abilOn('haste') && hyp(p.vx, p.vz) > 3 && Math.random() < dt * 30) burst(p.x - p.vx * 0.05, 0.2, p.z - p.vz * 0.05, '#e8dcb8', 1, 1, 0.2, 1, 0.4);
  if (sweptStep(p, dt)) return;
  if (mouse.down && !m) shoot(aimAngle());
  if (abilOn('rapid') && !m && p.atkCd <= 0) shoot(p.face); // Machine Gun Arrows fires on its own
  if (keys.Space && !m && p.atkCd <= 0) shoot(p.face);
  const fly = flying(p);
  const wet = !fly && inWater(p.x, p.z);
  let maxs = S.speed * (wet ? 0.45 : 1);
  let acc = S.accel * (has ? 1 : 0.55);
  if (m && p.dashT > 0) { maxs *= 1.5; acc *= 2; }
  if (abilOn('haste')) { maxs *= ABILITIES.haste.speed; acc *= ABILITIES.haste.speed; }
  if (abilOn('storm')) { maxs *= ABILITIES.storm.speed; acc *= ABILITIES.storm.speed; } // Bladestorm: a little quicker on his feet
  p.slowT = (p.slowT || 0) - dt;
  if (p.slowT > 0) {
    maxs *= p.slowK;
    if (Math.random() < dt * 25) burst(p.x + rand(-0.4, 0.4), 0.3 + Math.random() * 1.3 + p.y, p.z + rand(-0.4, 0.4), '#bff7f4', 1, 0.4, 0.1, 0.4, 0.4);
  }
  p.bogT = (p.bogT || 0) - dt;
  if (p.bogT > 0) maxs *= p.bogSlow;          // ploughing through what the boar just smashed
  if (!m && p.dashT > 0) acc = 0; // committed dash
  if (p.webT > 0) maxs *= HAZ.web.slow;      // stuck in a web
  if (p.stunT > 0) acc *= 0.12;              // flung by a dust devil
  if (p.knockT > 0) acc *= 0.15;             // bowled over by a ram
  let [wvx, wvz] = [ix * maxs, iz * maxs];
  // riding: pressing against the way the creature is moving reins it in (brakes) instead of wheeling round
  if (m && has && hyp(p.vx, p.vz) > 1.5 && Math.abs(angDiff(Math.atan2(p.vz, p.vx), Math.atan2(iz, ix))) > REIN.angle) { wvx = 0; wvz = 0; acc = S.accel * REIN.brake; }
  else if (m && S.turn) [wvx, wvz] = limitTurn(p, wvx, wvz, S.turn, S.speed, dt);
  let dvx = wvx - p.vx, dvz = wvz - p.vz;
  const dl = hyp(dvx, dvz), step = acc * dt;
  if (dl > step) { dvx *= step / dl; dvz *= step / dl; }
  p.vx += dvx; p.vz += dvz;
  p.x += p.vx * dt; p.z += p.vz * dt;
  const sp = hyp(p.vx, p.vz);
  if (p.stunT > 0) p.face += dt * 14; // spinning
  else if (sp > 0.8) p.face += angDiff(p.face, Math.atan2(p.vz, p.vx)) * Math.min(1, dt * (m ? 8 : 16));
  p.phase += sp * dt * (m ? 1.1 : 1.9);

  if (!fly && !abilOn('haste')) { // Gary's Double Speed runs straight through anything in the way
    const sm = smasher(p, sp);
    collideObs(p, S.r, (o) => {
      if (sm && sm(o)) return true;
      if (o.type === 'barricade' && sp > 5 && p.spikeT <= 0) { p.spikeT = 1; hurtPlayer(TRAPS.spikeDmg, 'Hunter Barricade'); }
      return false;
    });
  }
  p.y += ((fly ? FLY_ALT : 0) - p.y) * Math.min(1, dt * 3);

  if (m) { m.x = p.x; m.z = p.z; m.vx = p.vx; m.vz = p.vz; m.face = p.face; m.phase = p.phase; m.y = p.y; }
  if (sp > 9 && !fly && Math.random() < dt * 25) burst(p.x - p.vx * 0.05, 0.15, p.z - p.vz * 0.05, '#c9b98a', 1, 1.5, 0.22, 1.5, 0.5);
  if (wet && sp > 2 && Math.random() < dt * 18) burst(p.x, 0.15, p.z, '#bfe3ff', 2, 2.5, 0.15, 3, 0.5);
}

// ======================================================================
// Update: wild creatures wander
// ======================================================================
function updateMounts(dt) {
  for (const m of [...mounts]) {
    if (m.rider) continue;
    const md = player ? hyp(m.x - player.x, m.z - player.z) : 0;
    if (md > 160) { removeEntity(mounts, m); continue; }
    m.rig.g.visible = md < FAR_HIDE;
    const aloft = MT[m.type].lair; // the island dragon never lands: lava and rocks don't matter to it
    m.wt -= dt;
    if (m.wt <= 0) {
      m.wt = rand(1.5, 4);
      m.wdir = Math.random() * TAU;
      m.wspd = Math.random() < (aloft ? 0.25 : 0.45) ? 0 : rand(0.8, 2);
    }
    // it circles its island, never straying far out over the lake
    if (m.home && hyp(m.x - m.home.x, m.z - m.home.z) > m.home.r) { m.wdir = Math.atan2(m.home.z - m.z, m.home.x - m.x) + rand(-0.5, 0.5); m.wspd = Math.max(m.wspd, 1.5); m.wt = Math.max(m.wt, 1.5); }
    if (!aloft && m.wspd > 0 && lavaAt(m.x + Math.cos(m.wdir) * 2.5, m.z + Math.sin(m.wdir) * 2.5)) m.wdir += Math.PI;
    m.vx += (Math.cos(m.wdir) * m.wspd - m.vx) * Math.min(1, dt * 2);
    m.vz += (Math.sin(m.wdir) * m.wspd - m.vz) * Math.min(1, dt * 2);
    m.x += m.vx * dt; m.z += m.vz * dt;
    if (!aloft) collideObs(m, MT[m.type].r);
    const sp = hyp(m.vx, m.vz);
    if (sp > 0.3) m.face += angDiff(m.face, Math.atan2(m.vz, m.vx)) * Math.min(1, dt * 4);
    m.phase += sp * dt * 1.6;
    m.y += ((aloft ? FLY_ALT + Math.sin(clockT * 1.3 + m.x) * 0.3 : 0) - m.y) * Math.min(1, dt * 3);
    if (!aloft && lavaAt(m.x, m.z)) { burst(m.x, 0.6, m.z, '#ff8a2a', 20, 5, 0.24, 6); removeEntity(mounts, m); }
  }
}

// Each lava lake near the hero has its dragon roosting over the island (a new one if the last flew off or was lost)
let lairT = 0;
function updateLairs(dt) {
  lairT -= dt;
  if (lairT > 0 || !player) return;
  lairT = 0.5;
  const gx = Math.floor(player.x / LAKE.cell), gz = Math.floor(player.z / LAKE.cell);
  for (let i = -1; i <= 1; i++) for (let j = -1; j <= 1; j++) {
    const L = lakeSite(gx + i, gz + j);
    if (!L || hyp(L.x - player.x, L.z - player.z) > 110) continue;
    if (L.dragon && (mounts.includes(L.dragon) || L.dragon.rider)) continue;
    const m = addMount('drake', L.x + rand(-3, 3), L.z + rand(-3, 3));
    m.y = FLY_ALT;
    m.home = { x: L.x, z: L.z, r: LAKE.ri * 0.9 };
    L.dragon = m;
  }
}

// ======================================================================
// Update: enemies
// ======================================================================
// Quietly remove one hunter to make room for a type that isn't in the hunt yet: the farthest one out of
// sight (over RETIRE.minD away), from the most numerous type, lowest tier first. Never a dragon.
const RETIRE = { minD: 32 };
function retireOne() {
  const p = player, count = {};
  for (const e of enemies) count[e.type] = (count[e.type] || 0) + 1;
  let best = null, bestScore = -1;
  for (const e of enemies) {
    const T = ET[e.type], d = hyp(e.x - p.x, e.z - p.z);
    if (T.beast || d < RETIRE.minD || e.hp < T.hp) continue; // keep ones you're fighting (hurt) and anything on screen
    const score = count[e.type] * 1000 + (10 - T.lvl) * 100 + d;
    if (score > bestScore) { bestScore = score; best = e; }
  }
  if (!best) return false;
  if (best.mount) removeEntity(mounts, best.mount);
  else if (best.ownMount && mounts.includes(best.ownMount) && !best.ownMount.rider) removeEntity(mounts, best.ownMount);
  removeEntity(enemies, best);
  return true;
}

function spawnEnemies(dt) {
  const maxE = Math.floor(2 + level * 2.5);
  spawnT -= dt;
  const needDragon = level >= ET.dragon.lvl && !enemies.some((e) => e.type === 'dragon');
  const types = ET_LIST.filter((k) => ET[k].lvl <= level);
  // Every unlocked hunter type gets a turn: the newest type with nobody in the hunt is next in line
  const missing = types.filter((k) => !ET[k].beast && !enemies.some((e) => e.type === k)).sort((a, b) => ET[b].lvl - ET[a].lvl)[0];
  if (spawnT > 0) return;
  if (enemies.length >= maxE && !needDragon) {
    // Full house: if a type is missing, the farthest off-screen hunter of the most common low tier
    // drops out to make room; if they're all close by, the newcomer squeezes in (up to 2 over the
    // limit). Otherwise wait for a slot.
    if (!missing || (!retireOne() && enemies.length >= maxE + 2)) return;
  }
  spawnT = Math.max(0.6, 2.8 - level * 0.35);
  // Keep orc boar riders in the hunt: if none is chasing, the next hunter is one
  const orcs = enemies.filter((e) => e.type === 'orc' && e.mount).length;
  const dragons = enemies.filter((e) => e.type === 'dragon').length;
  const type = level >= ET.dragon.lvl && dragons < 1 ? 'dragon' // the final threat level always has a dragon on the wing
    : level >= ORC_HUNT.minLevel && orcs < ORC_HUNT.min ? 'orc'
    : missing ? missing
    : pickWeighted(types, (k) => ET[k].w * (ET[k].lvl === level && level > 1 ? 1.8 : 1));
  if (ET[type].beast && enemies.filter((e) => e.type === type).length >= DRAGON.max) return;
  const T = ET[type];
  const ride = T.ride;
  const r = T.beast ? T.r : MT[ride].r;
  // Slow mounts spawn in your path so they can actually cut you off
  // ...and while you're on the run, most hunters spawn up ahead to cut you off
  const pv = hyp(player.vx || 0, player.vz || 0);
  const ahead = !abilOn('invis') && ((type === 'orc' && pv > 2) || (pv > PURSUIT.speed && Math.random() < PURSUIT.ahead)) ? Math.atan2(player.vz, player.vx) : null;
  const spread = type === 'orc' ? ORC_HUNT.spread : PURSUIT.spread;
  for (let i = 0; i < 10; i++) {
    const a = ahead !== null ? ahead + rand(-spread, spread) : Math.random() * TAU, d = rand(46, 54);
    const x = player.x + Math.cos(a) * d, z = player.z + Math.sin(a) * d;
    const airborne = T.beast ? T.fly : MT[ride].fly;
    if (!airborne && (nearObs(x, z).some((o) => hyp(o.x - x, o.z - z) < o.r + r + 0.3) || inWater(x, z) || nearMaw(x, z, r + 2) || lavaAt(x, z))) continue;
    const rig = makeModel(type);
    scene.add(rig.g);
    const e = { type, x, z, vx: 0, vz: 0, face: a + Math.PI, hp: T.hp, mount: null, ownMount: null, atkCd: 0.5, aimT: 0, castCd: rand(0.8, 2), strafe: Math.random() < 0.5 ? -1 : 1, phase: 0, hitT: 0, y: T.hover || 0, remountCd: 0, ramCd: 0, chargeCd: 0, passT: 0, webT: 0, webImm: 0, stunT: 0, tornCd: 0, rig };
    if (T.beast) {
      e.y = T.hover; e.castCd = rand(1.5, 2.5);
      enemies.push(e);
      sfx('roar', { d: 20 });
      return;
    }
    const m = addMount(ride, x, z);
    m.face = e.face;
    mountUp(e, m);
    e.ownMount = m;
    if (airborne) { e.y = m.y = FLY_ALT; }
    enemies.push(e);
    return;
  }
}

function steer(e, dx, dz, r) {
  let ax = 0, az = 0;
  for (const o of nearObs(e.x, e.z)) {
    const ox = o.x - e.x, oz = o.z - e.z, d = hyp(ox, oz);
    if (d > o.r + r + 3.5) continue;
    const ahead = (ox * dx + oz * dz) / d;
    if (ahead < 0.15) continue;
    const proj = ox * dx + oz * dz;
    let lx = ox - proj * dx, lz = oz - proj * dz, ll = hyp(lx, lz);
    if (ll < 0.05) { lx = -dz; lz = dx; ll = 1; }
    const w = clamp(1 - (d - o.r - r) / 3, 0, 1) * ahead;
    ax -= (lx / ll) * w * 1.6;
    az -= (lz / ll) * w * 1.6;
  }
  const nx = dx + ax, nz = dz + az, nl = hyp(nx, nz) || 1;
  return [nx / nl, nz / nl];
}

// Hunters on the ground won't walk into lava on purpose (but they can be knocked in)
const LAVA_TRY = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, Math.PI];
function avoidLava(u, dx, dz) {
  if (u.stunT > 0 || biomeB(u.x, u.z) < LAVA_B - 0.05) return [dx, dz]; // reeling from a ram: no saving themselves
  // momentum: brake hard if the way we're actually moving runs into lava
  if (lavaAt(u.x + u.vx * 0.4, u.z + u.vz * 0.4) || lavaAt(u.x + u.vx * 0.2, u.z + u.vz * 0.2)) { u.vx *= 0.8; u.vz *= 0.8; }
  const base = Math.atan2(dz, dx), look = 2 + hyp(u.vx, u.vz) * 0.35;
  for (const off of LAVA_TRY) {
    const a = base + off;
    if (!lavaAt(u.x + Math.cos(a) * look, u.z + Math.sin(a) * look) && !lavaAt(u.x + Math.cos(a) * look * 0.5, u.z + Math.sin(a) * look * 0.5)) {
      if (off !== 0) { u.vx *= 0.9; u.vz *= 0.9; }
      return [Math.cos(a), Math.sin(a)];
    }
  }
  return [0, 0];
}

// Spell-bombs: dropped from the saddle, fall onto a marked spot, then burst
const bombs = [];
const BOMB_RING = new THREE.RingGeometry(0.86, 1, 28).rotateX(-Math.PI / 2);
const BOMB_FILL = new THREE.CircleGeometry(1, 28).rotateX(-Math.PI / 2);
function dropBomb(e) {
  const T = ET[e.type], B = T.bomb, p = player;
  const tx = p.x + p.vx * B.fall * 0.7 + rand(-0.8, 0.8), tz = p.z + p.vz * B.fall * 0.7 + rand(-0.8, 0.8);
  const g = new THREE.Group();
  const orb = at(sphM(0.38, GLOW('#c070ff')), e.x, e.y + 1.6, e.z, g);
  orb.castShadow = false;
  const ringMat = new THREE.MeshBasicMaterial({ color: '#c070ff', transparent: true, opacity: 0.75, depthWrite: false });
  const fillMat = new THREE.MeshBasicMaterial({ color: '#7a2aff', transparent: true, opacity: 0.1, depthWrite: false });
  const ring = at(new THREE.Mesh(BOMB_RING, ringMat), tx, 0.08, tz, g);
  const fill = at(new THREE.Mesh(BOMB_FILL, fillMat), tx, 0.07, tz, g);
  ring.scale.setScalar(B.r); fill.scale.setScalar(B.r);
  ring.renderOrder = fill.renderOrder = 8;
  scene.add(g);
  sfx('bombDrop', { d: dP(tx, tz) * 0.5 });
  // aimed at the hero's height: a flying (or dust-devil-tossed) hero gets an airburst
  const ty = p.y > 1.5 ? p.y + 1 : 0.3;
  bombs.push({ x: tx, z: tz, ty, sx: e.x, sz: e.z, sy: e.y + 1.6, t: 0, T: B.fall, r: B.r, dmg: B.dmg, by: T.one, g, orb, ring, fill });
}
function updateBombs(dt) {
  const p = player;
  for (const b of [...bombs]) {
    b.t += dt;
    const k = Math.min(1, b.t / b.T);
    b.orb.position.set(b.sx + (b.x - b.sx) * k, b.ty + (b.sy - b.ty) * (1 - k * k), b.sz + (b.z - b.sz) * k);
    b.fill.material.opacity = 0.1 + 0.35 * k;
    b.ring.scale.setScalar(b.r * (1 + Math.sin(b.t * 18) * 0.04));
    if (Math.random() < dt * 30) burst(b.orb.position.x, b.orb.position.y, b.orb.position.z, '#c070ff', 1, 0.6, 0.14, 0.5, 0.4);
    if (k < 1) continue;
    sfx('boom', { d: hyp(p.x - b.x, p.z - b.z) });
    burst(b.x, b.ty + 0.2, b.z, '#c070ff', 26, 6, 0.22, 6, 0.8);
    burst(b.x, b.ty, b.z, '#f2e6ff', 10, 4, 0.16, 3, 0.5);
    const d = hyp(p.x - b.x, p.z - b.z);
    if (d < 25) shake = Math.min(1, shake + 0.2);
    // hits the hero on the ground or in the air, as long as the burst is at about their height
    if (Math.abs(p.y + 1 - b.ty) < 2.5 && d < b.r + playerR() * 0.5) {
      if (p.inv <= 0) {
        const a = Math.atan2(p.z - b.z, p.x - b.x);
        p.vx += Math.cos(a) * 8; p.vz += Math.sin(a) * 8; p.knockT = 0.25;
      }
      hurtPlayer(b.dmg, b.by);
    }
    removeEntity(bombs, b);
    b.ring.material.dispose(); b.fill.material.dispose();
  }
}

// ---------- Wraith blink + ice blast ----------
const novas = [];
const NOVA_RING = new THREE.MeshBasicMaterial({ color: '#9fe0ff', transparent: true, opacity: 0.8, depthWrite: false });
const NOVA_FILL = new THREE.MeshBasicMaterial({ color: '#4fb6e8', transparent: true, opacity: 0.12, depthWrite: false });
function wraithBlink(e, dt) {
  const p = player, W = WRAITH;
  if (e.blinkCd === undefined) e.blinkCd = rand(1.5, W.cd[1]);
  e.blinkCd -= dt;
  if (e.blinkCd > 0 || hyp(p.x - e.x, p.z - e.z) > W.range) return;
  // find clear ground near the hero (not lava, water, trees or a Gloom Maw)
  let spot = null;
  for (let i = 0; i < 12 && !spot; i++) {
    const a = Math.random() * TAU, d = rand(W.near[0], W.near[1]), x = p.x + Math.cos(a) * d, z = p.z + Math.sin(a) * d;
    if (!lavaAt(x, z) && !inWater(x, z) && !nearMaw(x, z, 2) && !nearObs(x, z).some((o) => !o.dead && hyp(o.x - x, o.z - z) < o.r + 1.2)) spot = [x, z];
  }
  e.blinkCd = rand(W.cd[0], W.cd[1]);
  if (!spot) return;
  burst(e.x, 1.2 + e.y, e.z, '#bff7f4', 22, 4, 0.2, 2, 0.6); // vanish
  e.x = spot[0]; e.z = spot[1]; e.vx = e.vz = 0;
  e.face = Math.atan2(p.z - e.z, p.x - e.x);
  if (e.mount) { e.landed = true; e.y = 0; const m = e.mount; m.x = e.x; m.z = e.z; m.y = 0; m.vx = m.vz = 0; }
  e.aimT = 0;
  burst(e.x, 1.2, e.z, '#bff7f4', 22, 4, 0.2, 2, 0.6); // appear
  sfx('blink', { d: dP(e.x, e.z) });
  const g = new THREE.Group();
  const ring = at(new THREE.Mesh(BOMB_RING, NOVA_RING), e.x, 0.09, e.z, g), fill = at(new THREE.Mesh(BOMB_FILL, NOVA_FILL), e.x, 0.08, e.z, g);
  ring.scale.setScalar(W.r); fill.scale.setScalar(W.r); ring.renderOrder = fill.renderOrder = 8;
  scene.add(g);
  novas.push({ x: e.x, z: e.z, t: 0, g, ring, by: ET[e.type].one });
}
function updateNovas(dt) {
  const p = player, W = WRAITH;
  for (const n of [...novas]) {
    n.t += dt;
    const k = Math.min(1, n.t / W.warn);
    n.ring.scale.setScalar(W.r * (1 + Math.sin(n.t * 20) * 0.03));
    if (Math.random() < dt * 25) { const a = Math.random() * TAU, r = Math.random() * W.r; burst(n.x + Math.cos(a) * r, 0.2, n.z + Math.sin(a) * r, '#dff6ff', 1, 0.5, 0.1, 1.5, 0.4); }
    if (k < 1) continue;
    // the blast: a burst of frost and shards
    for (let i = 0; i < 24; i++) { const a = (i / 24) * TAU; burst(n.x + Math.cos(a) * W.r * 0.5, 0.4, n.z + Math.sin(a) * W.r * 0.5, i % 2 ? '#dff6ff' : '#9fe0ff', 1, 7, 0.18, 2.5, 0.6); }
    sfx('freeze', { d: hyp(p.x - n.x, p.z - n.z), vol: 0.7 });
    if (hyp(p.x - n.x, p.z - n.z) < W.r + playerR() * 0.5) {
      if (p.inv <= 0) { p.slowT = W.slow.t; p.slowK = W.slow.k; }
      hurtPlayer(W.dmg, n.by);
    }
    scene.remove(n.g);
    novas.splice(novas.indexOf(n), 1);
  }
}

// ---------- Dragon fire ----------
const firewalls = [];
const FLAME_GEO = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
const FLAME_MATS = ['#ff4a12', '#ff8a2a', '#ffd36a'].map((c) => new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: 0.85, depthWrite: false }));
const SCORCH_MAT = new THREE.MeshBasicMaterial({ color: '#1a1210', transparent: true, opacity: 0.55, depthWrite: false });
function startBreath(e) {
  const p = player;
  // aim where the hero will be, and lay the line across their path
  // lead the hero by how long the fire takes to reach them, so a galloping rider can't just outpace it
  const d = hyp(p.x - e.x, p.z - e.z), lead = DRAGON.lead + DRAGON.sweep * Math.min(1, d / DRAGON.len);
  const tx = p.x + p.vx * lead, tz = p.z + p.vz * lead;
  const dir = Math.atan2(tz - e.z, tx - e.x);
  e.breath = { dir, t: 0, n: 0, x0: e.x + Math.cos(dir) * 1.5, z0: e.z + Math.sin(dir) * 1.5 };
  sfx('breath', { d: dP(e.x, e.z) });
}
// The hero's dragon breathes the same fire, straight ahead; it burns hunters but never the hero
function heroBreath() {
  const p = player, B = MT[p.mount.type].breath;
  p.breathCd = B.cd;
  const dir = p.face;
  p.breath = { dir, t: 0, n: 0, x0: p.x + Math.cos(dir) * 2.4, z0: p.z + Math.sin(dir) * 2.4, len: B.len, friendly: true };
  sfx('breath');
  shake = Math.max(shake, 0.2);
}
function breathStep(e, dt) {
  const B = e.breath, D = DRAGON, len = B.len || D.len, segs = Math.round(D.segs * len / D.len);
  B.t += dt;
  if (!B.friendly) e.face = B.dir;
  const mouthX = e.x + Math.cos(B.dir) * 2.2, mouthZ = e.z + Math.sin(B.dir) * 2.2, mouthY = e.y + 1.4;
  // the stream: sparks pouring from the jaws to where the fire is landing
  const want = Math.min(segs, Math.floor(B.t / D.sweep * segs) + 1);
  while (B.n < want) {
    const k = (B.n + 0.5) / segs, x = B.x0 + Math.cos(B.dir) * len * k, z = B.z0 + Math.sin(B.dir) * len * k;
    if (!lavaAt(x, z)) addFire(x, z, B.friendly);
    for (let i = 0; i < 3; i++) {
      const f = Math.random();
      burst(mouthX + (x - mouthX) * f, mouthY * (1 - f) + 0.4, mouthZ + (z - mouthZ) * f, i ? '#ff8a2a' : '#ffd36a', 1, 1.2, 0.3, 1, 0.35);
    }
    B.n++;
  }
  if (B.n >= segs) e.breath = null;
}
function addFire(x, z, friendly = false) {
  const g = new THREE.Group();
  g.position.set(x, 0, z);
  const scorch = at(new THREE.Mesh(DISC, SCORCH_MAT), 0, 0.03, 0, g);
  scorch.scale.setScalar(DRAGON.r * 1.2); scorch.renderOrder = 5;
  const flames = [];
  for (let i = 0; i < 5; i++) {
    const f = at(new THREE.Mesh(FLAME_GEO, FLAME_MATS[i % 3]), rand(-0.55, 0.55), 0, rand(-0.55, 0.55), g);
    f.userData.w = rand(0.22, 0.4); f.userData.h = rand(0.7, 1.6); f.userData.ph = Math.random() * TAU;
    f.renderOrder = 8;
    flames.push(f);
  }
  scene.add(g);
  firewalls.push({ x, z, t: 0, g, flames, friendly });
}
function updateFire(dt) {
  const p = player, D = DRAGON;
  for (const f of [...firewalls]) {
    f.t += dt;
    const left = D.burn - f.t;
    if (left <= 0 || (p && hyp(f.x - p.x, f.z - p.z) > 150)) { scene.remove(f.g); firewalls.splice(firewalls.indexOf(f), 1); continue; }
    // flicker, grow in, die down at the end
    const life = Math.min(1, f.t / 0.25, left / 0.8);
    for (const fl of f.flames) {
      const u = fl.userData, k = 0.75 + Math.sin(clockT * 14 + u.ph) * 0.25;
      fl.scale.set(u.w, Math.max(0.01, u.h * k * life), u.w);
    }
    if (Math.random() < dt * 6) burst(f.x + rand(-0.6, 0.6), 1 + Math.random(), f.z + rand(-0.6, 0.6), Math.random() < 0.5 ? '#ff8a2a' : '#5a4a44', 1, 0.6, 0.18, 2.5, 0.7);
  }
  if (!firewalls.length || !p) return;
  // anyone on the ground standing in the flames burns
  // (the hero's own dragon fire never burns the hero)
  const inFire = (u, mine) => u.y < 1.5 && !flying(u) && firewalls.find((f) => f.t > 0.15 && (mine || !f.friendly) && hyp(f.x - u.x, f.z - u.z) < D.r + unitR(u) * 0.4);
  p.fireCd = (p.fireCd || 0) - dt;
  if (p.fireCd <= 0 && inFire(p, false)) { p.fireCd = D.tick; hurtPlayer(D.dmg, 'Dragon'); burst(p.x, 0.8, p.z, '#ff8a2a', 8, 3, 0.16, 3); }
  for (const e of [...enemies]) {
    e.fireCd = (e.fireCd || 0) - dt;
    const f = e.fireCd <= 0 && inFire(e, true);
    if (f) { e.fireCd = D.tick; burst(e.x, 0.8, e.z, '#ff8a2a', 6, 3, 0.14, 3); dmgSrc = f.friendly ? '' : 'hazard'; damageEnemy(e, D.dmg, Math.random() * TAU, 1); dmgSrc = ''; }
  }
}

function enemyShoot(e) {
  const T = ET[e.type], p = player, S = SHOTS[T.shot];
  if (T.beast) return startBreath(e);
  // Lead the target a bit (less for homing spells)
  const tt = hyp(p.x - e.x, p.z - e.z) / S.speed * (S.homing ? 0.3 : 0.7);
  const tx = p.x + p.vx * tt, tz = p.z + p.vz * tt;
  const dir = Math.atan2(tz - e.z, tx - e.x) + rand(-0.06, 0.06);
  sfx(SHOTS[T.shot].kind === 'orb' ? 'spell' : 'enemyShot', { d: dP(e.x, e.z) });
  const sy = e.mount ? e.mount.y + e.mount.rig.seat + 0.8 : e.y + 1.2 * (e.rig.root.scale.x || 1);
  const pr = fireProjectile(T.shot, false, e.x + Math.cos(dir) * 0.6, e.z + Math.sin(dir) * 0.6, sy, dir, T.sdmg, p, 3.5);
  pr.by = T.one;
  pr.slow = T.slow || null;
}

function updateEnemies(dt) {
  const p = player, pr = playerR();
  const speedMul = 1 + (level - 1) * 0.04;
  for (const e of [...enemies]) {
    const T = ET[e.type];
    e.atkCd -= dt; e.hitT -= dt; e.remountCd -= dt; e.ramCd -= dt; e.chargeCd -= dt; e.passT -= dt;
    e.safeX = e.x; e.safeZ = e.z; // last spot this frame started from (see lava check below)
    if (sweptStep(e, dt)) { e.aimT = 0; continue; }
    e.webT -= dt; e.webImm -= dt; e.stunT -= dt; e.tornCd -= dt;
    if (e.frozenT > 0) { e.frozenT -= dt; if (e.frozenT <= 0) thaw(e); }
    const frozen = e.frozenT > 0;
    if (T.blink && !frozen && e.stunT <= 0 && !abilOn('invis')) wraithBlink(e, dt);
    // Smoke Veil: hunters lose sight of the hero and search around where they vanished
    // Invisible hero: hunters can't see or follow, and search around where they vanished
    const veil = abilOn('invis');
    const tx = (veil ? p.lastX + (e.seekX || 0) : p.x) - e.x, tz = (veil ? p.lastZ + (e.seekZ || 0) : p.z) - e.z;
    const d = hyp(tx, tz) || 1;
    // Left behind: hunters far in your wake give up, and a fresh one soon appears ahead
    const pvx = p.vx || 0, pvz = p.vz || 0, psp = hyp(pvx, pvz);
    const rx = p.x - e.x, rz = p.z - e.z, rd = hyp(rx, rz) || 1;
    const behind = psp > PURSUIT.speed && rd > PURSUIT.behind && (rx * pvx + rz * pvz) / (rd * psp) > 0.3;
    if (rd > PURSUIT.far || behind) {
      if (e.mount) removeEntity(mounts, e.mount);
      else if (e.ownMount && mounts.includes(e.ownMount) && !e.ownMount.rider) removeEntity(mounts, e.ownMount);
      removeEntity(enemies, e);
      spawnT = Math.min(spawnT, PURSUIT.respawn);
      continue;
    }
    let dx = tx / d, dz = tz / d, spd, faceTarget = null;
    const m = e.mount;

    if (m) {
      // Riding: gallop in, then hop off to attack
      const S = MT[m.type];
      spd = S.speed * ENEMY_RIDE_SPEED;
      if (T.rammer) {
        if (e.passT > 0) {
          e.charging = false;
          // just hit: thunder on past before wheeling round
          const v = hyp(e.vx, e.vz) || 1;
          dx = e.vx / v; dz = e.vz / v;
        } else {
          // aim where the hero is heading, and put the head down when close
          const lead = Math.min(d / spd, 1) * 0.6;
          const ax = veil ? tx : p.x + p.vx * lead - e.x, az = veil ? tz : p.z + p.vz * lead - e.z, al = hyp(ax, az) || 1;
          dx = ax / al; dz = az / al;
          // only charge while the hero is roughly ahead; once they're behind (a miss), ease off and wheel round
          const ahead = hyp(e.vx, e.vz) < 2 || Math.abs(angDiff(Math.atan2(e.vz, e.vx), Math.atan2(dz, dx))) < 1.0;
          e.charging = d < ENEMY_RAM.chargeR && e.chargeCd <= 0 && !veil && ahead;
          if (e.charging) {
            spd = Math.min(spd * ENEMY_RAM.boost, S.speed * ENEMY_RAM.cap); // a charge never outruns the hero on the same beast
            if (Math.random() < dt * 20) burst(e.x - e.vx * 0.08, 0.2, e.z - e.vz * 0.08, '#c9b98a', 1, 1.5, 0.24, 1.5, 0.5);
          }
        }
      } else if (T.bomber) {
        // circle overhead and drop spell-bombs on the hero
        const B = T.bomb;
        if (d < B.orbit + 3) {
          const sx = -dz * e.strafe, sz = dx * e.strafe, rad = clamp((d - B.orbit) / 3, -1, 1);
          const nx = sx * 0.9 + dx * rad, nz = sz * 0.9 + dz * rad, nl = hyp(nx, nz) || 1;
          dx = nx / nl; dz = nz / nl;
          spd *= 0.7;
          if (Math.random() < dt * 0.15) e.strafe *= -1;
        }
        if (d < B.orbit + 6 && !veil) {
          if (e.aimT > 0) {
            e.aimT -= dt;
            if (e.aimT <= 0) { dropBomb(e); e.castCd = rand(B.cd[0], B.cd[1]); }
          } else {
            e.castCd -= dt;
            if (e.castCd <= 0) e.aimT = T.aim;
          }
        } else e.aimT = 0;
      } else if (T.saddleShot) {
        // Gargoyle riders never get off: the gargoyle lands within range and the wraith casts from
        // the saddle; if the hero gets away it takes off again and flies after them.
        const solid = !lavaAt(e.x, e.z) && !inWater(e.x, e.z);
        if (!e.landed && d < T.range * 0.7 && solid && !veil) { e.landed = true; burst(e.x, 0.3, e.z, '#9a98a0', 10, 3, 0.22, 1.5); sfx('mount', { d: dP(e.x, e.z), vol: 0.8 }); }
        else if (e.landed && (d > T.range * 1.05 || !solid || veil)) e.landed = false;
        if (e.landed) {
          spd = MT[m.type].speed * 0.3;
          if (d < T.range * 0.4) { dx = -dx; dz = -dz; }
          else { const sx = -dz * e.strafe, sz = dx * e.strafe; dx = sx * 0.8 + dx * 0.2; dz = sz * 0.8 + dz * 0.2; if (Math.random() < dt * 0.3) e.strafe *= -1; }
          if (d < T.range && e.y < 0.6) {
            faceTarget = Math.atan2(tz, tx);
            if (e.aimT > 0) { e.aimT -= dt; spd *= 0.25; if (e.aimT <= 0) { enemyShoot(e); e.castCd = rand(T.cd[0], T.cd[1]); } }
            else { e.castCd -= dt; if (e.castCd <= 0) e.aimT = T.aim; }
          } else e.aimT = 0;
        } else e.aimT = 0;
      } else if (d < T.range * 0.75 && e.remountCd <= 0 && !frozen && !lavaAt(e.x, e.z)) {
        dismount(e);
        e.remountCd = 4;
        e.castCd = Math.max(e.castCd, 0.5);
        burst(e.x, 0.3, e.z, '#d9cfa8', 8, 3, 0.2, 2);
      }
    } else {
      spd = T.speed * speedMul;
      const own = e.ownMount;
      const ownFree = own && !own.rider && mounts.includes(own);
      if (ownFree && d > T.range * 1.6 && e.remountCd <= 0) {
        // Target got away: run back to our creature and climb on
        const ox = own.x - e.x, oz = own.z - e.z, od = hyp(ox, oz) || 1;
        dx = ox / od; dz = oz / od;
        if (od < MT[own.type].r + T.r + 0.5) { mountUp(e, own); e.remountCd = 2; }
      } else if (d > T.range * 0.85) {
        // approach
      } else if (d < T.range * 0.45) {
        dx = -dx; dz = -dz; // back off
      } else {
        const sx = -dz * e.strafe, sz = dx * e.strafe;
        dx = sx * 0.8 + dx * 0.2; dz = sz * 0.8 + dz * 0.2;
        if (Math.random() < dt * 0.3) e.strafe *= -1;
      }
      // Ranged attack: wind up, then fire
      if (d < T.range && !veil) {
        faceTarget = Math.atan2(tz, tx);
        if (e.aimT > 0) {
          e.aimT -= dt;
          spd *= 0.25;
          if (e.aimT <= 0) { enemyShoot(e); e.castCd = rand(T.cd[0], T.cd[1]); }
        } else {
          e.castCd -= dt;
          if (e.castCd <= 0) e.aimT = T.aim;
        }
      } else e.aimT = 0;
    }

    if (e.breath) { breathStep(e, dt); spd *= 0.3; faceTarget = e.breath ? e.breath.dir : faceTarget; }
    const airborne = flying(e);
    const ghost = !e.mount && T.ghost;
    // (a charging rammer has its head down and doesn't swerve round obstacles, so it can crash into them)
    if (!airborne && !ghost) { if (!e.charging) [dx, dz] = steer(e, dx, dz, unitR(e)); [dx, dz] = avoidLava(e, dx, dz); }
    const wet = !airborne && !ghost && inWater(e.x, e.z);
    if (wet) spd *= 0.5;
    if (e.webT > 0) spd *= HAZ.web.slow;
    if (e.stunT > 0) e.aimT = 0; // reeling: no shooting
    e.dazeT = (e.dazeT || 0) - dt; e.dazeCd = (e.dazeCd || 0) - dt; e.chillT = (e.chillT || 0) - dt;
    const dazed = e.dazeT > 0 || frozen;
    if (dazed) { spd = 0; e.charging = false; e.aimT = 0; }
    if (e.chillT > 0) spd *= 0.5;
    e.bogT = (e.bogT || 0) - dt;
    if (e.bogT > 0) spd *= e.bogSlow;
    const k = frozen ? 1 : Math.min(1, dt * (dazed ? 10 : e.stunT > 0 ? 0.4 : m ? 3 : 5));
    if (m && MT[m.type].turn && !frozen) {
      // a heavy beast that needs to come about sharply eases off first, so it can wheel round (it
      // pivots much faster when slow) instead of circling forever. Not mid-charge or thundering past.
      const off = Math.abs(angDiff(Math.atan2(e.vz, e.vx), Math.atan2(dz, dx)));
      if (hyp(e.vx, e.vz) > 2 && off > 1.0 && !e.charging && e.passT <= 0) spd *= clamp(1.6 - off * 0.55, 0.3, 1);
      const [wx, wz] = limitTurn(e, dx * spd, dz * spd, MT[m.type].turn, MT[m.type].speed, dt);
      dx = wx / (spd || 1); dz = wz / (spd || 1);
      e.turnLimited = true;
    } else e.turnLimited = false;
    if (e.turnLimited && hyp(e.vx, e.vz) > 1 && e.stunT <= 0 && spd > 0.1 && hyp(dx, dz) > 0.01) {
      // steer the heading straight to the (already turn-limited) direction and ease only the speed;
      // blending the velocity as well would slow the turn a second time
      const sp0 = hyp(e.vx, e.vz), sp1 = sp0 + (spd - sp0) * k, h = Math.atan2(dz, dx);
      e.vx = Math.cos(h) * sp1; e.vz = Math.sin(h) * sp1;
    } else {
      e.vx += (dx * spd - e.vx) * k;
      e.vz += (dz * spd - e.vz) * k;
    }
    e.x += e.vx * dt; e.z += e.vz * dt;
    const sp = hyp(e.vx, e.vz);
    if (!airborne && !ghost) {
      const smashIt = smasher(e, sp);
      let crashed = null;
      collideObs(e, unitR(e), (o) => { if (smashIt && smashIt(o)) return true; crashed = crashed || o; return false; });
      // A charging rammer that hits something it can't break is dazed
      if (crashed && m && T.rammer && !dazed && e.dazeCd <= 0 && sp > MT[m.type].speed * DAZE.minSpeed) {
        const ox = crashed.x - e.x, oz = crashed.z - e.z, ol = hyp(ox, oz) || 1;
        // (e.vx was already stopped against the obstacle, so judge the hit by the heading we came in on)
        if ((ox * Math.cos(e.face) + oz * Math.sin(e.face)) / ol > DAZE.head) {
          e.dazeT = DAZE.time; e.dazeCd = DAZE.time + DAZE.cd;
          e.vx = -ox / ol * 2.5; e.vz = -oz / ol * 2.5; // bounce back a little
          e.chargeCd = Math.max(e.chargeCd, DAZE.time + 0.5);
          shake = Math.min(1, shake + (hyp(e.x - p.x, e.z - p.z) < 20 ? 0.15 : 0));
          burst(e.x + ox / ol * unitR(e), 1, e.z + oz / ol * unitR(e), '#d9cfa8', 12, 4, 0.18, 2);
          sfx('bonk', { d: dP(e.x, e.z) });
        }
      }
    }
    // Dazed: wobble, with stars circling overhead
    if (e.dazeT > 0 && !frozen) {
      e.face += Math.sin(e.dazeT * 22) * dt * 2;
      if (Math.random() < dt * 26) {
        const a = clockT * 7 + Math.random() * 0.4, hy = (e.mount ? e.mount.rig.seat : 0) + 2.1 * (e.rig.root.scale.x || 1);
        burst(e.x + Math.cos(a) * 0.45, hy, e.z + Math.sin(a) * 0.45, Math.random() < 0.5 ? '#ffe066' : '#fff6c0', 1, 0.2, 0.17, 0.3, 0.4);
      }
    }
    const wantFace = faceTarget ?? (sp > 0.5 ? Math.atan2(e.vz, e.vx) : e.face);
    if (frozen) { /* frozen solid */ }
    else if (e.stunT > 0) e.face += dt * 14;
    else e.face += angDiff(e.face, wantFace) * Math.min(1, dt * 10);
    e.phase += sp * dt * (e.mount ? 1.1 : 2.0);
    const ty = airborne ? (T.beast ? T.hover : FLY_ALT) : (e.mount ? 0 : T.hover || 0);
    e.y += (ty - e.y) * Math.min(1, dt * 3);
    if (e.mount) { const mm = e.mount; mm.x = e.x; mm.z = e.z; mm.vx = e.vx; mm.vz = e.vz; mm.face = e.face; mm.phase = e.phase; mm.y = e.y; }

    // Bumping into the player: riders just push; enemies on foot get a melee shove in
    const cd = hyp(p.x - e.x, p.z - e.z);
    const reach = unitR(e) + pr + 0.15;
    if (cd < reach) {
      // The hero rams hunters by charging into them on a mount (not griffins)
      const pm = p.mount, PS = pm && MT[pm.type], psp = hyp(p.vx, p.vz);
      if (pm && PS.ram > 0 && e.ramCd <= 0 && psp > PS.speed * RAM.minSpeed && !(flying(e) && !flying(p))) {
        const dir = Math.atan2(e.z - p.z, e.x - p.x);
        const dmg = Math.round(PS.ram * clamp(psp / PS.speed, 0, 1.5));
        e.ramCd = RAM.cd;
        e.stunT = RAM.stun;
        e.aimT = 0;
        p.vx *= 0.75; p.vz *= 0.75;
        shake = Math.min(1, shake + 0.25);
        sfx('ram');
        burst(e.x, 1 + e.y, e.z, '#f4ead2', 12, 5, 0.2, 3);
        dmgSrc = 'ram'; damageEnemy(e, dmg, dir, RAM.knock); dmgSrc = '';
        if (!enemies.includes(e)) continue;
      } else if (!e.mount && e.atkCd <= 0 && !veil && !frozen) { e.atkCd = 1.1; e.aimT = 0; hurtPlayer(T.dmg, T.one); }
      // Ramming hunters (orcs on boars) bowl the hero over
      const em = e.mount;
      if (em && T.rammer && e.chargeCd <= 0 && !veil && !(flying(p) && !flying(e))) {
        const ES = MT[em.type], esp = hyp(e.vx, e.vz);
        if (esp > ES.speed * RAM.minSpeed) {
          // knock the hero aside (off the boar's path) so it thunders past
          const heading = Math.atan2(e.vz, e.vx);
          const side = angDiff(heading, Math.atan2(p.z - e.z, p.x - e.x)) >= 0 ? 1 : -1;
          const dir = heading + side * 1.1;
          e.chargeCd = ENEMY_RAM.cd;
          e.passT = ENEMY_RAM.pass;
          sfx('ram');
          burst(p.x, 1, p.z, '#f4ead2', 12, 5, 0.2, 3);
          if (p.inv <= 0) {
            p.vx += Math.cos(dir) * ENEMY_RAM.knock; p.vz += Math.sin(dir) * ENEMY_RAM.knock;
            p.knockT = 0.35;
          }
          hurtPlayer(Math.round(T.ramDmg * clamp(esp / ES.speed, 0, 1.5)), T.one);
          if (state !== 'play') return;
        }
      }
      const nx = (e.x - p.x) / (cd || 1), nz = (e.z - p.z) / (cd || 1);
      e.x = p.x + nx * reach;
      e.z = p.z + nz * reach;
    }
  }
  // Enemy separation
  for (let i = 0; i < enemies.length; i++)
    for (let j = i + 1; j < enemies.length; j++) {
      const a = enemies[i], b = enemies[j];
      const dx = b.x - a.x, dz = b.z - a.z, d = hyp(dx, dz), min = unitR(a) + unitR(b);
      if (d < min && d > 1e-4) {
        const push = (min - d) / 2, nx = dx / d, nz = dz / d;
        a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push;
      }
    }
  // Hunters never step or get jostled into lava by themselves; only a real knock (a ram) sends them in
  for (const e of enemies) {
    if (e.stunT > 0 || flying(e) || (!e.mount && ET[e.type].ghost) || e.safeX === undefined) continue;
    if (lavaAt(e.x, e.z) && !lavaAt(e.safeX, e.safeZ)) { e.x = e.safeX; e.z = e.safeZ; e.vx *= -0.3; e.vz *= -0.3; }
  }
}

function updatePickups(dt) {
  const p = player;
  for (const k of [...pickups]) {
    k.t += dt;
    const d = hyp(p.x - k.x, p.z - k.z);
    if (d > 160) { removeEntity(pickups, k); continue; }
    k.g.visible = d < FAR_HIDE; // far off-screen: skip drawing (and shadow) work entirely
    if (!k.g.visible) continue;
    if (d < 3.2 && k.type === 'coin') { k.x += (p.x - k.x) * Math.min(1, dt * 8); k.z += (p.z - k.z) * Math.min(1, dt * 8); }
    k.g.position.set(k.x, 0, k.z);
    k.item.position.y = 0.75 + Math.sin(k.t * 3) * 0.14;
    k.item.rotation.y += dt * 2.4;
    const pulse = 1 + Math.sin(k.t * 4) * 0.12;
    k.halo.scale.setScalar(PICK[k.type].halo * pulse);
    k.ring.scale.setScalar(0.65 * pulse);
    if (k.beam) k.beam.material.opacity = 0.14 + Math.sin(k.t * 2) * 0.05;
    if (Math.random() < dt * 3) burst(k.x + rand(-0.3, 0.3), 0.6 + Math.random() * 0.5, k.z + rand(-0.3, 0.3), PICK[k.type].glow, 1, 0.4, 0.07, 2, 0.6); // sparkle
    if (d < playerR() + 0.7 + (p.y > 1 ? 1 : 0)) {
      if (k.type === 'coin') { gold++; sfx('coin'); burst(k.x, 0.8, k.z, '#f2c641', 8, 3, 0.14); }
      else {
        sfx('potion');
        p.hp = Math.min(p.maxhp, p.hp + 35);
        if (p.mount) p.mount.hp = Math.min(p.mount.maxhp, p.mount.hp + 25);
        burst(k.x, 0.8, k.z, '#ff6a7a', 14, 3, 0.16);
      }
      removeEntity(pickups, k);
    }
  }
}

// ======================================================================
// Hazards (hit the hero and hunters alike)
// ======================================================================
const twisters = [];
const TW_MAT = new THREE.MeshStandardMaterial({ color: '#c9ad74', transparent: true, opacity: 0.58, depthWrite: false, side: THREE.DoubleSide, flatShading: true, roughness: 1 });
function addTwister(x, z) {
  const g = new THREE.Group(), rings = [];
  const N = 6, h = 1.3, rad = (k) => 0.7 + Math.pow(k, 1.6) * 2.2;
  for (let i = 0; i < N; i++) {
    const m = mk(geo(`tw${i}`, () => new THREE.CylinderGeometry(rad((i + 1) / N), rad(i / N), h, 8, 1, true)), TW_MAT, false);
    m.position.y = i * h + h / 2;
    m.renderOrder = 10;
    g.add(m); rings.push(m);
  }
  const skirt = mk(geo('twSkirt', () => new THREE.CylinderGeometry(0.9, HAZ.tornado.r, 0.6, 10, 1, true)), TW_MAT, false);
  skirt.position.y = 0.3;
  skirt.renderOrder = 10;
  g.add(skirt); rings.push(skirt);
  g.position.set(x, 0, z);
  scene.add(g);
  twisters.push({ x, z, hx: x, hz: z, vx: 0, vz: 0, wt: 0, wdir: Math.random() * TAU, g, rings, t: Math.random() * 10 });
}

// Dust devils wander inside the sands; keep a few around whoever the camera follows
let twSpawnT = 0;
function updateTwisters(dt) {
  const cx = camTarget.x, cz = camTarget.z, S = HAZ.tornado;
  twSpawnT -= dt;
  if (twSpawnT <= 0) {
    twSpawnT = 1;
    const near = twisters.filter((t) => hyp(t.x - cx, t.z - cz) < 70).length;
    if (near < S.n) {
      for (let i = 0; i < 6; i++) {
        const a = Math.random() * TAU, d = rand(26, 55), x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (biomeKind(x, z) === 'desert' && biomeKind(x + 6, z) === 'desert') { addTwister(x, z); break; }
      }
    }
  }
  for (const t of [...twisters]) {
    if (hyp(t.x - cx, t.z - cz) > 95) { removeEntity(twisters, t); continue; }
    t.t += dt; t.wt -= dt;
    if (t.wt <= 0) { t.wt = rand(2, 4); t.wdir = Math.random() * TAU; }
    if (hyp(t.x - t.hx, t.z - t.hz) > 20 || biomeKind(t.x, t.z) !== 'desert') t.wdir = Math.atan2(t.hz - t.z, t.hx - t.x);
    const k = Math.min(1, dt * 1.5);
    t.vx += (Math.cos(t.wdir) * S.speed - t.vx) * k;
    t.vz += (Math.sin(t.wdir) * S.speed - t.vz) * k;
    t.x += t.vx * dt; t.z += t.vz * dt;
    t.g.position.set(t.x, 0, t.z);
    t.rings.forEach((r, i) => {
      r.rotation.y += dt * (5 + i * 0.8);
      if (i < 6) { r.position.x = Math.sin(t.t * 2.2 + i * 0.6) * 0.13 * i; r.position.z = Math.cos(t.t * 1.7 + i * 0.5) * 0.13 * i; }
    });
    if (Math.random() < dt * 22) {
      const a = Math.random() * TAU, rr = rand(0.6, S.r);
      burst(t.x + Math.cos(a) * rr, 0.3, t.z + Math.sin(a) * rr, Math.random() < 0.5 ? '#cdb37c' : '#b8995e', 1, 2.5, 0.22, 7, 0.7);
    }
  }
}

function tearWeb(w) {
  w.dead = true;
  if (w.mesh && w.mesh.parent) w.mesh.parent.remove(w.mesh);
  sfx('tear', { d: dP(w.x, w.z) });
  burst(w.x, 0.3, w.z, '#f4f4ee', 14, 3, 0.12, 2, 0.6);
}

// A Gloom Maw devours whoever touches it, hero or hunter (and their mount)
function eaten(w, u, isP) {
  w.chew = HAZ.maw.chew;
  sfx('eaten', { d: dP(w.x, w.z) });
  burst(w.x, 0.8, w.z, '#7a1010', 30, 6, 0.25);
  burst(w.x, 0.6, w.z, '#2a2233', 16, 4, 0.3);
  if (player && hyp(w.x - player.x, w.z - player.z) < 25) shake = Math.min(1, shake + 0.5);
  if (u.mount) { const m = u.mount; u.mount = null; removeEntity(mounts, m); }
  if (isP) {
    deathMsg = 'Devoured by a Gloom Maw';
    u.hp = 0;
    gameOver();
    u.rig.g.visible = false;
  } else {
    noteKill(u, 'hazard');
    removeEntity(enemies, u);
  }
}

// Falling into lava burns up whoever it is (and their mount). Flyers and drifting wraiths are safe.
function burned(u, isP) {
  sfx('burned', { d: dP(u.x, u.z) });
  burst(u.x, 0.6, u.z, '#ff8a2a', 30, 6, 0.24, 7, 0.9);
  burst(u.x, 0.4, u.z, '#2a2020', 14, 3, 0.3, 4, 1.2);
  if (player && hyp(u.x - player.x, u.z - player.z) < 25) shake = Math.min(1, shake + 0.4);
  if (u.mount) { const m = u.mount; u.mount = null; removeEntity(mounts, m); }
  if (isP) {
    deathMsg = 'Burned up in the lava';
    u.hp = 0;
    gameOver();
    u.rig.g.visible = false;
  } else {
    noteKill(u, 'hazard');
    removeEntity(enemies, u);
  }
}

// Apply lava, webs, dust devils and Gloom Maws to one unit. Returns false if the unit is gone.
function unitHazards(u, isP) {
  const air = u.y > 1.2;
  const ghost = !isP && !u.mount && ET[u.type].ghost;
  const r = unitR(u);
  if (!air && !ghost && lavaAt(u.x, u.z)) { burned(u, isP); return false; }
  let gone = false;
  forNearChunks(u.x, u.z, (c) => {
    if (gone) return;
    if (!air) {
      for (const w of c.maws) {
        if (w.chew <= 0 && hyp(w.x - u.x, w.z - u.z) < w.r + r * 0.7) { eaten(w, u, isP); gone = true; return; }
      }
    }
    if (air || ghost || u.webImm > 0) return;
    for (const w of c.webs) {
      if (w.dead || hyp(w.x - u.x, w.z - u.z) > w.r * 0.8 + r * 0.5) continue;
      if (u.mount && MT[u.mount.type].smash) { tearWeb(w); continue; } // boars barge straight through
      u.webT = HAZ.web.hold;
      u.holdBy = 'web';
      sfx('web', { d: dP(u.x, u.z) });
      u.webImm = HAZ.web.hold + 1;
      if (w.tearT <= 0) w.tearT = HAZ.web.hold;
      burst(u.x, 0.6, u.z, '#f4f4ee', 8, 2, 0.1, 1.5);
    }
  });
  if (gone) return false;
  const S = HAZ.tornado;
  if (u.tornCd > 0) return true;
  for (const t of twisters) {
    const dx = u.x - t.x, dz = u.z - t.z, d = hyp(dx, dz);
    if (d > S.r + r * 0.5) continue;
    const a = Math.atan2(dz, dx);
    // swept up: spun round the funnel high in the air for a moment, then tossed out (see sweptStep)
    u.sweptT = S.hold;
    u.sweptBy = t;
    sfx('swept', { d: dP(u.x, u.z) });
    u.sweptA = a;
    u.stunT = S.hold + S.stun;
    u.tornCd = S.hold + 1.2;
    u.webT = 0;
    burst(u.x, 1, u.z, '#cdb37c', 14, 5, 0.22, 5);
    if (isP) { shake = Math.min(1, shake + 0.4); hurtPlayer(S.dmg, 'Dust Devil'); }
    else { damageEnemy(u, S.dmg, a, 0); if (!enemies.includes(u)) return false; }
    break;
  }
  return true;
}

// A unit caught in a dust devil circles the funnel, rising, until it's thrown clear.
// Returns true while the unit is still held (its normal movement is skipped).
function sweptStep(u, dt) {
  if (!(u.sweptT > 0)) return false;
  const S = HAZ.tornado, t = u.sweptBy;
  u.sweptT -= dt;
  if (!twisters.includes(t)) u.sweptT = 0;
  if (u.sweptT > 0) {
    u.sweptA += dt * 9;
    const nx = t.x + Math.cos(u.sweptA) * S.orbit, nz = t.z + Math.sin(u.sweptA) * S.orbit;
    u.vx = (nx - u.x) / Math.max(dt, 1e-3); u.vz = (nz - u.z) / Math.max(dt, 1e-3);
    u.x = nx; u.z = nz;
    u.y += (S.lift - u.y) * Math.min(1, dt * 5);
    u.face += dt * 14;
    if (Math.random() < dt * 20) burst(u.x, u.y + 0.5, u.z, '#cdb37c', 1, 2, 0.18, 2, 0.5);
  } else {
    // toss: outward from the funnel with a sideways spin
    const a = u.sweptA;
    u.vx = Math.cos(a) * S.fling + Math.cos(a + Math.PI / 2) * S.spin;
    u.vz = Math.sin(a) * S.fling + Math.sin(a + Math.PI / 2) * S.spin;
    u.stunT = S.stun;
    burst(u.x, u.y, u.z, '#cdb37c', 12, 5, 0.22, 3);
  }
  if (u.mount) { const m = u.mount; m.x = u.x; m.z = u.z; m.vx = u.vx; m.vz = u.vz; m.face = u.face; m.y = u.y; }
  return u.sweptT > 0;
}

function updateHazards(dt) {
  // Webs that caught someone tear apart once they've been held; maws digest
  for (const c of built) {
    for (const w of c.webs) if (!w.dead && w.tearT > 0) { w.tearT -= dt; if (w.tearT <= 0) tearWeb(w); }
    for (const w of c.maws) w.chew -= dt;
  }
  if (!unitHazards(player, true)) return;
  for (const e of [...enemies]) unitHazards(e, false);
}

// Lava flows and spits embers near the camera
function updateLavaFx(dt) {
  LAVA_TEX.offset.x += dt * 0.025;
  LAVA_TEX.offset.y += dt * 0.012;
  LAVA_MAT.emissiveIntensity = 1.15 + Math.sin(clockT * 1.7) * 0.15;
  if (biomeB(camTarget.x, camTarget.z) < LAVA_B - 0.06) return;
  for (let i = 0; i < 3; i++) {
    if (Math.random() > dt * 14) continue;
    const x = camTarget.x + rand(-30, 30), z = camTarget.z + rand(-22, 18);
    if (lavaAt(x, z)) burst(x, 0.1, z, Math.random() < 0.5 ? '#ffb030' : '#ff5a14', 2, 0.8, 0.13, 7, 1.1);
  }
}

// Gloom Maw jaws: creep open as anyone gets close, chomp while chewing
function animMaws(t) {
  const units = player && state === 'play' ? [player, ...enemies] : [];
  for (const c of built) for (const w of c.maws) {
    if (!w.jaw) continue;
    let want;
    if (w.chew > 0) want = Math.abs(Math.sin(t * 9)) * 0.25;
    else {
      let d = 99, near = null;
      for (const u of units) if (u.y < 1.2) { const dd = hyp(u.x - w.x, u.z - w.z) - w.r; if (dd < d) { d = dd; near = u; } }
      want = 0.08 + Math.sin(t * 1.5 + w.x) * 0.04 + clamp(1 - d / 6, 0, 1) * 0.95;
      // it never moves, but it turns its mouth toward whoever comes close
      if (near && d < 8) {
        const g = w.mesh, yaw = -Math.atan2(near.z - w.z, near.x - w.x);
        g.rotation.y += angDiff(g.rotation.y, yaw) * 0.08;
      }
    }
    w.open += (want - w.open) * 0.2;
    w.jaw.rotation.z = w.open;
  }
}

// Announce each new land the hero rides into
let curBiome = 'forest', biomeHold = 0;
function checkBiome(dt) {
  const k = biomeKind(player.x, player.z);
  if (k === curBiome) { biomeHold = 0; return; }
  biomeHold += dt;
  if (biomeHold > 0.6) {
    curBiome = k;
    biomeHold = 0;
    music.setBiome(k);
    showBanner(BIOMES[k].name, BIOMES[k].tip, 3);
  }
}

// ======================================================================
// Hunter traps: barricades + snares set ahead of the hero
// ======================================================================
const barricades = [], snares = [];
let trapT = 8;

function addSnare(x, z) {
  const g = new THREE.Group(), metal = M('#6d6a66', { metalness: 0.6, roughness: 0.45 });
  at(cylM(0.5, 0.55, 0.08, 10, metal), 0, 0.04, 0, g);
  const jaws = [];
  for (const s of [-1, 1]) {
    const j = at(new THREE.Group(), 0, 0.08, s * 0.05, g);
    for (let i = 0; i < 5; i++) {
      const a = (i / 4 - 0.5) * 2.4;
      at(coneM(0.06, 0.2, 4, M('#c9ccd0', { metalness: 0.7, roughness: 0.3 })), Math.sin(a) * 0.42, 0.08, s * Math.cos(a) * 0.42, j);
    }
    jaws.push(j);
  }
  g.position.set(x, 0, z);
  scene.add(g);
  snares.push({ x, z, r: 0.6, armed: true, t: 0, g, jaws });
}

function setBlockade(cx, cz, a) {
  if (nearMaw(cx, cz, 6)) return false;
  const lx = -Math.sin(a), lz = Math.cos(a); // along the barricade line
  const n = Math.floor(rand(TRAPS.segs[0], TRAPS.segs[1] + 0.99));
  const gap = 1 + Math.floor(Math.random() * (n - 2));
  // check every spot before placing any, so segments don't block each other
  const spots = [];
  for (let i = 0; i < n; i++) {
    const k = (i - (n - 1) / 2) * 1.7, x = cx + lx * k, z = cz + lz * k;
    if (inWater(x, z) || lavaAt(x, z) || nearObs(x, z).some((o) => hyp(o.x - x, o.z - z) < o.r + 0.9)) continue;
    spots.push([i, x, z]);
  }
  let placed = 0;
  for (const [i, x, z] of spots) {
    if (i === gap) { addSnare(x, z); continue; }
    const o = { type: 'barricade', x, z, r: 0.85, rot: -a, riseT: 0.6, born: gtime };
    const c = getChunk(Math.floor(x / CH), Math.floor(z / CH));
    c.obs.push(o);
    if (c.group) c.group.add(obsMesh(o));
    barricades.push(o);
    burst(x, 0.3, z, '#9a7a4e', 8, 3, 0.2, 3);
    placed++;
  }
  return placed > 0;
}

function updateTraps(dt) {
  const p = player;
  trapT -= dt;
  if (trapT <= 0) {
    trapT = rand(TRAPS.every[0], TRAPS.every[1]) * (level >= 4 ? 0.75 : 1);
    if (level >= TRAPS.minLevel && enemies.length && !flying(p)) {
      const sp = hyp(p.vx, p.vz), a = sp > 3 ? Math.atan2(p.vz, p.vx) : p.face, d = rand(TRAPS.ahead[0], TRAPS.ahead[1]);
      if (setBlockade(p.x + Math.cos(a) * d, p.z + Math.sin(a) * d, a)) { p.trapMsgT = 2.5; sfx('barricade', { d: d * 0.6 }); }
    }
  }
  for (const o of [...barricades]) {
    if (o.riseT > 0) { o.riseT -= dt; if (o.mesh) o.mesh.position.y = -1.3 * Math.max(0, o.riseT) / 0.6; }
    if (o.dead) { barricades.splice(barricades.indexOf(o), 1); continue; }
    if (gtime - o.born > TRAPS.life || hyp(o.x - p.x, o.z - p.z) > 120) {
      if (hyp(o.x - p.x, o.z - p.z) < 60) smash(o);
      else { o.dead = true; if (o.mesh && o.mesh.parent) o.mesh.parent.remove(o.mesh); }
      barricades.splice(barricades.indexOf(o), 1);
    }
  }
  for (const s of [...snares]) {
    s.t += dt;
    if (!s.armed) {
      for (const [i, j] of s.jaws.entries()) j.rotation.x += ((i ? -1 : 1) * 1.3 - j.rotation.x) * Math.min(1, dt * 25);
    }
    if (s.t > TRAPS.life || hyp(s.x - p.x, s.z - p.z) > 120) { removeEntity(snares, s); continue; }
    if (s.armed && p.y < 1.2 && hyp(s.x - p.x, s.z - p.z) < s.r + unitR(p) * 0.6) {
      s.armed = false;
      s.t = TRAPS.life - 3; // rusts away soon after it springs
      burst(s.x, 0.4, s.z, '#c9ccd0', 10, 4, 0.12, 3);
      sfx('snare');
      p.webT = TRAPS.snareHold;
      p.webImm = TRAPS.snareHold + 0.5;
      p.holdBy = 'snare';
      hurtPlayer(TRAPS.snareDmg, 'Hunter Snare');
    }
  }
}

function checkLevel() {
  let lv = 1;
  for (let i = 0; i < LV_T.length; i++) if (gtime >= LV_T[i]) lv = i + 1;
  if (lv !== level) {
    level = lv;
    music.setLevel(lv);
    sfx('horn');
    const news = [];
    for (const k of ET_LIST) {
      const T = ET[k];
      if (T.lvl === lv && T.beast) news.push(`${T.name} (they breathe walls of fire!)`);
      else if (T.lvl === lv) news.push(`${T.name} on ${MT[T.ride].plural}${T.rammer ? ' (they charge!)' : T.bomber ? ' (they bomb from above!)' : ''}`);
    }
    showBanner(`Threat: ${LV_NAME[lv - 1]}`, news.length ? `${news.join(' and ')} join the hunt!` : 'They are coming in greater numbers!', 3);
  }
}

// ======================================================================
// Rendering sync
// ======================================================================
let clockT = 0, clockDt = 1 / 60;

// Seat a humanoid rig on a creature, or stand it on the ground
function placeUnit(rig, u, face, t, extraY = 0) {
  const m = u.mount;
  if (m) {
    rig.g.position.set(u.x - Math.cos(face) * 0.1, m.y + m.rig.seat - rig.hip + 0.1, u.z - Math.sin(face) * 0.1);
    seatLegs(rig, true);
  } else {
    rig.g.position.set(u.x, u.y + extraY, u.z);
    seatLegs(rig, false);
    animRig(rig, u.phase, clamp(hyp(u.vx, u.vz) / 4, 0, 1), t);
  }
}

function syncModels() {
  const t = clockT;
  if (player) {
    const p = player, r = p.rig, m = p.mount;
    placeUnit(r, p, p.face, t);
    // Turn toward where we're shooting
    r.g.rotation.y = -(p.aimT > 0 ? p.aimDir : p.face);
    const swinging = p.swing > 0;
    r.sword.visible = swinging;
    r.wp.visible = !swinging;
    r.sheath.visible = !swinging;
    if (swinging) {
      const Sd = SIDE(), k = 1 - p.swing / Sd.swing;
      if (hero.sidearm === 'spear') { r.armR.rotation.y = 0; r.sword.position.x = r.wp.position.x - 0.5 + Math.sin(k * Math.PI) * 0.9; } // thrust
      else { r.sword.position.x = r.wp.position.x; r.armR.rotation.y = -Sd.arc - 0.15 + (Sd.arc + 0.15) * 2 * k; }
      r.armR.rotation.z = 0;
      slash.material.opacity = 0.55 * (1 - k);
    } else {
      // bow raised & pointed forward while shooting, lowered otherwise
      r.armR.rotation.y = p.aimT > 0 ? 0.25 : -0.35 + Math.sin(t * 2) * 0.05;
      r.armR.rotation.z = p.aimT > 0 ? 0.25 : 0;
      slash.material.opacity = 0;
    }
    slash.position.set(p.x, p.y + 1.0 + (m ? m.rig.seat - 0.3 : 0), p.z);
    slash.rotation.y = -p.swingDir;
    r.g.visible = abilOn('storm') || !(p.inv > 0 && !m && Math.floor(t * 20) % 2 === 0 && p.hp < p.maxhp);
    if (abilOn('storm')) {
      // spinning with the blade held out
      r.g.rotation.y = -t * 16;
      r.sword.visible = true; r.wp.visible = false; r.sheath.visible = false;
      r.armR.rotation.y = 1.2; r.armR.rotation.z = 0.1;
      if (slash.geometry !== stormGeo.ring) {
        stormGeo.saved = slash.geometry;
        stormGeo.ring = stormGeo.ring || slashGeo({ reach: SIDE().reach + ABILITIES.storm.reach, arc: Math.PI });
        slash.geometry = stormGeo.ring;
      }
      slash.material.opacity = 0.28 + Math.sin(t * 30) * 0.08;
      slash.rotation.y = 0;
    } else if (stormGeo.ring && slash.geometry === stormGeo.ring) { slash.geometry = stormGeo.saved; slash.material.opacity = 0; }
    // Smoke Veil: fade the hero (and their mount) out
    // Invisibility: fade to a pale, see-through ghost (and the mount with you)
    const wantG = abilOn('invis') ? 1 : 0;
    if (p.ghost !== wantG || (m && (m.rig.ghost ?? 0) !== p.ghost)) {
      p.ghost = Math.abs(p.ghost - wantG) < 0.02 ? wantG : p.ghost + (wantG - p.ghost) * Math.min(1, clockDt * 8);
      ghostify(r, p.ghost);
      if (m) ghostify(m.rig, p.ghost);
    }
    if (p.lastMountRig && p.lastMountRig !== (m && m.rig) && p.lastMountRig.ghost) ghostify(p.lastMountRig, 0); // left a mount while invisible
    p.lastMountRig = m ? m.rig : null;
    if (p.ghost > 0.5 && Math.random() < clockDt * 10) burst(p.x + rand(-0.4, 0.4), 0.4 + Math.random() * 1.4 + p.y, p.z + rand(-0.4, 0.4), '#e8f0ff', 1, 0.3, 0.07, 0.6, 0.5);
  }
  for (const m of mounts) {
    const r = m.rig;
    r.g.position.set(m.x, m.y, m.z);
    r.g.rotation.y = -m.face;
    const sp = hyp(m.vx, m.vz);
    const fl = m.y > 0.4;
    animRig(r, m.phase, fl ? 0.15 : clamp(sp / 3, 0, 1), t);
    flapWings(r, fl, t, m.rider && m.rider.breath ? 4 : 9);
    if (fl && r.legs) for (const l of r.legs) l.rotation.z = 0.7;
    if (r.orb) r.orb.scale.setScalar(m.rider && m.rider.breath ? 2.4 : 1);
  }
  for (const e of enemies) {
    const r = e.rig;
    placeUnit(r, e, e.face, t + e.x);
    r.g.rotation.y = -e.face;
    if (r.armR) {
      const aiming = e.aimT > 0;
      r.armR.rotation.y = aiming ? 0.2 : -0.3;
      r.armR.rotation.z = aiming && r.kind === 'hum' ? 0.25 : 0;
      if (r.orb) r.orb.scale.setScalar(aiming ? 1.8 : 1);
    }
    if (r.lance) {
      // Lance couched when riding: raised while cantering, levelled at the hero when charging
      const riding = !!e.mount;
      r.lance.visible = riding;
      r.xbow.visible = !riding;
      if (riding) {
        r.armR.rotation.y = 0.15;
        r.armR.rotation.z = 0.45;
        const want = e.charging ? -0.05 : 0.75;
        r.lance.rotation.z += (want - r.lance.rotation.z) * 0.15;
      }
    }
    if (r.wings) {
      flapWings(r, true, t + e.x, e.breath ? 4 : 6);
      if (r.legs) for (const l of r.legs) l.rotation.z = 0.7;
      if (r.orb) r.orb.scale.setScalar(e.aimT > 0 || e.breath ? 2.4 : 1);
    }
    r.g.scale.setScalar(e.hitT > 0 ? 1.18 : 1);
    updateBar(e);
  }
}

// Chase camera distance (bigger = more zoomed out)
const CAM = { height: 26, back: 16 };
const camTarget = new THREE.Vector3();
let camZoom = 1;
function updateCamera(dt) {
  let tx, tz, sp = 0;
  if (state === 'menu' || !player) {
    menuT += dt;
    tx = Math.cos(menuT * 0.06) * 30;
    tz = Math.sin(menuT * 0.06) * 30;
  } else {
    sp = hyp(player.vx, player.vz);
    tx = player.x + player.vx * 0.35;
    tz = player.z + player.vz * 0.35;
  }
  const k = Math.min(1, dt * 4);
  camTarget.x += (tx - camTarget.x) * k;
  camTarget.z += (tz - camTarget.z) * k;
  const flyZoom = player && player.y > 1 ? 0.15 : 0;
  camZoom += (1 + clamp(sp / 15, 0, 1) * 0.35 + flyZoom - camZoom) * Math.min(1, dt * 2);
  const sx = (Math.random() - 0.5) * shake * 0.8, sz = (Math.random() - 0.5) * shake * 0.8;
  camera.position.set(camTarget.x + sx, CAM.height * camZoom, camTarget.z + CAM.back * camZoom + sz);
  camera.lookAt(camTarget.x + sx, 0, camTarget.z - 1 + sz);
  shake = Math.max(0, shake - dt * 2.5);
  // Snap the shadow camera to whole shadow-map texels so shadow edges don't shimmer as it follows.
  const a = camTarget.x * SUN_X.x + (camTarget.z - 4) * SUN_X.z;
  const b = camTarget.x * SUN_Y.x + (camTarget.z - 4) * SUN_Y.z;
  const da = Math.round(a / SHADOW_TEXEL) * SHADOW_TEXEL - a, db = Math.round(b / SHADOW_TEXEL) * SHADOW_TEXEL - b;
  sun.target.position.set(camTarget.x + da * SUN_X.x + db * SUN_Y.x, da * SUN_X.y + db * SUN_Y.y, camTarget.z - 4 + da * SUN_X.z + db * SUN_Y.z);
  sun.position.copy(sun.target.position).add(SUN_OFF);
  ground.position.set(Math.round(camTarget.x / 50) * 50, 0, Math.round(camTarget.z / 50) * 50);
  paintGround();
  updateEnv(dt, camTarget.x, camTarget.z);
}

// ======================================================================
// HUD
// ======================================================================
const $ = (id) => document.getElementById(id);
const hud = $('hud'), skullsEl = $('skulls');
skullsEl.innerHTML = LV_NAME.map(() => '<span>☠</span>').join('');
const skullSpans = [...skullsEl.children];
const mm = $('minimap'), mctx = mm.getContext('2d');
let bannerTimer = null;

function showBanner(title, sub, secs) {
  $('bannerT').textContent = title;
  $('bannerS').textContent = sub || '';
  $('banner').classList.add('show');
  clearTimeout(bannerTimer);
  bannerTimer = setTimeout(() => $('banner').classList.remove('show'), secs * 1000);
}

function score() { return Math.floor(gtime * 10) + gold * 25 + kills * 15; }
function fmtTime(s) { const m = Math.floor(s / 60), r = Math.floor(s % 60); return `${m}:${r < 10 ? '0' : ''}${r}`; }

// One cooldown icon. state: ready | cool | active | locked; t/max fill the sweep and the number.
const cdLast = {};
function setCd(id, state, icon, name, t = 0, max = 1) {
  const L = cdLast[id] || (cdLast[id] = { el: $(id) });
  const el = L.el;
  if (L.state !== state) {
    if (state === 'ready' && L.state === 'cool') { el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop'); } // pulse when it comes back
    el.classList.remove('ready', 'cool', 'active', 'locked');
    el.classList.add(state);
    L.state = state;
  }
  if (L.icon !== icon) { el.querySelector('.ico').textContent = icon; L.icon = icon; }
  if (L.name !== name) { el.querySelector('.nm').textContent = name; L.name = name; }
  const num = state === 'cool' || state === 'active' ? (t < 10 ? t.toFixed(1) : String(Math.ceil(t))) : '';
  if (L.num !== num) { el.querySelector('.num').textContent = num; L.num = num; }
  const pct = state === 'cool' || state === 'active' ? Math.round(clamp(t / max, 0, 1) * 200) / 2 : 0;
  if (L.pct !== pct) { el.querySelector('.sweep').style.setProperty('--p', pct + '%'); L.pct = pct; }
}

let hudAcc = 0;
function updateHUD(dt) {
  $('hurt').style.opacity = hurtFlash;
  hurtFlash = Math.max(0, hurtFlash - dt * 2.5);
  if (state !== 'play' || !player) return;
  const p = player;
  $('hpFill').style.width = (p.hp / p.maxhp) * 100 + '%';
  const mb = $('mountBar');
  if (p.mount) {
    mb.classList.remove('hidden');
    $('mountName').textContent = MT[p.mount.type].name;
    $('mhpFill').style.width = clamp(p.mount.hp / p.mount.maxhp, 0, 1) * 100 + '%';
  } else mb.classList.add('hidden');
  // big cooldown icons: [Q] hero ability, [Shift] dash / gallop / flight
  const A = ABIL();
  if (p.abilT > 0) setCd('cdAbil', 'active', A.icon, A.name, p.abilT, A.dur);
  else if (p.abilCd > 0) setCd('cdAbil', 'cool', A.icon, A.name, p.abilCd, A.cd);
  else setCd('cdAbil', A.foot && p.mount ? 'locked' : 'ready', A.icon, A.foot && p.mount ? 'On foot only' : A.name);
  const FA = p.mount && MT[p.mount.type].flyAbility, BR = p.mount && MT[p.mount.type].breath;
  if (BR) {
    if (p.breathCd > 0) setCd('cdDash', 'cool', '\u{1F525}', 'Breathe fire', p.breathCd, BR.cd);
    else setCd('cdDash', 'ready', '\u{1F525}', 'Breathe fire');
  } else if (FA) {
    if (p.flyT > 0) setCd('cdDash', 'active', '\u{1F985}', 'Flying · land', p.flyT, FA.dur);
    else if (p.flyCd > 0) setCd('cdDash', 'cool', '\u{1F985}', 'Fly', p.flyCd, FA.cd);
    else setCd('cdDash', 'ready', '\u{1F985}', 'Fly');
  } else {
    const nm = p.mount ? 'Gallop' : 'Dash', ico = p.mount ? '\u{1F40E}' : '\u{1F4A8}';
    if (p.dashCd > 0) setCd('cdDash', 'cool', ico, nm, p.dashCd, p.dashMax || 1.6);
    else setCd('cdDash', 'ready', ico, nm);
  }
  $('weaponTxt').textContent = p.mount ? (MT[p.mount.type].ram ? 'Riding: ram hunters at speed' : 'Riding: weapons stowed') : `${W().name} · [F] ${SIDE().name}`;
  skullSpans.forEach((s, i) => s.classList.toggle('on', i < level));
  $('threatName').textContent = LV_NAME[level - 1];

  hudAcc += dt;
  if (hudAcc > 0.1) {
    hudAcc = 0;
    $('stats').innerHTML = `Time <b>${fmtTime(gtime)}</b> &nbsp; Gold <b>${gold}</b> &nbsp; Kills <b>${kills}</b><br>Score <b>${score()}</b>`;
    const near = !p.mount && nearestMount(3.2);
    let hint = '';
    let mawNear = false;
    if (p.y < 1.2) forNearChunks(p.x, p.z, (c) => { for (const w of c.maws) if (w.chew <= 0 && hyp(w.x - p.x, w.z - p.z) < w.r + 5) mawNear = true; });
    if (p.webT > 0) hint = p.holdBy === 'snare' ? 'Snared! [Shift] to wrench free' : 'Caught in a web! [Shift] to tear free';
    else if (p.trapMsgT > 0) hint = 'The hunters have barricaded the way ahead!';
    else if (mawNear) hint = "A Gloom Maw! Don't touch it.";
    else if (p.mount && flying(p) && p.flyT > 0 && p.flyT < 2.5 && lavaAt(p.x, p.z)) hint = `Landing in ${p.flyT.toFixed(1)}s! Get over solid ground!`;
    else if (p.mount && flying(p) && lavaAt(p.x, p.z)) hint = "Lava below! Don't dismount here.";
    else if (near) hint = `[E] Ride the ${MT[near.type].name}`;
    else if (p.noAbilT > 0) hint = `Dismount with [E] to use ${ABIL().name}`;
    else if (p.invisMsgT > 0) hint = "You can't attack while invisible";
    else if (p.noAtkT > 0) hint = 'Dismount with [E] to attack';
    else if (!p.mount && gtime < 8) hint = 'Find a mount! Look for gold dots on the map.';
    $('hint').textContent = hint;
    mapT -= dt;
    if (mapT <= 0) { mapT = 1 / Q.mapHz; drawMinimap(); }
  }
}

let mapT = 0, badgeT = 0;
function drawMinimap() {
  const S = mm.width, c = S / 2, R = 60, sc = (c - 6) / R;
  mctx.clearRect(0, 0, S, S);
  mctx.save();
  mctx.beginPath(); mctx.arc(c, c, c - 2, 0, TAU); mctx.clip();
  const p = player;
  // Biome tint, sampled on a coarse grid
  const G = 18, cell = S / G;
  for (let i = 0; i < G; i++)
    for (let j = 0; j < G; j++) {
      const wx = p.x + ((i + 0.5) * cell - c) / sc, wz = p.z + ((j + 0.5) * cell - c) / sc;
      mctx.fillStyle = BIOMES[biomeKind(wx, wz)].map;
      mctx.fillRect(i * cell, j * cell, cell + 1, cell + 1);
    }
  const toMap = (x, z) => [c + (x - p.x) * sc, c + (z - p.z) * sc];
  const pcx = Math.floor(p.x / CH), pcy = Math.floor(p.z / CH);
  // Lava rivers and lakes, sampled finely so the rock crossings show up
  if (biomeB(p.x, p.z) > LAVA_B - 0.1) {
    const G2 = 72, cell2 = S / G2;
    mctx.fillStyle = 'rgba(232, 84, 20, 0.95)';
    for (let i = 0; i < G2; i++)
      for (let j = 0; j < G2; j++) {
        const wx = p.x + ((i + 0.5) * cell2 - c) / sc, wz = p.z + ((j + 0.5) * cell2 - c) / sc;
        if (lavaAt(wx, wz)) mctx.fillRect(i * cell2, j * cell2, cell2 + 0.6, cell2 + 0.6);
      }
  }
  mctx.fillStyle = '#3f86bf';
  for (let dx = -3; dx <= 3; dx++)
    for (let dy = -3; dy <= 3; dy++) {
      const ch = chunks.get((pcx + dx) + ',' + (pcy + dy));
      if (!ch) continue;
      for (const pd of ch.ponds) { const [x, y] = toMap(pd.x, pd.z); mctx.beginPath(); mctx.arc(x, y, pd.r * sc, 0, TAU); mctx.fill(); }
    }
  const dot = (x, z, col, r) => {
    let [mx, my] = toMap(x, z);
    const dx = mx - c, dy = my - c, dl = hyp(dx, dy);
    if (dl > c - 8) { mx = c + (dx / dl) * (c - 8); my = c + (dy / dl) * (c - 8); }
    mctx.fillStyle = col; mctx.beginPath(); mctx.arc(mx, my, r, 0, TAU); mctx.fill();
  };
  for (const k of pickups) if (k.type === 'potion') dot(k.x, k.z, '#ff6a8a', 5);
  for (const t of twisters) if (hyp(t.x - p.x, t.z - p.z) < R) dot(t.x, t.z, '#f3dfa8', 9);
  for (const o of barricades) if (hyp(o.x - p.x, o.z - p.z) < R) dot(o.x, o.z, '#b07a3a', 4);
  for (let dx = -3; dx <= 3; dx++)
    for (let dy = -3; dy <= 3; dy++) {
      const ch = chunks.get((pcx + dx) + ',' + (pcy + dy));
      if (ch) for (const w of ch.maws) if (hyp(w.x - p.x, w.z - p.z) < R) dot(w.x, w.z, '#b06aff', 6);
    }
  for (const m of mounts) if (!m.rider && hyp(m.x - p.x, m.z - p.z) < 110) dot(m.x, m.z, '#ffd45a', 8);
  for (const e of enemies) dot(e.x, e.z, e.mount ? '#ff9a3b' : '#ff4a3a', e.mount ? 7 : 5);
  mctx.translate(c, c);
  mctx.rotate(p.face);
  mctx.fillStyle = '#ffffff';
  mctx.beginPath(); mctx.moveTo(12, 0); mctx.lineTo(-8, -8); mctx.lineTo(-4, 0); mctx.lineTo(-8, 8); mctx.closePath(); mctx.fill();
  mctx.restore();
}

// ======================================================================
// Badges: earned within a single run, kept forever in this browser (like the best score), with a pop-up
// the first time. `run` tracks what this run has done so far.
// ======================================================================
const BADGES = [
  { id: 'firstblood', icon: '🗡️', name: 'First Blood', desc: 'Defeat a hunter.' },
  { id: 'kills10', icon: '⚔️', name: 'Hunter Hunted', desc: 'Defeat 10 hunters in one run.' },
  { id: 'kills100', icon: '💀', name: 'Legend of the Hunt', desc: 'Defeat 100 hunters in one run.' },
  { id: 'k_goblin', icon: '👺', name: 'Goblin Slayer', desc: 'Defeat a Goblin Archer.' },
  { id: 'k_orc', icon: '🐗', name: 'Orc Breaker', desc: 'Defeat an Orc Hunter.' },
  { id: 'k_mage', icon: '🔮', name: 'Spellbreaker', desc: 'Defeat a Dark Mage.' },
  { id: 'k_knight', icon: '🛡️', name: 'Knightfall', desc: 'Defeat a Dark Knight.' },
  { id: 'k_wraith', icon: '👻', name: 'Wraith Banisher', desc: 'Defeat a Wraith.' },
  { id: 'k_dragon', icon: '🐉', name: 'Dragonslayer', desc: 'Defeat a Dragon.' },
  { id: 'ability', icon: '✨', name: 'Signature Move', desc: "Use your hero's special ability." },
  { id: 'griffin', icon: '🦅', name: 'Sky Rider', desc: 'Ride a griffin.' },
  { id: 'dragonrider', icon: '🐉', name: 'Dragon Rider', desc: 'Reach a lava lake island and ride its dragon.' },
  { id: 'steal', icon: '🐺', name: 'Beast Thief', desc: "Ride off on a hunter's creature (dire wolf, bat or gargoyle)." },
  { id: 'stable', icon: '🏇', name: 'Stable Master', desc: 'Ride 4 different kinds of creature in one run.' },
  { id: 'ram', icon: '💥', name: 'Battering Ram', desc: 'Defeat a hunter by ramming it.' },
  { id: 'hazard', icon: '🌋', name: 'Let the Land Do It', desc: 'A hunter dies to lava, a Gloom Maw or dragon fire.' },
  { id: 'explorer', icon: '🧭', name: 'Explorer', desc: 'Visit all four lands in one run.' },
  { id: 'gold50', icon: '💰', name: 'Treasure Hunter', desc: 'Collect 50 gold in one run.' },
  { id: 'lvl3', icon: '🔥', name: 'Pursued', desc: 'Reach threat level 3.' },
  { id: 'legendary', icon: '👑', name: 'Legendary', desc: 'Reach the final threat level.' },
  { id: 'min5', icon: '⏳', name: 'Five Minutes', desc: 'Survive for 5 minutes.' },
  { id: 'min10', icon: '🏆', name: 'Unstoppable', desc: 'Survive for 10 minutes.' },
];
const BADGE_BY = Object.fromEntries(BADGES.map((b) => [b.id, b]));
let badges = {};
try { badges = JSON.parse(localStorage.getItem('epicEscapeBadges') || '{}') || {}; } catch (e) { badges = {}; }
let run = { rode: new Set(), lands: new Set(), earned: [], missions: [] };
let dmgSrc = ''; // what is dealing the damage right now ('ram', 'hazard'), for kill badges
function award(id) {
  if (badges[id] || !BADGE_BY[id]) return;
  badges[id] = Date.now();
  try { localStorage.setItem('epicEscapeBadges', JSON.stringify(badges)); } catch (e) { /* ignore */ }
  run.earned.push(id);
  showBadge(BADGE_BY[id]);
  renderBadgeShelf();
}
function showBadge(b, label = 'Badge earned') {
  const box = $('badgePops');
  const el = document.createElement('div');
  el.className = 'badgePop';
  el.innerHTML = `<span class="bIcon">${b.icon}</span><span><b>${label}: ${b.name}</b><br>${b.desc}</span>`;
  box.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => { el.classList.remove('show'); setTimeout(() => el.remove(), 500); }, 3600);
  sfx('badge');
}
// ---------- Missions: a short campaign, taken one at a time, in order; progress is kept between runs ----------
const MISSIONS = [
  { id: 'survive3', icon: '\u{1F480}', name: 'Survive the Hunt', goal: `Survive until threat level 3 ("${LV_NAME[2]}")`, hint: 'Keep moving: grab a mount and stay ahead of the hunters.' },
  { id: 'griffin', icon: '\u{1F985}', name: 'Wings of Gold', goal: 'Find a griffin and ride it', hint: 'Griffins are rare. Gold dots on the map are free creatures: check each one.' },
  { id: 'dragon', icon: '\u{1F409}', name: 'Dragon Tamer', goal: 'Find a dragon and ride it', hint: "A dragon roosts on an island in a lava lake, in the middle of the Burning Wastes. You'll need wings to cross the lava." },
];
let missionIx = 0;
try { missionIx = clamp(parseInt(localStorage.getItem('epicEscapeMission'), 10) || 0, 0, MISSIONS.length); } catch (e) { /* ignore */ }
function missionDone(id) {
  const m = MISSIONS[missionIx];
  if (!m || m.id !== id) return; // only the current mission counts
  missionIx++;
  try { localStorage.setItem('epicEscapeMission', String(missionIx)); } catch (e) { /* ignore */ }
  run.missions.push(m);
  const next = MISSIONS[missionIx];
  showBadge({ icon: m.icon, name: m.name, desc: m.goal + '.' }, 'Mission complete');
  // the big banner waits a moment, so the mount tip or threat-level banner that came with it isn't lost
  setTimeout(() => { if (state === 'play') showBanner('Mission complete!', next ? `Next: ${next.goal}` : 'Every mission complete. Legend!', 3.5); }, 2300);
  renderMission();
}
// the current mission, on the title screen and in the HUD
function renderMission() {
  const m = MISSIONS[missionIx], n = MISSIONS.length;
  const box = $('missionBox'), hudEl = $('missionTxt');
  if (box) box.innerHTML = m
    ? `<div class="lbl">Mission ${missionIx + 1} of ${n}</div><b>${m.icon} ${m.name}:</b> ${m.goal}.<div class="mHint">${m.hint}</div>`
    : `<div class="lbl">Missions</div><b>\u{1F3C6} All ${n} missions complete!</b>`;
  if (hudEl) { hudEl.classList.toggle('hidden', !m); if (m) hudEl.innerHTML = `\u{1F3AF} Mission ${missionIx + 1}/${n}: ${m.goal}<div class="mHint">${m.hint}</div>`; }
}
function noteKill(e, how) {
  kills++;
  award('firstblood');
  if (kills >= 10) award('kills10');
  if (kills >= 100) award('kills100');
  award('k_' + e.type);
  if (how === 'ram') award('ram');
  if (how === 'hazard') award('hazard');
}
function noteRide(type) {
  run.rode.add(type);
  if (type === 'griffin') { award('griffin'); missionDone('griffin'); }
  if (MT[type].w === 0 && !MT[type].lair) award('steal'); // creatures only hunters bring: wolf, bat, gargoyle
  if (type === 'drake') { award('dragonrider'); missionDone('dragon'); }
  if (run.rode.size >= 4) award('stable');
}
function noteProgress() { // checked about once a second during play
  if (gold >= 50) award('gold50');
  if (level >= 3) { award('lvl3'); missionDone('survive3'); }
  if (level >= LV_T.length) award('legendary');
  if (gtime >= 300) award('min5');
  if (gtime >= 600) award('min10');
  run.lands.add(curBiome);
  if (run.lands.size >= 4) award('explorer');
}
function renderBadgeShelf() {
  const el = $('badgeShelf');
  if (!el) return;
  const n = BADGES.filter((b) => badges[b.id]).length;
  el.innerHTML = `<div class="lbl">Badges ${n} / ${BADGES.length}</div><div class="shelf">` +
    BADGES.map((b) => `<span class="badge${badges[b.id] ? ' got' : ''}" title="${b.name}: ${b.desc}${badges[b.id] ? '' : ' (not yet earned)'}">${b.icon}</span>`).join('') + '</div>';
}

// ======================================================================
// Game flow
// ======================================================================
function startGame() {
  clearWorld();
  SEED = (Math.random() * 1e9) | 0;
  player = newPlayer();
  FOOT.speed = CHAR().speed;
  slash.geometry.dispose(); slash.geometry = slashGeo(SIDE());
  run = { rode: new Set(), lands: new Set(), earned: [], missions: [] }; badgeT = 0;
  gtime = 0; level = 1; spawnT = 3; gold = 0; kills = 0; shake = 0; hurtFlash = 0; lastHitBy = ''; deathMsg = ''; curBiome = 'forest'; biomeHold = 0;
  mouse.down = false;
  addMount('horse', 4.5, -2.5).face = Math.PI;
  updateChunks(0, 0, true);
  camTarget.set(0, 0, 0);
  state = 'play';
  music.setLevel(1); music.setBiome('forest'); music.setMode('play'); music.setPaused(false);
  sfx('start');
  $('menu').classList.add('hidden');
  $('over').classList.add('hidden');
  $('pause').classList.add('hidden');
  hud.classList.remove('hidden');
  showBanner('Escape!', 'The hunters are coming. Grab the horse with [E] and ride!', 3.2);
}

function setPause(on) {
  state = on ? 'paused' : 'play';
  music.setPaused(on);
  mouse.down = false;
  $('pause').classList.toggle('hidden', !on);
}

function gameOver() {
  state = 'over';
  music.setMode('over');
  sfx('death');
  mouse.down = false;
  const s = score();
  const isBest = s > best;
  if (isBest) { best = s; try { localStorage.setItem('epicEscapeBest', String(best)); } catch (e) { /* ignore */ } }
  burst(player.x, 1, player.z, '#c0182a', 30, 6, 0.25);
  player.rig.g.rotation.z = Math.PI / 2;
  player.rig.g.position.y = 0.3;
  const how = deathMsg || (lastHitBy ? `Slain by a ${lastHitBy}` : '');
  $('overCause').textContent = how ? `${how} at threat level "${LV_NAME[level - 1]}"` : '';
  $('overStats').innerHTML = `Survived <b>${fmtTime(gtime)}</b> · Gold <b>${gold}</b> · Kills <b>${kills}</b><br>Score <b>${s}</b>${isBest ? ' · <b>New best!</b>' : ` · Best <b>${best}</b>`}` +
    run.missions.map((m) => `<div class="runBadges">Mission complete: ${m.icon} ${m.name}</div>`).join('') +
    (run.earned.length ? `<div class="runBadges">New badges: ${run.earned.map((id) => `<span title="${BADGE_BY[id].desc}">${BADGE_BY[id].icon} ${BADGE_BY[id].name}</span>`).join(' · ')}</div>` : '');
  setTimeout(() => { if (state === 'over') $('over').classList.remove('hidden'); }, 900);
  hud.classList.add('hidden');
  $('hint').textContent = '';
}

// ======================================================================
// Title screen: hero customization with a live, turning preview
// ======================================================================
const pv = { renderer: null, scene: null, cam: null, rig: null, t: 0 };
function initPreview() {
  try {
    pv.renderer = new THREE.WebGLRenderer({ canvas: $('heroPreview'), alpha: true, antialias: true });
  } catch (e) { $('previewWrap').classList.add('hidden'); return; }
  pv.renderer.outputColorSpace = THREE.SRGBColorSpace;
  pv.renderer.toneMapping = THREE.ACESFilmicToneMapping;
  pv.renderer.toneMappingExposure = 1.05;
  pv.scene = new THREE.Scene();
  pv.scene.add(new THREE.HemisphereLight(0xdfefff, 0x4a3a2a, 1.6));
  const sun = new THREE.DirectionalLight(0xfff2dd, 2.4);
  sun.position.set(3, 5, 4);
  pv.scene.add(sun);
  const base = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 1.0, 0.16, 8), new THREE.MeshStandardMaterial({ color: '#4f8a3c', flatShading: true }));
  base.position.y = -0.08;
  pv.scene.add(base);
  pv.cam = new THREE.PerspectiveCamera(32, 220 / 280, 0.1, 50);
  pv.cam.position.set(0, 1.6, 5.2);
  pv.cam.lookAt(0, 0.95, 0);
}
function rebuildPreview() {
  if (!pv.scene) return;
  if (pv.rig) {
    pv.scene.remove(pv.rig.g);
  }
  pv.rig = makeModel('hero', hero);
  pv.scene.add(pv.rig.g);
}
function renderPreview(dt) {
  if (!pv.rig || $('menu').classList.contains('hidden')) return;
  pv.t += dt;
  const r = pv.rig;
  r.g.rotation.y = pv.t * 0.6;
  // show off the weapon: raise it now and then, and flash the sidearm
  const cyc = pv.t % 5;
  r.armR.rotation.y = cyc < 1.2 ? 0.25 : -0.35 + Math.sin(pv.t * 2) * 0.05;
  r.armR.rotation.z = cyc < 1.2 ? 0.25 : 0;
  const swing = cyc > 3 && cyc < 3.6;
  r.sword.visible = swing; r.wp.visible = !swing; r.sheath.visible = !swing;
  if (swing) r.armR.rotation.y = -0.9 + (cyc - 3) * 3;
  pv.renderer.render(pv.scene, pv.cam);
}
// Music and sound volume sliders (title and pause screens) and the M mute toggle
let unmuteTo = null;
function syncAudioUI() {
  for (const el of document.querySelectorAll('.audioCtl input')) el.value = Math.round(audioSettings[el.dataset.kind] * 100);
  $('muteTag').classList.toggle('hidden', audioSettings.music > 0 || audioSettings.sfx > 0);
}
function buildAudioUI() {
  for (const box of document.querySelectorAll('.audioCtl')) {
    box.innerHTML = '';
    for (const [kind, label] of [['music', 'Music'], ['sfx', 'Sound']]) {
      const l = document.createElement('label');
      l.textContent = label;
      const r = document.createElement('input');
      r.type = 'range'; r.min = 0; r.max = 100; r.dataset.kind = kind;
      r.setAttribute('aria-label', `${label} volume`);
      r.addEventListener('input', () => { setVolume(kind, r.value / 100); unmuteTo = null; syncAudioUI(); });
      r.addEventListener('change', () => { r.blur(); sfx('ui'); });
      l.appendChild(r);
      box.appendChild(l);
    }
    const l = document.createElement('label');
    l.textContent = 'Graphics';
    const sel = document.createElement('select');
    sel.setAttribute('aria-label', 'Graphics quality');
    sel.title = 'Auto picks the best quality your device can run smoothly';
    for (const v of ['auto', ...Q_ORDER]) {
      const o = document.createElement('option');
      o.value = v; o.textContent = v === 'auto' ? 'Auto' : QUALITY[v].label;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      gfx.mode = sel.value;
      saveGfx();
      if (gfx.mode === 'auto') { fpsMon.settled = false; applyQuality(gfx.detected); } else applyQuality(gfx.mode);
      sel.blur(); sfx('ui');
    });
    l.appendChild(sel);
    box.appendChild(l);
  }
  syncAudioUI();
  syncGfxUI();
}
function toggleMute() {
  if (unmuteTo) { setVolume('music', unmuteTo.music); setVolume('sfx', unmuteTo.sfx); unmuteTo = null; }
  else if (audioSettings.music > 0 || audioSettings.sfx > 0) {
    unmuteTo = { music: audioSettings.music, sfx: audioSettings.sfx };
    setVolume('music', 0); setVolume('sfx', 0);
  } else { setVolume('music', 0.5); setVolume('sfx', 0.8); }
  syncAudioUI();
}

// Character select: a row of named heroes, and the chosen one's details beside the preview
const pips = (n) => '◆'.repeat(n) + '<span class="off">' + '◆'.repeat(5 - n) + '</span>';
function selectChar(id) {
  charId = id;
  Object.assign(hero, heroOf(id));
  try { localStorage.setItem('epicEscapeChar', id); } catch (e) { /* ignore */ }
  buildCharUI(); rebuildPreview();
}
function buildCharUI() {
  const list = $('charList'); list.innerHTML = '';
  for (const [id, C] of Object.entries(CHARACTERS)) {
    const b = document.createElement('button');
    b.type = 'button'; b.className = `choice charBtn${id === charId ? ' on' : ''}`;
    b.innerHTML = `<b>${C.name}</b>${C.title}`;
    b.setAttribute('aria-pressed', id === charId);
    b.addEventListener('click', (ev) => { ev.currentTarget.blur(); if (id !== charId) { selectChar(id); sfx('ui'); } });
    list.appendChild(b);
  }
  const C = CHAR(), A = ABIL(), Wp = WEAPONS[C.weapon], Sd = SIDEARMS[C.sidearm];
  const hpP = clamp(Math.round((C.hp - 70) / 14), 1, 5), spP = clamp(Math.round((C.speed - 5) / 0.35), 1, 5);
  $('charInfo').innerHTML = `
    <div class="charName">${C.name} <span>· ${C.title}</span></div>
    <div class="charBlurb">${C.blurb}</div>
    <div class="charStats"><span>Health <i>${pips(hpP)}</i></span><span>Speed <i>${pips(spP)}</i></span></div>
    <div class="charRow"><b>Ability [Q]: ${A.name}</b> ${A.desc} <em>${A.cd}s cooldown${A.foot ? ', on foot' : ''}</em></div>
    <div class="charRow"><b>${Wp.name}</b> ${Wp.desc}</div>
    <div class="charRow"><b>${Sd.name} [F]</b> ${Sd.desc}</div>`;
}
initPreview();
buildCharUI();
renderBadgeShelf();
renderMission();
buildAudioUI();
rebuildPreview();

$('changeBtn').addEventListener('click', () => {
  clearWorld();
  state = 'menu';
  music.setBiome('forest'); music.setMode('menu');
  $('over').classList.add('hidden');
  $('menu').classList.remove('hidden');
  if (best) $('bestTxt').textContent = `Best score: ${best}`;
});
$('startBtn').addEventListener('click', startGame);
$('againBtn').addEventListener('click', startGame);
if (best) $('bestTxt').textContent = `Best score: ${best}`;

// ======================================================================
// Graphics quality: apply a tier, and auto-detect one from the frame rate
// ======================================================================
function saveGfx() { try { localStorage.setItem('epicEscapeGfx', JSON.stringify(gfx)); } catch (e) { /* ignore */ } }
function applyQuality(name) {
  if (!QUALITY[name]) return;
  const prev = Q;
  qName = name; Q = QUALITY[name];
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, Q.ratio));
  renderer.setSize(innerWidth, innerHeight);
  if (prev.shadows !== Q.shadows || prev.soft !== Q.soft) {
    sun.castShadow = Q.shadows > 0;
    if (Q.shadows) {
      if (sun.shadow.map) { sun.shadow.map.dispose(); sun.shadow.map = null; }
      sun.shadow.mapSize.set(Q.shadows, Q.shadows);
      SHADOW_TEXEL = 116 / Q.shadows;
    }
    renderer.shadowMap.type = Q.soft ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    scene.traverse((o) => { if (o.material) for (const m of [].concat(o.material)) m.needsUpdate = true; });
  }
  if (prev.grass !== Q.grass) { // rebuild chunk meshes with the new grass density
    for (const c of [...built]) unbuildChunk(c);
    buildQ.length = 0;
    for (const c of chunks.values()) c.queued = false;
    lastChunkKey = '';
    updateChunks(player && state !== 'menu' ? player.x : camTarget.x, player && state !== 'menu' ? player.z : camTarget.z, true);
  }
  if (parts.length > Q.parts) parts.splice(0, parts.length - Q.parts);
  fpsMon.reset();
  syncGfxUI();
}
const fpsMon = {
  t: 0, n: 0, warm: AUTO_Q.warm, settled: false,
  reset() { this.t = 0; this.n = 0; this.warm = AUTO_Q.warm; },
  frame(raw) {
    // Only judge frames from a visible tab, and skip hitches from tab switches
    if (gfx.mode !== 'auto' || document.hidden || raw > 0.25 || (state !== 'menu' && state !== 'play')) return;
    if (this.warm > 0) { this.warm -= raw; return; }
    if (state === 'menu' && this.settled) return;
    this.t += raw; this.n++;
    const win = state === 'menu' ? AUTO_Q.sample : AUTO_Q.playWin;
    if (this.t < win) return;
    const fps = this.n / this.t, min = state === 'menu' ? AUTO_Q.fps : AUTO_Q.playFps;
    this.t = 0; this.n = 0;
    const i = Q_ORDER.indexOf(qName);
    if (fps < min && i < Q_ORDER.length - 1) {
      applyQuality(Q_ORDER[i + 1]);
      gfx.detected = qName; saveGfx();
      if (state === 'play') gfxNote(`Graphics lowered to ${Q.label} for smoother play`);
    } else if (state === 'menu') {
      this.settled = true;
      if (gfx.detected !== qName) { gfx.detected = qName; saveGfx(); }
    }
  },
};
let gfxNoteT = null;
function gfxNote(txt) {
  const el = $('gfxNote');
  el.textContent = txt; el.classList.remove('hidden');
  clearTimeout(gfxNoteT);
  gfxNoteT = setTimeout(() => el.classList.add('hidden'), 3500);
}
function syncGfxUI() {
  for (const sel of document.querySelectorAll('.audioCtl select')) {
    sel.value = gfx.mode;
    sel.options[0].textContent = `Auto (${Q.label})`;
  }
}

// ======================================================================
// Shader warm-up: the first time a material type appears, the browser compiles its shader, which used
// to stall a frame for 50ms+ (first fireball, first dragon, first volcanic chunk...). At load, every
// model, projectile and effect, plus one chunk of each land, is drawn once out of sight so all shaders
// (and their shadow versions) are compiled before play starts.
// ======================================================================
function warmupShaders() {
  const g = new THREE.Group();
  const add = (o, i) => { o.position.set((i % 8) * 3, 0, Math.floor(i / 8) * 3); g.add(o); };
  let i = 0;
  for (const id of Object.keys(CHARACTERS)) add(makeModel('hero', heroOf(id)).g, i++);
  for (const t of [...ET_LIST, ...Object.keys(MT)]) add(makeModel(t).g, i++);
  for (const t of Object.keys(SHOTS)) add(projMesh(t), i++);
  add(new THREE.Mesh(new THREE.BoxGeometry(1, 2, 1), ICE_MAT), i++);
  for (const m of FLAME_MATS) add(new THREE.Mesh(FLAME_GEO, m), i++);
  add(new THREE.Mesh(DISC, SCORCH_MAT), i++);
  add(obsMesh({ type: 'barricade', x: 0, z: 0, r: 0.85, rot: 0 }), i++);
  add(webMesh({ x: 0, z: 0, r: 1.2, rot: 0 }), i++);
  add(mawMesh({ x: 0, z: 0, r: 1.25, rot: 0 }), i++);
  slash.material.opacity = 0.01;
  // one built chunk from each land
  const kinds = new Set(), chunkCopies = [];
  for (let r = 0; r < 4000 && kinds.size < 4; r += 120) for (let a = 0; a < TAU && kinds.size < 4; a += 0.5) {
    const x = Math.cos(a) * r, z = Math.sin(a) * r, k = biomeKind(x, z), deep = k !== 'volcanic' || lavaF(x, z) > -0.5;
    if (kinds.has(k) || !deep) continue;
    kinds.add(k);
    // a throwaway copy of that chunk (not in the world map); undo the loot and creatures it scatters
    const np = pickups.length, nm = mounts.length;
    const c = genChunk(Math.floor(x / CH), Math.floor(z / CH));
    for (const e of pickups.slice(np)) removeEntity(pickups, e);
    for (const e of mounts.slice(nm)) removeEntity(mounts, e);
    buildChunk(c);
    scene.remove(c.group);
    chunkCopies.push(c.group);
    add(c.group, i++);
  }
  // draw it all in front of a camera, then put everything back (all in one task, so it never shows)
  const cam = camera.clone();
  g.position.set(camera.position.x - 12, 0, camera.position.z - 30);
  cam.lookAt(g.position.x + 12, 0, g.position.z + 6);
  scene.add(g);
  const sunOn = sun.castShadow;
  try { renderer.compile(scene, cam); renderer.render(scene, cam); } catch (e) { /* ignore */ }
  sun.castShadow = sunOn;
  scene.remove(g);
  for (const c of chunkCopies) disposeChunk(c); // (model geometry is shared with the model cache: keep it)
  slash.material.opacity = 0;
  renderer.render(scene, camera);
}

// ======================================================================
// Main loop
// ======================================================================
const clock = new THREE.Clock();
updateChunks(0, 0, true);
renderer.setAnimationLoop(() => frame(clock.getDelta()));
setTimeout(() => { warmupShaders(); clock.getDelta(); }, 50);
// One game frame. `draw` = false skips rendering (used by the test hook to fast-forward).
// Frame profiler (dev): epic.prof.on = true, play, then read epic.prof. lap(name) charges the time
// since the previous lap to `name`: total ms, frames and worst single frame.
const PROF = { on: false, t: 0, sec: {}, frames: 0, worst: 0, worstAt: '' };
function lap(name) {
  const now = performance.now(), dt = now - PROF.t, r = PROF.sec[name] || (PROF.sec[name] = { ms: 0, max: 0 });
  r.ms += dt; if (dt > r.max) r.max = dt;
  PROF.cur[name] = (PROF.cur[name] || 0) + dt;
  PROF.t = now;
}
function frame(raw, draw = true) {
  const pf = PROF.on;
  if (pf) { PROF.t = performance.now(); PROF.cur = {}; PROF.start = PROF.t; }
  if (draw) fpsMon.frame(raw);
  const dt = Math.min(raw, 0.05);
  clockDt = dt;
  if (state !== 'paused') {
    clockT += dt;
    if (state === 'play') {
      gtime += dt;
      checkLevel();
      updatePlayer(dt); if (pf) lap('player');
      spawnEnemies(dt); if (pf) lap('spawn');
      updateEnemies(dt); if (pf) lap('enemies');
      updateProjs(dt);
      updateBombs(dt);
      updatePickups(dt); if (pf) lap('projs+pickups');
      if (state === 'play') updateHazards(dt);
      if (state === 'play') updateTraps(dt);
      if (state === 'play') updateFire(dt);
      if (state === 'play') updateNovas(dt);
      if (state === 'play') updateIceWaves(dt);
      if (state === 'play' && (badgeT -= dt) <= 0) { badgeT = 1; noteProgress(); }
      if (state === 'play') checkBiome(dt);
      if (pf) lap('hazards');
    }
    updateTwisters(dt);
    animMaws(clockT);
    updateLavaFx(dt);
    updateMounts(dt);
    updateLairs(dt);
    updateParticles(dt); if (pf) lap('fx+mounts');
    updateChunks(player && state !== 'menu' ? player.x : camTarget.x, player && state !== 'menu' ? player.z : camTarget.z); if (pf) lap('chunks');
    if (state !== 'over') syncModels(); if (pf) lap('sync');
    updateCamera(dt); if (pf) lap('camera+ground');
  }
  updateHUD(dt); if (pf) lap('hud+minimap');
  if (draw) {
    renderer.render(scene, camera); if (pf) lap('render');
    renderPreview(dt);
  }
  if (pf) {
    PROF.frames++;
    const total = performance.now() - PROF.start;
    if (total > PROF.worst) { PROF.worst = total; PROF.worstAt = Object.entries(PROF.cur).sort((a, b) => b[1] - a[1]).slice(0, 3).map(([k, v]) => `${k} ${v.toFixed(1)}`).join(', '); }
  }
}

// Dev check for flicker (z-fighting): in every hero, hunter and creature model, find pairs of
// differently coloured faces that lie in the same plane and overlap. Returns the count per model.
function checkFlicker() {
  const out = {}, P = new THREE.Vector3();
  const models = [...Object.keys(CHARACTERS).map((id) => ['hero', heroOf(id), id]), ...['goblin', 'orc', 'mage', 'knight', 'wraith', 'dragon', ...Object.keys(MT)].map((t) => [t, null, t])];
  for (const [type, look, label] of models) {
    const rig = makeModel(type, look);
    rig.g.updateMatrixWorld(true);
    const quads = [];
    rig.g.traverse((o) => {
      if (!o.isMesh) return;
      for (let q = o; q; q = q.parent) if (q.visible === false) return;
      const pos = o.geometry.attributes.position, idx = o.geometry.index, col = o.geometry.attributes.color;
      const n = idx ? idx.count : pos.count;
      if (n % 6) return;
      for (let t = 0; t < n; t += 6) {
        const ids = [...new Set([0, 1, 2, 3, 4, 5].map((k) => (idx ? idx.getX(t + k) : t + k)))];
        if (ids.length !== 4) continue;
        const vs = ids.map((i) => P.set(pos.getX(i), pos.getY(i), pos.getZ(i)).applyMatrix4(o.matrixWorld).clone());
        const nrm = vs[1].clone().sub(vs[0]).cross(vs[2].clone().sub(vs[0])).normalize();
        quads.push({ vs, n: nrm, d: nrm.dot(vs[0]), c: col ? [col.getX(ids[0]), col.getY(ids[0]), col.getZ(ids[0])].join() : o.material.color.getHexString() });
      }
    });
    let hits = 0;
    for (let i = 0; i < quads.length; i++) for (let j = i + 1; j < quads.length; j++) {
      const A = quads[i], B = quads[j];
      if (A.c === B.c || A.n.y < -0.9 || A.n.dot(B.n) < 0.999 || Math.abs(A.d - B.d) > 0.00025) continue;
      const ax = Math.abs(A.n.x) > 0.9 ? ['y', 'z'] : Math.abs(A.n.y) > 0.9 ? ['x', 'z'] : ['x', 'y'];
      const bb = (Q) => [Math.min(...Q.vs.map((p) => p[ax[0]])), Math.max(...Q.vs.map((p) => p[ax[0]])), Math.min(...Q.vs.map((p) => p[ax[1]])), Math.max(...Q.vs.map((p) => p[ax[1]]))];
      const a = bb(A), b = bb(B);
      if (Math.min(a[1], b[1]) - Math.max(a[0], b[0]) > 0.004 && Math.min(a[3], b[3]) - Math.max(a[2], b[2]) > 0.004) hits++;
    }
    out[label] = hits; // (the throwaway rig is never rendered, so it never reaches the GPU)
  }
  return out;
}

// Debug hooks for testing in the console
window.epic = {
  get state() { return state; }, get player() { return player; }, enemies, mounts, projs,
  setTime: (t) => { gtime = t; }, missions: () => missionIx, missionDone, resetMissions: () => { missionIx = 0; try { localStorage.removeItem('epicEscapeMission'); } catch (e) { /* ignore */ } renderMission(); }, badges: () => badges, award, resetBadges: () => { badges = {}; try { localStorage.removeItem('epicEscapeBadges'); } catch (e) { /* ignore */ } renderBadgeShelf(); }, PERF, genChunk, buildChunk, lavaSheet, grassField, mergeDeep, buildObstacles, rebuildChunks: () => { for (const c of [...built]) unbuildChunk(c); buildQ.length = 0; for (const c of chunks.values()) c.queued = false; lastChunkKey = ''; }, renderer, prof: PROF, frame: (dt) => frame(dt, true), checkFlicker, VXJ, firewalls, advance: (secs, fps = 60) => { for (let i = 0; i < secs * fps; i++) frame(1 / fps, false); }, LAVA, hero, selectChar, gfx, applyQuality, quality: () => qName, fpsMon, paintGround, addMount, shoot: (a) => shoot(a), twisters, biomeKind, chunks, addTwister,
  CAM, makeModel, scene, addPickup, pickups, lakeSite, lakeAt, LAKE,
  get render() { return { calls: renderer.info.render.calls, tris: renderer.info.render.triangles }; },
  barricades, snares, setBlockade, bombs, lavaAt, lavaF, biomeB, setLevelT: (t) => { trapT = t; },
  tp: (x, z) => { player.x = x; player.z = z; player.vx = player.vz = 0; if (player.mount) { player.mount.x = x; player.mount.z = z; } },
  findBiome: (kind, from = 0) => { for (let d = from; d < 3000; d += 8) for (let a = 0; a < TAU; a += 0.2) { const x = Math.cos(a) * d, z = Math.sin(a) * d; if (biomeKind(x, z) === kind && biomeKind(x + 20, z) === kind && biomeKind(x - 20, z) === kind) return [x, z]; } return null; },
};
