// ======================================================================================
// The sound: instruments, a mixer for every track, and the machine that plays a score into it.
//
//   Bank      the sounds rendered in the workshop (dsp.js), made once and shared
//   PATCH     instruments as plain numbers, so that two of them can be crossed: half piano, half hoover
//   Rig       one track's mixing desk: its strips, echo, room, pump, tape
//   Engine    plays any stretch of an album into any audio context: the speakers, a loudness meter or a file
// ======================================================================================
(root => {
const ALBUM = root.ALBUM, { clamp, lerp, ramp, mod, hash, rng, Rng, fold, MADE } = ALBUM;
const TAU = Math.PI * 2, SR = 44100, mtof = m => 440 * Math.pow(2, (m - 69) / 12);

// ---------- the workshop's threads. If the browser refuses to start them, the same code runs here, a piece at a time
const shops = () => [root.MODELS, root.WEATHER, root.SINGER].filter(Boolean);
const Pool = {
  queue: [], idle: [], busy: 0, n: 0,
  start() {
    if (this.on) return; this.on = true; const src = '(' + (() => { let run; onmessage = e => { const { id, fn, seed, args } = e.data, out = run(fn, seed, args); postMessage({ id, out }, out.map(x => x.buffer)); }; }).toString().replace('let run;', 'const run = (' + root.DSP.toString() + ')(' + shops().map(f => f.toString()).join(',') + ');') + ')()';
    try { const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' })); for (let i = 0; i < Math.min(root.native ? 5 : 3, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)); i++) { const w = new Worker(url); w.onmessage = e => { const j = w.job; w.job = null; this.idle.push(w); if (j) j.ok(e.data.out); this.next(); }; w.onerror = e => { e.preventDefault(); this.fail(w); }; this.idle.push(w); this.n++; } } catch (e) { this.n = 0; }
  },
  fail(w) { this.n--; const j = w.job; w.job = null; this.idle = this.idle.filter(x => x !== w); if (j) this.queue.unshift(j); this.next(); },
  run(fn, seed, args, rush, give = []) { this.start(); return new Promise(ok => { const j = { id: 0, fn, seed, args, ok, give }; if (rush) this.queue.unshift(j); else this.queue.push(j); this.next(); }); },
  next() {
    if (this.n > 0) { while (this.idle.length && this.queue.length) { const w = this.idle.pop(), j = this.queue.shift(); w.job = j; w.postMessage({ id: 0, fn: j.fn, seed: j.seed, args: j.args }, j.give); } return; }
    if (this.slow || !this.queue.length) return; this.slow = true; this.local = this.local || root.DSP(...shops()); setTimeout(() => { this.slow = false; const j = this.queue.shift(); if (j) j.ok(this.local(j.fn, j.seed, j.args)); this.next(); }, 0);
  },
};
const Bank = {
  got: new Map(), wait: new Map(),
  key: (fn, seed, args) => fn + ':' + seed + ':' + JSON.stringify(args),
  get(fn, seed, args) { return this.got.get(this.key(fn, seed, args)); },
  need(fn, seed, args, rush) {
    const k = this.key(fn, seed, args); if (this.got.has(k)) return null; if (this.wait.has(k)) return this.wait.get(k);
    const make = fn === 'line' ? ALBUM.voice().then(ok => ok ? Pool.run(fn, seed, ALBUM.lineArgs(args), rush) : [new Float32Array(64)]) : Pool.run(fn, seed, args, rush);      // without the file with the voice in it, the song is played without its singer
    const p = make.then(ch => { const tie = ch[ch.length - 1].length === 2 ? ch.pop() : null, b = new AudioBuffer({ length: ch[0].length, numberOfChannels: ch.length, sampleRate: fn === 'room' ? args[4] : fn === 'line' ? 24000 : SR }); ch.forEach((d, i) => b.copyToChannel(d, i)); if (tie) b.tie = [tie[0] / SR, tie[1] / SR]; this.got.set(k, b); this.wait.delete(k); return b; }); this.wait.set(k, p); return p;
  },
  drop(keep) { for (const k of this.got.keys()) if (/^(drum|bred|inst|word|sky|call|line)/.test(k) && !keep.has(k) && !(this.held && this.held.has(k))) this.got.delete(k); },
};
const BASES = [33, 45, 57, 69, 81, 93], near = m => BASES[clamp(Math.round((m - 33) / 12), 0, 5)];      // one table per octave, played at most half an octave from home

// ---------- instruments. L: layers [source, level, semitones, detune or FM settings, 1 to bypass the filter]; f, env, fa, fd, q, kt: the filter and
// its envelope; a, d, s, r: loudness; vib, vr, glide, bend: pitch; vow: a throat that changes vowels; wob: filter wobble in cents
const OSC = { sine: 0.29, triangle: 0.36, sawtooth: 0.34, square: 0.2 };
const PW = { 'pw:organ': 0.34, 'pw:chip25': 0.35, 'pw:chip12': 0.53 }, WAVE = { 'pw:organ': [1, 0.82, 0.55, 0.38, 0, 0.26, 0, 0.22], 'pw:chip25': null, 'pw:chip12': null };
const BUFS = new Set(['strings', 'choir', 'ooh', 'glass', 'drone', 'breath', 'reed', 'organ', 'hollow', 'comb', 'supersaw', 'hoover', 'pulse']);
const PATCH = {
  // leads
  supersaw: q => ({ L: [['supersaw', 1], ['supersaw', q.R(0.25, 0.6), 12]], f: q.R(2600, 5200), env: q.R(0.4, 1.4), fd: 0.25, kt: 0.4, a: 0.004, d: 0.3, s: 0.75, r: 0.06, vib: q.R(5, 14), glide: q.chance(0.3) ? 0.025 : 0 }),
  pluck: q => ({ L: [['supersaw', 1], ['pulse', 0.6, 12]], f: q.R(500, 900), env: q.R(7, 14), fd: q.R(0.07, 0.14), q: q.R(1, 5), kt: 0.5, a: 0.002, d: 0.16, s: 0.3, r: 0.09 }),
  hoover: q => ({ L: [['hoover', 1]], f: q.R(2000, 4200), env: q.R(0.3, 1), fd: 0.3, q: q.R(1, 4), kt: 0.3, a: 0.004, d: 0.3, s: 0.85, r: 0.06, bend: [q.pick([-12, -7, -5]), 0.03], vib: 9 }),
  square: q => ({ L: [['pulse', 1], ['triangle', 0.4, -12]], f: q.R(1500, 4200), env: q.R(0.5, 2.5), fd: 0.18, q: q.R(1, 7), kt: 0.5, a: 0.003, d: 0.25, s: 0.7, r: 0.05, vib: q.R(10, 22), glide: 0.022 }),
  talk: q => ({ L: [['hoover', 0.8], ['sawtooth', 0.7]], vow: q.pick([[0, 1, 3], [0, 2, 4], [1, 2, 3, 4]]), a: 0.006, s: 0.9, d: 0.3, r: 0.05, glide: 0.028, vib: 12 }),
  metal: q => ({ L: [['fm', 1, 0, { r: q.pick([1, 2, 3, 1.5]), i: q.R(2, 4.5), d: q.R(0.1, 0.4), s: q.R(0.2, 0.5) }], ['fm', 0.5, 0.08, { r: 1, i: 1.5, d: 0.2, s: 0.5 }]], f: 6500, a: 0.003, d: 0.3, s: 0.65, r: 0.05, vib: 8 }),
  scream: q => ({ L: [['sawtooth', 1], ['sawtooth', 0.7, 12, 7]], f: q.R(700, 1500), env: q.R(2, 6), fd: q.R(0.1, 0.3), q: q.R(11, 17), kt: 0.6, a: 0.003, s: 0.8, d: 0.3, r: 0.04, glide: 0.03, vib: 10 }),
  screech: q => ({ L: [['fm', 0.9, 0, { r: q.pick([1.41, 0.71, 1.06, 2.76]), i: q.R(3, 7), d: 0.4, s: 0.6 }], ['hoover', 0.8]], ft: 'bandpass', f: q.R(700, 1300), env: q.R(3, 7), fa: q.R(0.05, 0.16), fd: 0.2, q: q.R(1.5, 4), kt: 0.3, a: 0.002, d: 0.3, s: 1, r: 0.02, bend: [q.pick([-12, 12, 7, -5]), 0.035], vib: 30, vr: q.R(6, 11) }),
  drill: q => ({ L: [['fm', 1, 0, { r: q.pick([0.5, 0.25, 1.5]), i: q.R(6, 12), d: 0.3, s: 0.8 }], ['pulse', 0.6]], f: q.R(1800, 3800), env: 1, fd: 0.2, q: q.R(4, 10), a: 0.002, s: 0.9, d: 0.2, r: 0.015, vib: 45, vr: q.R(9, 15) }),
  siren: q => ({ L: [['hoover', 1], ['sawtooth', 0.6, 12]], f: q.R(1600, 3000), env: 1.5, fa: 0.1, fd: 0.3, q: q.R(3, 8), a: 0.004, d: 0.3, s: 1, r: 0.03, bend: [q.pick([5, 12]), 0.12], vib: 120, vr: q.R(5, 8) }),
  reesel: q => ({ L: [['sawtooth', 0.8, 0, -14], ['sawtooth', 0.8, 0, 14], ['square', 0.3, -12]], f: q.R(900, 1900), env: q.R(0.6, 2), fa: 0.05, fd: 0.3, q: q.R(1, 4), kt: 0.5, a: 0.01, d: 0.3, s: 0.9, r: 0.06, glide: 0.04, vib: 8 }),
  brass: q => ({ L: [['sawtooth', 0.8, 0, -6], ['sawtooth', 0.8, 0, 6], ['sawtooth', 0.28, 12]], f: q.R(420, 700), env: q.R(4, 7), fa: q.R(0.03, 0.07), fd: 0.35, q: 0.8, kt: 0.5, a: 0.014, d: 0.3, s: 0.8, r: 0.08, vib: 7 }),
  chip: q => ({ L: [[q.pick(['pw:chip25', 'pw:chip12', 'square']), 1]], a: 0.001, d: 0.09, s: 0.72, r: 0.01, vib: 14, vr: 6 }),
  blip: q => ({ L: [['sine', 1], ['fm', 0.5, 0, { r: q.pick([2, 3, 1.5]), i: q.R(0.8, 2), d: 0.03, s: 0 }]], a: 0.001, d: q.R(0.04, 0.09), s: 0.04, r: 0.05 }),
  theremin: q => ({ L: [['sine', 1], ['sine', 0.12, 12], ['triangle', 0.2]], a: 0.09, d: 0.3, s: 0.95, r: 0.16, vib: 34, vr: q.R(5.2, 6), glide: 0.07 }),
  flute: q => ({ L: [['sine', 1], ['triangle', 0.32], ['sine', 0.16, 12], ['noise', 0.055]], f: 3600, kt: 0.4, a: 0.05, d: 0.3, s: 0.92, r: 0.1, vib: 16, vr: 5 }),
  whistle: q => ({ L: [['sine', 1], ['triangle', 0.3], ['noise', 0.05]], f: 4200, a: 0.03, s: 0.9, d: 0.3, r: 0.12, vib: 22, glide: 0.04 }),
  // keys, bells, strings, voices
  ep: q => ({ L: [['fm', 1, 0, { r: 1, i: q.R(0.8, 1.8), d: 0.5, s: 0.15 }], ['fm', 0.22, 12, { r: 7, i: 0.9, d: 0.09, s: 0 }]], a: 0.003, d: 0.7, s: 0.25, r: 0.22 }),
  piano: q => ({ L: [['smp:piano', 1]], a: 0.002, s: 1, r: 0.22 }), pianochd: q => ({ L: [['smp:piano', 1], ['smp:piano', 0.32, 12]], a: 0.002, s: 1, r: 0.16 }),
  bell: q => ({ L: [['fm', 1, 0, { r: q.pick([3.5, 2.76, 5.01, 4]), i: q.R(0.8, 2.2), d: q.R(0.15, 0.5), s: 0 }], ['glass', 0.5, 12]], a: 0.002, d: 0.45, s: 0.2, r: 0.4 }),
  kalimba: q => ({ L: [['smp:kalimba', 1]], a: 0.001, s: 1, r: 0.4 }), marimba: q => ({ L: [['smp:marimba', 1]], a: 0.001, s: 1, r: 0.3 }), musicbox: q => ({ L: [['smp:musicbox', 1]], a: 0.001, s: 1, r: 0.7 }), churchbell: q => ({ L: [['smp:churchbell', 1]], a: 0.001, s: 1, r: 1.6 }),
  harp: q => ({ L: [['smp:string', 1.1], ['smp:string', 0.4, 12]], a: 0.002, s: 1, r: 0.35 }), harpch: q => ({ L: [['smp:harpsi', 1]], a: 0.001, s: 1, r: 0.12 }), skin: q => ({ L: [['smp:skin', 1]], a: 0.001, s: 1, r: 0.2 }),
  glassharp: q => ({ L: [['glass', 1], ['sine', 0.35]], a: 0.12, s: 1, r: 0.5, vib: 5 }), strings: q => ({ L: [['strings', 1], ['strings', 0.35, 12]], f: 3800, kt: 0.4, a: 0.08, s: 1, r: 0.22, vib: 7, vr: 5 }),
  voices: q => ({ L: [[q.pick(['choir', 'ooh']), 1], ['strings', 0.2, 12]], a: 0.06, s: 1, r: 0.2, vib: 9, vr: 4.8, glide: 0.03 }), organ: q => ({ L: [['pw:organ', 1], ['pw:organ', 0.4, 0, 5]], a: 0.003, d: 0.1, s: 0.9, r: 0.05, vib: 7, vr: 6.4 }),
  // chords and pads
  sawstab: q => ({ L: [['supersaw', 1]], f: q.R(1300, 3000), env: q.R(1.5, 4), fd: q.R(0.08, 0.2), q: 1, a: 0.003, d: 0.2, s: 0.5, r: 0.07 }), wide: q => ({ L: [['supersaw', 1]], f: q.R(2600, 5000), a: 0.01, s: 1, r: 0.1 }),
  dubstab: q => ({ L: [['sawtooth', 0.8, 0, -8], ['pulse', 0.8]], ft: 'bandpass', f: q.R(500, 1100), env: q.R(1, 3), fd: 0.12, q: q.R(0.8, 2), a: 0.003, d: 0.12, s: 0.2, r: 0.1 }),
  ravestab: q => ({ L: [['hoover', 1], ['pulse', 0.5, 12]], f: q.R(1800, 3600), env: 1, fd: 0.15, a: 0.002, d: 0.2, s: 0.6, r: 0.05, bend: [1, 0.015] }), stringstab: q => ({ L: [['strings', 1], ['strings', 0.5, 12], ['sawtooth', 0.22]], f: 2600, env: 1, fd: 0.15, a: 0.008, d: 0.2, s: 0.6, r: 0.09 }),
  brassstab: q => ({ L: [['sawtooth', 0.8, 0, -7], ['sawtooth', 0.8, 0, 7]], f: q.R(600, 900), env: q.R(4, 7), fa: 0.015, fd: 0.14, q: 1, a: 0.004, d: 0.18, s: 0.5, r: 0.06 }), chipstab: q => ({ L: [['pw:chip12', 1]], a: 0.001, d: 0.07, s: 0.3, r: 0.015 }), pluckch: q => PATCH.pluck(q),
  clank: q => ({ L: [['fm', 1, 0, { r: q.pick([1.41, 2.76, 3.51]), i: q.R(4, 8), d: q.R(0.06, 0.15), s: 0.2 }], ['hoover', 0.5]], f: 5000, a: 0.002, d: 0.12, s: 0.35, r: 0.04 }),
  padS: q => ({ L: [['strings', 1]], f: q.R(1500, 3200), a: 0.4, s: 1, r: 0.35 }), padC: q => ({ L: [['choir', 1], ['strings', 0.3]], a: 0.35, s: 1, r: 0.4 }), padG: q => ({ L: [['glass', 1], ['choir', 0.3]], a: 0.3, s: 1, r: 0.5 }), padW: q => ({ L: [['supersaw', 0.9]], f: q.R(500, 1100), env: q.R(0.8, 2), fa: 0.8, fd: 0.8, a: 0.2, s: 1, r: 0.35 }),
  padD: q => ({ L: [['drone', 1], ['hollow', 0.35, 12]], f: q.R(500, 1100), env: q.R(0.6, 1.6), fa: 3, fd: 3, q: 1, a: 1.1, s: 1, r: 1 }), padO: q => ({ L: [['pw:organ', 0.8], ['pw:organ', 0.5, 0, 6]], f: 1900, a: 0.45, s: 1, r: 0.5 }), padN: q => ({ L: [['breath', 1], ['drone', 0.3]], f: 5200, a: 1, s: 1, r: 0.9 }), padX: q => ({ L: [['bred', 1]], f: 5200, a: 0.7, s: 1, r: 0.8 }),
  // basses
  sub: q => ({ L: [['sine', 1.7], ['triangle', 0.28]], f: 340, a: 0.006, d: 0.25, s: 0.92, r: 0.03 }), moog: q => ({ L: [['sawtooth', 0.75], ['square', 0.45, 0, 4], ['sine', 0.9]], f: q.R(200, 320), env: q.R(2.5, 5), fd: 0.16, q: q.R(2, 6), a: 0.003, d: 0.2, s: 0.65, r: 0.03, glide: 0.02 }),
  saw: q => ({ L: [['sawtooth', 0.9], ['sine', 1.5]], f: q.R(260, 480), env: q.R(3, 8), fd: q.R(0.04, 0.09), q: q.R(1, 6), a: 0.002, d: 0.12, s: 0.6, r: 0.014 }), square8: q => ({ L: [['square', 1], ['square', 0.4, 12], ['sine', 0.9]], f: q.R(380, 640), env: q.R(3, 6), fd: 0.07, q: q.R(1, 4), a: 0.002, d: 0.12, s: 0.6, r: 0.012 }),
  eight: q => ({ L: [['sine', 2], ['triangle', 0.2]], a: 0.002, d: 0.9, s: 0.5, r: 0.06, bend: [9, 0.026], glide: 0.05 }), log: q => ({ L: [['sine', 1.6], ['fm', 0.5, 0, { r: 1.5, i: 2, d: 0.03, s: 0 }], ['triangle', 0.35]], a: 0.002, d: 0.3, s: 0.14, r: 0.06, bend: [5, 0.03], glide: 0.03 }),
  fmbass: q => ({ L: [['fm', 1.2, 0, { r: q.pick([1, 2, 1]), i: q.R(1.6, 3), d: 0.09, s: 0.12 }], ['sine', 0.9]], a: 0.002, d: 0.3, s: 0.6, r: 0.03 }), donk: q => ({ L: [['fm', 1.4, 0, { r: q.pick([1, 2]), i: q.R(2, 4), d: q.R(0.025, 0.06), s: 0.08 }], ['sine', 0.8]], a: 0.002, d: 0.15, s: 0.6, r: 0.02 }),
  reese: q => ({ L: [['sawtooth', 0.8, 0, -13], ['sawtooth', 0.8, 0, 13], ['sine', 1.5]], f: q.R(380, 800), env: 0.5, fd: 0.3, q: 2, a: 0.006, d: 0.3, s: 0.95, r: 0.03, glide: 0.03 }), grind: q => ({ L: [['fm', 0.9, 0, { r: q.pick([0.5, 1.5, 0.25]), i: q.R(4, 8), d: 0.2, s: 0.6 }], ['sawtooth', 0.6], ['sine', 1.3, 0, 0, 1]], f: q.R(700, 1500), env: 2, fd: 0.09, q: q.R(3, 9), a: 0.002, d: 0.15, s: 0.8, r: 0.014 }),
  crush: q => ({ L: [['sine', 1.5, 0, 0, 1], ['noise', 1], ['sawtooth', 0.7]], f: q.R(220, 420), q: 4, a: 0.012, d: 0.1, s: 0.7, r: 0.02 }), rumble: q => ({ L: [['sine', 1.9], ['noise', 0.55]], f: q.R(110, 170), a: 0.018, d: 0.1, s: 0.55, r: 0.03 }),
  neuro: q => ({ L: [['sawtooth', 0.8, 0, -24], ['sawtooth', 0.8, 0, 24], ['fm', 0.7, 0, { r: 0.5, i: q.R(3, 6), d: 0.3, s: 0.6 }], ['sine', 1.1, 0, 0, 1]], vow: q.pick([[0, 3, 4], [1, 4], [0, 1, 4]]), a: 0.004, s: 0.95, d: 0.2, r: 0.02 }), wob: q => ({ L: [['sawtooth', 0.8, 0, -9], ['square', 0.6, 0, 9], ['sine', 1.1, 0, 0, 1]], f: q.R(360, 560), q: q.R(5, 9), a: 0.004, d: 0.2, s: 1, r: 0.02, wob: 2600 }),
  // odds and ends
  morse: q => ({ L: [['sine', 1], ['triangle', 0.15]], a: 0.003, s: 1, r: 0.006 }), wall: q => ({ L: [['pulse', 0.8], ['strings', 0.7]], f: 420, a: 0.01, s: 0.8, d: 0.3, r: 0.12 }), hand: q => ({ L: [['glass', 1], ['strings', 0.35]], a: 1.8, s: 1, r: 2.2 }), high: q => ({ L: [[q.pick(['strings', 'choir', 'reed']), 1]], f: 5200, a: 0.12, s: 1, r: 0.3, vib: 8, vr: 5 }),
};
// the modelled instruments are played from recordings of single notes: one every four semitones, and three strengths, of which a track uses two
for (const [k, m] of Object.entries(MADE)) PATCH[k] = q => ({ L: [['m:' + k, 1], ...(m.with || [])], a: m.a, d: m.d || 0.25, s: m.s || 1, r: m.r });
const STEP = 4, zone = (m, k) => { const o = MADE[k] || { lo: 40, hi: 84 }; return clamp(Math.round(m / STEP) * STEP, o.lo, o.hi); };
// measured: what each instrument needs to be as loud as the others of its kind
const LEVEL = { sub: 0.88, moog: 1.03, saw: 1, square8: 1.2, eight: 0.81, log: 1.08, fmbass: 1.41, donk: 1.52, reese: 0.71, grind: 0.93, crush: 0.99, rumble: 1.09, neuro: 1.25, wob: 0.81, pianochd: 0.95, harpch: 1.45, sawstab: 1.22, wide: 0.94, dubstab: 3.28, ravestab: 1.11, stringstab: 1.02, brassstab: 1.29, chipstab: 2, pluckch: 1.18, clank: 1.07, padS: 1, padC: 0.93, padG: 0.98, padW: 1.12, padD: 1.02, padO: 1.02, padN: 0.84, padX: 0.96, hand: 1.01, supersaw: 1, pluck: 1.25, hoover: 1, square: 1.05, talk: 1.59, metal: 1.09, scream: 0.74, screech: 3.02, drill: 0.66, siren: 0.82, reesel: 1.01, brass: 1.1, chip: 1.25, blip: 2.2, theremin: 0.93, flute: 0.85, whistle: 0.84, ep: 1.18, piano: 1.07, bell: 0.95, kalimba: 0.79, marimba: 0.85, musicbox: 0.64, churchbell: 0.71, harp: 0.93, skin: 0.81, glassharp: 0.89, strings: 0.93, voices: 1.05, organ: 1.02, morse: 0.98, wall: 1.19, high: 0.96 };
const dflt = { f: 15000, env: 0, fa: 0.002, fd: 0.15, q: 0, kt: 0, a: 0.003, d: 0.25, s: 1, r: 0.05, vib: 0, vr: 5.4, glide: 0, wob: 0 }, LOGS = new Set(['f', 'fa', 'fd', 'a', 'd', 'r', 'vr']);
function cross(A, B, x) {                          // the child of two instruments: both bodies, one envelope and one filter between them
  if (x <= 0.02) return A; if (x >= 0.98) return B; const o = { L: [...A.L.map(l => [l[0], l[1] * Math.sqrt(1 - x), l[2] || 0, l[3] || 0, l[4]]), ...B.L.map(l => [l[0], l[1] * Math.sqrt(x), l[2] || 0, l[3] || 0, l[4]])].sort((p, q) => q[1] - p[1]).slice(0, 4) };
  for (const k in dflt) { const a = A[k] ?? dflt[k], b = B[k] ?? dflt[k]; o[k] = LOGS.has(k) ? Math.exp(lerp(Math.log(a), Math.log(b), x)) : lerp(a, b, x); }
  const main = x < 0.5 ? A : B, other = x < 0.5 ? B : A; o.ft = main.ft; if (main.vow || other.vow && Math.abs(x - 0.5) < 0.2) o.vow = main.vow || other.vow; if (main.bend) o.bend = main.bend; o.lvl = lerp(A.lvl ?? 1, B.lvl ?? 1, x); return o;
}

// ---------- the sound of a track: its instruments, its drums, and the list of what the workshop must make for it
const PARTS = {                                    // level, low cut, echo send, hall send, compressor
  bass: [0.78, 26, 0, 0.02], acid: [0.8, 105, 0.16, 0.06, 1], acid2: [0.6, 210, 0.24, 0.12, 1], chord: [0.62, 170, 0.18, 0.24, 1], pad: [0.6, 130, 0.04, 0.34], arp: [0.5, 240, 0.34, 0.22], lead: [0.7, 160, 0.22, 0.22, 1], lead2: [0.46, 200, 0.3, 0.32], soft: [0.62, 130, 0.32, 0.5], high: [0.4, 300, 0.2, 0.45],
  bell: [0.44, 220, 0.3, 0.42], vox: [0.76, 170, 0.28, 0.26, 1], song: [0.95, 150, 0.14, 0.16, 1], tuned: [0.6, 60, 0.14, 0.18], morse: [0.24, 400, 0.3, 0.2], wall: [0.55, 60, 0, 0.35], hand: [0.36, 120, 0.1, 0.6], tex: [1.05, 60, 0, 0.12],
};
const PUMPED = { bass: 1, chord: 1, pad: 1, tex: 0.5 }, HARD = { bass: g => g.bdr, lead: g => ramp(g.hrd, 0.3, 1.1), lead2: g => ramp(g.hrd, 0.4, 1.2) * 0.7, chord: g => ramp(g.hrd, 0.45, 1.1) * 0.7, arp: g => ramp(g.hrd, 0.6, 1.2) * 0.5, vox: g => ramp(g.hrd, 0.5, 1.2) * 0.5 };
function voiceOf(t) {
  if (t.snd) return t.snd; const { C, g } = t, S = t.snd = { P: {}, sd: hash(t.key('sound')), make: hash(C.al.c.s.sound + '/make') % 100000, split: {}, force: t.e < 0.42 ? [0, 0.5] : [0.5, 1] }, q = rng(t.key('sound'), 'patch'), bright = Math.pow(2, (g.brt - 0.5) * 1.5);
  const born = (c, key) => { const z = rng(t.key('sound'), 'born', key), A = PATCH[c.a](z), B = c.b === c.a ? A : PATCH[c.b](z); A.lvl = (A.lvl ?? 1) * (LEVEL[c.a] ?? 1); if (B !== A) B.lvl = (B.lvl ?? 1) * (LEVEL[c.b] ?? 1); return cross(A, B, c.x); }, K = C.cast, one = n => ({ a: n, b: n, x: 0 });
  const bells = g.hrd > 0.6 ? ['blip', 'glassharp', 'musicbox'] : ['bell', 'musicbox', 'kalimba', 'glassharp', 'marimba', 'churchbell', 'harp2', 'celesta', 'glock', 'vibes', 'tubular', 'handpan', 'bowl', 'santur'];
  const cast = { ...K, bell: one(t.treat === 'bells' || t.idea === 'ringing' ? q.pick(['churchbell', 'musicbox', 'bell', 'churchbell']) : q.pick(bells)), high: one('high'), tuned: one(g.prk < 0.34 ? 'skin' : g.prk < 0.62 ? 'marimba' : 'blip'), morse: one('morse'), wall: one('wall'), hand: one('hand') };
  for (const k in PARTS) if (cast[k] && k !== 'tex') { const p = { ...born(cast[k], k) }; if (k !== 'bass' && p.f && p.f < 14000) p.f *= bright; if (k !== 'bass' && k !== 'pad' && !p.f && g.brt < 0.42 && p.L[0][0].startsWith('m:')) p.f = 15000 * Math.pow(2, (g.brt - 0.5) * 3); if (k === 'pad') { p.f = (p.f || 6000) * Math.pow(2, (g.padb - 0.45) * 2.2); p.a *= 0.6 + g.siz; } if (k === 'bass' && p.f) p.f *= Math.pow(2, (g.bto - 0.4) * 1.4); if (g.bwb > 0.3 && k === 'bass' && !p.wob) p.wob = 0; S.P[k] = p; }
  const z = rng(t.key('sound'), 'bred'), SP = ['strings', 'choir', 'ooh', 'glass', 'drone', 'breath', 'reed', 'organ', 'hollow', 'comb']; S.bred = { a: z.pick(SP), b: z.pick(SP), x: +z.R(0.25, 0.75).toFixed(2), wide: +z.R(0.6, 2.4).toFixed(2), bump: Math.round(z.R(400, 2600)), stretch: z.chance(0.4) ? +(z.R(0.00005, 0.0009)).toFixed(6) : 0 };
  const lo = fold(t.root, 28), f0 = mtof(lo > 35 ? lo - 5 : lo), r3 = x => Math.round(x * 1000) / 1000, ring = [[t.sty.a, 1 - (t.sty.t0 + t.sty.t1) / 2], [t.sty.b, (t.sty.t0 + t.sty.t1) / 2]].reduce((s, [k, w]) => s + (k === 'industrial' ? w : 0), 0);
  S.kit = { f0: r3(f0), ring: r3(clamp(ring, 0, 1)) }; for (const k of ['kdec', 'kdrv', 'kpt', 'snt', 'crs', 'tap', 'crm', 'met', 'brt', 'hdec', 'prk']) S.kit[k] = r3(g[k]);
  const w = clamp(lerp(0.7, 7.5, Math.pow(clamp(g.siz, 0, 1.3), 1.25)), 0.7, 8.5); S.room = [r3(w), r3(w * 0.235), r3(lerp(2.2, 0.7, clamp(g.siz, 0, 1))), 0.02]; S.waits = w > 1.1 ? WAITS.map(x => r3(x * lerp(0.24, 0.5, ramp(w, 1.1, 7)))) : null;
  return S;
}
const DRUMS = ['kick', 'snare', 'clap', 'hat', 'hat2', 'open', 'ride', 'shaker', 'tom', 'rim', 'zap'], YELLS = 2;
const drumArgs = (S, name, i) => i === undefined ? [name, S.kit] : [name, S.kit, i];
function shopping(t, rate) {                       // everything the workshop must have ready before this track can play
  if (t.shop && t.shop.rate === rate) return t.shop; const S = voiceOf(t), list = [], seen = new Set(), add = (fn, seed, args, now) => { const k = Bank.key(fn, seed, args); if (!seen.has(k)) { seen.add(k); list.push([fn, seed, args, now]); } }, lohi = {}, used = new Set(), notes = {};
  for (const e of t.ev) { used.add(e.p); if (e.p === 'hat' && e.k) used.add('hat2'); if (e.n === null || e.n === undefined) { if (e.p === 'perc' || e.p === 'dirt' || e.p === 'brk' || e.p === 'shout') used.add(e.p + e.k); continue; } (notes[e.p] || (notes[e.p] = [])).push(e); const a = lohi[e.p] || (lohi[e.p] = [200, 0]); for (const n of Array.isArray(e.n) ? e.n : [e.n]) { if (n < a[0]) a[0] = n; if (n > a[1]) a[1] = n; } }
  used.add('kick'); for (const d of DRUMS) if (used.has(d)) add('drum', S.sd + DRUMS.indexOf(d), drumArgs(S, d), true); for (const [d, n] of [['perc', 4], ['dirt', 3], ['brk', 5], ['shout', YELLS]]) for (let i = 0; i < n; i++) if (used.has(d + i)) add('drum', S.sd + 50 + i, drumArgs(S, d, i), true);
  add('drum', 7, ['crash'], true); add('drum', 7, ['boom'], true); add('noise', 5, [3], true); add('room', 11, hallArgs(S, rate), true); add('room', 12, [...ROOM, rate], true);
  for (const p in notes) { const v = notes[p].map(e => e.v).sort((x, y) => x - y); S.split[p] = v[v.length >> 1] - 1e-6; }
  for (const p in S.P) if (used.has(p) && lohi[p]) for (const l of S.P[p].L) if (l[0].startsWith('m:')) for (const e of notes[p]) for (const n of Array.isArray(e.n) ? e.n : [e.n]) add(...made(S, l[0].slice(2), n + (l[2] || 0), e.v >= S.split[p])); else if (BUFS.has(l[0]) || l[0].startsWith('smp:') || l[0] === 'bred') for (const b of BASES) if (b >= near(lohi[p][0] + (l[2] || 0)) && b <= near(lohi[p][1] + (l[2] || 0))) add(...source(S, l[0], b));
  if (used.has('fx')) for (const b of [45, 57, 69]) add('wave', 0, ['supersaw', b]); if (used.has('vox')) for (const e of notes.vox) add('word', S.make, [e.y, zone(e.n), S.make]);
  for (const e of t.ev) if (e.p === 'tex' || e.p === 'call') add(...sky(t, e)); else if (e.p === 'song') add(...ALBUM.lineOf(e)); list.rate = rate; return t.shop = list;
}
const sky = (t, e) => { const P = t.place, root = fold(t.root, 45), seed = hash(t.key('weather') + P.id + e.p + e.k) & 0x3fffffff; return e.p === 'tex' ? ['sky', seed, [e.k ? P.more : P.bed, root, P.len[e.k]]] : ['call', seed, [P.calls[e.k], root, 0.45]]; };      // the bed or the detail of the place a track is in, or something called out there
const made = (S, k, n, strong) => { const f = S.force[strong ? 1 : 0]; return ['inst', S.make + Math.round(f * 2), [k, zone(n, k), f, S.make]]; };
const source = (S, w, base) => w === 'bred' ? ['bred', 2, [S.bred, base]] : w.startsWith('smp:') ? ['smp', 1, [w.slice(4), base]] : ['wave', 0, [w, base]];
const stock = (t, rate, rush) => Promise.all(shopping(t, rate).map(([fn, s, a]) => Bank.need(fn, s, a, rush)).filter(Boolean)), stocked = (t, rate) => shopping(t, rate).every(([fn, s, a]) => Bank.got.has(Bank.key(fn, s, a)));

// ---------- building blocks
const inside = (b, p) => { if (p <= 0) return 0; const [x, y] = b.tie || [0, 0]; return y && p > x ? x + (p - x) % (y - x) : Math.min(p, b.duration); };      // where in a recording a note is, that began p seconds ago
const curve = fn => { const n = 2049, c = new Float32Array(n); for (let i = 0; i < n; i++) c[i] = fn(i / (n - 1) * 2 - 1); return c; };
const CURVES = { hard: curve(x => { const y = clamp(5 * x + 0.12, -1, 1); return 0.75 * y + 0.25 * Math.sin(4.2 * y); }), tanh: curve(x => Math.tanh(4 * x)), fold: curve(x => Math.sin(5 * x) * 0.9), clip: curve(x => clamp(3.2 * x, -0.8, 0.8) + 0.1 * Math.tanh(9 * x)), master: curve(x => { const a = Math.abs(x) * 1.4; return Math.sign(x) * (a < 0.7 ? a : 0.7 + 0.28 * Math.tanh((a - 0.7) / 0.28)); }), warm: curve(x => Math.tanh(1.6 * x) / 1.15) };
const VOWELS = [[730, 1090, 2440], [530, 1840, 2480], [300, 2290, 3010], [570, 840, 2410], [330, 870, 2240]];
const waves = new WeakMap();
function periodic(ctx, name) {
  let m = waves.get(ctx); if (!m) waves.set(ctx, m = {}); if (m[name]) return m[name]; const n = 40, re = new Float32Array(n), im = new Float32Array(n); if (WAVE[name]) WAVE[name].forEach((a, i) => { im[i + 1] = a; }); else { const duty = name === 'pw:chip25' ? 0.25 : 0.125; for (let h = 1; h < n; h++) im[h] = 2 / (h * Math.PI) * Math.sin(Math.PI * h * duty); } return m[name] = ctx.createPeriodicWave(re, im);
}
const nodes = ctx => ({
  g: v => { const n = ctx.createGain(); n.gain.value = v; return n; },
  bq: (type, f, q, fast) => { const n = ctx.createBiquadFilter(); n.type = type; n.frequency.value = f; if (q !== undefined) n.Q.value = q; if (!fast && 'automationRate' in n.frequency) for (const p of [n.frequency, n.detune, n.Q, n.gain]) p.automationRate = 'k-rate'; return n; },
  pan: p => { const n = ctx.createStereoPanner(); n.pan.value = clamp(p, -1, 1); return n; }, shape: c => { const n = ctx.createWaveShaper(); n.curve = c; return n; },
  comp: (th, ratio, att, rel, knee = 6) => { const c = ctx.createDynamicsCompressor(); c.threshold.value = th; c.ratio.value = ratio; c.attack.value = att; c.release.value = rel; c.knee.value = knee; return c; },
  lfo: (f, at) => { const o = ctx.createOscillator(), a = TAU * ((f * at) % 1); o.setPeriodicWave(ctx.createPeriodicWave(new Float32Array([0, Math.sin(a)]), new Float32Array([0, Math.cos(a)]), { disableNormalization: true })); o.frequency.value = f; return o; },
  osc: (type, f) => { const o = ctx.createOscillator(); if (type.startsWith('pw:')) o.setPeriodicWave(periodic(ctx, type)); else o.type = type; o.frequency.value = f; return o; },
});
function master(ctx) {                             // the last stage: glue, limiter, soft clip
  const { g, comp, shape } = nodes(ctx), M = { in: g(0.8), heat: g(0.9), out: g(1), vol: g(1) }; M.in.connect(comp(-12, 2, 0.02, 0.16, 12)).connect(comp(-3, 16, 0.001, 0.07, 2)).connect(M.heat).connect(shape(CURVES.master)).connect(M.vol).connect(M.out); return M;
}

// ---------- the hall
// A hall that rings for eight seconds is far too much arithmetic for a phone when it is done by convolution, the usual way: it was
// more than half of all the work. So only the first moments are a room made of noise. After that eight delays pass the sound among
// themselves. Every pass goes through a matrix that spreads each delay evenly over all of them, and the room hands its power over
// to them at just the moments when they come in, so the whole still fades like one long noise, and costs a fifth.
const ROOM = [0.6, 0.16, 2.5, 0.006], WAITS = [0.3137, 0.4211, 0.5179, 0.6043, 0.7027, 0.8011, 0.9067, 1], hallArgs = (S, rate) => [...S.room, rate, ...(S.waits ? [S.waits] : [])];
const FLIP = [[1, 1, 1, -1, 1, 1, -1, 1], [1, -1, 1, 1, 1, -1, -1, -1], [1, 1, 1, -1, -1, -1, -1, 1], [1, 1, -1, 1, -1, -1, 1, -1]];      // signs: in left, in right, out left, out right. The last two are at right angles to the first four rows of the matrix, so that no short delay can be heard repeating the tail
function space(N, S, from, to) {
  const { g } = N, ctx = to.context, hc = ctx.createConvolver(); hc.normalize = false; hc.buffer = Bank.get('room', 11, hallArgs(S, ctx.sampleRate)); const [sec, dec, dark] = S.room, a = t => Math.exp(-t * dark) * 0.75 + 0.06; let p = 0; for (let i = 0; i < 200; i++) { const t = (i + 0.5) / 200 * sec; p += Math.exp(-2 * t / dec) / (3 * (2 - a(t))) / 200; }
  const level = g(0.00125 / Math.sqrt(p) * SR / ctx.sampleRate); from.connect(hc).connect(level).connect(to); if (!S.waits) return;      // as loud as the whole room would be, had the browser been left to set it
  const n = 8, k = 1 / Math.sqrt(n), split = (ch, src) => { const s = ctx.createChannelSplitter(ch); src.connect(s); return s; }, t1 = 0.25, t2 = Math.min(sec * 0.8, t1 + 2.2 / dark), turn = 10 * Math.log10(a(t1) / a(t2)) / (t2 - t1), low = -8.686 / dec + 0.67 * turn, high = -8.686 / dec - 1.09 * turn;      // how fast lows and highs fade, in decibels a second, fitted to the whole room
  const joint = ctx.createChannelMerger(n), hub = g(1); hub.channelCount = n; hub.channelCountMode = 'explicit'; hub.channelInterpretation = 'discrete'; const ways = split(n, joint.connect(hub)), ears = split(2, level), feed = [0, 1].map(c => [k, -k].map(v => { const x = g(1.2 * v); ears.connect(x, c); return x; })), back = S.waits.map((_, i) => [k, -k].map(v => { const x = g(v); ways.connect(x, i); return x; }));
  S.waits.forEach((w, i) => { const d = ctx.createDelay(1), f = ctx.createBiquadFilter(), v = g(Math.pow(10, low * w / 20)); d.delayTime.value = w; f.type = 'highshelf'; f.frequency.value = 2200; f.gain.value = (high - low) * w; for (const c of [0, 1]) feed[c][FLIP[c][i] > 0 ? 0 : 1].connect(d); back.forEach((b, j) => { let p = i & j, s = 0; while (p) { s ^= p & 1; p >>= 1; } b[s].connect(d); }); d.connect(v).connect(f).connect(joint, 0, i); });
  const out = ctx.createChannelMerger(2); for (const c of [0, 1]) { const sum = g(Math.SQRT1_2); FLIP[2 + c].forEach((s, i) => { const x = g(s); ways.connect(x, i); x.connect(sum); }); sum.connect(out, 0, c); } out.connect(to);      // all sound leaves the ring at one place, so that the browser always closes it at the same one and a file comes out the same every time
}

// ---------- the mixing desk of one track
const FADERS = ['kick', 'drums', 'bass', 'acid', 'chords', 'pads', 'arps', 'lead', 'song', 'voices', 'effects', 'space'], FADER = { bass: 'bass', acid: 'acid', acid2: 'acid', chord: 'chords', pad: 'pads', arp: 'arps', lead: 'lead', lead2: 'lead', soft: 'lead', high: 'lead', bell: 'arps', song: 'song', vox: 'voices', tuned: 'drums', morse: 'effects', wall: 'effects', hand: 'pads', tex: 'effects' };
class Rig {
  constructor(eng, t, from) {
    this.eng = eng; this.t = t; this.S = voiceOf(t); const ctx = this.ctx = eng.ctx, N = this.N = nodes(ctx), { g, bq, pan, shape, comp } = N, G = t.g, fad = eng.faders; this.live = new Set(); this.user = {}; for (const f of FADERS) (this.user[f] = []); this.st = {}; this.i = 0; this.li = {}; this.duckAt = -1; this.last = {};
    const used = new Set(t.ev.map(e => e.p)), u = (name, v = 1) => { const n = g(v * (fad[name] ?? 1)); this.user[name].push([n, v]); return n; };
    // dry sound goes through dryG (which the drop's silence closes), echoes do not; both go through the build's high-pass, the width and the tape
    this.out = g(0); this.trim = g(t.trim || 1); this.fx = u('effects'); this.mix = g(1); this.hp = bq('highpass', 20, 0); this.lp = bq('lowpass', 20000, 0); this.low = bq('lowshelf', 105); this.top = bq('highshelf', 5200); this.dryG = g(1); this.music = g(1); const air = bq('highshelf', 2600); air.gain.value = 3 + 2.5 * (G.brt - 0.5); this.music.connect(air).connect(this.dryG); this.dryG.connect(this.mix);
    const sp = ctx.createChannelSplitter(2), mg = ctx.createChannelMerger(2), W = this.W = [[0, 0], [1, 1], [0, 1], [1, 0]].map(([a, b]) => { const x = g(a === b ? 1 : 0); sp.connect(x, a); x.connect(mg, 0, b); return x; }), wi = g(1); wi.channelCount = 2; wi.channelCountMode = 'explicit'; this.mix.connect(this.hp).connect(this.lp).connect(this.low).connect(this.top).connect(wi).connect(sp); let end = mg; this.wide = clamp(G.wid * 1.3, 0, 1.45);
    if (G.crm > 0.12) { const wet = g(clamp(G.crm * 0.75, 0, 0.9)), dry = g(1 - clamp(G.crm * 0.6, 0, 0.75)), sum = g(1), q = Math.pow(2, lerp(6.5, 2.6, clamp(G.crm, 0, 1.2) / 1.2)); end.connect(dry).connect(sum); end.connect(shape(curve(x => Math.round(x * q) / q))).connect(bq('lowpass', lerp(12000, 5200, clamp(G.crm, 0, 1)), 0)).connect(wet).connect(sum); end = sum; }
    if (G.tap > 0.12) { const d = ctx.createDelay(0.1), k = clamp(G.tap, 0, 1.4); d.delayTime.value = 0.02; for (const [f, a] of [[0.47, 0.0021], [0.83, 0.0009], [6.1, 0.00011]]) { const l = N.lfo(f, ctx.currentTime - eng.t0), x = g(a * k); l.connect(x).connect(d.delayTime); l.start(); this.live.add(l); } end.connect(d).connect(shape(CURVES.warm)).connect(bq('lowpass', lerp(16000, 4600, clamp(k, 0, 1)), 0)).connect(sum1(this)); end = this.sum1; }
    end.connect(this.trim); this.fx.connect(this.trim); this.trim.connect(this.out).connect(eng.dest);
    this.duck = g(1); this.duck.connect(this.music); this.duckS = g(1); this.duckS.connect(this.music); this.wet = u('space'); this.wetDuck = g(1); this.wet.connect(this.wetDuck).connect(this.mix);
    // echo: ping-pong, in time with the track. Each side is a loop of its own with one way out: with two, the browser may put its small extra delay in either half, and a file would differ from one rendering to the next
    const beat = t.d[Math.floor(t.bars / 2)], z = rng(t.key('sound'), 'echo'), dt = beat * z.pick(t.n === 16 ? [3, 3, 3, 4, 2, 6, 5] : [2, 3, 4, 7]); this.dfb0 = clamp(0.28 + G.dfb * 0.4, 0.1, 0.82); this.delay = g(1); this.dt = clamp(dt, 0.08, 1.2);
    const dk = lerp(5600, 2600, clamp(G.dly - 0.3, 0, 1)), dout = g(0.8), send = this.delay.connect(bq('highpass', 340, 0)), wait = x => { const d = ctx.createDelay(2.5); d.delayTime.value = x; return d; }; dout.connect(this.wet);
    this.fbs = [-1, 1].map(side => { const sum = g(1), fb = g(this.dfb0), first = send.connect(wait(side < 0 ? this.dt : 2 * this.dt)); (side < 0 ? first : first.connect(bq('lowpass', dk, 0))).connect(sum); sum.connect(wait(2 * this.dt)).connect(bq('lowpass', dk, 0)).connect(bq('lowpass', dk, 0)).connect(fb).connect(sum); sum.connect(pan(0.8 * side * Math.min(1, G.wid + 0.2))).connect(dout); return fb; });
    this.hall = g(1); this.hr0 = 0.2 + 0.5 * clamp(G.vrb, 0, 1.3); this.hallRet = g(this.hr0); space(N, this.S, this.hall.connect(bq('highpass', 220, 0)), this.hallRet); this.hallRet.connect(this.wet); dout.connect(g(0.25)).connect(this.hall);
    this.room = g(1); const rc = ctx.createConvolver(); rc.buffer = Bank.get('room', 12, [...ROOM, ctx.sampleRate]); this.room.connect(bq('highpass', 320, 0)).connect(rc).connect(g(0.49 + 0.98 * G.drm)).connect(this.dryG);
    if (used.has('song')) this.give = [this.duck, this.duckS].map(d => { const x = g(1), f = bq('peaking', 2300, 0.6); x.connect(f).connect(d); return { x, f, k: 1 }; }).concat((() => { const x = g(1), f = bq('peaking', 3200, 0.5); x.connect(f); return { x, f, k: lerp(0.45, 0.75, ramp(G.brk, 0.3, 1)) }; })());      // whoever plays where the singer sings steps back, most of all from the place where words are understood
    this.kickBus = u('kick', 0.62 * (1 - 0.24 * ramp(G.kdrv, 0.5, 0.85)) * (1 + 0.14 * ramp(G.joy, 0.3, 0.9))); this.kickBus.connect(this.dryG); this.drums = u('drums', 0.9); this.drums.connect(comp(-14, 3, 0.008, 0.1)).connect(g(0.8)).connect(this.give ? this.give[2].x : this.dryG); if (this.give) this.give[2].f.connect(this.dryG);
    if (used.has('brk')) { this.brk = u('drums', 0.72); const d = g(1 + 1.6 * G.crs); this.brk.connect(bq('highpass', 55, 0)).connect(d).connect(comp(-20, 5, 0.004, 0.09, 8)).connect(shape(CURVES.warm)).connect(g(0.85)).connect(this.give ? this.give[2].x : this.dryG); }
    if (G.crs > 0.3) { const c = g(2.2); this.drums.connect(c); this.kickBus.connect(g(0.5)).connect(c); c.connect(shape(CURVES.hard)).connect(bq('highpass', 160, 0)).connect(bq('lowpass', 9000, 0)).connect(g(0.15 * ramp(G.crs, 0.3, 1.1))).connect(this.give ? this.give[2].x : this.dryG); }
    for (const p of used) if (PARTS[p]) this.strip(p, u);
    this.noise = Bank.get('noise', 5, [3]); if (this.st.acid) this.v1 = this.make303(this.st.acid, 0.11, 1, 'acid', from); if (this.st.acid2) this.v2 = this.make303(this.st.acid2, 0.17, 2, 'acid2', from);
    this.fade(from); this.seek(from);
  }
  strip(p, u) {
    const { g, bq, shape, comp } = this.N, G = this.t.g, [lvl, hp, dly, hall, cp] = PARTS[p], s = this.st[p] = { in: g(1) }, dest = this.give && !['song', 'bass', 'vox', 'tuned'].includes(p) ? this.give[PUMPED[p] ? 0 : 1].x : PUMPED[p] ? this.duck : this.duckS; let n = s.in.connect(bq('highpass', hp, 0)); const grit = HARD[p] ? clamp(HARD[p](G), 0, 1.3) : 0;
    if (grit > 0.06) { const dry = g(1 - 0.5 * Math.min(1, grit)), sum = g(1), low = p === 'bass' ? 120 : 160; n.connect(dry).connect(sum); n.connect(bq('highpass', low, 0)).connect(g(0.6 + 3.4 * grit)).connect(shape(CURVES.hard)).connect(bq('lowpass', 8200, 0)).connect(g(0.19 * grit)).connect(sum); n = sum; }
    if (p === 'song') { const a = bq('peaking', 2700, 0.7), b = bq('peaking', 420, 0.9); a.gain.value = 3.5; b.gain.value = -2.5; n = n.connect(b).connect(a); } if (cp) n = n.connect(comp(-24, 4, 0.004, 0.14, 10)); const f = u(FADER[p], lvl); n.connect(f); f.connect(p === 'morse' || p === 'hand' ? this.music : dest); s.out = f; const ds = dly * (0.3 + 1.5 * G.dly), hs = hall * (0.35 + 1.4 * G.vrb); if (ds > 0.01) f.connect(g(ds)).connect(this.delay); if (hs > 0.01) f.connect(g(hs)).connect(this.hall);
  }
  make303(st, rate, which, part, from) {
    const { g, bq, pan, shape, osc } = this.N, ctx = this.ctx, G = this.t.g, q = rng(this.t.key('sound'), '303', which), v = { lastF: 110, heat: 0 }, E = entry(this.t.ev, part, from), on = (o, t) => { t ? o.start(t) : o.start(); this.live.add(o); return o; }, sq = q.pick([0, 0, 1, 0.3]);
    v.lastF = E.to; v.saw = on(osc('sawtooth', E.now), this.at(E.t)); v.sq = on(osc('square', E.now), this.at(E.t)); if (E.end) for (const { frequency: p } of [v.saw, v.sq]) { p.setValueAtTime(E.now, this.at(from)); p.exponentialRampToValueAtTime(E.to, this.at(E.end)); } const m = g(1); v.saw.connect(g(0.6 * (1 - sq))).connect(m); v.sq.connect(g(0.42 * sq)).connect(m); v.f1 = bq('lowpass', 0, 12, true); v.f2 = bq('lowpass', 0, 0, true); v.cf = ctx.createConstantSource(); v.cf.offset.value = 300; on(v.cf); v.cf.connect(v.f1.frequency); v.cf.connect(g(1.6)).connect(v.f2.frequency); v.vca = g(0); m.connect(v.f1).connect(v.f2).connect(v.vca);
    const drv = clamp(0.12 + 0.7 * G.acq * 0.6 + 0.5 * ramp(G.hrd, 0.2, 1), 0.12, 1.3), pre = g(drv), eq = bq('peaking', q.R(900, 2600), 1.2); eq.gain.value = q.R(2, 8); v.vca.connect(pre).connect(shape(CURVES[G.acq > 0.85 ? q.pick(['clip', 'fold', 'clip']) : q.pick(['tanh', 'tanh', 'fold'])])).connect(g(0.42)).connect(eq); const p = pan(0); eq.connect(p).connect(st.in); const l = on(this.N.lfo(rate, ctx.currentTime - this.eng.t0)); l.connect(g(0.35 * G.wid)).connect(p.pan);
    v.c = { cut: q.R(260, 520) * Math.pow(2, (G.brt - 0.5) * 1.2), res: 9 + 13 * clamp(G.acq, 0, 1.2) + q.R(-2, 2), env: q.R(2.4, 5), dec: q.R(0.1, 0.26) }; return v;
  }
  acid(v, t, e) {
    const d = e.d, f = mtof(e.n), glide = Math.min(0.07, d * 0.6), c = v.c, acc = e.acc, a = v.vca.gain; for (const o of [v.saw, v.sq]) { const p = o.frequency; if (e.sl) { p.setValueAtTime(v.lastF, t); p.exponentialRampToValueAtTime(f, t + glide); } else p.setValueAtTime(f, t); } v.lastF = f;
    if (!e.sl || t > (v.end || 0) + 0.03) { a.setTargetAtTime((acc ? 0.95 : 0.62) * e.v, t, 0.0015); a.setTargetAtTime((acc ? 0.5 : 0.36) * e.v, t + 0.02, 0.14); } a.setTargetAtTime(0, t + d, 0.008); v.end = t + d; v.heat = acc ? Math.min(1, v.heat + 0.4) : v.heat * 0.6;
    if (!e.sl || acc) { const base = clamp(c.cut * e.o, 90, 7000), peak = Math.min(12000, base * (1 + c.env * (acc ? 1.3 + v.heat : 0.8))), cf = v.cf.offset; cf.setTargetAtTime(peak, t, 0.002); cf.setTargetAtTime(base, t + 0.01, c.dec * (acc ? 0.6 : 1)); } v.f1.Q.setTargetAtTime(clamp(c.res + (acc ? 4 : 0), 2, 27), t, 0.01);
  }
  keep(src, ends) { this.live.add(src); src.onended = () => { this.live.delete(src); for (const n of ends) n.disconnect(); }; }      // a finished note is unplugged at once, or the audio thread goes on computing its silence
  shot(buf, t, v, o = {}) {
    if (!buf) return; const { g, bq, pan } = this.N, s = this.ctx.createBufferSource(), a = g(v); s.buffer = buf; s.playbackRate.value = o.r || 1; let n = s.connect(a); if (o.hp) n = n.connect(bq('highpass', o.hp, 0)); if (o.pan) n = n.connect(pan(o.pan)); const ends = [n], send = (x, to) => { const e = g(x); n.connect(e).connect(to); ends.push(e); };
    n.connect(o.bus || this.drums); if (o.room > 0.02) send(o.room, this.room); if (o.hall > 0.02) send(o.hall, this.hall); if (o.dly > 0.02) send(o.dly, this.delay); this.keep(s, ends); s.start(t);
  }
  drum(name, i) { const S = this.S; return Bank.get('drum', i === undefined ? S.sd + DRUMS.indexOf(name) : S.sd + 50 + i, drumArgs(S, name, i)); }
  pump(t, amt) { const k = clamp(this.t.d[0] / 0.11, 0.6, 1.7) * (0.8 + 0.5 * this.t.g.pmp), pm = clamp(this.t.g.pmp, 0, 1.15); for (const [n, lo, tau] of [[this.duck, 1 - 0.86 * pm, 0.075], [this.duckS, 1 - 0.46 * pm, 0.06], [this.wetDuck, 1 - 0.62 * pm, 0.1]]) { const p = n.gain; p.cancelScheduledValues(t); p.setTargetAtTime(clamp(1 - (1 - lo) * amt, 0.02, 1), t, 0.004); p.setTargetAtTime(1, t + 0.045 * k, tau * k); } }
  play(st, p, t, ns, dur, vel, o = {}) {           // one voice, or one chord sharing a filter
    const ctx = this.ctx, { g, bq, pan, osc } = this.N, S = this.S, many = ns.length, slow = f => o.late ? this.N.lfo(f, o.late) : osc('sine', f), amp = g(0), a = Math.min(p.a || 0.003, dur * 0.7), rel = p.r || 0.05, at = Math.round((o.at || 0) * 1000) / 1000, late = o.late || 0, end = t + dur, off = end + rel * 6, lvl = vel * (p.lvl || 1) / Math.pow(many, 0.62), src = [], bends = [], ends = [amp], midi = ns[0];
    amp.gain.setValueAtTime(0, t); amp.gain.linearRampToValueAtTime(lvl, t + a); if (p.s < 1) amp.gain.setTargetAtTime(lvl * p.s, t + a, p.d || 0.2); amp.gain.setTargetAtTime(0, end, rel); let head = amp;
    if (p.vow) { const z = hash(this.t.i + '/' + Math.round(at * 1000)), w0 = VOWELS[p.vow[z % p.vow.length]], w1 = VOWELS[p.vow[(z >>> 5) % p.vow.length]], body = g(0.2), into = g(1); into.connect(body).connect(amp); [1.5, 1.1, 0.6].forEach((lv, i) => { const b = bq('bandpass', w0[i], 7); b.frequency.setValueAtTime(w0[i], t); b.frequency.exponentialRampToValueAtTime(w1[i], t + Math.min(0.22, dur)); into.connect(b).connect(g(lv)).connect(amp); }); head = into; }
    if (!p.f && (o.o || 1) < 0.72) { const n = bq('lowpass', clamp(9000 * Math.pow(o.o, 1.7), 200, 9000), 0.6); n.connect(head); head = n; }
    if (p.f) {
      const base = clamp(p.f * (o.o || 1) * Math.pow(2, (midi - 60) / 12 * (p.kt || 0)), 60, 16000), peak = Math.min(17000, base * (1 + (p.env || 0) * (0.5 + 0.5 * Math.min(1, vel)))), n = bq(p.ft || 'lowpass', base, p.q || 0);
      if (p.env) { if (p.fa > 0.004) { n.frequency.setValueAtTime(base, t); n.frequency.exponentialRampToValueAtTime(peak, t + Math.min(p.fa, dur)); } else n.frequency.setValueAtTime(peak, t); n.frequency.setTargetAtTime(base, t + Math.min(p.fa || 0, dur), p.fd || 0.1); }
      if (p.wob && o.w) { const l = slow(o.w / (4 * this.t.d[0])), x = g(p.wob * 0.5); l.sway = 1; n.detune.setValueAtTime(-p.wob * 0.2, t); l.connect(x).connect(n.detune); src.push(l); l.quiet = 1; }
      n.connect(head); head = n;
    }
    for (const [w, lv, sm = 0, x = 0, raw] of p.L) {
      if (w === 'noise') { const n = ctx.createBufferSource(); n.buffer = this.noise; n.loop = true; n.connect(g(lv)).connect(raw ? amp : head); src.push(n); continue; }
      const into = many > 1 ? g(1) : null; if (into) into.connect(raw ? amp : head);
      for (const note of ns) {
        const f = mtof(note + sm); let n, k = lv;
        if (w === 'fm') { n = osc('sine', f); const m = osc('sine', f * x.r), mg = g(0), dev = f * x.r * x.i; mg.gain.setValueAtTime(dev * (0.6 + 0.4 * Math.min(1, vel)), t); mg.gain.setTargetAtTime(dev * (x.s || 0), t, x.d); m.connect(mg).connect(n.frequency); src.push(m); m.quiet = 1; bends.push(m.detune, n.detune); k *= 0.29; }
        else if (OSC[w] || w.startsWith('pw:')) { n = osc(w, f); n.detune.value = x; k *= OSC[w] || PW[w]; bends.push(n.detune); }
        else if (w.startsWith('m:')) { const m = made(S, w.slice(2), note + sm, vel >= (o.split ?? 0)); n = ctx.createBufferSource(); n.buffer = Bank.get(...m); if (!n.buffer) continue; n.playbackRate.value = f / mtof(m[2][1]); n.detune.value = x + 5 * Math.sin(at * 91.7 + note); const tie = n.buffer.tie; if (tie) { n.loop = true; [n.loopStart, n.loopEnd] = tie; } n.from = inside(n.buffer, late * n.playbackRate.value); bends.push(n.detune); }
        else { const b = near(note + sm); n = ctx.createBufferSource(); n.buffer = Bank.get(...source(S, w, b)); if (!n.buffer) continue; n.playbackRate.value = f / mtof(b); n.loop = !w.startsWith('smp:'); bends.push(n.detune); }
        n.connect(g(k)).connect(into || (raw ? amp : head)); src.push(n);
      }
    }
    if (!src.length) return; const b0 = (o.from && p.glide ? (o.from - midi) * 100 : 0) + (p.bend ? p.bend[0] * 100 : 0);
    if (b0) for (const b of bends) { const base = b.value; b.setValueAtTime(base + b0, t); b.setTargetAtTime(base, t, p.bend ? p.bend[1] : p.glide); }
    if (p.vib && dur > 0.2) { const l = slow(p.vr || 5.4), lg = g(0); l.sway = 1; lg.gain.setValueAtTime(0, t + 0.1); lg.gain.linearRampToValueAtTime(p.vib * 0.85, t + 0.4); l.connect(lg); bends.forEach(b => lg.connect(b)); src.push(l); l.quiet = 1; }
    let out = amp; if (o.pan) out = out.connect(pan(o.pan)); if (out !== amp) ends.push(out); out.connect(o.fx ? this.fx : st.in); if (o.hall > 0.02) { const e = g(o.hall); out.connect(e).connect(this.hall); ends.push(e); } if (o.dly > 0.02) { const e = g(o.dly); out.connect(e).connect(this.delay); ends.push(e); }
    const main = src.find(n => !n.quiet) || src[0]; this.keep(main, ends); for (const n of src) { if (n !== main) this.live.add(n), n.onended = () => this.live.delete(n); if (n.from !== undefined) n.start(t, n.from); else if (n.buffer && n.loop) n.start(t, (Math.abs(Math.sin(at * 12.9898 + (n.playbackRate.value * 78.233))) * 43.7 + late * n.playbackRate.value) % n.buffer.duration); else n.start(late ? t + phase(n, late) : t); n.stop(off); }
  }
  // ---------- risers and falls
  sweep(t, len, o) {
    const ctx = this.ctx, { g, bq, osc } = this.N, s = ctx.createBufferSource(), v = g(0), b = bq(o.type || 'bandpass', o.f0, o.q ?? 1.2), end = t + len; s.buffer = this.noise; s.loop = true; b.frequency.setValueAtTime(o.f0, t); b.frequency.exponentialRampToValueAtTime(o.f1, end); v.gain.setValueAtTime(Math.max(0.0008, o.v0 || 0.001), t); v.gain.exponentialRampToValueAtTime(Math.max(0.0008, o.v1), end); v.gain.setTargetAtTime(0, end, o.cut || 0.006); let n = s.connect(b).connect(v); const ends = [];
    if (o.chop) { const c = g(0.62), l = osc('square', 1 / (4 * this.t.d[0])), x = g(0.38); l.frequency.setValueAtTime(1 / (2 * this.t.d[0]), t + len * 0.5); l.connect(bq('lowpass', 60)).connect(x).connect(c.gain); l.start(t); l.stop(end + 0.1); this.live.add(l); l.onended = () => this.live.delete(l); n = n.connect(c); }
    const e = g(o.hall || 0.3); n.connect(this.fx); n.connect(e).connect(this.hall); ends.push(n, e); this.keep(s, ends); s.start(t, 0.4); s.stop(end + (o.cut || 0.006) * 8);
  }
  riser(t, len, kind, midi, amt) {
    const ctx = this.ctx, { g, bq, osc } = this.N, end = t + len, out = g(0), lp = bq('lowpass', 500, 2), e = g(0.4), srcs = []; lp.connect(out).connect(this.fx); out.connect(e).connect(this.hall); out.gain.setValueAtTime(0.001, t); out.gain.exponentialRampToValueAtTime(0.42 * amt, end); out.gain.setTargetAtTime(0, end, 0.006); lp.frequency.setValueAtTime(400, t); lp.frequency.exponentialRampToValueAtTime(7500, end);
    const add = (m0, m1) => { const n = ctx.createBufferSource(), b = [45, 57, 69].reduce((p, q) => Math.abs(q - m0) < Math.abs(p - m0) ? q : p); n.buffer = Bank.get('wave', 0, ['supersaw', b]); if (!n.buffer) return null; n.loop = true; n.playbackRate.setValueAtTime(mtof(m0) / mtof(b), t); n.playbackRate.exponentialRampToValueAtTime(mtof(m1) / mtof(b), end); const v = g(0); n.connect(v).connect(lp); n.start(t); n.stop(end + 0.1); srcs.push(n); return v.gain; };
    if (kind === 'shepard') for (let i = 0; i < 5; i++) { const v = add(midi - 24 + i * 12, midi - 12 + i * 12); if (v) v.setValueCurveAtTime(Float32Array.from({ length: 24 }, (_, k) => Math.exp(-((i + k / 23 - 2.4) ** 2) / 1.6)), t, len); }
    else { const up = kind === 'fifth' ? 19 : 12; for (const [m0, m1, l] of [[midi, midi + up, 1], [midi + 7, midi + (up === 12 ? 24 : 19), 0.5]]) { const v = add(m0, m1); if (v) v.setValueAtTime(l, t); } if (kind === 'siren') { const l = osc('sine', 1.5), x = g(900); l.frequency.setValueAtTime(1.5, t); l.frequency.exponentialRampToValueAtTime(11, end); l.connect(x).connect(lp.detune); l.start(t); l.stop(end + 0.1); this.live.add(l); l.onended = () => this.live.delete(l); } }
    if (srcs[0]) this.keep(srcs[0], [out, e]); srcs.slice(1).forEach(n => { this.live.add(n); n.onended = () => this.live.delete(n); });
  }
  // ---------- from an event of the score to a sound. late: seconds of it already gone, when playback starts in the middle
  fire(e, t, late = 0) {
    const G = this.t.g, d = Math.max(0.02, e.d - late), S = this.S, o = { pan: e.pan ? e.pan * Math.min(1.1, this.wide) : 0, dly: e.dly, hall: e.hall, r: e.r };
    switch (e.p) {
      case 'kick': this.shot(this.drum('kick'), t, e.v, { bus: e.fx ? this.fx : this.kickBus, r: e.r }); if (!e.soft && G.pmp > 0.03) this.pump(t, Math.min(1, e.v)); this.eng.onkick && this.eng.onkick(t, e.v); return;
      case 'snare': this.shot(this.drum('snare'), t, e.v * 0.72, { ...o, room: 0.25 + 0.5 * G.drm, bus: e.fx && this.fx }); return; case 'clap': this.shot(this.drum('clap'), t, e.v * 0.72, { ...o, room: 0.35 + 0.5 * G.drm, bus: e.fx && this.fx }); return;
      case 'hat': this.shot(this.drum(e.k ? 'hat2' : 'hat'), t, e.v * 1.25, o); return; case 'open': this.shot(this.drum('open'), t, e.v * 0.95, o); return; case 'ride': this.shot(this.drum('ride'), t, e.v, o); return; case 'shaker': this.shot(this.drum('shaker'), t, e.v * 0.8, o); return;
      case 'tom': this.shot(this.drum('tom'), t, e.v, { ...o, room: 0.4, bus: e.fx && this.fx }); return; case 'rim': this.shot(this.drum('rim'), t, e.v * 0.8, { ...o, room: 0.4 }); return; case 'zap': this.shot(this.drum('zap'), t, e.v, o); return;
      case 'perc': this.shot(this.drum('perc', e.k), t, e.v, { ...o, room: 0.25 }); return; case 'dirt': this.shot(this.drum('dirt', e.k), t, e.v * (e.k === 2 ? 0.8 : 1), { ...o, room: 0.35 }); return; case 'brk': this.shot(this.drum('brk', e.k), t, e.v, { ...o, bus: this.brk, room: 0.2 * G.drm }); return;
      case 'shout': this.shot(this.drum('shout', e.k), t, e.v, { ...o, room: 0.3, bus: e.fx ? this.fx : this.st.vox ? this.st.vox.in : this.drums }); return;
      case 'acid': this.acid(this.v1, t, e); return; case 'acid2': this.acid(this.v2, t, e); return; case 'wallkick': this.shot(this.drum('kick'), t, e.v * 0.5, { bus: this.st.wall ? this.st.wall.in : this.drums, r: 0.9 }); return;
      case 'vox': { const b = zone(e.n), s = Bank.get('word', S.make, [e.y, b, S.make]); if (!s) return; const { g, pan } = this.N, n = this.ctx.createBufferSource(), a = g(0), end = t + Math.min(d, 0.9); n.buffer = s; n.playbackRate.value = mtof(e.n) / mtof(b); a.gain.setValueAtTime(e.v, t); a.gain.setTargetAtTime(0, end, 0.02); let q = n.connect(a); if (o.pan) q = q.connect(pan(o.pan)); q.connect(e.fx ? this.fx : this.st.vox.in); const ends = [q]; if (e.hall) { const h = g(e.hall); q.connect(h).connect(this.hall); ends.push(h); } this.keep(n, ends); n.start(t); n.stop(end + 0.2); return; }
      case 'song': { const s = Bank.get(...ALBUM.lineOf(e)); if (!s) return; const n = this.ctx.createBufferSource(), a = this.N.g(e.v), ends = [a], from = t + Math.max(0, Math.min(0.22 - late, d - 0.5)), to = t + Math.max(0.02, d - 0.45); n.buffer = s; if (late) { a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(e.v, t + 0.02); } n.connect(a).connect(this.st.song.in); if (e.hall) { const h = this.N.g(e.hall); a.connect(h).connect(this.hall); ends.push(h); } this.keep(n, ends); n.start(t, late); for (const { x, f, k } of this.give) { x.gain.setTargetAtTime(1 - k * (1 - e.give), from, 0.07); f.gain.setTargetAtTime(-13 * k * (1 - e.give), from, 0.07); x.gain.setTargetAtTime(1, to, 0.16); f.gain.setTargetAtTime(0, to, 0.16); } return; }
      case 'call': this.shot(Bank.get(...sky(this.t, e)), t, e.v * 0.8, { bus: this.st.tex ? this.st.tex.in : this.fx, r: e.r }); return;
      case 'tex': { const s = Bank.get(...sky(this.t, e)); if (!s) return; const n = this.ctx.createBufferSource(), a = this.N.g(0), x = Math.min(3, d * 0.3); n.buffer = s; n.loop = true; a.gain.setValueAtTime(0, t); a.gain.linearRampToValueAtTime(e.v, t + (late ? 0.3 : x)); a.gain.setValueAtTime(e.v, t + Math.max(x, d - 0.5)); a.gain.linearRampToValueAtTime(0, t + d + 2.5); n.connect(a).connect(this.st.tex.in); this.keep(n, [a]); n.start(t, (e.b * 1.37 + late) % s.duration); n.stop(t + d + 2.6); return; }
      case 'fx': switch (e.k) {
        case 'crash': this.shot(Bank.get('drum', 7, ['crash']), t, e.v, { bus: this.fx, hall: 0.25, r: 0.92 + 0.18 * ((e.b * 0.37) % 1) }); return; case 'boom': this.shot(Bank.get('drum', 7, ['boom']), t, e.v, { bus: this.fx }); return; case 'fall': this.sweep(t + 0.01, Math.max(1.2, d), { type: 'lowpass', f0: 9000, f1: 180, v0: e.v, v1: 0.002, cut: 0.1, hall: 0.5 }); return;
        case 'rev': this.sweep(t, d - 0.01, { type: 'highpass', f0: 5200, f1: 1800, v1: e.v, q: 0, hall: 0.5 }); return; case 'rise': this.sweep(t, d, { f0: 350, f1: 9500, v0: 0.004, v1: e.v, q: 0.9, chop: e.chop }); return; case 'tone': this.riser(t, d, e.r, e.n, e.v); return; } return;
    }
    const p = S.P[e.p], st = this.st[e.p]; if (!p || !st) return; const ns = Array.isArray(e.n) ? e.n : [e.n], from = e.sl || p.glide && !Array.isArray(e.n) ? this.last[e.p] : undefined; if (!Array.isArray(e.n)) this.last[e.p] = e.n;
    this.play(st, late > 0.05 && p.a > 0.3 ? { ...p, a: 0.12 } : p, t, ns, d, e.v, { ...o, late, at: this.t.start + e.t, o: e.o, split: S.split[e.p], from: e.sl ? from ?? undefined : p.glide && from !== undefined && Math.abs(from - e.n) < 13 ? from : undefined, w: e.w, fx: e.fx });
  }
  // ---------- time. p: seconds from the start of the track
  at(p) { return this.eng.t0 + this.t.start + p; }
  fade(from) {
    const t = this.t, p = this.out.gain, len = t.len, { inn, out } = ALBUM.edges(this.eng.al, t), up = ALBUM.faded, now = Math.max(this.eng.ctx.currentTime, this.at(from));
    if (inn > 0.05 && from < inn) { p.setValueAtTime(up(from / inn), now); if (from < inn / 2) p.linearRampToValueAtTime(0.72, this.at(inn / 2)); p.linearRampToValueAtTime(1, this.at(inn)); } else p.setValueAtTime(1, now);
    if (out > 0.05) { const a = Math.max(from, len - out); p.setValueAtTime(clamp(up((len - a) / out), 0.001, 1), this.at(a)); if (a < len - out / 2) p.linearRampToValueAtTime(0.72, this.at(len - out / 2)); p.linearRampToValueAtTime(0, this.at(len)); if (t.link.k !== 'mix') p.setValueAtTime(0, this.at(len)); }
  }
  seek(from) {
    const t = this.t, now = this.at(from); let i = 0; const ev = t.ev; while (i < ev.length && ev[i].t < from - 1e-4) i++; this.i = i;
    if (from > 0.02) for (let j = 0; j < i; j++) { const e = ev[j]; if (e.d > 0.5 && e.t + e.d > from + 0.25 && e.p !== 'acid' && e.p !== 'acid2' && !(e.p === 'fx' && e.k !== 'rise' && e.k !== 'tone')) this.fire(e, now + 0.005, from - e.t + 0.005); }
    for (const k in LANE) { const L = t.lanes[k]; let j = 0, v = LANE[k].v; while (j < L.length && L[j][0] <= from) v = L[j++][1]; if (j < L.length && L[j][2] && j > 0) { const [t0, v0] = L[j - 1], [t1, v1, kind] = L[j], x = clamp((from - t0) / (t1 - t0 || 1), 0, 1); v = kind === 2 ? v0 * Math.pow(v1 / v0, x) : lerp(v0, v1, x); } this.li[k] = j; for (const [p, f] of LANE[k].to(this)) p.setValueAtTime(f(v), now); if (j < L.length && L[j][2]) this.slide(k, j++), this.li[k] = j; }
  }
  slide(k, j) { const [t1, v, kind] = this.t.lanes[k][j], T = this.at(t1); for (const [p, f] of LANE[k].to(this)) { if (kind === 2 && f(v) > 0) p.exponentialRampToValueAtTime(f(v), T); else if (kind) p.linearRampToValueAtTime(f(v), T); else p.setValueAtTime(f(v), T); } }
  run(to) {                                        // schedule everything up to here
    const t = this.t, ev = t.ev; while (this.i < ev.length && ev[this.i].t < to) { const e = ev[this.i++]; this.fire(e, Math.max(this.at(e.t), this.eng.ctx.currentTime)); }
    for (const k in LANE) { const L = t.lanes[k]; let j = this.li[k]; while (j < L.length && (j ? L[j - 1][0] : 0) < to && (L[j][2] || L[j][0] < to)) this.slide(k, j++); this.li[k] = j; }
  }
  set(name, v) { for (const [n, base] of this.user[name] || []) n.gain.setTargetAtTime(base * v, this.ctx.currentTime, 0.03); }
  kill(at = 0) { const now = this.ctx.currentTime; this.out.gain.cancelScheduledValues(now); this.out.gain.setTargetAtTime(0, now, 0.012); const end = () => { for (const s of this.live) { s.onended = null; try { s.stop(); } catch (e) {} } this.live.clear(); this.out.disconnect(); this.trim.disconnect(); this.fx.disconnect(); this.wet.disconnect(); this.dead = true; }; if (at < 0) end(); else setTimeout(end, 90); }
}
// the two oscillators of an acid line never stop. To enter it in the middle, count every note and glide so far, and find when their wave next begins
function* legs(ev, part) { let at = 0, f = 110; for (const e of ev) if (e.p === part) { if (e.t > at) yield [at, e.t - at, f, f]; at = e.t; const f1 = mtof(e.n), g = e.sl ? Math.min(0.07, e.d * 0.6) : 0; if (g) { yield [at, g, f, f1]; at += g; } f = f1; } yield [at, 1e6, f, f]; }
function entry(ev, part, from) {
  let x = 0, goal = null, now = 110, to = 110, end = 0;
  for (const [at, len, f0, f1] of legs(ev, part)) {
    const k = Math.abs(f1 / f0 - 1) < 1e-6 ? 0 : Math.log(f1 / f0) / len, turns = s => k ? f0 * (Math.exp(k * s) - 1) / k : f0 * s;
    if (goal === null && from < at + len) { const s = from - at; goal = Math.ceil(x + turns(s) - 1e-6); now = k ? f0 * Math.exp(k * s) : f0; to = f1; if (k) end = at + len; }
    if (goal !== null && x + turns(len) >= goal) { const r = goal - x; return { t: at + (k ? Math.log(1 + r * k / f0) / k : r / f0), now, to, end }; } x += turns(len);
  }
  return { t: from, now, to, end };
}
const phase = (n, late) => { if (n.sway || !n.frequency) return 0; const f = n.frequency.value * Math.pow(2, n.detune.value / 1200), x = f * late % 1; return x < 1e-6 ? 0 : (1 - x) / f; };      // an oscillator can only start at the beginning of its wave: wait for the moment when the note would be there
const sum1 = r => r.sum1 = r.N.g(1);
const LANE = {                                      // the automation lanes of a score, and the knobs they turn
  hp: { v: 20, to: r => [[r.hp.frequency, v => v]] }, lp: { v: 20000, to: r => [[r.lp.frequency, v => v]] }, gain: { v: 1, to: r => [[r.dryG.gain, v => v]] }, hall: { v: 1, to: r => [[r.hallRet.gain, v => v * r.hr0]] }, dfb: { v: 1, to: r => r.fbs.map(n => [n.gain, v => Math.min(0.84, v * r.dfb0)]) },
  lift: { v: 0, to: r => [[r.low.gain, v => 3.2 * v], [r.top.gain, v => 2.4 * v]] }, width: { v: 1, to: r => { const w = r.wide; return r.W.map((x, i) => [x.gain, i < 2 ? v => (1 + v * w) / 2 : v => (1 - v * w) / 2]); } },
};

// ---------- the engine
const TAIL = 7;
class Engine {
  constructor(ctx, al, dest, o = {}) { Object.assign(this, { ctx, al, dest, faders: o.faders || {}, rigs: new Map(), t0: 0, done: 0, onkick: o.onkick, only: o.only }); }
  begin(p, when) { this.t0 = when - p; this.done = p; this.open(p); }
  open(p) { for (const t of this.al.tracks) if ((this.only === undefined || this.only === t.i) && !this.rigs.has(t.i) && t.start <= p && t.start + t.len > p - (p === this.done ? 0 : TAIL)) { if (!t.ev || !stocked(t, this.ctx.sampleRate)) { this.late = t.i; continue; } this.rigs.set(t.i, new Rig(this, t, Math.max(0, this.done - t.start))); } }
  pump(to) {                                       // to: album time
    if (to <= this.done) return; for (const t of this.al.tracks) if (t.start < to && t.start + t.len > this.done && !this.rigs.has(t.i)) this.open(to); for (const r of this.rigs.values()) if (!r.dead) r.run(to - r.t.start); this.done = to; const now = this.ctx.currentTime - this.t0; for (const [i, r] of this.rigs) if (now > r.t.start + r.t.len + TAIL) { r.kill(-1); this.rigs.delete(i); }
  }
  get pos() { return this.ctx.currentTime - this.t0; }
  fader(name, v) { this.faders[name] = v; for (const r of this.rigs.values()) r.set(name, v); }
  stop() { for (const r of this.rigs.values()) r.kill(); this.rigs.clear(); }
}

// ---------- playing into memory: for the loudness meter and for files
// The browser works in blocks of 128 samples. Rendering starts on that grid of album time, so two renders of one moment are the same.
async function renderAudio(al, from, to, o = {}) { // returns an AudioBuffer of album time from..to
  const rate = o.rate || SR, q = Math.max(0, Math.floor((from - (o.pre ?? 6)) * rate / 128)), base = q * 128 / rate, len = to - base, ctx = new OfflineAudioContext(2, Math.ceil(len * rate), rate), M = o.raw ? null : master(ctx), dest = M ? M.in : ctx.createGain(); if (M) M.out.connect(ctx.destination); else dest.connect(ctx.destination);
  const list = al.tracks.filter(t => (o.only === undefined || o.only === t.i) && t.start < to && t.start + t.len + TAIL > base); for (const t of list) { ALBUM.compose(al, t); await stock(t, rate, o.rush); }
  const e = new Engine(ctx, al, dest, { faders: o.faders, only: o.only }), step = 0.8; let gone = false; e.begin(base, 0); e.pump(base + step * 1.5);
  if (ctx.suspend) for (let x = step; x < len - 0.05; x += step) ctx.suspend(x).then(() => { if (!gone && o.off && o.off()) { gone = true; e.stop(); } if (!gone) e.pump(base + x + step * 1.5); ctx.resume(); }); else e.pump(to);      // off: nobody wants this any more, and the rest runs through as silence
  const buf = await ctx.startRendering(); return { buf, skip: Math.round(from * rate) - q * 128 };
}
function loudness(buf, skip = 0) {                 // K-weighted, gated: ITU-R BS.1770, near enough
  const rate = buf.sampleRate, block = Math.round(rate * 0.4), hop = Math.round(rate * 0.1), n = buf.length, sums = new Float64Array(Math.ceil(n / hop) + 1);
  for (let c = 0; c < buf.numberOfChannels; c++) {
    const x = buf.getChannelData(c), shelf = biquad('shelf', rate), high = biquad('high', rate); let a1 = 0, a2 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < n; i++) { const v = x[i], w = shelf[0] * v + a1; a1 = shelf[1] * v - shelf[3] * w + a2; a2 = shelf[2] * v - shelf[4] * w; const y = high[0] * w + b1; b1 = high[1] * w - high[3] * y + b2; b2 = high[2] * w - high[4] * y; if (i >= skip) sums[(i / hop) | 0] += y * y; }
  }
  const k = block / hop, L = []; for (let i = Math.ceil(skip / hop); i + k <= n / hop; i++) { let s = 0; for (let j = 0; j < k; j++) s += sums[i + j]; L.push(s / block); } const db = x => -0.691 + 10 * Math.log10(x + 1e-12), a = L.filter(x => db(x) > -70); if (!a.length) return -70; const m = a.reduce((x, y) => x + y, 0) / a.length, b = a.filter(x => db(x) > db(m) - 10); return db(b.reduce((x, y) => x + y, 0) / b.length);
}
function biquad(kind, rate) { const f = kind === 'shelf' ? 1681.97 : 38.135, Q = kind === 'shelf' ? 0.7072 : 0.5003, K = Math.tan(Math.PI * f / rate), d = 1 + K / Q + K * K, b1 = 2 * (K * K - 1) / d, b2 = (1 - K / Q + K * K) / d; if (kind === 'high') return [1 / d, -2 / d, 1 / d, b1, b2]; const Vh = Math.pow(10, 3.99984 / 20), Vb = Math.pow(Vh, 0.499667); return [(Vh + Vb * K / Q + K * K) / d, 2 * (K * K - Vh) / d, (Vh - Vb * K / Q + K * K) / d, b1, b2]; }
const targetOf = t => lerp(-23, -14.6, ramp(t.g.lou, 0.4, 1.05)) + 1.8 * ramp(t.g.joy, 0.3, 0.9);      // before the master stage, which adds a few dB
function loudest(t) { const M = t.meas.map((m, b) => { const s = t.secs.find(s => b >= s.at && b < s.at + s.bars); return { e: s && ['build', 'void', 'break'].includes(s.k) ? m.e * 0.3 : m.e }; }), n = Math.max(1, Math.min(t.bars, Math.round(5 / (t.d[0] * t.n)))); let best = 0, bs = -1; for (let b = 0; b + n <= t.bars; b++) { let s = 0; for (let j = 0; j < n; j++) s += M[b + j].e; if (s > bs) { bs = s; best = b; } } return [t.barT[best], t.barT[Math.min(t.bars, best + n)]]; }
// before a track is mixed, every instrument in it plays a few of its own notes to a meter, and is turned up or down to where its
// part belongs. Without this, one screech in five would drown the band and another could not be heard
const PLACE = { bass: -14.5, chord: -15.5, pad: -13.2, arp: -12.6, lead: -15.5, lead2: -14.5, soft: -15.5, high: -14, bell: -15, tuned: -13, morse: -17, wall: -15, hand: -17 };
async function soundcheck(t) {
  const S = voiceOf(t); if (S.checked) return; S.checked = true; const list = Object.keys(S.P).filter(p => PLACE[p] && t.ev.some(e => e.p === p)), slot = 1.7, ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil((list.length * slot + 0.5) * SR)), SR), N = nodes(ctx), o = N.g(1); o.connect(ctx.destination);
  const desk = { ctx, N, S, t, noise: Bank.get('noise', 5, [3]), live: new Set(), keep() {}, fx: o, hall: o, delay: o };
  list.forEach((p, i) => { const ev = t.ev.filter(e => e.p === p), loud = ev.slice().sort((a, b) => b.v - a.v).slice(0, Math.max(3, ev.length >> 1)), pick = [0.2, 0.5, 0.8].map(x => loud[Math.floor(x * (loud.length - 1))]); let at = i * slot; for (const e of pick) { const d = Math.min(e.d, p === 'pad' || p === 'hand' ? 1.5 : 0.45), q = S.P[p]; Rig.prototype.play.call(desk, { in: o }, q.a > 0.2 ? { ...q, a: 0.05, r: 0.05 } : { ...q, r: Math.min(q.r, 0.15) }, at + 0.01, Array.isArray(e.n) ? e.n : [e.n], d, 0.8, { o: e.o, w: e.w, split: 0 }); if (p === 'pad' || p === 'hand') break; at += 0.5; } });
  const buf = await ctx.startRendering(); list.forEach((p, i) => { const cut = new AudioBuffer({ length: Math.round(slot * SR), numberOfChannels: 2, sampleRate: SR }); for (let c = 0; c < 2; c++) cut.copyToChannel(buf.getChannelData(c).subarray(Math.round(i * slot * SR), Math.round((i + 1) * slot * SR)), c); const l = loudness(cut); if (l > -69) S.P[p].lvl *= clamp(Math.pow(10, (PLACE[p] - l) / 20 * 0.85), 0.25, 3.5); });
}
async function level(al, t) {                      // the mastering: play the loudest few seconds to a meter, and trim the track to where its style and its place in the story want it
  if (t.trim) return t.trim; if (t.leveling) return t.leveling; let done; t.leveling = new Promise(ok => { done = ok; }); ALBUM.compose(al, t); await stock(t, SR); await soundcheck(t); const [a, b] = loudest(t), { buf, skip } = await renderAudio(al, t.start + a, t.start + Math.min(b, a + 7), { only: t.i, pre: 2.5, raw: true }); t.lufs = loudness(buf, skip); t.trim = clamp(Math.pow(10, (targetOf(t) - t.lufs) / 20), 0.15, 5); done(t.trim); return t.trim;
}

Object.assign(ALBUM, { Pool, Bank, PATCH, LEVEL, PARTS, cross, voiceOf, shopping, stock, stocked, master, Rig, Engine, FADERS, renderAudio, loudness, loudest, level, soundcheck, targetOf, mtof, nodes });
})(typeof window === 'undefined' ? globalThis : window);
