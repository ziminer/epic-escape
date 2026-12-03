// Epic Escape audio: every sound and the music are synthesized live with the Web Audio API,
// so there are no audio files to load.
//
//   sfx(name, { d })     play a sound effect; d = distance from the hero (far sounds are quieter)
//   music.setMode(mode)  'menu' | 'play' | 'over'
//   music.setLevel(n)    threat level 1-6: more layers, faster tempo
//   music.setBiome(kind) forest | desert | dark | volcanic: changes the scale and instruments
//   music.setPaused(on)  muffles the music while paused
//   audioSettings / setVolume('music' | 'sfx', 0..1): saved in localStorage

let ctx = null, master, musicBus, sfxBus, musicFilter, noiseBuf;
export const audioSettings = { music: 0.5, sfx: 0.8 };
try { Object.assign(audioSettings, JSON.parse(localStorage.getItem('epicEscapeAudio') || '{}')); } catch (e) { /* ignore */ }

// The browser only lets audio start after the player interacts with the page
function ensure() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return true; }
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  ctx = new AC();
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -14; comp.ratio.value = 4;
  master = ctx.createGain(); master.gain.value = 0.9;
  master.connect(comp); comp.connect(ctx.destination);
  musicFilter = ctx.createBiquadFilter(); musicFilter.type = 'lowpass'; musicFilter.frequency.value = 18000;
  musicBus = ctx.createGain(); musicBus.gain.value = audioSettings.music * 0.55;
  musicBus.connect(musicFilter); musicFilter.connect(master);
  sfxBus = ctx.createGain(); sfxBus.gain.value = audioSettings.sfx;
  sfxBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return true;
}
export function audioUnlock() { if (ensure()) music._kick(); }
for (const ev of ['pointerdown', 'keydown']) addEventListener(ev, audioUnlock, { capture: true });

export function setVolume(kind, v) {
  audioSettings[kind] = v;
  try { localStorage.setItem('epicEscapeAudio', JSON.stringify(audioSettings)); } catch (e) { /* ignore */ }
  if (!ctx) return;
  const g = kind === 'music' ? musicBus.gain : sfxBus.gain;
  g.setTargetAtTime(kind === 'music' ? v * 0.55 : v, ctx.currentTime, 0.05);
}

// ---------- building blocks ----------
const env = (g, t, a, peak, dec, sus = 0.0001) => {
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(Math.max(peak, 0.0002), t + a);
  g.gain.exponentialRampToValueAtTime(sus, t + a + dec);
};
// Oscillator with a pitch sweep and a quick envelope
function tone(out, t, { type = 'sine', f = 440, f2 = null, a = 0.005, dec = 0.2, vol = 0.3, detune = 0, filt = null }) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.detune.value = detune;
  o.frequency.setValueAtTime(f, t);
  if (f2) o.frequency.exponentialRampToValueAtTime(f2, t + a + dec);
  env(g, t, a, vol, dec);
  let n = o;
  if (filt) { const bq = ctx.createBiquadFilter(); bq.type = 'lowpass'; bq.frequency.value = filt; o.connect(bq); n = bq; }
  n.connect(g); g.connect(out);
  o.start(t); o.stop(t + a + dec + 0.05);
}
// Filtered noise burst (whooshes, hits, hats, explosions)
function noise(out, t, { type = 'bandpass', f = 1000, f2 = null, q = 1, a = 0.005, dec = 0.2, vol = 0.3 }) {
  const s = ctx.createBufferSource(), bq = ctx.createBiquadFilter(), g = ctx.createGain();
  s.buffer = noiseBuf;
  s.playbackRate.value = 0.8 + Math.random() * 0.4;
  bq.type = type; bq.Q.value = q;
  bq.frequency.setValueAtTime(f, t);
  if (f2) bq.frequency.exponentialRampToValueAtTime(f2, t + a + dec);
  env(g, t, a, vol, dec);
  s.connect(bq); bq.connect(g); g.connect(out);
  s.start(t, Math.random() * 1.5); s.stop(t + a + dec + 0.05);
}

// ---------- sound effects ----------
const SFX = {
  bow:      (o, t) => { noise(o, t, { f: 2600, q: 2, dec: 0.09, vol: 0.22 }); tone(o, t, { type: 'triangle', f: 420, f2: 180, dec: 0.12, vol: 0.18 }); },
  crossbow: (o, t) => { noise(o, t, { f: 1400, q: 3, dec: 0.06, vol: 0.3 }); tone(o, t, { type: 'square', f: 160, f2: 70, dec: 0.12, vol: 0.14, filt: 900 }); noise(o, t + 0.02, { type: 'highpass', f: 5000, dec: 0.05, vol: 0.12 }); },
  fire:     (o, t) => { noise(o, t, { type: 'lowpass', f: 400, f2: 2400, a: 0.04, dec: 0.3, vol: 0.32 }); tone(o, t, { f: 110, f2: 70, a: 0.02, dec: 0.3, vol: 0.18 }); },
  knives:   (o, t) => { for (let i = 0; i < 3; i++) noise(o, t + i * 0.035, { type: 'highpass', f: 3500 + i * 600, dec: 0.07, vol: 0.16 }); },
  swing:    (o, t) => noise(o, t, { f: 700, f2: 2600, q: 1.5, a: 0.03, dec: 0.16, vol: 0.32 }),
  axe:      (o, t) => noise(o, t, { f: 380, f2: 1300, q: 1.2, a: 0.05, dec: 0.25, vol: 0.4 }),
  spear:    (o, t) => noise(o, t, { f: 1500, f2: 3500, q: 2, a: 0.02, dec: 0.1, vol: 0.3 }),
  parry:    (o, t) => { tone(o, t, { type: 'square', f: 1800, dec: 0.12, vol: 0.08 }); tone(o, t, { type: 'square', f: 2470, dec: 0.18, vol: 0.06 }); },
  hit:      (o, t) => { tone(o, t, { f: 150, f2: 60, dec: 0.12, vol: 0.4 }); noise(o, t, { f: 900, q: 1, dec: 0.06, vol: 0.22 }); },
  kill:     (o, t) => { tone(o, t, { f: 120, f2: 40, dec: 0.3, vol: 0.45 }); noise(o, t, { type: 'lowpass', f: 1200, f2: 200, dec: 0.3, vol: 0.3 }); tone(o, t + 0.05, { type: 'triangle', f: 330, f2: 160, dec: 0.25, vol: 0.12 }); },
  hurt:     (o, t) => { tone(o, t, { type: 'sawtooth', f: 180, f2: 80, dec: 0.22, vol: 0.28, filt: 1100 }); noise(o, t, { f: 600, q: 0.8, dec: 0.12, vol: 0.3 }); },
  coin:     (o, t) => { tone(o, t, { type: 'square', f: 988, dec: 0.07, vol: 0.09, filt: 4000 }); tone(o, t + 0.07, { type: 'square', f: 1319, dec: 0.22, vol: 0.09, filt: 4000 }); },
  potion:   (o, t) => { [523, 659, 784, 1047].forEach((f, i) => { tone(o, t + i * 0.06, { type: 'triangle', f, dec: 0.35, vol: 0.14 }); tone(o, t + i * 0.06, { f: f * 2, dec: 0.25, vol: 0.04, detune: 8 }); }); },
  mount:    (o, t) => { noise(o, t, { type: 'lowpass', f: 300, dec: 0.12, vol: 0.4 }); tone(o, t + 0.05, { type: 'triangle', f: 300, f2: 520, a: 0.03, dec: 0.18, vol: 0.12 }); },
  dismount: (o, t) => { noise(o, t, { type: 'lowpass', f: 260, dec: 0.15, vol: 0.4 }); tone(o, t, { type: 'triangle', f: 420, f2: 260, dec: 0.15, vol: 0.1 }); },
  dash:     (o, t) => noise(o, t, { f: 500, f2: 1800, q: 1, a: 0.02, dec: 0.18, vol: 0.28 }),
  gallop:   (o, t) => { noise(o, t, { f: 400, f2: 1400, q: 0.8, a: 0.05, dec: 0.35, vol: 0.25 }); tone(o, t, { type: 'triangle', f: 220, f2: 330, a: 0.05, dec: 0.3, vol: 0.08 }); },
  ram:      (o, t) => { tone(o, t, { f: 110, f2: 35, dec: 0.3, vol: 0.6 }); noise(o, t, { type: 'lowpass', f: 1800, f2: 300, dec: 0.2, vol: 0.45 }); },
  boom:     (o, t) => { tone(o, t, { f: 90, f2: 28, dec: 0.6, vol: 0.55 }); noise(o, t, { type: 'lowpass', f: 2400, f2: 120, a: 0.005, dec: 0.7, vol: 0.5 }); },
  spell:    (o, t) => { tone(o, t, { type: 'sine', f: 660, f2: 990, a: 0.04, dec: 0.25, vol: 0.1 }); tone(o, t, { type: 'sine', f: 663, f2: 1000, a: 0.04, dec: 0.25, vol: 0.08 }); },
  bombDrop: (o, t) => tone(o, t, { f: 1400, f2: 300, a: 0.02, dec: 1.0, vol: 0.07 }),
  enemyShot:(o, t) => { noise(o, t, { f: 2000, q: 2, dec: 0.07, vol: 0.14 }); tone(o, t, { type: 'triangle', f: 330, f2: 150, dec: 0.1, vol: 0.1 }); },
  web:      (o, t) => { tone(o, t, { type: 'sawtooth', f: 90, f2: 140, a: 0.05, dec: 0.4, vol: 0.12, filt: 600 }); noise(o, t, { type: 'highpass', f: 3000, dec: 0.2, vol: 0.06 }); },
  tear:     (o, t) => noise(o, t, { type: 'highpass', f: 2500, f2: 6000, dec: 0.12, vol: 0.18 }),
  snare:    (o, t) => { [1200, 1730, 2390, 3110].forEach((f) => tone(o, t, { type: 'square', f, dec: 0.25, vol: 0.05, filt: 6000 })); tone(o, t, { f: 140, f2: 60, dec: 0.15, vol: 0.35 }); },
  barricade:(o, t) => { for (let i = 0; i < 3; i++) { noise(o, t + i * 0.09, { f: 260, q: 3, dec: 0.12, vol: 0.4 }); tone(o, t + i * 0.09, { f: 180, f2: 90, dec: 0.1, vol: 0.25 }); } },
  smash:    (o, t) => { noise(o, t, { type: 'lowpass', f: 1500, f2: 200, dec: 0.35, vol: 0.4 }); tone(o, t, { f: 80, f2: 40, dec: 0.25, vol: 0.35 }); },
  swept:    (o, t) => { noise(o, t, { f: 300, f2: 2000, q: 1.5, a: 0.2, dec: 0.9, vol: 0.35 }); },
  eaten:    (o, t) => { noise(o, t, { type: 'lowpass', f: 600, dec: 0.12, vol: 0.6 }); noise(o, t + 0.18, { type: 'lowpass', f: 500, dec: 0.15, vol: 0.6 }); tone(o, t, { type: 'sawtooth', f: 70, f2: 45, a: 0.05, dec: 0.6, vol: 0.25, filt: 400 }); },
  burned:   (o, t) => { noise(o, t, { type: 'highpass', f: 2500, a: 0.01, dec: 0.9, vol: 0.3 }); tone(o, t, { f: 120, f2: 50, dec: 0.5, vol: 0.3 }); },
  horn:     (o, t) => { for (const [f, s, l] of [[147, 0, 0.5], [220, 0.45, 0.9]]) for (const dt of [-8, 7]) tone(o, t + s, { type: 'sawtooth', f, a: 0.08, dec: l, vol: 0.1, detune: dt, filt: 1200 }); },
  start:    (o, t) => { [294, 440, 587].forEach((f, i) => tone(o, t + i * 0.12, { type: 'sawtooth', f, a: 0.03, dec: 0.4 + i * 0.15, vol: 0.09, filt: 1800 })); },
  death:    (o, t) => { [440, 349, 294, 220].forEach((f, i) => tone(o, t + i * 0.28, { type: 'triangle', f, a: 0.02, dec: 0.6 + i * 0.2, vol: 0.18 })); tone(o, t, { f: 110, f2: 40, dec: 0.8, vol: 0.4 }); },
  noAttack: (o, t) => tone(o, t, { type: 'square', f: 220, dec: 0.06, vol: 0.05, filt: 1200 }),
  bonk:     (o, t) => { tone(o, t, { f: 140, f2: 55, dec: 0.18, vol: 0.5 }); noise(o, t, { type: 'lowpass', f: 1200, f2: 250, dec: 0.15, vol: 0.4 }); tone(o, t + 0.12, { type: 'triangle', f: 1320, dec: 0.3, vol: 0.06 }); tone(o, t + 0.2, { type: 'triangle', f: 1760, dec: 0.3, vol: 0.05 }); },
  ui:       (o, t) => tone(o, t, { type: 'triangle', f: 880, dec: 0.06, vol: 0.08 }),
  warcry:   (o, t) => { for (const dt of [-10, 0, 9]) tone(o, t, { type: 'sawtooth', f: 165, f2: 120, a: 0.04, dec: 0.7, vol: 0.12, detune: dt, filt: 1400 }); noise(o, t, { type: 'lowpass', f: 900, f2: 200, a: 0.02, dec: 0.6, vol: 0.4 }); tone(o, t, { f: 70, f2: 35, dec: 0.5, vol: 0.4 }); },
  rapid:    (o, t) => { for (let i = 0; i < 4; i++) tone(o, t + i * 0.05, { type: 'square', f: 440 * 2 ** (i / 4), dec: 0.08, vol: 0.06, filt: 3000 }); noise(o, t, { f: 3000, q: 2, dec: 0.2, vol: 0.12 }); },
  haste:    (o, t) => { noise(o, t, { f: 600, f2: 4000, q: 1, a: 0.05, dec: 0.35, vol: 0.3 }); tone(o, t, { type: 'triangle', f: 330, f2: 880, a: 0.02, dec: 0.3, vol: 0.12 }); },
  freeze:   (o, t) => { noise(o, t, { type: 'highpass', f: 3000, f2: 8000, a: 0.02, dec: 0.8, vol: 0.25 }); [1760, 2093, 2637, 3136].forEach((f, i) => tone(o, t + i * 0.05, { type: 'sine', f, dec: 0.6, vol: 0.06 })); tone(o, t, { f: 120, f2: 60, dec: 0.4, vol: 0.3 }); },
  frost:    (o, t) => { tone(o, t, { type: 'sine', f: 1400, f2: 700, dec: 0.15, vol: 0.1 }); noise(o, t, { type: 'highpass', f: 4000, dec: 0.12, vol: 0.12 }); },
  roar:     (o, t) => { for (const dt of [-14, 0, 12]) tone(o, t, { type: 'sawtooth', f: 95, f2: 55, a: 0.12, dec: 1.1, vol: 0.13, detune: dt, filt: 700 }); noise(o, t, { type: 'lowpass', f: 600, f2: 200, a: 0.1, dec: 1.0, vol: 0.35 }); },
  breath:   (o, t) => { noise(o, t, { type: 'bandpass', f: 500, f2: 1600, q: 0.7, a: 0.08, dec: 0.9, vol: 0.5 }); noise(o, t + 0.1, { type: 'lowpass', f: 300, dec: 0.9, vol: 0.4 }); tone(o, t, { type: 'sawtooth', f: 70, f2: 50, a: 0.1, dec: 0.8, vol: 0.12, filt: 400 }); },
  blink:    (o, t) => { tone(o, t, { type: 'sine', f: 1800, f2: 400, a: 0.01, dec: 0.2, vol: 0.12 }); noise(o, t, { type: 'highpass', f: 3000, f2: 7000, dec: 0.25, vol: 0.18 }); tone(o, t + 0.1, { type: 'triangle', f: 600, f2: 1400, dec: 0.2, vol: 0.08 }); },
  badge:    (o, t) => { [784, 988, 1175, 1568].forEach((f, i) => { tone(o, t + i * 0.08, { type: 'triangle', f, dec: 0.4, vol: 0.13 }); tone(o, t + i * 0.08, { type: 'sine', f: f * 2, dec: 0.25, vol: 0.04 }); }); },
  veil:     (o, t) => { noise(o, t, { type: 'lowpass', f: 1800, f2: 300, a: 0.03, dec: 0.8, vol: 0.4 }); tone(o, t, { type: 'sine', f: 600, f2: 200, a: 0.05, dec: 0.5, vol: 0.06 }); },
};
const lastPlay = {};
export function sfx(name, opts = {}) {
  if (!ctx || ctx.state !== 'running' || audioSettings.sfx <= 0) return;
  const fn = SFX[name];
  if (!fn) return;
  const d = opts.d || 0;
  if (d > 45) return;
  const now = ctx.currentTime;
  if (lastPlay[name] && now - lastPlay[name] < 0.04) return; // don't stack identical sounds in one frame
  lastPlay[name] = now;
  const g = ctx.createGain();
  g.gain.value = (opts.vol || 1) * (d > 0 ? Math.max(0, 1 - d / 45) ** 1.5 : 1);
  g.connect(sfxBus);
  fn(g, now + 0.005);
  setTimeout(() => g.disconnect(), 3000);
}

// ---------- music: a small generative sequencer ----------
// Scales are semitone offsets from D. The progression is i - VI - VII - i, and each land
// picks its own scale and arpeggio voice. Higher threat adds drums, bass and a lead.
const MUSIC_LANDS = {
  forest:   { scale: [0, 2, 3, 5, 7, 9, 10], arp: 'triangle', arpCut: 2600, arpDec: 0.35, pad: 900,  bpm: 0 },  // dorian
  desert:   { scale: [0, 1, 4, 5, 7, 8, 10], arp: 'sawtooth', arpCut: 1500, arpDec: 0.25, pad: 800,  bpm: 4 },  // phrygian dominant
  dark:     { scale: [0, 2, 3, 5, 7, 8, 10], arp: 'sine',     arpCut: 2000, arpDec: 0.6,  pad: 600,  bpm: -8 }, // aeolian
  volcanic: { scale: [0, 1, 3, 5, 7, 8, 10], arp: 'square',   arpCut: 1100, arpDec: 0.25, pad: 700,  bpm: 6 },  // phrygian
};
const PROG = [0, 5, 6, 0];
const ARP = [0, 1, 2, 1, 3, 1, 2, 1];
const ROOT = 50; // D3
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

export const music = {
  mode: 'menu', level: 1, land: 'forest', paused: false,
  _timer: null, _next: 0, _step: 0, _leadNote: 4,
  setMode(m) {
    this.mode = m;
    if (m === 'play') { this._step = 0; this._leadNote = 4; }
    this._kick();
  },
  setLevel(n) { this.level = n; },
  setBiome(k) { if (MUSIC_LANDS[k]) this.land = k; },
  setPaused(on) {
    this.paused = on;
    if (ctx) musicFilter.frequency.setTargetAtTime(on ? 500 : 18000, ctx.currentTime, 0.15);
  },
  _kick() {
    if (!ctx || this._timer) return;
    this._next = ctx.currentTime + 0.1;
    this._timer = setInterval(() => this._tick(), 25);
  },
  _tick() {
    if (!ctx || ctx.state !== 'running') return;
    if (this._next < ctx.currentTime - 0.5) this._next = ctx.currentTime + 0.05; // tab was asleep
    while (this._next < ctx.currentTime + 0.15) {
      this._play(this._step, this._next);
      this._next += this._eighth();
      this._step++;
    }
  },
  _eighth() {
    const L = MUSIC_LANDS[this.land];
    const bpm = this.mode === 'play' ? 92 + (this.level - 1) * 5 + L.bpm : 72;
    return 30 / bpm;
  },
  _play(step, t) {
    if (this.mode === 'over' || audioSettings.music <= 0) return;
    const L = MUSIC_LANDS[this.land], o = musicBus, e8 = this._eighth();
    const bar = Math.floor(step / 8) % 4, beat = step % 8;
    const deg = PROG[bar];
    const note = (d, oct = 0) => {
      const n = L.scale.length, i = ((d % n) + n) % n;
      return ROOT + L.scale[i] + 12 * (Math.floor(d / n) + oct);
    };
    const chord = [note(deg), note(deg + 2), note(deg + 4), note(deg, 1)];
    const lv = this.mode === 'play' ? this.level : 0;
    // Pad: a soft detuned chord at the start of each bar
    if (beat === 0) for (const m of chord.slice(0, 3)) for (const dt of [-7, 6]) {
      tone(o, t, { type: 'sawtooth', f: mtof(m), a: e8 * 2.5, dec: e8 * 6, vol: 0.035, detune: dt, filt: L.pad });
    }
    // Arpeggio: every eighth in play, every other one on the title screen
    if (lv > 0 || beat % 2 === 0) {
      const m = chord[ARP[beat]] + 12;
      tone(o, t, { type: L.arp, f: mtof(m), a: 0.005, dec: L.arpDec, vol: L.arp === 'sine' ? 0.09 : 0.055, filt: L.arpCut });
    }
    if (lv >= 2) { // frame drum
      if (beat === 0 || beat === 3 || beat === 4 || (lv >= 4 && beat === 6)) tone(o, t, { f: 130, f2: 48, dec: 0.22, vol: 0.32 });
      if (beat === 4 && lv >= 3) noise(o, t, { f: 1800, q: 0.8, dec: 0.12, vol: 0.12 });
    }
    if (lv >= 3 && (beat === 0 || beat === 3 || beat === 6)) { // bass
      tone(o, t, { type: 'sawtooth', f: mtof(chord[0] - 12), a: 0.01, dec: e8 * 2.2, vol: 0.09, filt: 380 });
    }
    if (lv >= 4 && beat % 2 === 1) noise(o, t, { type: 'highpass', f: 7000, dec: 0.04, vol: 0.05 }); // hats
    if (lv >= 5 && beat % 2 === 0 && Math.random() < 0.75) { // lead: a wandering melody on the scale
      this._leadNote += [-2, -1, -1, 0, 1, 1, 2][Math.floor(Math.random() * 7)];
      this._leadNote = Math.max(0, Math.min(9, this._leadNote));
      if (beat === 0) this._leadNote = [0, 2, 4][Math.floor(Math.random() * 3)] + deg;
      tone(o, t, { type: 'square', f: mtof(note(this._leadNote, 1)), a: 0.02, dec: e8 * 1.8, vol: 0.04, filt: 2200 });
    }
  },
};

// For testing from the console
export const audioDebug = () => ({ ctx, master });
