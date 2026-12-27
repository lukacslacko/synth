// ======================================================================================
// The composer: from a planned track to its score. The score is plain data, a sorted list of events and a few automation
// lanes, worked out completely before anything sounds. The player plays it and the page draws it, so what you see is
// what you will hear, and jumping to any bar is as easy as starting from the top.
//
//   event   { p: part, b: bar, s: step, l: length in steps, t: seconds from the start of the track, d: seconds,
//             n: MIDI pitch (or an array of them), v: strength, o: how open its filter is, m: 1 if it is the theme, 2 its shadow }
//   lanes   { name: [[t, value, kind], ...] }, kind 0 jumps to the value, 1 slides to it, 2 slides in proportion
//
// Pitches of tunes are scale indices until the last moment (0 is the tonic, 7 the octave), so every tune works in every scale.
// ======================================================================================
(root => {
const ALBUM = root.ALBUM, { clamp, lerp, ramp, mod, sum, rng, semi, fold, inChord, progressions, eight, tension, STYLES, RIFFS, struck } = ALBUM;
const TAU = Math.PI * 2, range = n => Array.from({ length: n }, (_, i) => i);
const SLOT = { 16: range(16), 12: range(12), 14: range(14), 10: range(10), 20: [...range(16), 12, 13, 14, 15], 18: [...range(16), 0, 1], 22: [...range(16), 8, 9, 10, 11, 12, 13] };      // how a pattern of sixteen is worn by a bar of another length

// ---------- what a track knows before its first bar: its chords, its versions of the theme, its players
function prep(al, t) {
  if (t.C) return t.C;
  const N = t.n, sc = t.mode.sc, g = t.g, C = t.C = { al, t, N, sc, sw: g.swing, map: SLOT[N] };
  C.pos = (b, s) => {                              // seconds from the start of the track, with the swing folded in
    while (s >= N) { s -= N; b++; } while (s < 0 && b > 0) { s += N; b--; }
    const d = t.d[clamp(b, 0, t.bars - 1)], at = b < t.bars ? t.barT[b] : t.len + (b - t.bars) * N * d, k = Math.floor(s / 2) * 2, x = s - k;
    return at + d * (k + (x < 1 ? x * (1 + C.sw) : 1 + C.sw + (x - 1) * (1 - C.sw)));
  };
  // versions of the theme, each { bars, at: [events of bar 0, ...] }. In a bar of another length the beats stay where they are, and only the end of the bar is squeezed
  // or left open. Above 152 beats a minute the tune walks at half speed, or nobody could sing it
  const T = al.theme, fast = C.fast = t.bpm >= 152 ? 2 : 1, tight = 2 * N - 16, fit = x => N >= 16 || x < tight ? x : tight + (x - tight) / 2, spot = a => { const b = Math.floor(a / 16); return b * N + fit(a - b * 16); };
  const line = (bars, ev, o = {}, k = fast) => { const at = Array.from({ length: bars * k }, () => []); for (const e of ev) { const a = e.s * k, b = Math.floor(a / 16); if (b < 0 || b >= at.length) continue; const from = spot(a), s = Math.round(from - b * N); if (s < N && !at[b].some(x => x.s === s)) at[b].push({ ...e, s, len: Math.max(0.7, spot(a + e.len * k) - from) }); } at.forEach(a => a.sort((x, y) => x.s - y.s)); return { bars: at.length, at, m: 1, ...o }; };
  const src = T.line.ev, r = rng(t.key('theme'), 'versions', t.i), mutate = al.c.mutate, stretch = (ev, k) => ev.map(e => ({ ...e, s: e.s * k, len: e.len * k, strong: true })), said = [0, 1, 2, 3].map(k => src.filter(e => e.s >> 5 === k).map(e => ({ ...e, s: e.s % 32 }))).filter(x => x.length), P1 = said[0], P2 = said[1] || P1, Z = said[said.length - 1], later = (ev, by, v = 1) => ev.map(e => ({ ...e, s: e.s + by, vel: e.vel * v }));
  const invert = ev => { const mid = Math.round(sum(ev.map(e => e.idx)) / ev.length), o = ev.map(e => ({ ...e, idx: 2 * mid - e.idx })); for (const k of [1, 3]) { const i = o.map(e => e.s >> 5).lastIndexOf(k); if (i >= 0) o[i].idx = ev[i].idx; } return o; };      // upside down, but it still finds the way home
  const retro = ev => [0, 1, 2, 3].flatMap(k => { const p = ev.filter(e => e.s >> 5 === k), x = p.map(e => e.idx).reverse(); return p.map((e, i) => ({ ...e, idx: x[i] })); });      // its notes backwards in its own rhythm. With the rhythm backwards too, nobody would know it
  const adorn = ev => ev.flatMap((e, i) => { const nx = ev[i + 1]; if (!nx || nx.s - e.s < 8 || !r.chance(0.25 + mutate * 0.45)) return [e]; const up = Math.sign(e.idx - nx.idx) || r.pick([1, -1]); return [{ ...e, len: Math.min(e.len, nx.s - 5 - e.s) }, ...(r.chance(0.4) ? [{ ...e, s: nx.s - 4, len: 2, idx: nx.idx + 2 * up, strong: false, vel: 0.68 }] : []), { ...e, s: nx.s - 2, len: 2, idx: nx.idx + up, strong: false, vel: 0.74 }]; });      // a singer who knows the tune by now slides into the next phrase
  const shards = () => [0, 1, 2, 3].flatMap(k => { const p = r.pick(said), n = Math.min(p.length, r.pick([2, 3, 3])), i = r.int(p.length - n + 1), bit = p.slice(i, i + n), up = r.pick([0, 0, 7, -7]), say = (at, up, v) => bit.map(e => ({ ...e, s: k * 32 + at + e.s - bit[0].s, len: Math.min(e.len, 5), idx: e.idx + up, vel: e.vel * v })); return [...say(r.pick([0, 0, 4]), up, 1), ...(r.chance(0.75) ? say(16 + r.pick([0, 4]), up + r.pick([7, 7, -7]), 0.6) : [])]; }).filter(e => e.s < 128);
  const stroke = r.chance(0.45) ? T.riff : rng(t.key('theme'), 'stroke', t.i).best(RIFFS, x => -Math.abs(x.length * 16 / x.n - 6) * 0.4 + rng(t.key('theme'), 'stroke', t.i, x.join()).R(0, 1.5));
  const make = {
    theme: () => line(8, src), full: () => line(8, adorn(src)), inverted: () => line(8, invert(src)), retro: () => line(8, retro(src)), bridge: () => line(8, T.bridge.ev), bone: () => line(8, T.bone.ev), answer: () => line(8, T.answer.ev, { m: 0 }), shards: () => line(8, shards()),
    riff: () => line(8, struck(src, stroke, 8)), riff2: () => line(8, struck(T.bridge.ev, stroke, 8)), slow2: () => line(16, stretch(src, 2), {}, 1), slow4: () => line(32, stretch(src, 4), {}, 1), shadow: () => line(8, T.shadow.ev, { m: 2 }, 1), slowShadow: () => line(32, stretch(T.shadow.ev, 4), { m: 2 }, 1),
    germ: () => line(4, P1), call: () => line(8, [...P1, ...later(P2, 64)]),                        // a phrase and a silence as long as the phrase
    grow: () => line(16, [...P1.slice(0, 2), ...later(P1.slice(0, Math.ceil(P1.length * 0.6)), 32), ...later(P1, 64), ...later(P2, 96), ...later(src, 128)]),      // put together before your ears: two notes, a few more, the phrase, the tune
    dust: () => line(16, [...Z, ...later(Z.slice(-3), 32, 0.85), ...later(Z.slice(-2), 64, 0.7), ...later(Z.slice(-1), 96, 0.6)]),                                    // and taken apart: the last phrase, its last three notes, two, one
    hook: () => {                                  // a figure of the track's own: a few notes in the rhythm of a riff, on whatever chord is there. Three times the same, and the fourth time not
      const q = rng(t.key('theme'), 'hook', t.i), R = q.best(RIFFS, x => -Math.abs(x.length * 16 / x.n - lerp(4, 7.5, g.led)) * 0.6 + q.R(0, 1.6)), way = q.pick([[0, 0, 2, 1], [4, 4, 2, 0], [0, 2, 4, 2], [0, 0, 0, 3], [4, 2, 4, 0], [0, 0, -1, 0], [7, 4, 2, 4], [0, 4, 3, 1], [0, 0, 0, 0]]), turn = q.pick([2, 1, -1, 4]), n = R.n >> 4;
      return line(4, range(4 / n).flatMap(j => R.map(([s, l]) => ({ s: j * R.n + s, len: Math.min(l, 5), idx: way[(s >> 2) % 4] + (j === 4 / n - 1 && s >= R.n - 7 ? turn : 0), rel: 1, vel: s % 4 ? 0.85 : 1, strong: true }))), { m: 0 }, 1);
    },
  }, made = {};
  C.line = k => made[k] || (made[k] = make[k]());
  // chords that carry the version of the theme this track will show
  const q = rng(t.key('harmony'), 'chords'), hr = g.hr, stat = t.mode.alien ? 2 : 1, slots = Math.min(t.mode.alien ? 4 : 8, hr < 0.8 ? 1 : hr < 1.6 ? q.pick([1, 2]) : hr < 3 ? 2 : hr < 6.2 ? 4 : 8);
  const heard = { inverted: 'inverted', retro: 'retro' }[t.treat], carrier = heard ? { bars: 8, ev: heard === 'inverted' ? invert(src) : retro(src) } : t.treat === 'slow' ? { bars: 8, ev: stretch(src, 4).filter(e => e.s < 128) } : T.line, want = { light: t.l, joy: g.joy, plan: heard || t.treat === 'slow' ? null : T };
  if (slots === 1) { C.A = Array(8).fill({ deg: 0, maj: false }); C.B = q.chance(0.5) ? C.A : eight(progressions(q, carrier, sc, 2, want)[0].ch, 2); C.Z = C.A; }
  else {
    const P = progressions(q, carrier, sc, slots, want), i = Math.floor(q.next() ** 2 * Math.min(g.joy > 0.4 ? 4 : 8, P.length)), b = P.find(p => p.ch[0].deg !== P[i].ch[0].deg) || P[Math.min(P.length - 1, i + 1)]; C.A = eight(P[i].ch, slots); C.B = eight(b.ch, slots); if (g.joy > 0.4) [C.A, C.B] = [q.chance(0.6) ? C.A : C.B, C.A];      // a dance record keeps its best four chords for the drop
    C.Z = eight(progressions(rng(t.key('harmony'), 'bridge'), T.bridge, sc, slots, { ...want, plan: null })[0].ch, slots);
  }
  C.slots = slots; C.tense = tension(sc); C.midi = 57; C.lift = 0;
  const under = q.pick([3, 5]), pull = q.pick([1, 3, 5].filter(x => x !== under)); C.climb = [{ deg: 0, maj: false }, { deg: under, maj: false }, { deg: pull, maj: false }, C.tense];
  C.root = () => t.root + (C.lift || 0); C.low = lo => fold(t.root, lo) + (C.lift || 0);
  // who plays: an instrument from each parent style, and how far between the two the crossbreed stands
  const { a, b, t0, t1 } = t.sty, x = clamp((t0 + t1) / 2, 0, 1), hy = al.c.hybrid;
  const cast = (kind, key) => { const z = rng(t.key('sound'), 'cast', key || kind), role = { pads: 'pad', arps: 'arp' }[kind] || kind, got = k => ALBUM.hire(al, z, role, z.weigh(STYLES[k].c[kind]), g), A = got(a), B = a === b ? A : got(b); if (A === B) return { a: A, b: A, x: 0 }; const pure = z.next() < x ? 1 : 0; return { a: A, b: B, x: clamp(lerp(pure, lerp(x, 0.5, 0.35), ramp(hy + z.R(-0.35, 0.35), 0.25, 0.85)), 0, 1) }; };
  C.cast = { lead: cast('lead'), lead2: cast('lead', 'lead2'), soft: cast('soft'), chord: cast('chord'), pad: cast('pads'), arp: cast('arps'), bass: cast('bass') };
  return C;
}

// ---------- which layers play in which bars. Every layer has an intensity at which it joins, lower if the style leans on it
const LAYER = {
  kick: [0.28, g => g.kick], hat: [0.36, g => g.hat], snare: [0.46, g => g.snl], open: [0.6, g => g.hat], ride: [0.86, g => g.ride * 1.4], shaker: [0.6, g => g.shk < 0.12 ? 0 : g.shk * 1.25], perc: [0.44, g => g.prc], brk: [0.46, g => g.brk], crush: [0.6, g => g.crs],
  bass: [0.38, g => g.bas], acid: [0.42, g => g.acd], acid2: [0.88, g => g.acd * 0.9], chord: [0.46, g => g.chd], pad: [0.36, g => g.pad], arp: [0.5, g => g.arp], vox: [0.58, g => g.vox],
};
const DRUMMY = ['kick', 'hat', 'snare', 'open', 'ride', 'shaker', 'perc', 'brk', 'crush'];
function arrange(C) {
  const { t, al } = C, g = t.g, r = rng(t.key('shape'), 'layers'), th = {}, keys = Object.keys(LAYER);
  for (const k of keys) { const [base, f] = LAYER[k], x = f(g); th[k] = x < 0.1 ? 9 : base - 0.34 * (x - 0.55) + (x < 0.25 ? 0.12 : 0) + r.R(-0.07, 0.07); }
  if (t.treat === 'arp') th.arp = Math.min(th.arp, 0.35); if (t.treat === 'acid') th.acid = Math.min(th.acid, 0.35); if (t.treat === 'bass') th.bass = Math.min(th.bass, 0.3); if (t.treat === 'drums' || t.treat === 'ghost') th.perc = Math.min(th.perc, 0.35);
  C.th = th; const quiet = t.secs.some(s => s.k === 'drift');
  let prev = new Set();
  t.secs.forEach((S, i) => {
    const z = rng(t.key('shape'), 'sec', i), nx = t.secs[i + 1], pv = t.secs[i - 1], I = S.I * (0.72 + 0.46 * g.lay), B = S.bars, lay = S.lay = {}, on = (k, from = 0, to = B, v = 1) => { lay[k] = { from, to, v }; }, want = q => keys.filter(k => th[k] <= q), u = B >= 12 ? 4 : B >= 6 ? 2 : 1;
    S.i = i; S.f0 = S.at / t.bars; S.next = nx ? nx.k : ''; S.prev = pv ? pv.k : ''; S.turn = S.turn || []; S.chords = S.k === 'drop' || S.k === 'chorus' || S.k === 'drift' && (S.face === 'chords' || S.face === 'all' || S.face === 'arp') ? 'B' : 'A';
    if (S.k === 'intro' || S.k === 'outro') {
      const other = S.k === 'intro' ? nx : pv, pool = want(Math.max(0.5, Math.min(0.66, (other ? other.I : 0.5) + 0.06))).filter(k => !['ride', 'vox', 'open', 'acid2', 'crush'].includes(k)), mix = S.k === 'intro' ? i === 0 && t.i > 0 && al.tracks[t.i - 1].link.k === 'mix' : t.link.k === 'mix';
      const first = mix ? ['kick', 'hat', 'perc', 'shaker'] : S.k === 'intro' ? z.pick([['pad', 'arp', 'hat'], ['kick', 'hat', 'perc'], ['arp', 'pad', 'perc'], ['perc', 'hat', 'pad'], ['bass', 'pad', 'kick'], ['chord', 'pad', 'hat'], ['brk', 'pad', 'arp'], ['acid', 'kick', 'hat']]) : z.pick([['pad', 'arp', 'chord'], ['chord', 'pad', 'hat'], ['arp', 'pad', 'perc'], ['bass', 'pad', 'hat']]);
      const ord = [...first.filter(k => pool.includes(k)), ...z.shuffle(pool.filter(k => !first.includes(k)))], steps = Math.max(1, Math.floor(B / u)), per = Math.max(1, Math.ceil(ord.length / steps));
      const stay = S.k === 'intro' ? (t.i ? 1 : 0) : t.i < al.tracks.length - 1 ? 2 : 0;      // the album may begin and end with one instrument alone. In between, two tracks must not both be thin where they meet
      ord.forEach((k, j) => { const at = Math.min(B - u, Math.floor(Math.max(0, j - stay) / per) * u); if (S.k === 'intro') on(k, at); else on(k, 0, Math.max(u, B - at)); });
    } else if (S.k === 'break') {
      const w = { song: 0.5 + g.pad * 0.6 + g.led * 0.5, arp: g.arp * 1.1, dub: g.dly * g.chd * 1.6, half: ramp(g.drp, 0.2, 0.9) * 0.5, machine: g.crs * 0.9, solo: 0.25 + 0.4 * al.c.hush, voice: g.vox * 0.7, skins: g.prc > 0.7 ? 0.9 * (1 - g.prk) : 0, acid: g.acd * 0.8 };
      let kind = z.weigh(w, 1.6); if (kind === 'machine' && torn(g) < 0.1) kind = 'song'; S.kind = kind; const hush = al.c.hush; if (th.pad < 9) on('pad', kind === 'solo' ? B / 2 : 0); else if (th.chord < 9) on('chord', 0, B, 0.8);
      if (kind === 'arp' && th.arp < 9) on('arp', 0, B, 0.8); else if (z.chance(0.5 * g.arp + 0.2)) on('arp', B / 2, B, 0.7);
      if (kind === 'dub') on('chord', 0, B, 0.8); if (kind === 'skins') { on('perc'); on('shaker', B / 2); } if (kind === 'machine') on('crush', 0, B, 0.7); if (kind === 'voice') on('vox'); if (kind === 'acid') on('acid', 0, B, 0.8);
      if (kind === 'half') { S.half = true; on('hat', B / 2, B, 0.6); } else if (z.chance(0.45 * (1.2 - hush)) && th.shaker < 9) on('shaker', B / 2, B, 0.6); if (hush < 0.35 && th.bass < 9) on('bass', B / 2, B, 0.6); if (S.I > 0.24 && z.chance(0.3) && th.perc < 9) on('perc', B / 2, B, 0.6); S.must = !Object.keys(lay).some(k => lay[k].from === 0);
    } else if (S.k === 'void') { const o = want(0.7).filter(k => !['open', 'ride', 'snare'].includes(k)), k = S.glass ? 'pad' : o.length ? z.pick(o) : 'pad'; S.solo = z.chance(0.55); on(k, 0, B, 0.75); if (S.solo && th.pad < 9) on('pad', 0, B, 0.5); }
    else if (S.k === 'drift') {                      // no beat to carry it, so each section leans on something else
      const F = S.face, lean = { chords: ['chord'], arp: ['arp'], low: ['bass', 'kick', 'perc'], bells: ['vox'], all: ['arp', 'chord', 'bass', 'vox', 'perc'], tune: ['bass'], bare: [] }[F] || [];
      for (const k of want(F === 'bare' ? 0.25 : Math.max(0.3, I))) if (lean.includes(k) || k === 'pad' || k === 'bass' || z.chance(F === 'bare' ? 0.15 : 0.45)) on(k, prev.has(k) ? 0 : z.pick([0, u, B / 2 | 0]), B, DRUMMY.includes(k) ? 0.7 : 1);
      for (const k of lean) if (th[k] < 9 && !lay[k]) on(k, 0, B, DRUMMY.includes(k) ? 0.6 : 0.85); if (th.pad < 9) on('pad', 0, B, F === 'chords' && lay.chord ? 0.6 : 1);
    }
    else if (S.k === 'build') { if (th.pad < 9) on('pad'); on('kick'); S.gap = Math.round((z.pick([4, 6, 8, 8]) + (S.amt > 0.9 && z.chance(0.3) ? 8 : 0)) * C.N / 16 / 2) * 2; const hooks = { theme: 0.4 + g.led * 0.6, acid: g.acd * 1.3, gate: g.chd * g.pmp, arp: g.arp * 0.8, pulse: g.bas * 0.6 }; const h1 = z.weigh(hooks, 1.4); delete hooks[h1]; S.hooks = [h1, z.weigh(hooks, 1.4)]; S.roll = z.pick(['snare', 'clap', 'both', 'both']); S.riser = z.pick(['octave', 'fifth', 'shepard', 'siren']); S.pick = z.pick(['run', 'fill', 'voice', 'hush', 'fill', 'kick']); S.steps = 'pulse'; }
    else {                                         // grooves, verses, choruses, drops: whatever the intensity calls for, new things arriving one at a time
      const least = S.k === 'groove' || S.k === 'verse' ? 2 + Math.min(3, t.secs.slice(0, i).filter(s => s.k === S.k).length) : 4;      // a quiet track is a small band, not an empty room
      let set = want(S.k === 'drop' || S.k === 'chorus' ? Math.max(0.78, I) : I); if (set.length < least) set = keys.filter(k => th[k] < 9).sort((a, b) => th[a] - th[b]).slice(0, least); const fresh = set.filter(k => !prev.has(k)); const slotsN = Math.max(1, Math.floor(B / u)); let j = 0;
      for (const k of set) { if (S.k === 'groove' && t.form !== 'club' && !['kick', 'bass'].includes(k) && prev.has(k) && set.length > 5 && z.chance(0.16)) continue; const late = fresh.includes(k) && (S.k === 'groove' || S.k === 'verse') && !(S.prev === 'break' || S.prev === 'void') ? Math.min(slotsN - 1, j++) * u : 0; on(k, Math.min(B - u, late)); }
      if (S.k === 'groove' && B >= 16 && lay.kick && z.chance(0.22)) lay.kick.hole = [B / 2 - 2, B / 2];                       // the floor drops out for two bars
      if (S.second && lay.ride === undefined && th.ride < 9) on('ride');
    }
    if (g.joy > 0.45) party(C, S, z, on, lay, u);
    if (S.cutup) for (const k in lay) lay[k].from = 0;
    prev = new Set(Object.keys(lay).filter(k => lay[k].to >= B));
    const e = S.I; S.open = { intro: [0.32, 0.6], outro: [0.95, 0.35], break: [0.4, 0.95], build: [0.4, 2.6], void: [0.35, 0.45], drift: [0.35 + 0.35 * e, 0.4 + 0.55 * e], groove: [0.42 + 0.4 * e, 0.5 + 0.6 * e], verse: [0.55, 0.8], chorus: [0.95, 1.15], drop: S.second ? [1.05, 1.35] : [0.9, 1.15] }[S.k];
  });
}
// a party has its own rules. Before the drop something is always missing, in the drop nothing is
function party(C, S, z, on, lay, u) {
  const g = C.t.g, B = S.bars, has = k => C.th[k] < 9, drop = S.k === 'drop' || S.k === 'chorus';
  if (drop) { for (const k of ['kick', 'hat', 'open', 'snare', 'bass', 'chord']) on(k, 0, B, 1); if (has('shaker') || g.joy > 0.7) on('shaker'); if (S.second) on('ride', S.top ? 0 : B / 2); if (has('perc')) on('perc'); if (S.second && has('pad')) on('pad'); }
  else if (S.k === 'groove' || S.k === 'verse') { for (const k of ['ride', 'crush', 'open']) delete lay[k]; if (has('pad') && S.k === 'groove') delete lay.pad; on('kick'); on('hat'); on('bass', S.prev === 'intro' && B >= 8 && z.chance(0.4) ? B / 2 : 0); if (!lay.snare || lay.snare.from) on('snare', z.pick([0, B / 2])); if (B >= 8) on('open', B / 2, B, 0.7); }
  else if (S.k === 'break') { for (const k of ['kick', 'snare', 'bass', 'arp', 'perc', 'crush']) if (lay[k]) delete lay[k]; S.half = false; if (!S.cold) { on('hat', B / 2, B, 0.45); if (z.chance(0.6)) { S.claps = B / 2; } } if (has('chord') || g.joy > 0.6) on('chord', S.cold || z.chance(0.5) ? 0 : B / 2, B, 0.85); }
  else if (S.k === 'build') { S.hooks = z.pick([['theme', 'gate'], ['gate', 'theme'], ['theme', 'gate'], ['theme', 'arp']]); S.gap = Math.round(z.pick(S.amt > 0.95 ? [4, 8, 8, 16] : [4, 4, 8]) * C.N / 16 / 2) * 2; S.pick = z.pick(['shout', 'voice', 'fill', 'hush', 'kick', 'shout']); S.roll = 'both'; }
  else if (S.k === 'intro') { if (!lay.kick || lay.kick.from) on('kick'); if (!lay.hat) on('hat', B / 2); }
}
const barOf = (L, k) => L.at[mod(k, L.bars)];
const has = (S, k, b) => { const L = S.lay[k]; return L && b >= L.from && b < L.to && !(L.hole && b >= L.hole[0] && b < L.hole[1]) ? L.v : 0; };

// ---------- the score
function compose(al, t) {
  if (t.ev) return t;
  for (let i = 0; i < t.i; i++) if (t.idea === 'memory') prep(al, al.tracks[i]);
  const C = prep(al, t), { N, sc } = C, c = al.c, lanes = t.lanes = { hp: [], lp: [], gain: [], width: [], hall: [], dfb: [], lift: [] }, human = c.human, jit = rng(t.key('detail'), 'human'), idea = t.idea; C.ev = [];      // an idea may put another list in its place, so nobody keeps this one
  arrange(C); script(C); if (t.sung) ALBUM.song.plan(C);
  const put = C.put = (p, b, s, l, n, v, x) => { if (!(v > 0.012) || b >= t.bars) return null; if (n > 98) n = 86 + (n - 86) % 12; const w = (jit.next() - 0.5) * human, e = { p, b, s, l, t: 0, d: 0, n, v: v * (1 + w * 0.3), o: 1, ...x }; e.t = Math.max(0, C.pos(b, s) + (e.late || 0) + (jit.next() - 0.5) * human * 0.011); e.d = Math.max(0.02, C.pos(b, s + l) - C.pos(b, s)); C.ev.push(e); return e; };
  const lane = C.lane = (k, b, s, v, kind = 0) => lanes[k].push([C.pos(b, s), v, kind]);
  const chordOf = C.chordOf = (S, k) => { if (S.k === 'build') { const q = Math.min(3, Math.floor(4 * k / S.bars)); return C.climb[S.bars >= 4 ? q : 3]; } for (const [a, z] of S.turn) if (k >= a && k < z) return C.Z[mod(Math.floor((k - a) / C.fast), 8)]; const P = S.chords === 'B' ? C.B : C.A; return P[mod(Math.floor(k / C.fast), 8)]; };      // turn: where the bridge is played, over chords of its own
  const groove = C.groove = rng(t.key('groove'), 'kit'), thr = {}; for (const k of ALBUM.LANES) { const z = rng(t.key('groove'), 'thr', k); thr[k] = Array.from({ length: 32 }, () => z.R(0.12, 0.88)); }
  const M = b => t.at(t.bars > 1 ? b / (t.bars - 1) : 0.5);
  const pat = C.pat = (m, k, b, s, z) => { const q = (b % 2) * 16 + C.map[s], P = m.p[k], p = P.on[q]; if (p < 0.03) return 0; const x = p > 0.97 ? 1 : p + c.dens * (p > 0.45 ? 0.3 : 0.16), y = p < 0.42 ? lerp(thr[k][q], z.next(), 0.55) : thr[k][q] + z.R(-0.07, 0.07); if (p > 0.97 && c.dens < 0 && q % 4 && thr[k][q] < -c.dens * 0.45) return 0; return x > y ? P.vel[q] : 0; };

  // the root of the bass, chord tones, voicings
  const bassNote = ch => fold(t.root + semi(sc, idea === 'pedal' ? 0 : ch.deg, ch), t.bassLow || 28) + (C.lift || 0), home = () => C.low(57);
  const voicing = (ch, ext, center, rootless) => {
    let idx = ext < 0.5 ? [0, 4] : ext < 1.45 ? [0, 2, 4] : ext < 2.4 ? [0, 2, 4, 6] : ext < 3.3 ? [0, 2, 4, 6, 8] : [0, 2, 4, 6, 8, 10]; const at = i => semi(sc, ch.deg + i, ch) - semi(sc, ch.deg, ch), clash = (x, y) => { const d = mod(x - y, 12); return d > 0.4 && d < 1.45; };
    idx = idx.filter(i => i < 8 || !idx.some(j => j < 8 && clash(at(i), at(j)))); const root = fold(C.root() + semi(sc, ch.deg, ch), center - 6), bare = rootless && idx.length > 3;
    const o = idx.map(i => fold(C.root() + semi(sc, ch.deg + i, ch), center - 6)).sort((a, b) => a - b).filter((x, i, a) => !i || x - a[i - 1] > 0.3);
    if (o.length > 3 && o[1] - o[0] < 2.5 && o[1] - o[0] > 1.45) { o[1] += 12; o.sort((a, b) => a - b); }
    for (let g = 0; g < 4; g++) { const i = o.findIndex((x, i) => i + 1 < o.length && o[i + 1] - x > 0.4 && o[i + 1] - x < 1.45); if (i < 0) break; o[i] += 12; o.sort((a, b) => a - b); }      // two neighbours a semitone apart grind; with the lower one an octave up, the same chord opens
    return bare ? o.filter(x => Math.abs(mod(x - root + 6, 12) - 6) > 0.3) : o;
  };
  C.mid = (S, f) => S.k === 'drop' ? 63 : S.k === 'break' && f > 0.5 ? 64 : 61;      // chords and pads are laid out around the same note, so that they double each other instead of rubbing
  Object.assign(C, { bassNote, home, voicing, M });
  // a tune's note on its way to a pitch: strong notes that would grind against the chord step aside, everything else is left alone
  const pitch = C.pitch = (e, ch, shift = 0) => {
    if (e.semi !== undefined) return home() + semi(sc, ch.deg > 3 ? ch.deg - 7 : ch.deg, ch) + e.semi + 2 * shift;
    let i = e.idx + shift; if (e.rel) i += ch.deg > 3 ? ch.deg - 7 : ch.deg;
    else if (e.strong && !inChord(i, ch)) { const x = semi(sc, i, ch), hard = [0, 2, 4].some(k => { const d = mod(x - semi(sc, ch.deg + k, ch), 12); return d > 0.4 && d < 1.45 || d > 10.55 && d < 11.6; }); if (hard) i = inChord(i - 1, ch) ? i - 1 : inChord(i + 1, ch) ? i + 1 : i; }
    return home() + semi(sc, i, ch);
  };
  const sing = C.sing = (p, b, e, ch, v, x = {}) => { const { shift = 0, oct = 0, gate = 1, from = 0, ...o } = x; return put(p, b, e.s + from, Math.max(0.5, e.len * (e.len > 3 ? 0.94 : 0.8) * gate), pitch(e, ch, shift) + 12 * oct, v * (e.vel || 1), { m: C.mark, ...o }); };
  const play = C.play = (p, L, k, b, ch, v, x) => { C.mark = L.m; const at = mod(Math.floor(k), L.bars), bar = L.at[at]; for (const e of bar) if (!(x && x.only) || x.only(e, at)) { const { only, ...o } = x || {}; sing(p, b, e, ch, v, o); } C.mark = 0; };

  t.secs.forEach((S, i) => {
    C.lift = S.lift || 0; if (S.back) return;
    enter(C, S, t.secs[i - 1], t.secs[i + 1]);
    for (let k = 0; k < S.bars; k++) {
      const b = S.at + k, m = M(b), f = (k + 0.5) / S.bars, ch = chordOf(S, k), Q = { S, k, b, m, g: m.g, f, ch, open: lerp(S.open[0], S.open[1], f), z: rng(t.key('detail'), 'bar', b), last: k === S.bars - 1 };
      if (S.k === 'build') { build(C, Q); continue; }
      drums(C, Q); if (has(S, 'bass', k)) bass(C, Q); if (has(S, 'acid', k)) acid(C, Q, 1); if (has(S, 'acid2', k)) acid(C, Q, 2); if (has(S, 'chord', k) || S.stab && S.stab.some(q => k >= q.a && k < q.z)) chords(C, Q); if (has(S, 'pad', k)) pads(C, Q); if (has(S, 'arp', k)) arps(C, Q); if (has(S, 'vox', k)) vox(C, Q);
      tune(C, Q);
    }
  });
  C.lift = 0;
  if (IDEA[idea]) IDEA[idea](C);
  textures(C); handover(C);
  finish(C);
  return t;
}

// ---------- drums
const torn = g => Math.max(ramp(g.crs, 0.15, 0.45), ramp(g.hrd, 0.5, 0.7));      // noise through a torn speaker is for the rough styles. In a clean one it only sounds as if something were broken
function drums(C, Q) {
  const { t, N, put, pat } = C, { S, k, b, m, g, z, f } = Q, al = C.al, gz = rng(t.key('groove'), 'bar', b % 2), drop = S.k === 'drop' || S.k === 'chorus', D = C.D || (C.D = drumTraits(C)), neg = t.idea === 'negative' && !['intro', 'outro'].includes(S.k) ? new Set(barOf(C.line('theme'), k).map(e => e.s)) : null;
  const left = S.bars - 1 - k, phrase = k % 8 === 7 || left === 0, fz = z.next(), wantFill = S.k !== 'break' && S.k !== 'void' && has(S, 'snare', k) && (left === 0 ? S.next !== 'build' && fz < 0.35 + g.fil * 0.6 : phrase ? fz < 0.25 + g.fil * 0.55 : k % 4 === 3 && fz < g.fil * 0.35), fill = wantFill ? pickFill(C, Q) : null, from = fill ? N - fill.steps : 99;
  const late = g.lag * 0.024, on = { kick: has(S, 'kick', k), snare: has(S, 'snare', k), hat: has(S, 'hat', k), open: has(S, 'open', k), ride: has(S, 'ride', k), shaker: has(S, 'shaker', k), perc: has(S, 'perc', k), brk: has(S, 'brk', k), crush: has(S, 'crush', k) };
  if (S.half && k >= 2) { put('kick', b, 0, 2, null, 0.6 * g.kick); if (k % 2) put('kick', b, Math.min(N - 2, 10), 2, null, 0.45 * g.kick); put('snare', b, 8, 2, null, 0.42 * g.snl, { hall: 0.35 }); }
  if (!Object.values(on).some(x => x) && !fill) return;
  const auto = t.idea === 'automaton' ? automaton(C, b) : null, thin = S.k === 'outro' ? 0.85 : 1;
  for (let s = 0; s < N; s++) {
    if (neg && neg.has(s)) continue; const inFill = s >= from, acc = s % 4 === 0 ? 1 : s % 2 === 0 ? 0.86 : 0.7;
    if (on.kick && !(inFill && fill.mute)) { const v = pat(m, 'K', b, s, z); if (v) put('kick', b, s, 1, null, v * g.kick * on.kick * thin, { late: 0 }); else if (!inFill && g.kdrv > 0.4 && g.brk < 0.3 && s % 4 === 3 && z.chance(0.03)) put('kick', b, s, 1, null, 0.3 * g.kick, { soft: 1 }); }
    if (on.snare && !(inFill && fill.mute)) { const v = pat(m, 'S', b, s, z) * on.snare * thin; if (v) { snare(C, b, s, v * g.snl * (drop ? 1 : 0.86), g, { late: late * 0.7 }); } else if (g.gho > 0.05 && s % 2 && z.chance(g.gho * 0.2)) put('snare', b, s, 1, null, g.snl * z.R(0.1, 0.24), { late, r: z.R(0.96, 1.04) }); }
    if (on.hat && !inFill) {
      let v = auto ? (auto[s] ? acc : 0) : pat(m, 'H', b, s, z); if (!v && !auto && C.al.c.dens > 0 && s % 2 && z.chance(C.al.c.dens * 0.4)) v = 0.4;
      if (v) { const vv = v * g.hat * on.hat * acc * z.R(0.8, 1.05) * 0.8, w = Math.sin(s * 0.9 + b) * 0.45 * g.wid; if (z.chance((g.stu * 0.13 + (g.hdec < 0.16 ? 0.06 : 0)) * (drop ? 1.3 : 0.8))) { const n = z.pick([2, 2, 3, 4]); for (let j = 0; j < n; j++) put('hat', b, s + j / n, 0.4, null, vv * lerp(0.55, 1, j / n), { pan: w, r: D.hr * (1 + j * z.pick([0, 0.03, -0.03])), late: late * 0.6 }); } else put('hat', b, s, 0.8, null, vv, { pan: w, r: D.hr * z.R(0.97, 1.03), k: v > 0.85 && z.chance(0.3) ? 1 : 0, late: late * 0.6 }); }
    }
    if (on.open && !inFill) { const v = pat(m, 'O', b, s, z); if (v) put('open', b, s, 2, null, v * g.hat * on.open * 0.8 * (drop ? 1 : 0.75), { pan: 0.1 }); }
    if (on.ride && !inFill && (g.ride > 0.45 || S.second && k >= S.bars / 2 ? s % 2 === 0 : s % 4 === 2)) put('ride', b, s, 2, null, (0.24 + 0.3 * g.ride) * (s % 4 === 2 ? 1 : 0.7), { pan: 0.35 * g.wid });
    if (on.shaker && !inFill) put('shaker', b, s, 1, null, [0.5, 0.24, 0.62, 0.3][s % 4] * (0.35 + 0.65 * g.shk) * on.shaker, { pan: -0.4 * g.wid, late: late * 0.5 });
    if (on.perc && !inFill) {
      const v = pat(m, 'P', b, s, z); if (v && !D.tuned) { const q = (b % 2) * 16 + C.map[s], w = D.voice[q]; put('perc', b, s, 1, null, v * g.prc * on.perc * 0.62 * z.R(0.8, 1.08), { k: w, pan: D.pan[w] * g.wid, r: D.rate[w] * D.bend[q], dly: D.wet[w] * g.dly }); }
      for (const L of D.loops) if (g.prc + g.stu * 0.3 > L.need && L.hits.has((b * N + s) % L.len)) put('perc', b, s, 1, null, 0.42 * g.prc * on.perc * z.R(0.75, 1.1), { k: L.k, pan: L.pan * g.wid, r: L.r, dly: L.k > 1 ? 0.3 * g.dly : 0 });
    }
    if (on.crush && !inFill) for (const [j, L] of D.dirt.entries()) if (L.hits.has((b * N + s) % L.len) && !(j === 2 && b % 4 < 2)) put('dirt', b, s, 1, null, (0.3 + 0.34 * Math.min(1, g.crs)) * z.R(0.75, 1.1) * on.crush * torn(g), { k: j, r: L.r, pan: L.pan, dly: j === 2 ? 0.25 : 0 });
  }
  if (S.claps !== undefined && k >= S.claps) for (const s of [4, 12]) if (s < N) put('clap', b, s, 2, null, 0.5 * g.snl, { hall: 0.25 });
  if (drop && g.joy > 0.45) {
    if (k && k % 8 === 0) put('fx', b, 0, 16, null, 0.55, { k: 'crash' }); if (N === 16) for (const s of [4, 12]) if (s < from) put('clap', b, s, 2, null, 0.42 * g.joy * g.snl, { r: 0.94, hall: 0.12 });
    const Y = C.yell || (C.yell = yells(C)); if (Y.on && (S.second || S.top || Y.early) && k % 8 === 7) for (const s of Y.end) if (s < N) put('shout', b, s, 2, null, 0.5 * Y.v, { k: 0, pan: s % 8 ? 0.25 : -0.25, hall: 0.2 });
  }
  if (on.brk && g.brk > 0.12) breaks(C, Q, from, on.brk);
  if (fill) fill.play(C, Q, from);
}
function yells(C) { const g = C.t.g, z = rng(C.t.key('detail'), 'yells'); return { on: z.chance(0.2 + 0.5 * Math.min(1, g.joy)), early: z.chance(0.3), v: z.R(0.75, 1), end: z.pick([[12], [8, 12], [12, 14]]) }; }      // where the crowd shouts hey: at the end of eight bars. More often than that, it is a pack of dogs
function snare(C, b, s, v, g, x) { const w = g.snr; if (w < 0.8) C.put('clap', b, s, 2, null, v * Math.sqrt(1 - w) * 0.9, x); if (w > 0.2) C.put('snare', b, s, 2, null, v * Math.sqrt(w), x); }
const euclid = (n, len, rot = 0) => { const o = new Set(); for (let i = 0; i < n; i++) o.add((Math.floor(i * len / n) + rot) % len); return o; };
function drumTraits(C) {                           // the habits of this track's drummer
  const { t, N, al } = C, z = rng(t.key('groove'), 'traits'), g = t.g, poly = al.c.poly, D = { hr: z.R(0.9, 1.12), pan: [-0.35, 0.4, -0.6, 0.6], rate: range(4).map(() => z.R(0.82, 1.25)), wet: [0, 0.15, 0.4, 0.25], voice: Array.from({ length: 32 }, () => z.pick([0, 0, 1, 1, 2, 3])), bend: Array.from({ length: 32 }, () => z.chance(0.25) ? z.R(0.8, 1.3) : 1), loops: [], dirt: [] };
  for (let i = 16; i < 32; i++) if (z.chance(0.75)) { D.voice[i] = D.voice[i - 16]; D.bend[i] = D.bend[i - 16]; }
  const lens = t.idea === 'cross' ? [3, 5, 7] : z.chance(poly) ? [z.pick([5, 7, 9, 11, 13]), z.pick([3, 6, 7, 10, 15])] : [N, 2 * N];
  lens.forEach((len, i) => D.loops.push({ len, hits: euclid(Math.max(1, t.idea === 'cross' ? 1 : Math.round(len * z.R(0.14, 0.32))), len, z.int(len)), k: [2, 3, 1][i % 3], r: z.R(0.75, 1.4), pan: z.R(-0.8, 0.8), need: t.idea === 'cross' ? 0 : 0.35 + 0.25 * i + z.R(-0.1, 0.1) }));
  const cells = [[0, 3, 6, 10], [2, 7, 10, 15], [0, 6, 8, 14], [3, 11, 14], [4, 7, 12, 15], [2, 5, 10, 13]]; for (let j = 0; j < 3; j++) { const len = z.chance(poly * 0.6) ? z.pick([6, 12, 14, 24]) : j === 2 ? 2 * N : N; D.dirt.push({ len, hits: new Set(z.pick(cells).map(x => x % len)), r: z.R(0.7, 1.4), pan: z.R(-0.6, 0.6) }); }
  D.tuned = t.treat === 'drums'; return D;
}
// a rock drummer's two bars, cut into quarters of a bar and glued back together. 0 kick, 1 snare, 2 ghost, 3 hat, 4 open hat
const BREAKS = ['0.3.13.2.20313.2', '0.0313.2.2003.12', '0.3.1.02.0.31.3.', '0.331302.2031342', '003.1.32.300132.', '0.3.13.0.0.31.24', '03231302320.1323', '0.3213.22.0.1332'].map(s => [...s].map(x => x === '.' ? -1 : +x));
function breaks(C, Q, stop, lvl) {
  const { t, N, put } = C, { b, g, z, S } = Q, q = rng(t.key('groove'), 'break'), A = q.pick(BREAKS), B = q.pick(BREAKS), wild = clamp(g.stu * 0.62 + (Q.k % 4 === 3 ? 0.18 : 0), 0, 0.92), src = b % 2 ? B : A;
  for (let q4 = 0; q4 < N; q4 += 4) {
    const cut = z.chance(wild), at = cut ? z.pick([0, 4, 8, 12]) : q4 % 16, from = cut && z.chance(0.5) ? z.pick([A, B]) : src, r = cut && z.chance(0.25) ? z.pick([0.75, 1.5, 0.5, 1.26]) : 1, back = cut && z.chance(0.18), stut = cut && z.chance(0.35) ? z.pick([1, 2, 0.5, 4 / 3]) : 0;
    for (let i = 0; i < 4; i++) {
      if (q4 + i >= Math.min(N, stop)) break; const h = stut ? from[at] : from[(at + (back ? 3 - i : i)) % 16], step = stut ? stut : 1; if (stut && i > 0) break;
      const hit = (s, h, v) => { if (h >= 0) put('brk', b, s, 1, null, v * [0.95, 1, 0.32, 0.42, 0.5][h] * Math.min(1, g.brk) * lvl * z.R(0.85, 1.08), { k: h, r }); };
      if (stut) for (let x = 0; x < 4 && q4 + x < stop; x += step) hit(q4 + x, h < 0 ? 0 : h, 0.7 + 0.3 * x / 4); else hit(q4 + i, h, 1);
    }
  }
}
const RULES = [30, 90, 110, 150, 45, 105, 73];
function automaton(C, b) {                         // each bar is the child of the bar before; the first is the rhythm of the theme
  const { t, N } = C; if (!C.rows) { const z = rng(t.key('groove'), 'automaton'), rule = z.pick(RULES), seed = () => { const a = Array(N).fill(0); for (const s of C.al.theme.cell) a[Math.round((s % 16) * N / 16) % N] = 1; return a; }; let a = seed(); C.rows = []; C.rule = rule; for (let i = 0; i < t.bars; i++) { C.rows.push(a); const n = a.map((_, j) => rule >> (a[mod(j - 1, N)] * 4 + a[j] * 2 + a[(j + 1) % N]) & 1), q = sum(n); a = q === 0 || q > N * 0.72 || i % 16 === 15 ? seed() : n; } }
  return C.rows[b];
}
// the last beats of a phrase
const FILL = {
  roll:   { steps: 4, mute: 1, w: g => 1, play(C, Q, a) { for (let i = a; i < C.N; i++) C.put('snare', Q.b, i, 1, null, Q.g.snl * (0.32 + (i - a) * 0.1), { r: 1 + (i - a) * 0.04 }); } },
  toms:   { steps: 8, w: g => g.prk < 0.6 ? 1 : 0.4, play(C, Q, a) { const th = C.line('germ').at[0]; [0, 3, 6, 7].forEach((s, i) => { const e = th[i % th.length]; C.put('tom', Q.b, a + s, 2, null, 0.62 * Q.g.snl, { r: Math.pow(2, (semi(C.sc, e.idx) % 12) / 12) * 0.95, pan: (i - 1.5) / 3 }); }); } },      // the toms know the theme too
  kicks:  { steps: 4, mute: 1, w: g => g.kick, play(C, Q, a) { [0, 2, 3].forEach(s => C.put('kick', Q.b, a + s, 1, null, 0.85 * Q.g.kick)); } },
  stop:   { steps: 4, mute: 1, w: g => 0.7 + g.dly * 0.6, play(C, Q, a) { C.put('clap', Q.b, a, 2, null, 0.6 * Q.g.snl, { hall: 0.7, dly: 0.5 }); } },
  flam:   { steps: 2, w: g => 0.8, play(C, Q, a) { for (let i = 0; i < 3; i++) C.put('snare', Q.b, a + 1 + i / 3, 0.4, null, Q.g.snl * (0.2 + i * 0.09), { r: 1.1 }); } },
  zaps:   { steps: 8, w: g => g.prk * 0.8, play(C, Q, a) { [2, 5, 7].forEach((s, i) => C.put('zap', Q.b, a + s, 1, null, 0.3, { r: 0.8 + i * 0.25, dly: 0.4, pan: i % 2 ? 0.5 : -0.5 })); } },
  hats:   { steps: 8, w: g => g.hat * 0.8, play(C, Q, a) { for (let i = 0; i < 8; i++) C.put(i % 3 ? 'hat' : 'open', Q.b, a + i, 0.8, null, 0.4 * Q.g.hat, { r: 1 + i * 0.03 }); } },
  gun:    { steps: 4, mute: 1, w: g => ramp(g.hrd, 0.5, 0.9) * 2, play(C, Q, a) { for (let i = 0; i < 8; i++) if (i % 2 === 0 || i > 3) C.put('kick', Q.b, a + i / 2, 0.5, null, 0.8 * Q.g.kick, { r: 1 + i * 0.035, soft: i % 2 }); } },
  rattle: { steps: 8, mute: 1, w: g => ramp(g.hrd, 0.5, 0.9) * 1.6, play(C, Q, a) { for (let i = 0; i < 8; i++) { if (i % 4 !== 3) C.put('kick', Q.b, a + i, 0.8, null, 0.85 * Q.g.kick, { soft: i % 4 ? 1 : 0 }); C.put('dirt', Q.b, a + i, 0.7, null, 0.36, { k: 2, r: 0.7 + i * 0.1 }); } } },
  stutter:{ steps: 4, mute: 1, w: g => g.stu * 1.8, play(C, Q, a) { const n = Q.z.pick([6, 8, 12, 16]); for (let i = 0; i < n; i++) C.put(Q.g.snr > 0.4 ? 'snare' : 'clap', Q.b, a + i * 4 / n, 4 / n, null, Q.g.snl * (0.25 + 0.5 * i / n), { r: 1 + (Q.z.R(-0.2, 0.5)) * i / n }); } },
};
function pickFill(C, Q) { const g = Q.g, w = {}; for (const k in FILL) if (FILL[k].steps < C.N) w[k] = FILL[k].w(g); return FILL[Q.z.weigh(w)]; }

// ---------- bass
function bass(C, Q) {
  const { t, N, put, pat, sc, al } = C, { S, k, b, m, g, z, ch } = Q, q = C.bassCell || (C.bassCell = bassTraits(C)), lvl = has(S, 'bass', k) * g.bas * (S.k === 'drop' || S.k === 'chorus' ? 1 : 0.88), r0 = C.bassNote(ch), on = [];
  if (t.treat === 'bass' && !['intro', 'outro'].includes(S.k)) {                       // the theme goes underground
    const bar = barOf(C.line('theme'), k); C.mark = 1; for (const e of bar) { const n = fold(C.pitch(e, ch), 28) + (e.idx > 8 ? 12 : 0); put('bass', b, e.s, Math.max(0.8, Math.min(e.len, 4) * lerp(0.5, 0.95, g.bln)), n, lvl * e.vel, { o: Q.open, m: 1, w: q.wob[b % 4] }); } C.mark = 0; return;
  }
  const uni = S.stab && S.unison && S.stab.find(q => k >= q.a && k < q.z); if (uni) for (const e of barOf(C.line(uni.line), k - uni.a)) on.push([e.s, 0.95 * (e.vel || 1)]);
  else for (let s = 0; s < N; s++) { const v = pat(m, 'B', b, s, z); if (v) on.push([s, v]); }
  if (on.length === 1 && on[0][0] === 0 && g.bln > 0.85) { if (k % 8 && C.lastDeg === ch.deg && C.lastB === b - 1) { C.lastB = b; return; } let n = 1; while (k + n < S.bars && n < 8 && C.chordOf(S, k + n).deg === ch.deg && has(S, 'bass', k + n)) n++; put('bass', b, 0, n * N * 0.98, r0, lvl * on[0][1], { o: Q.open, w: q.wob[b % 4] }); C.lastDeg = ch.deg; C.lastB = b; return; }
  let oct = 0;
  on.forEach(([s, v], i) => {
    const nx = i + 1 < on.length ? on[i + 1][0] : N, slot = (b % q.len) * 16 + C.map[s], mv = q.move[slot % 64]; let n = r0, x = 0;
    if (g.boc > 0.25 && (g.boc > 0.75 ? (s >> 1) % 2 : q.oct[slot % 64] < g.boc)) x = 12; else if (mv.p < g.bml * 0.75 && s !== 0) { n = C.root() + semi(sc, ch.deg + mv.i, ch); n = fold(n, 28) + (mv.i >= 7 ? 12 : 0); if (n - r0 > 9.5) n -= 12; }
    if (k % 4 === 3 && nx === N && z.chance(0.4 + g.bml * 0.3) && !Q.last) { const c2 = C.chordOf(S, k + 1); if (c2.deg !== ch.deg) n = C.bassNote(c2); }
    const len = Math.max(0.5, (nx - s) * lerp(0.35, 1, clamp(g.bln, 0, 1))); put('bass', b, s, Math.min(len, 14), n + x, lvl * v, { o: Q.open, sl: C.prevBass !== undefined && z.chance(g.bgl) ? 1 : 0, w: q.wob[(b * 2 + (s >= N / 2 ? 1 : 0)) % 8] }); C.prevBass = n + x;
  });
}
function bassTraits(C) { const z = rng(C.t.key('groove'), 'bass'), move = Array.from({ length: 64 }, () => ({ p: z.next(), i: z.pick([4, 4, 7, 7, 2, 6, -1, 3, 9]) })), half = z.chance(0.6); if (half) for (let i = 32; i < 64; i++) if (z.chance(0.75)) move[i] = move[i - 32]; const w = [z.pick([1, 2, 3]), z.pick([2, 3, 4]), z.pick([1, 2, 4]), z.pick([3, 4, 6, 8])]; return { len: z.pick([2, 4, 4]), move, oct: range(64).map(() => z.next()), wob: [w[0], w[0], w[1], w[0], w[2], w[0], w[1], w[3]] }; }

// ---------- acid: sixteen (or fifteen, or twelve) steps with accents and slides, rewritten a little at a time
function riff(C, which) {
  const { t, N, al } = C, g = t.g, z = rng(t.key('groove'), 'acid', which), len = t.idea === 'cross' || z.chance(al.c.poly * 0.4) ? z.pick([12, 14, 15, 10]) : N, o = [], fill = clamp(0.5 + g.acd * 0.32 + z.R(-0.1, 0.1), 0.35, 0.95) * (which === 2 ? 0.7 : 1), pool = z.pick([[0, 0, 0, 7, 0, 4, -1], [0, 0, 7, 7, 6, 0, 3], [0, 0, 1, 0, 7, 0, 5], [0, 2, 0, 4, 0, 7, 6], [0, 0, 0, 0, 7, 1, 14]]);
  const cell = z.pick([[0, 3, 6, 8, 11, 14], [0, 2, 3, 6, 8, 10, 11], [0, 4, 6, 7, 10, 12], [0, 3, 4, 7, 8, 11, 12, 15]]), th = C.al.theme.germ.filter(e => e.s < 16);
  for (let i = 0; i < len; i++) { const e = t.treat === 'acid' && th.find(e => Math.round(e.s * N / 16) === i); o.push(e ? { on: 1, i: e.idx, acc: 1, sl: z.chance(0.35), len: 0.7, m: 1 } : { on: i === 0 || cell.includes(i % 16) && z.chance(0.9) || z.chance(fill * 0.7) ? 1 : 0, i: t.treat === 'acid' ? z.pick([0, 0, 0, 7]) : z.pick(pool), acc: z.chance(cell.includes(i % 16) ? 0.4 : 0.14), sl: z.chance(0.24), len: z.pick([0.5, 0.55, 0.75, 0.9]) }); }
  return o;
}
function acid(C, Q, which) {
  const { t, N, put, sc } = C, { S, k, b, g, z, ch, f } = Q, R = C['riff' + which] || (C['riff' + which] = riff(C, which)), deg = ch.deg > 3 ? ch.deg - 7 : ch.deg;
  if (k % 8 === 0 && k) { const u = rng(t.key('groove'), 'evolve', which, b); for (let j = 0; j < 2; j++) { const x = u.pick(R); if (x.m) continue; if (u.chance(0.5)) x.i = u.pick([0, 0, 7, 4, 6, 1]); else x.acc = !x.acc; if (u.chance(0.3)) x.sl = !x.sl; } }
  const wave = 0.5 - 0.5 * Math.cos(TAU * (b + (which === 2 ? 5 : 0)) / 16), open = Q.open * lerp(0.55, 1.5, S.k === 'drop' ? lerp(wave, f, 0.4) : wave), lvl = has(S, 'acid' + (which === 2 ? 2 : ''), k) * (0.5 + 0.5 * Math.min(1, g.acd));
  for (let s = 0; s < N; s++) {
    const n = b * N + s, x = R[n % R.length], pv = R[(n + R.length - 1) % R.length], nx = R[(n + 1) % R.length]; if (!x.on) continue;
    put('acid' + (which === 2 ? 2 : ''), b, s, x.sl && nx.on ? 1.05 : x.len, C.low(33) + (which === 2 ? 12 : 0) + semi(sc, x.i + deg, ch), lvl * (x.acc ? 1 : 0.72), { o: open, acc: x.acc ? 1 : 0, sl: pv.on && pv.sl ? 1 : 0, m: x.m || 0 });
  }
}

// ---------- chords, pads, arpeggios
// the tune as chords: every stroke of the riff carries the note the tune is standing on, with the chord tight underneath it. This is what a dance floor sings
function stabs(C, Q, q) {
  const { b, ch, k, g, z } = Q, L = C.line(q.line), f = (k - q.a + 0.5) / (q.z - q.a), o = lerp(q.o[0], q.o[1], f), v = 0.92 * lerp(q.v[0], q.v[1], f), tight = clamp(0.5 + 0.6 * g.chl, 0.5, 0.95), base = [0, 2, 4].map(i => semi(C.sc, ch.deg + i, ch));
  for (const e of barOf(L, k - q.a)) {
    let top = q.top ? C.pitch(e, ch) : fold(C.root() + base[0], 62); while (q.top && top < 64) top += 12; const under = [...new Set(base.map(x => { let n = fold(C.root() + x, Math.round(top) - 12); while (top - n < 1.6) n -= 12; return n; }))].filter(n => top - n < 13).sort((a, b) => a - b);
    C.put('chord', b, e.s, Math.max(0.7, e.len * tight), under.length ? [...under, top] : [top], v * (e.vel || 1), { o, m: q.top ? 1 : 0, late: 0 });
  }
}
function chords(C, Q) {
  const st = Q.S.stab && Q.S.stab.find(q => Q.k >= q.a && Q.k < q.z); if (st) return stabs(C, Q, st);
  const { t, N, put, pat, voicing } = C, { S, k, b, m, g, z, ch } = Q, lvl = has(S, 'chord', k) * Math.min(1, g.chd) * 0.9, on = []; for (let s = 0; s < N; s++) { const v = pat(m, 'C', b, s, z); if (v) on.push([s, v]); }
  if (!on.length && k % 2 === 0) on.push([z.pick([0, 6, 10]) % N, 0.6]);
  const center = C.mid(S, Q.f), notes = voicing(ch, g.ext, center, S.lay.bass), dub = g.dly > 0.7;
  if (on.length === 1 && on[0][0] === 0 && g.chl > 0.75) { if (k % 8 && C.chDeg === ch.deg && C.chB === b - 1) { C.chB = b; return; } let n = 1; while (k + n < S.bars && n < 4 && C.chordOf(S, k + n).deg === ch.deg) n++; put('chord', b, 0, n * N * 0.97, notes, lvl * 0.9, { o: Q.open }); C.chDeg = ch.deg; C.chB = b; return; }
  on.forEach(([s, v], i) => { const nx = i + 1 < on.length ? on[i + 1][0] : N; put('chord', b, s, Math.max(0.6, (nx - s) * clamp(g.chl, 0.08, 1)), notes, lvl * v, { o: Q.open * (dub ? lerp(0.6, 1.5, 0.5 + 0.5 * Math.sin(b * 0.7 + s)) : 1), late: g.lag * 0.02, dly: dub && z.chance(0.35) ? 0.6 : undefined }); });
}
function pads(C, Q) {
  const { t, N, put, voicing } = C, { S, k, b, g, ch } = Q; if (k && C.padB === b - 1 && C.padDeg === ch.deg && k % 8 && !(k === S.lay.pad.from)) { C.padB = b; return; }
  let n = 1; while (k + n < S.bars && (k + n) % 8 && C.chordOf(S, k + n).deg === ch.deg) n++; C.padB = b; C.padDeg = ch.deg;
  const calm = S.k === 'break' || S.k === 'drift' || S.k === 'void', v = has(S, 'pad', k) * Math.min(1, g.pad) * (calm ? 1 : S.k === 'drop' ? 0.62 : 0.72), notes = voicing(ch, g.ext, C.mid(S, Q.f));
  if (t.treat === 'slow') { const e = C.line('slow4').at.slice(mod(b, 32), mod(b, 32) + n).flat()[0]; if (e) notes.push(C.pitch(e, ch) + 12); }
  let low = C.bassNote(ch) + 24; if (notes.some(x => Math.abs(x - low) > 0.4 && Math.abs(x - low) < 1.45)) low -= 12; put('pad', b, 0, n * N, [low, ...notes], v, { o: Q.open, wet: calm ? 1 : 0.6 });
}
const ORDERS = [[0, 1, 2, 3, 2, 1], [0, 1, 2], [0, 2, 1, 3, 2, 4, 3, 1], [3, 2, 1, 0], [0, 3, 1, 4, 2], [0, 0, 3, 0, 2, 4, 0, 5], [0, 2, 4], [5, 3, 4, 2, 3, 1, 2, 0], [0, 4, 1, 5, 2], [0, 1, 4, 3, 2, 5, 4]];
function arpTraits(C) {                            // a figure with holes in it, and in the gentler styles whole bars of rest: an arpeggio that never stops is wallpaper
  const { t, N, al } = C, z = rng(t.key('groove'), 'arp'), g = t.g, ord = z.pick(al.c.poly > 0.6 ? ORDERS : ORDERS.slice(0, 5)), len = z.pick([N, N, N, N / 2, al.c.poly > 0.5 ? 12 : N]), gate = euclid(Math.max(2, Math.round(len * clamp(0.28 + g.arp * 0.42, 0.3, 0.9))), len, z.int(3));
  return { ord, len, gate, oct: z.pick([0, 0, 1]), acc: z.pick([3, 4, 3, 6, 5]), long: z.pick([0.5, 0.7, 0.9]), clock: t.idea === 'clocks' ? 0.75 : g.arr < 0.7 ? 2 : g.arr > 1.6 ? 0.5 : 1, bars: g.arp > 0.75 ? [1] : z.pick([[1, 1, 0, 0], [1, 1, 1, 0], [1, 0, 1, 0], [1, 1, 1, 1, 0, 0, 0, 0], [1]]) };
}
function arps(C, Q) {
  const { t, N, put, sc } = C, { S, k, b, g, z, ch } = Q, T = C.arpT || (C.arpT = arpTraits(C)), lvl = has(S, 'arp', k) * Math.min(1.1, g.arp) * 0.85, deg = ch.deg > 3 ? ch.deg - 7 : ch.deg, tones = g.ext > 2 ? [0, 2, 4, 6, 7, 9, 11, 13] : [0, 2, 4, 7, 9, 11, 14, 16], tide = t.idea === 'tides' ? 0.45 + 0.55 * Math.sin(TAU * b / 5) : 1;
  const th = t.treat === 'arp' ? barOf(C.line('theme'), k) : null; if (!th && !T.bars[k % T.bars.length] && S.face !== 'arp') return; let i0 = Math.ceil(b * N / T.clock);
  for (let i = i0; i * T.clock < (b + 1) * N - 1e-6; i++) {
    const s = i * T.clock - b * N; let n, v = i % T.acc === 0 ? 1 : 0.7, mk = 0;
    if (th) { let e = th[0]; for (const x of th) if (x.s <= s + 0.01) e = x; const own = th.some(x => Math.abs(x.s - s) < 0.5); if (!e) continue; n = C.pitch(e, ch) + (own ? 0 : [12, 0, 7, 12, 19][i % 5]); if (!own && !T.gate.has(i % T.len)) continue; v = own ? 1.1 : 0.5; mk = own ? 1 : 0; }
    else { if (!T.gate.has(i % T.len) && S.k !== 'drift') continue; n = C.home() + semi(sc, deg + tones[T.ord[i % T.ord.length]], ch); }
    put('arp', b, s, T.long * Math.max(1, T.clock), n + 12 * T.oct, lvl * v * Math.max(0.12, tide), { o: Q.open * lerp(0.7, 1.25, 0.5 + 0.5 * Math.sin(TAU * b / 11)), m: mk, pan: Math.sin(i * 1.7) * 0.35 * g.wid });
  }
}

// ---------- voices: a chant. One or two syllables on one or two notes, always at the same place in the bar, and then silence. That is all a voice needs to be sung along with
const CHANTS = ['x--x--x---------|................', 'x---x---x---....|................', '..x.x.x---......|................', 'x-x-x---........|x-x-x---........', '....x---........|....x---........', '..........x-x---|x---............', 'x-------x-x-x---|................', '................|x--x--x-x---....', '............x---|x-------........', '....x-x-x---....|............x-x-', 'x---............|................', '..x---..x---....|..x---..........', '....x.......x...|....x.......x.x.', 'x-x---x-x---x---|................'].map(ALBUM.readRhythm);
function chant(C) {
  const { t } = C, g = t.g, q = rng(t.key('detail'), 'vox'), R = q.best(CHANTS, x => -Math.abs(x.length - lerp(2, 7, g.vox)) * 0.35 + q.R(0, 1)), [y0, y1] = ALBUM.hook(q, g), top = q.pick([4, 4, 7, 2]), end = q.pick([top, top - 2, top - 1, top + 1]);
  const say = R.map(([s, len], i) => ({ s, len: Math.min(len, 5), y: i === R.length - 1 ? y1 : y0, i: i === R.length - 1 ? end : top })), more = g.vox > 0.55 || q.chance(0.35);
  return { bars: [0, 1, 2, 3].map(b => say.filter(e => e.s >> 4 === b % 2 && (b < 2 || more)).map((e, i, a) => ({ ...e, s: e.s % 16, cut: b === 3 && i === a.length - 1 && q.chance(0.3 + g.stu * 0.5) ? q.pick([2, 3, 4]) : 1 }))), rest: q.chance(0.65 - g.vox * 0.35) };
}
function vox(C, Q) {
  const { t, N, put, sc } = C, { S, k, b, g, z, ch } = Q, V = C.voxP || (C.voxP = chant(C)); if (V.rest && k % 8 < 4 && S.k !== 'break') return; const deg = ch.deg > 3 ? ch.deg - 7 : ch.deg, lvl = has(S, 'vox', k) * Math.min(1, g.vox) * 0.85;
  for (const e of V.bars[k % 4]) { if (e.s >= N) continue; const n = C.home() + semi(sc, deg + e.i, ch), cut = z.chance(g.stu * 0.25) ? 2 : e.cut; for (let j = 0; j < cut; j++) put('vox', b, e.s + j * e.len / cut, e.len / cut * 0.94, n, lvl * (1 - j * 0.12), { y: e.y, pan: (e.s % 4 - 1.5) * 0.12 * g.wid }); }
}

// ---------- the tune: who says it in which section, and how much of it. It is introduced, put together, stated, answered and taken apart
// again, always from the same end, so that by the second time round you know what comes next. And it is not always there
const TALK = {                                     // for each way the theme can appear: the two halves of a quiet passage; a verse the first time and later; a climax the first time and later
  germ: ['germ', 'call', 'germ', 'call', '', ''], bells: ['bone', 'bone', 'bone', 'bone', '', ''], bones: ['bone', 'bone', 'bone', 'bone', 'bone', 'theme'], hum: ['bone', 'theme', 'call', 'theme', 'theme', 'theme'], trade: ['bone', 'theme', 'call', 'theme', 'theme', 'theme'],
  bass: ['germ', 'bone', '', 'germ', '', ''], acid: ['germ', 'bone', '', 'germ', '', ''], arp: ['bone', 'theme', '', 'bone', '', ''], full: ['bone', 'theme', 'call', 'theme', 'theme', 'theme'], anthem: ['grow', 'theme', 'call', 'theme', 'theme', 'theme'],
  inverted: ['bone', 'inverted', 'call', 'inverted', 'inverted', 'theme'], retro: ['bone', 'retro', 'call', 'retro', 'retro', 'theme'], slow: ['bone', 'slow2', '', 'bone', '', ''], shards: ['shards', 'theme', 'shards', 'shards', 'shards', 'theme'],
  shadow: ['bone', 'theme', '', 'germ', 'shadow', 'shadow'], duel: ['bone', 'theme', 'germ', 'call', 'duel', 'duel'], drums: ['germ', 'call', '', 'germ', '', ''], ghost: ['germ', 'call', '', 'germ', '', ''],
}, SUNG = new Set(['hum', 'trade', 'full', 'anthem', 'inverted', 'retro', 'bones']);
const LOUD = { full: 'full', anthem: 'theme', trade: 'theme', bones: 'bone', inverted: 'inverted', retro: 'retro', shards: 'shards', shadow: 'shadow', duel: 'duel', hum: 'theme' };
function script(C) {                               // a cue: from bar a to bar z, part p plays this line at strength v. harm, ans, ctr: a second voice, an answer in the pauses, a slow line above
  const { t, al } = C, g = t.g, pr = al.c.presence, T = t.treat, W = TALK[T], F = C.fast, U = 8 * F, led = Math.min(1.05, g.led), joy = g.joy, bell = T === 'bells' ? 'bell' : 'soft', far = { hall: 0.5 }; let verses = 0, climaxes = 0;
  t.secs.forEach((S, i) => {
    const q = rng(t.key('detail'), 'sing', i), B = S.bars, L = S.cues = [], cue = (a, z, p, line, v, x = {}) => { z = Math.min(z, B); if (!line || z <= a) return; const { harm, ans, ctr, by, ...o } = x; L.push({ a, z, p, line, v, harm, ans, ctr, by, x: o }); if (line === 'bridge' || line === 'riff2') S.turn.push([a, z]); }, sing = x => S.must || q.chance(x), mid = B >= 2 * U ? U * Math.round(B / U / 2) : B >= 16 ? 8 : 0; S.turn = [];
    if (S.back) return;
    if (joy > 0.45 && C.slots > 1) { S.stab = []; if (festive(C, S, q, cue, { verses, climaxes, W, U, led, bell, units: Math.max(1, Math.floor(B / U)) })) { if (S.k === 'drop' || S.k === 'chorus') climaxes++; if (S.k === 'groove' || S.k === 'verse') verses++; return; } }
    if (S.k === 'intro') { if (sing(pr * (t.e < 0.4 ? 0.7 : 0.35))) cue(t.e < 0.35 ? 0 : B > 8 ? 8 : 4, B, bell, 'germ', 0.42, far); }
    else if (S.k === 'outro') { if (sing(pr * 0.8)) cue(0, B, bell, 'dust', [0.55, 0.3], far); }
    else if (S.k === 'break') {
      const solo = S.kind === 'solo', x = { hall: 0.35 + 0.3 * g.vrb }, harm = !solo && led > 0.3 && SUNG.has(T) ? 0.5 : 0; if (!sing(0.45 + 0.6 * pr) && S.kind !== 'song') return;
      if (W[0] === 'grow' && B >= 16 * F) { cue(0, 16 * F, bell, 'grow', [0.7, 0.86], x); cue(16 * F, B, bell, 'theme', 0.92, { ...x, harm }); }
      else { const first = W[0] === 'grow' ? 'bone' : W[0]; if (mid) cue(0, mid, bell, first, 0.74, x); cue(mid, B, bell, B - mid < U && T !== 'shards' ? first : W[1], [0.8, 0.94], { ...x, harm: B - mid >= U ? harm : 0, ans: harm && q.chance(0.4) ? 0.4 : 0 }); }
      if (S.next === 'build' && LOUD[T] && LOUD[T] !== 'duel' && B - mid >= U) cue(B - U / 2, B, 'lead', LOUD[T], 0.5 * g.led, { o: 0.35, off: U / 2 }); if (T === 'shadow') cue(mid, B, 'lead2', 'slowShadow', 0.3, { oct: -1, o: 0.4 });
    }
    else if (S.k === 'void') { if (S.solo) cue(0, B, bell, 'germ', 0.55, far); }
    else if (S.k === 'drift') {
      const v = 0.45 + 0.38 * S.I, x = { hall: 0.35 + 0.3 * g.vrb }, F0 = S.face, late = i === 0 ? 8 * Math.floor(B / 16) : 0;
      if (F0 === 'bare') { if (sing(0.4 * pr)) cue(late, late + 4 * F, bell, 'germ', v, far); } else if (F0 === 'tune') { if (B - late >= 2 * U) { cue(late, late + U, bell, 'bone', v, x); cue(late + U, B, bell, 'theme', [v, v * 1.1], x); } else cue(late, B, bell, 'theme', v, x); }
      else if (F0 === 'all') { if (B >= 2 * U) { cue(0, B - U, bell, 'theme', v, { ...x, harm: 0.4 }); cue(B - U, B, bell, q.chance(0.6) ? 'bridge' : 'full', v, { ...x, harm: 0.5 }); } else cue(0, B, bell, 'theme', v, { ...x, harm: 0.45, ans: 0.35 }); }
      else if (F0 === 'bells') cue(late, B, 'bell', 'bone', v * 0.9, { ...x, ans: 0.4, by: 'soft' }); else if (F0 === 'chords') { if (sing(0.55 * pr)) cue(late || mid, B, bell, 'bone', v * 0.85, x); } else if (F0 === 'low') { if (sing(0.5 * pr)) cue(mid, B, bell, 'germ', v * 0.9, { ...x, oct: -1 }); } else if (sing(0.3 * pr)) cue(mid, B, bell, 'germ', v * 0.8, x);
    }
    else if (S.k === 'drop' || S.k === 'chorus') {
      const n = climaxes++, v = led * (S.second ? 1 : 0.94), again = S.second || S.k === 'chorus' && n > 0, units = Math.max(1, Math.floor(B / U)), own = !W[4] || led < 0.2, tail = units * U;
      if (own) { if (led > 0.25 && T !== 'arp' && T !== 'acid') cue(0, B, 'lead', 'hook', v * 0.8, { ctr: S.second ? 0.4 : 0 }); else if (T === 'germ' || T === 'bells' || T === 'slow') cue(0, B, bell, W[1], 0.5, far); return; }
      if (T === 'duel') { for (let k = 0; k < B; k += 2) { const mine = k / 2 % 2 === 0; if (S.second || mine) cue(k, k + 2, 'lead', 'theme', v, { off: k }); if (S.second || !mine) cue(k, k + 2, 'lead2', 'shadow', v * (S.second ? 0.62 : 0.9), { off: k, oct: S.second ? -1 : 0, pan: 0.25 }); } return; }
      if (T === 'shadow') { const hold = g.hrd > 0.6 && !S.second; for (let k = 0; k < B; k += 4) cue(k + (hold ? 2 : 0), k + 4, 'lead', 'shadow', v, { off: k + (hold ? 2 : 0) }); return; }
      // the tune, then the tune again. The second time there is a bridge in the middle, a second voice, and somebody answering in the pauses
      const who = T === 'hum' ? 'soft' : 'lead', w = T === 'hum' ? 0.66 : v, plain = W[4] === 'theme', turn = again && plain && units > 1 ? (units === 2 ? 0 : units - 2) : -1, hush = !again && units > 1 && joy < 0.3 && led < 0.75 && q.chance(0.45);
      for (let j = 0; j < units; j++) {
        const a = j * U, last = j === units - 1, name = j === turn ? 'bridge' : again && last && !plain ? W[5] : W[4], sung = name === 'theme' && again && last ? 'full' : name, more = again || T === 'anthem' && j > 0; if (hush && !j) continue;
        const struckNow = joy > 0.45 && plain && !again, line = struckNow ? 'riff' : sung; if (T === 'trade' && plain) { for (let k = 0; k < U; k += 4 * F) { cue(a + k, a + k + 2 * F, 'lead', name, w, { off: k }); cue(a + k + 2 * F, a + k + 4 * F, 'soft', name, w * 0.95, { off: k + 2 * F, hall: 0.3 }); } continue; }
        cue(a, last ? tail : a + U, who, line, w, { harm: more && !struckNow ? 0.5 : 0, ans: again && name === 'theme' ? 0.42 : 0, ctr: again && (T === 'anthem' || last) ? 0.4 : 0 });
        if (joy > 0.45 && again && plain) cue(a, a + U, 'lead2', name === 'bridge' ? 'riff2' : 'riff', w * 0.6, { pan: 0.2 });      // the singer in front, the riff behind
      }
      if (tail < B) cue(tail, B, who, joy > 0.45 ? 'riff' : 'germ', w * 0.9);
    }
    else if (S.k !== 'build') {                    // grooves and verses
      const n = verses++, was = climaxes > 0;
      if (S.k === 'verse' && SUNG.has(T)) { if (!sing(0.25 + 0.75 * pr)) return; if (mid && !n) { cue(0, mid, 'soft', W[2], 0.6, { hall: 0.25 }); cue(mid, B, 'soft', B - mid >= U ? W[3] : W[2], 0.64, { hall: 0.25 }); } else cue(0, B, 'soft', B >= U ? W[n ? 3 : 2] : W[2], 0.62, { hall: 0.25, ans: n ? 0.4 : 0 }); }
      else if (was && led > 0.3 && sing(pr * 0.7)) cue(mid && q.chance(0.5) ? mid : 0, B, bell, W[2] || 'germ', 0.44, { ...far, ans: SUNG.has(T) ? 0.5 : 0 });
      else if (S.I > 0.5 && led > 0.45 && !W[4] && !['germ', 'bells', 'slow'].includes(T)) cue(mid, B, 'lead', 'hook', g.led * 0.5, { o: 0.8 });
      else if (sing(pr * (led < 0.25 ? 0.3 : 0.6))) cue(B >= 16 ? mid || 8 : 4, B, bell, 'germ', 0.36, far);
    }
  });
}
function festive(C, S, q, cue, { climaxes, verses, W, U, led, bell, units }) {      // how a party shows its tune: through a closed filter, then on a piano, then with everything at once. Returns false where the usual way will do
  const { t } = C, g = t.g, B = S.bars, T = t.treat, D = C.dress || (C.dress = (z => ({ way: z.weigh({ riff: 1.2, sing: 0.8, chant: 0.5 + g.vox * 0.5 }), unison: z.chance(0.3 + 0.5 * ramp(g.bto, 0.45, 0.75)), tease: z.chance(0.7) }))(rng(t.key('detail'), 'dress'))), stab = (a, z, line, v, o, top = true) => { z = Math.min(z, B); if (z > a) S.stab.push({ a, z, line, v: Array.isArray(v) ? v : [v, v], o: Array.isArray(o) ? o : [o, o], top }); };
  if (S.k === 'intro') { if (D.tease && B >= 8) stab(B / 2, B, 'riff', [0.4, 0.6], [0.22, 0.42]); return true; }
  if (S.k === 'outro') { stab(0, B / 2, 'riff', [0.7, 0.4], [0.7, 0.2]); return true; }
  if (S.k === 'break') {
    const line = 'theme', half = B >= 16 ? B / 2 : 0;
    if (S.cold) { cue(0, B, bell, line, 0.8, { hall: 0.3 }); stab(0, B, 'riff', 0.55, [0.5, 0.9], false); return true; }
    if (half) cue(0, half, bell, climaxes ? 'bridge' : 'bone', 0.72, { hall: 0.4 }); cue(half, B, bell, line, [0.82, 0.95], { hall: 0.32, harm: half ? 0.5 : 0 }); stab(half, B, half && climaxes ? 'riff' : 'riff', [0.45, 0.7], [0.4, 0.95], false); return true;
  }
  if (S.k === 'groove' || S.k === 'verse') {
    if (S.k === 'verse' || verses % 2) { cue(0, B, 'soft', verses > 1 ? 'theme' : 'call', 0.6, { hall: 0.25, ans: verses > 1 ? 0.35 : 0 }); if (B >= 16 && climaxes) stab(B / 2, B, 'riff', [0.35, 0.55], [0.28, 0.6]); }
    else stab(B >= 16 && !D.tease ? B / 2 : 0, B, 'riff', [0.42, 0.62], [0.26, 0.62]); return true;
  }
  if (S.k === 'drop' || S.k === 'chorus') {
    const last = S.top || S.k === 'chorus' && climaxes > 1, again = S.second || last || climaxes > 2, v = Math.max(0.75, led); S.unison = D.unison && (again || D.way !== 'sing');
    for (let j = 0; j < Math.max(1, units); j++) {
      const a = j * U, z = j === units - 1 || units < 2 ? B : a + U, turn = last && units > 1 && j === (units === 2 ? 0 : units - 2) || again && !last && units > 2 && j === 1;
      if (turn) { cue(a, z, 'lead', 'bridge', v, { harm: 0.5 }); stab(a, z, 'riff2', 0.8, 1.05); }
      else if (last || again && D.way !== 'chant') { cue(a, z, 'lead', last && j ? 'full' : 'theme', v, { harm: 0.5, ans: 0.4 }); stab(a, z, 'riff', 0.85, 1.15); }
      else if (D.way === 'sing') { cue(a, z, 'lead', 'theme', v * 0.95); stab(a, z, 'riff', 0.8, 1, false); }
      else if (D.way === 'chant' && j % 2 === 0) { stab(a, z, 'riff', 1, 1.1, true); if (again) cue(a, z, 'lead', 'hook', v * 0.6, { ctr: 0.35 }); }
      else { stab(a, z, 'riff', 1, 1.1); cue(a, z, 'lead', 'riff', v * 0.75, again ? { oct: 1 } : {}); }
    }
    return true;
  }
  return false;
}
function themeFilter(C, Q) {                       // some ideas hold back part of the theme
  const { t } = C, rep = Math.floor(Q.b / 8), reps = Math.max(1, Math.floor(t.bars / 8)), all = C.al.theme.line.ev.length, x = rep / Math.max(1, reps - 1);
  if (t.idea === 'accrete' || t.idea === 'erode') { const n = Math.max(1, Math.ceil(all * (t.idea === 'accrete' ? x : 1 - x) * 1.05)), order = C.ord || (C.ord = rng(t.key('theme'), 'order').shuffle(range(all))), L = C.line('theme'); let j = 0; const rank = new Map(); L.at.forEach((bar, bi) => bar.forEach(e => rank.set(bi * 100 + Math.round(e.s), t.idea === 'accrete' ? j++ : order[j++]))); return (e, bi) => (rank.get(bi * 100 + Math.round(e.s)) ?? 0) < n; }
  return null;
}
function tune(C, Q) {
  const { t } = C, { S, k, b, g, ch } = Q, T = t.treat, quiet = S.k === 'break' || S.k === 'drift' || S.k === 'void', only = themeFilter(C, Q) || undefined;
  if ((T === 'ghost' || T === 'drums') && S.k !== 'intro' && !(quiet && k < S.bars / 4)) for (const e of barOf(C.line('theme'), k)) { if (T === 'ghost') C.put(g.snr > 0.5 ? 'rim' : 'clap', b, e.s, 1, null, 0.42 * e.vel * (quiet ? 0.7 : 1), { m: 1, dly: 0.35, hall: quiet ? 0.6 : 0.2 }); else C.put('tuned', b, e.s, 2, fold(C.pitch(e, ch), 45) + (e.idx > 7 ? 12 : 0), 0.62 * e.vel, { m: 1, dly: 0.15, hall: quiet ? 0.5 : 0.15 }); }      // the theme as percussion
  if (t.idea === 'ringing' && quiet) return;
  for (const q of S.cues) {
    if (k < q.a || k >= q.z) continue; const at = k - q.a, L = C.line(q.line), v = Array.isArray(q.v) ? lerp(q.v[0], q.v[1], (at + 0.5) / (q.z - q.a)) : q.v, { off = 0, o = 1, ...x } = q.x, from = at + off;
    if (t.idea === 'hocket' && L.m === 1 && q.p !== 'bell' && !quiet) hocket(C, Q, L, from, v); else C.play(q.p, L, from, b, ch, v, { ...x, o: o === 1 ? Q.open : o, only });
    if (q.harm) harmony(C, Q, 'lead2', L, from, v * q.harm, only); if (q.ans) C.play(q.by || 'bell', C.line('answer'), from, b, ch, Math.min(0.6, v) * q.ans, { o: Q.open, hall: 0.4, dly: 0.25 }); if (q.ctr) counter(C, Q, q.ctr);
  }
}
function harmony(C, Q, p, L, k, v, only) {         // a second voice a third or a sixth below, always on a chord tone
  const { ch, b } = Q; C.mark = L.m; const at = mod(Math.floor(k), L.bars); for (const e of L.at[at]) { if (only && !only(e, at)) continue; if (e.semi !== undefined || e.rel) { C.sing(p, b, e, ch, v, { oct: -1, o: Q.open }); continue; } let i = e.idx - 2; while (!inChord(i, ch) && i > e.idx - 6) i--; C.sing(p, b, { ...e, idx: i, strong: false }, ch, v, { o: Q.open, pan: -0.25 }); } C.mark = 0;
}
function counter(C, Q, v) {                        // a slow line of thirds and sevenths over the top
  const { S, k, b, ch } = Q, { sc } = C; if (k && C.chordOf(S, k - 1).deg === ch.deg && k % 4) return; let n = 1; while (k + n < S.bars && (k + n) % 4 && C.chordOf(S, k + n).deg === ch.deg) n++;
  let best = 0, bs = 99; for (const i of [2, 6, 4, 9, 13, 11]) { const x = semi(sc, (ch.deg > 3 ? ch.deg - 7 : ch.deg) + i, ch), d = Math.abs(x - (C.ctr ?? 14)) + (i % 7 === 4 ? 1 : 0); if (d < bs) { bs = d; best = x; } } C.ctr = best; C.put('high', b, 0, n * C.N * 0.97, C.home() + 12 + best % 12, v, { o: Q.open, hall: 0.45 });
}
function hocket(C, Q, L, k, v) { const { b, ch } = Q; k = Math.floor(k); C.mark = 1; const j0 = sum(L.at.slice(0, mod(k, L.bars)).map(a => a.length)); L.at[mod(k, L.bars)].forEach((e, i) => { const w = (j0 + i) % 3; C.sing(['soft', 'lead2', 'bell'][w], b, e, ch, v * [0.95, 0.7, 0.8][w], { pan: [-0.75, 0.05, 0.75][w], o: Q.open, hall: 0.3 }); }); C.mark = 0; }

// ---------- entering a section, and the climb into a drop
function enter(C, S, pv, nx) {
  const { t, put, lane } = C, b = S.at, g = t.g, drop = S.k === 'drop', big = (drop || S.k === 'chorus') && pv && pv.k === 'build', amt = S.amt || 0.6, hard = ramp(g.hrd, 0.3, 0.9), d = g.drp, busy = S.I > 0.55 && g.kick > 0.4;
  const glad = ramp(g.joy, 0.25, 0.85), step = S.top ? 1 : S.second ? 0.75 : 0.5; lift = drop || S.k === 'chorus' ? Math.max(glad, 0.55 * ramp(d, 0.45, 1)) * step : 0;      // every drop is a step above the one before: more bottom, more top, and the last one is the loudest
  if (big) { lane('hp', b, 0, 20); lane('lift', b, 0, lift); lane('gain', b, 0, lerp(1, S.top ? 1.06 : S.second ? 0.98 : 0.93, glad)); lane('width', b, 0, 1.12); lane('hall', b, 0, 0.9); put('fx', b, 0, 16, null, 0.9 * lerp(0.5, 1, d), { k: 'crash' }); put('fx', b, 0, 16, null, (0.5 + 0.4 * amt) * lerp(0.6, 1, d), { k: 'boom' }); put('fx', b, 0, 24, null, 0.22 * d, { k: 'fall' }); }
  else {
    const G = { intro: 0.86, groove: 0.8 + 0.14 * S.I, verse: 0.86, chorus: 0.98, break: 0.74, void: 0.7, drift: 0.8, outro: 0.86, build: 0.76, drop: 0.96 }[S.k]; if (pv) for (const k of ['gain', 'width', 'hall', 'lift']) lane(k, b, -1.5, null); lane('lift', b, 0, lift, 1); lane('gain', b, 0, G * (1 - 0.2 * ramp(g.joy, 0.2, 0.9) * (S.k === 'groove' || S.k === 'verse' || S.k === 'intro' ? 1 : 0)), 1); lane('width', b, 0, g.joy > 0.45 && (S.k === 'groove' || S.k === 'verse') ? 0.78 : { break: 1.15, drift: 1.12, void: 1.1, build: 1, drop: 1.1, chorus: 1.08 }[S.k] || 0.95, 1); lane('hall', b, 0, S.k === 'break' || S.k === 'void' ? 1.3 : 1, 1); if (pv && S.k !== 'build') lane('hp', b, 0, 20);
    if (pv && busy) put('fx', b, 0, 16, null, (S.k === 'groove' ? 0.4 : 0.66) * lerp(0.45, 1, d), { k: 'crash' }); if (pv && (S.k === 'break' || S.k === 'void') && g.kick > 0.4) { put('fx', b, 0, 16, null, 0.55 * lerp(0.4, 1, d), { k: 'boom' }); put('fx', b, 0, 32, null, 0.14 * (0.4 + d), { k: 'fall' }); } if (drop || S.k === 'chorus') put('fx', b, 0, 8, null, 0.42 * d, { k: 'boom' });
  }
  if (S.k === 'break') { lane('dfb', b, 0, 1.2); } else lane('dfb', b, 0, 1);
  if (nx && nx.k !== 'build' && S.k !== 'build' && g.nse > 0.12 && S.bars >= 4) { const n = S.k === 'break' ? 2 : 1; put('fx', b + S.bars - n, 0, n * C.N - 0.1, null, 0.13 * g.nse * (nx.I > S.I ? 1.3 : 0.8), { k: 'rev' }); }
  if (S.glass) { lane('lp', b, 0, 900, 2); lane('lp', b + S.bars, 0, 20000, 2); }
}
function build(C, Q) {
  const { t, N, put, lane, sc } = C, { S, k, b, g, z, ch } = Q, total = S.bars * N, live = total - S.gap, amt = S.amt, on = h => S.hooks.includes(h), second = (h, f) => S.hooks.indexOf(h) === 1 && f < 0.4, hard = g.hrd > 0.55, T = LOUD[t.treat] === 'shadow' ? C.line('shadow') : C.line('theme');
  if (k === 0) {
    lane('hp', b, live * 0.3, 24); lane('hp', b, live, 260 + 460 * amt, 2); lane('width', b, live * 0.5, 1); lane('width', b, live, 0.4, 1); lane('hall', b, live * 0.4, 1); lane('hall', b, live, 1.3 + 0.8 * amt, 1);
    put('fx', b, 0, live, null, (0.16 + 0.42 * g.nse) * amt, { k: 'rise', chop: z.chance(0.5) ? 1 : 0 }); const from = Math.max(live / 2, live - 4 * N); put('fx', b, from, live - from, fold(C.root() + 7, 52), 0.34 * amt * (0.4 + 0.6 * g.nse), { k: 'tone', r: S.riser }); if (S.gap >= 6) put('fx', b, live, S.gap, null, 0.26 * amt, { k: 'rev' });
    lane('gain', b, live, 0.76); lane('gain', b, live + 0.2, 0, 1); put('clap', b, live, 2, null, 0.45, { hall: 0.9, dly: 0.5, fx: 1 });
  }
  if (k % Math.max(1, Math.round(S.bars / 4)) === 0) put('pad', b, 0, Math.min(Math.max(1, S.bars / 4) * N, live - k * N), [...C.voicing(ch, g.ext, 62 + 2 * Math.floor(4 * k / S.bars))], 0.5 * Math.max(0.4, g.pad), { o: 0.7 + Q.f * 1.2, wet: 1 });
  for (let s = 0; s < N; s++) {
    const n = k * N + s, left = total - n, f = n / live, beat = s % 4 === 0;
    if (left <= S.gap) { pickup(C, Q, S.gap - left, left, s); continue; }
    const chop = f < 0.25 ? 2 * N : f < 0.5 ? N : f < 0.75 ? 8 : f < 0.88 ? 4 : 2, roll = f < 0.3 ? 8 : f < 0.5 ? 4 : f < 0.75 ? 2 : 1, v = (0.28 + 0.72 * f) * amt * Math.max(0.55, g.snl), x = { r: 1 + 0.45 * f * f, pan: (s % 2 ? 1 : -1) * 0.25 * f, hall: 0.1 + 0.15 * f };
    if (hard && f > 0.5) { if (n % (f < 0.75 ? 2 : 1) === 0) put('kick', b, s, 1, null, 0.78 * g.kick, { r: 1 + 0.5 * (f - 0.5), soft: beat ? 0 : 1 }); if (f > 0.88) put('kick', b, s + 0.5, 0.5, null, 0.6 * g.kick, { r: 1 + 0.5 * (f - 0.5), soft: 1 }); }
    else if (beat && f < 0.88) put('kick', b, s, 1, null, (0.9 - 0.25 * f) * g.kick);
    if (roll === 8 ? s % 8 === 4 : s % roll === 0) { if (S.roll !== 'clap') put('snare', b, s, 1, null, v * (beat ? 1 : 0.72), x); if (S.roll !== 'snare') put('clap', b, s, 1, null, v * 0.8 * (beat ? 1 : 0.72), x); } if (f > 0.92) put('snare', b, s + 0.5, 0.5, null, v * 0.6, x);
    if (s % 4 === 2) put('open', b, s, 1, null, (0.2 + 0.4 * f) * g.hat, { r: 1 + 0.2 * f }); if (f > 0.5) put('shaker', b, s, 1, null, 0.2 + 0.3 * f, { pan: s % 2 ? 0.4 : -0.4 });
    const o = 0.45 * Math.pow(6, f);
    if (on('theme') ? !second('theme', f) : f >= 0.5 && !on('acid')) {                 // the first notes of the tune, repeated ever faster, hammering at the door
      let e; if (chop <= 4) { const a = T.at[0]; if (n % chop === 0) e = { ...a[Math.floor(n / chop) % Math.min(3, a.length)], len: 1, strong: true }; } else e = T.at[Math.floor((n % chop) / N) % T.bars].find(e => e.s === n % chop % N);
      if (e) { C.mark = T.m; C.sing('lead', b, { ...e, s, len: Math.min(e.len, chop) }, ch, (0.55 + 0.4 * f) * Math.max(0.6, Math.min(1, g.led)), { o, shift: f > 0.75 ? Math.floor((f - 0.75) * 24) : 0 }); C.mark = 0; }
    }
    if (on('acid') && !second('acid', f) || g.acd > 0.6 && f > 0.4) { const R = C.riff1 || (C.riff1 = riff(C, 1)), x = R[(n % Math.max(4, chop)) % R.length]; if (x.on) put('acid', b, s, x.len, C.low(33) + semi(sc, x.i + (f > 0.5 ? 2 * Math.floor((f - 0.5) * 8) : 0) + (ch.deg > 3 ? ch.deg - 7 : ch.deg), ch), 0.8, { o: 0.7 * Math.pow(4, f), acc: x.acc || f > 0.7 ? 1 : 0, sl: 0 }); }
    if (g.joy > 0.45 && f > 0.75 && s % 8 === 4) { const Y = C.yell || (C.yell = yells(C)); if (Y.on) put('shout', b, s, 2, null, (0.25 + 0.35 * f) * Y.v, { k: 0, r: 1 + 0.12 * f, hall: 0.25 }); }
    if (on('gate') && !second('gate', f) && (f < 0.5 ? 'x.xx.xx.x.xx.xx.xx.x.x'[s] === 'x' : f < 0.8 ? s % 2 === 0 : true)) put('chord', b, s, 0.7, C.voicing(ch, g.ext, 62), 0.6 * Math.max(0.5, g.chd), { o: 0.5 + 1.4 * f });
    if (on('pulse') || f >= 0.5 && !on('acid')) { const ev = f < 0.5 ? 2 : 1; if (n % ev === 0) put('bass', b, s, ev * 0.6, C.bassNote(ch) + (f > 0.75 ? 12 : 0), (0.55 + 0.2 * f) * Math.max(0.5, g.bas), { o: 0.5 + 2.6 * f * f, w: 0 }); }
    if (on('arp') && !second('arp', f) && g.arp > 0.1) { const T = C.arpT || (C.arpT = arpTraits(C)); if (f > 0.5 || T.gate.has(n % T.len)) put('arp', b, s, 0.7, C.home() + semi(sc, (ch.deg > 3 ? ch.deg - 7 : ch.deg) + [0, 2, 4, 7, 9, 11, 14, 16][T.ord[n % T.ord.length]], ch), (0.55 + 0.4 * f) * Math.max(0.6, g.arp), { o }); }
  }
}
function pickup(C, Q, at, left, s) {               // the hole before the drop: the echoes ring, and at most one voice leads into the downbeat
  const { t, put } = C, { S, b, g, ch } = Q, first = C.line('theme').at[0][0], x = { fx: 1 };
  if (S.pick === 'run' && left <= Math.min(4, S.gap)) put('lead', b, s, 0.8, C.home() + semi(C.sc, first.idx - left, ch), 0.62 + 0.08 * (4 - left), x);
  if (S.pick === 'fill' && left <= 4) put(left === 4 ? 'tom' : 'snare', b, s, 1, null, 0.5, { ...x, r: 1.3 - left * 0.08 });
  if (S.pick === 'shout' && (left === 4 || left === 2 && S.gap >= 6)) put('shout', b, s, 2, null, 0.85, { ...x, k: 0, r: left === 2 ? 1.06 : 1, hall: 0.35 });
  if (S.pick === 'voice' && at === 0) put('vox', b, s, S.gap - 0.4, C.home() + semi(C.sc, 4, ch), 0.75, { ...x, y: g.joy > 0.4 ? 'yeah' : 'ooh', hall: 0.4 });
  if (S.pick === 'kick' && left <= 4) put('kick', b, s, 1, null, 0.7 * Math.max(0.6, g.kick), { ...x, soft: 1, r: 1.1 }); if (S.gap >= 6 && left === 2) put('kick', b, s, 1, null, 0.5, { ...x, soft: 1 });
}

// ---------- the unusual ideas that add notes of their own. The others live in the plan (tempo, form), or above, where the notes they bend are made
const MORSE = { a: '.-', b: '-...', c: '-.-.', d: '-..', e: '.', f: '..-.', g: '--.', h: '....', i: '..', j: '.---', k: '-.-', l: '.-..', m: '--', n: '-.', o: '---', p: '.--.', q: '--.-', r: '.-.', s: '...', t: '-', u: '..-', v: '...-', w: '.--', x: '-..-', y: '-.--', z: '--..' };
const midSecs = C => C.t.secs.filter(S => !S.back && S.k !== 'build');
const eachBar = (C, f, secs = midSecs(C)) => { for (const S of secs) for (let k = 0; k < S.bars; k++) f(S, k, S.at + k, C.chordOf(S, k)); };
const IDEA = {
  phase(C) {                                       // two players, one figure; every few bars the second one is a sixteenth further ahead
    const { t, N } = C, L = 12, z = rng(t.key('detail'), 'phase'), cell = C.al.theme.germ.map(e => e.idx), hit = euclid(z.pick([5, 5, 7]), L, z.int(3)), idx = [...hit].sort((a, b) => a - b).map((s, i) => [s, cell[i % cell.length] + (i >= cell.length ? 7 : 0)]), every = Math.max(2, Math.round((t.bars * 0.8) / L));
    eachBar(C, (S, k, b, ch) => { if (S.k === 'groove' && k % 16 < 8) return; const sh = Math.floor(b / every) % L, lv = (S.k === 'drop' || S.k === 'chorus' ? 0.4 : 0.55) * (b < 2 ? 0.6 : 1); for (let s = 0; s < N; s++) for (const [who, off] of [[-0.7, 0], [0.7, sh]]) { const h = idx.find(x => x[0] === (b * N + s + off) % L); if (h && !(who > 0 && b < 2)) C.put('bell', b, s, 1.2, C.pitch({ idx: h[1], strong: true }, ch), lv * (h[0] % 3 ? 0.75 : 1), { pan: who, m: 1, hall: 0.2 }); } });
  },
  canon(C) { const { t, N } = C, D = rng(t.key('detail'), 'canon').pick([4, 6, 8, N]); for (const e of C.ev.filter(e => (e.p === 'lead' || e.p === 'soft') && e.m === 1)) { C.put('lead2', e.b, e.s + D, e.l, Array.isArray(e.n) ? e.n : e.n - 12, e.v * 0.62, { m: 1, o: e.o * 0.8, pan: 0.5, hall: 0.35 }); C.put('bell', e.b, e.s + 2 * D, e.l, e.n + 12, e.v * 0.32, { m: 1, pan: -0.6, hall: 0.5 }); } },
  ringing(C) {                                     // plain hunt with bobs, the way church bells are rung: neighbours swap places, and no order comes twice
    const { t, N, sc } = C, z = rng(t.key('detail'), 'ringing'), all = [...new Set(C.al.theme.line.ev.map(e => mod(e.idx, 7) + (e.idx > 6 ? 7 : 0)))].sort((a, b) => b - a), n = Math.min(all.length, z.pick([5, 6, 6, 7])), bells = z.shuffle(all).slice(0, n).sort((a, b) => b - a); let row = range(n), swap = 0, i = 0; const gap = t.bpm > 118 ? 2 : 1, seq = [];
    while (seq.length < t.bars * N / gap + n) { seq.push(...row, -1); if (i % 2) seq.push(...Array(n + 1).fill(-1)); const r2 = row.slice(); for (let j = swap; j + 1 < n; j += 2) { const x = r2[j]; r2[j] = r2[j + 1]; r2[j + 1] = x; } row = r2; swap ^= 1; if (++i % (2 * n) === 0) { const x = row[n - 1]; row[n - 1] = row[n - 2]; row[n - 2] = x; } }
    eachBar(C, (S, k, b, ch) => { const quiet = S.k !== 'drop' && S.k !== 'chorus', lv = quiet ? 0.6 : 0.32; if (S.k === 'groove' && k < S.bars / 2) return; for (let s = 0; s < N; s += gap) { const x = seq[(b * N + s) / gap]; if (x >= 0) C.put('bell', b, s, 3, C.home() + 12 + semi(sc, bells[x], ch) % 24, lv, { m: 1, pan: (x / (n - 1) - 0.5) * 1.3, hall: 0.4 }); } });
  },
  morse(C) {
    const { t, N } = C, u = t.bpm > 110 ? 1 : 0.5, steps = []; for (const ch of t.title.toLowerCase().normalize('NFD')) { if (MORSE[ch]) { for (const x of MORSE[ch]) steps.push(1, ...(x === '-' ? [2, 2] : []), 0); steps.push(0, 0); } else if (ch === ' ') steps.push(0, 0, 0, 0); } steps.push(...Array(12).fill(0));
    eachBar(C, (S, k, b, ch) => { if (S.k === 'drop' && S.second) return; for (let s = 0; s < N; s += u) { const i = Math.round((b * N + s) / u) % steps.length; if (steps[i] === 1) { let l = 1; while (steps[(i + l) % steps.length] === 2) l++; C.put('morse', b, s, l * u * 0.92, C.home() + 24, S.k === 'break' || S.k === 'drift' ? 0.4 : 0.28, { pan: 0.45, dly: 0.3, hall: 0.2 }); } } });
  },
  cross(C) { const { t, N, sc } = C, z = rng(t.key('detail'), 'cross'), L = [[3, z.pick([0, 4])], [5, z.pick([2, 7])], [7, z.pick([4, 9])]]; eachBar(C, (S, k, b, ch) => { if (S.I < 0.4 && S.k !== 'break' || k % 8 > 3) return; for (let s = 0; s < N; s++) L.forEach(([len, i], j) => { if ((b * N + s) % len === 0) C.put('bell', b, s, 1.5, C.pitch({ idx: i, rel: 1 }, ch) + (j === 2 ? 12 : 0), 0.3, { pan: [-0.7, 0, 0.7][j], hall: 0.2, dly: 0.15 }); }); }); },
  shepard(C) { const { t, N, sc } = C, gap = t.bpm > 125 ? 2 : 1, down = rng(t.key('detail'), 'shepard').chance(0.3) ? -1 : 1; let i = 0; eachBar(C, (S, k, b, ch) => { if (S.k === 'groove' && k % 16 < 8) return; for (let s = 0; s < N; s += gap) { i++; if (S.k === 'void' && s % 4) continue; for (let o = 0; o < 4; o++) { const x = mod(down * i, 7) + 7 * o, w = Math.exp(-(((x - 13) / 6.2) ** 2)); if (w > 0.12) C.put('bell', b, s, gap * 1.1, C.home() - 12 + semi(sc, x, ch), w * (S.k === 'drop' ? 0.34 : 0.46), { pan: Math.sin(i * 0.35) * 0.6, hall: 0.25 }); } } }); },
  stuck(C) {                                       // now and then the needle catches, and the bar goes round on its own first beats
    const { t, N } = C, z = rng(t.key('detail'), 'stuck'); for (const S of t.secs) for (let k = 3; k < S.bars; k += 4) if (S.k !== 'build' && z.chance(0.55)) stick(C, S.at + k, z.pick([2, 3, 4, 4, 6]));
  },
  vertical(C) { const { t, N, sc } = C, all = [...new Set(C.al.theme.line.ev.map(e => e.idx))].sort((a, b) => a - b); for (const S of midSecs(C)) if (['break', 'drift', 'void', 'intro', 'outro'].includes(S.k)) for (let k = 0; k < S.bars; k += 8) { const ns = all.map(i => C.home() + semi(sc, i)), n = Math.min(8, S.bars - k); C.put('pad', S.at + k, 0, n * N, ns, 0.62, { o: 0.9, m: 1, wet: 1 }); ns.forEach((x, i) => C.put('bell', S.at + k, i * 0.5, 6, x + 12, 0.34, { m: 1, hall: 0.6, pan: (i / ns.length - 0.5) * 1.4 })); } },
  overtones(C) { const { t, N } = C, r0 = C.low(28); for (const S of midSecs(C)) if (S.k !== 'drop' && S.k !== 'chorus') for (let k = 0; k < S.bars; k += 4) for (let h = 4; h < 17; h++) C.put('bell', S.at + k, (h - 4) * 2 % (4 * N), 10, r0 + 12 * Math.log2(h), 0.42 / Math.sqrt(h / 4), { hall: 0.5, pan: Math.sin(h * 2) * 0.7 }); },
  tides(C) { const { N } = C, L = { chord: 7, perc: 11, hat: 13, soft: 11, pad: 7, vox: 5 }; for (const e of C.ev) if (L[e.p]) e.v *= 0.42 + 0.58 * (0.5 + 0.5 * Math.sin(TAU * e.b / L[e.p] + L[e.p])); },
  memory(C) {                                      // an earlier track, heard through the wall
    const { t, al, N } = C, z = rng(t.key('detail'), 'memory'), past = al.tracks.slice(0, t.i).filter(x => x.e > 0.3), P = past.length ? z.pick(past) : al.tracks[0], K = prep(al, P), kind = LOUD[P.treat] && LOUD[P.treat] !== 'duel' ? LOUD[P.treat] : 'theme', L = K.line(kind); C.quote = P.i;
    const S = t.secs.filter(s => !s.back && ['break', 'drift', 'void', 'verse', 'groove', 'outro'].includes(s.k)).sort((a, b) => b.bars * (b.k === 'break' ? 2 : 1) - a.bars * (a.k === 'break' ? 2 : 1))[0] || t.secs[0], n = Math.min(8, S.bars), from = S.at + S.bars - n;
    for (let k = 0; k < n; k++) { const b = from + k, ch = K.B[k % 8], fade = Math.sin(Math.PI * (k + 0.5) / n); for (const e of L.at[k % L.bars]) { const s = Math.min(N - 1, Math.round(e.s * N / P.n)); C.put('wall', b, s, e.len, C.low(45) + semi(P.mode.sc, e.semi === undefined ? e.idx : 0, ch) + (e.semi || 0), 0.75 * fade * e.vel, { m: L.m }); } for (let s = 0; s < N; s += 4) C.put('wallkick', b, s, 1, null, 0.6 * fade); }
  },
  pause(C) {                                       // at the height of it, one bar of nothing
    const { t } = C, S = t.secs.filter(s => s.k === 'drop' || s.k === 'chorus' || s.k === 'groove').sort((a, b) => b.I - a.I || b.at - a.at)[0]; if (!S || S.bars < 8) return; const at = S.at + (S.bars >= 16 ? S.bars / 2 : S.bars / 2) - 1, T0 = t.barT[at], T1 = t.barT[at + 1]; C.ev = C.ev.filter(e => !(e.t >= T0 - 0.02 && e.t < T1 - 0.02)); for (const e of C.ev) if (e.t < T0 && e.t + e.d > T0) e.d = Math.max(0.02, T0 - e.t); C.pauseAt = at;
    C.put('fx', at + 1, 0, 16, null, 0.95, { k: 'crash' }); C.put('fx', at + 1, 0, 16, null, 0.8, { k: 'boom' }); C.put('fx', at, C.N / 2, C.N / 2 - 0.1, null, 0.22, { k: 'rev' });
  },
};
function stick(C, b, n) { const { N } = C, bar = C.ev.filter(e => e.b === b && e.p !== 'fx' && e.p !== 'pad'); if (!bar.length || n >= N) return; const drop = new Set(bar.filter(e => e.s >= n)); C.ev = C.ev.filter(e => !drop.has(e)); for (const e of bar) { if (drop.has(e)) continue; e.l = Math.min(e.l, n - e.s); e.d = Math.max(0.02, C.pos(b, e.s + e.l) - C.pos(b, e.s)); for (let s = e.s + n; s < N; s += n) { const x = { ...e, s, t: C.pos(b, s) + (e.t - C.pos(b, e.s)) }; C.ev.push(x); } } }

// ---------- weather, and the note that leads into the next track
function textures(C) {
  const { t, put } = C, g = t.g, P = t.place; if (g.tex < 0.05) return; const z = rng(t.key('weather'), 'when'), quiet = { break: 1, void: 1.15, drift: 0.95, intro: 0.9, outro: 0.9 }; let last = -99, n = 0;
  for (const S of t.secs) {                        // the bed never stops. Its detail and the calls from far away come where the music leaves room for them
    const open = quiet[S.k], v = g.tex * (open || 0.5) * z.R(0.8, 1.1), long = S.bars * C.N; put('tex', S.at, 0, long, null, Math.min(1, v), { k: 0 }); if (open ? z.chance(0.85) : z.chance(0.3)) { const from = open && S.bars >= 8 && z.chance(0.4) ? S.bars >> 1 : 0; put('tex', S.at + from, 0, long - from * C.N, null, Math.min(1, v * (open ? 0.62 : 0.5)), { k: 1 }); }
    if (open) for (let k = 0; k < (S.bars >= 12 ? 2 : 1); k++) { const b = S.at + (k ? (S.bars >> 1) + z.int(Math.max(1, S.bars >> 2)) : z.int(Math.max(1, Math.min(3, S.bars - 1)))), at = t.barT[b]; if (at - last < 14 || !z.chance(0.8)) continue; last = at; put('call', b, z.pick([0, 0, 8, 12]) % C.N, 32, null, Math.min(0.9, g.tex * (open || 1) * z.R(0.5, 0.85) * (0.75 + 0.5 * P.force)), { k: n++ % P.calls.length, r: z.R(0.94, 1.06) }); }
  }
}
function handover(C) {                             // under the last bars, the home note of what comes next
  const { t, al, put } = C, nx = al.tracks[t.i + 1]; if (!nx || t.link.k === 'cut' || t.link.k === 'mix') return; const n = Math.min(4, t.secs[t.secs.length - 1].bars), m = fold(nx.root, 57); put('hand', t.bars - n, 0, n * C.N, [m, m + 7, m + 12], 0.34, { wet: 1 });
}

// Nothing but air for more than a few seconds is a hole, not a breath, whatever led to it: a chord is held there. Only the voids may be empty, and not for long
const AIR = new Set(['tex', 'call', 'fx', 'hand']);
function fill(C) {
  const { t, N, put } = C, total = t.len, iv = C.ev.filter(e => !AIR.has(e.p) && e.v > 0.02).map(e => [e.t, e.t + e.d]).sort((a, b) => a[0] - b[0]), holes = []; let end = 0;
  for (const [a, z] of [...iv, [total, total]]) { if (a - end > 3) holes.push([end, a]); end = Math.max(end, z); }
  for (const [x, y] of holes) for (let b = 0; b < t.bars;) {
    const S = t.secs.find(q => b >= q.at && b < q.at + q.bars), k = b - S.at, ch = C.chordOf(S, k), t0 = t.barT[b]; if (t0 < x - 0.6 * (t.barT[b + 1] - t0) || t0 > y - 1.2 || y - x < (S.k === 'void' ? 7 : Math.max(3, 1.1 * (t.barT[b + 1] - t0)))) { b++; continue; }
    let n = 1; while (k + n < S.bars && n < 4 && C.chordOf(S, k + n).deg === ch.deg && t.barT[b + n] < y - 0.6) n++;
    const f = (k + 0.5) / S.bars; put('pad', b, 0, n * N, C.voicing(ch, t.g.ext, C.mid(S, f)), 0.55 * clamp(t.g.pad, 0.55, 1), { o: lerp(S.open[0], S.open[1], f), wet: 1 }); b += n;
  }
}

// ---------- the last pass: play the second half of a palindrome, make the mix points, sort, and measure every bar for the picture
function finish(C) {
  const { t, N, al } = C;
  if (t.idea === 'mirror') for (const e of C.ev.filter(e => e.p !== 'fx' && e.p !== 'hand' && e.p !== 'tex' && e.p !== 'call' && e.b < t.bars / 2)) { const held = e.n !== null && e.n !== undefined, end = (t.bars - e.b) * N - e.s - (held ? e.l : 0), b = Math.floor(end / N), s = end - b * N, S = t.secs.find(q => b >= q.at && b < q.at + q.bars); if (S && S.back) C.put(e.p, b, s, e.l, e.n, e.v, { ...e, p: e.p, b, s }); }
  if (t.sung) ALBUM.song.sing(C); fill(C); const total = t.len; let ev = C.ev.filter(e => e.t < total - 0.01 && e.v > 0.012); for (const e of ev) { if (e.t + e.d > total + 0.4) e.d = Math.max(0.03, total + 0.4 - e.t); delete e.late; }
  ev.sort((a, b) => a.t - b.t || (a.p < b.p ? -1 : 1)); t.ev = ev;
  for (const k in t.lanes) { const L = t.lanes[k].sort((a, b) => a[0] - b[0]); let v = { hp: 20, lp: 20000 }[k] || 1; for (const x of L) if (x[1] === null) { x[1] = v; x[2] = 0; } else v = x[1]; t.lanes[k] = L; }
  if (t.i > 0 && al.tracks[t.i - 1].link.k === 'mix') { const T1 = t.barT[ALBUM.swapAt(al.tracks[t.i - 1].link.over)]; t.lanes.hp = [[0, 230, 0], [T1 - 0.01, 230, 0], [T1, 20, 0], ...t.lanes.hp.filter(x => x[0] > T1)]; }       // the DJ's bass swap: the new track's low end waits, and half way it takes over
  if (t.link.k === 'mix') { const T1 = t.barT[t.bars - t.link.over + ALBUM.swapAt(t.link.over)]; t.lanes.hp = [...t.lanes.hp.filter(x => x[0] < T1 - 0.03), [T1 - 0.03, 20, 0], [T1, 230, 2], [t.len - 0.02, 420, 2]]; }
  measure(t); delete C.ev; delete C.put;
}
const WEIGHT = { song: 0.7, shout: 0.4, kick: 1, snare: 0.7, clap: 0.6, brk: 0.5, dirt: 0.7, bass: 0.8, acid: 0.7, acid2: 0.6, chord: 0.5, lead: 0.9, lead2: 0.5, arp: 0.35, hat: 0.16, open: 0.3, ride: 0.3, shaker: 0.1, perc: 0.25, vox: 0.5, pad: 0.4, soft: 0.45, bell: 0.3 };
function measure(t) {                              // per bar: how much is going on, how rough, how the drums fall
  const M = t.meas = Array.from({ length: t.bars }, () => ({ e: 0, kick: 0, top: 0, rough: 0 }));
  for (const e of t.ev) { const m = M[e.b]; if (!m) continue; const w = (WEIGHT[e.p] || 0.1) * e.v, long = e.d > 1 ? Math.min(16, Math.ceil(e.l / t.n)) : 1; if (long > 1) for (let j = 0; j < long && e.b + j < t.bars; j++) M[e.b + j].e += w * 2; else m.e += w; if (e.p === 'kick') m.kick += e.v; if (e.p === 'hat' || e.p === 'open' || e.p === 'ride' || e.p === 'shaker') m.top += e.v; if (e.p === 'dirt' || e.p === 'acid' || e.p === 'acid2') m.rough += e.v; }
  M.forEach((m, b) => { const d = t.d[b] * t.n; m.e = Math.sqrt(m.e / d / 9); });
}

Object.assign(ALBUM, { compose, prep, euclid, IDEA_NOTES: Object.keys(IDEA) });
})(typeof window === 'undefined' ? globalThis : window);
