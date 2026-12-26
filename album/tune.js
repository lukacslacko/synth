// ======================================================================================
// The tune. An album has one, and it has to be something a person could sing back after hearing it twice.
//
// It is made the way songs are: a phrase of two bars with a rhythm worth remembering, a long note at its end and then a
// breath. The phrase comes again with another ending, something new happens, and it comes home. A few hundred such tunes are
// drafted and judged as tunes, and the best one is kept. Out of it come the other things a track can play:
//
//   line      the tune itself, eight bars                    germ     its first phrase
//   bridge    eight bars of something else, higher or calmer, that lead back to it
//   bone      the few long notes that hold it up: the tune at its simplest
//   answer    what a second player says while the first one breathes
//   riff      the same notes in the rhythm of a dance record, struck instead of sung
//   shadow    the phrase upside down in hard intervals, for the harsh places
//
// Pitches are scale indices: 0 is the tonic, 7 the octave. Times are sixteenths, sixteen to a bar.
// ======================================================================================
(root => {
const ALBUM = root.ALBUM, { clamp, lerp, mod, sum, rng, semi, inChord, MODES } = ALBUM;

// ---------- rhythms of two bars. x a note, - held, . a rest. Every one of them ends in a long note and a breath, because that is where singers breathe
const PHRASES = `
x-------x-------|x-----------....   x-----------x---|x-----------....   x-----x---------|x-----------....   ....x---x-------|x-----------....   x---------x-----|x---------......
x-------x---x---|x-----------....   x---x---x-------|x-----------....   x-----x-----x---|x-----------....   x-----x-x-------|x-----------....   ....x---x---x---|x-----------....
x---------x-x---|x-----------....   x---x---x-----x-|----------......   x-------x-----x-|----------......   x-------x-------|x---x-------....   x-----x---x-----|x-----------....
x---x---x---x---|x-----------....   x--x--x---x-----|x-----------....   x-----x-x---x---|x-----------....   x---x-x-x-------|x-----------....   x-------x-x-x---|x-----------....
..x-x-x-x-------|x-----------....   x-----x-----x---|x---x-------....   x-x-x---x-------|x-----------....   ....x-x-x---x---|x-----------....   x--x--x-----x---|x-----------....
x-----x---x---x-|----------......   x---x-x-....x---|x-----------....   x-------x---x---|x---x-------....   ....x---x---x-x-|x-----------....   x---x---x-----x-|------x-----....
x---x-x-x---x---|x-----------....   x-x-x---x---x---|x-----------....   x--x--x-x---x---|x-----------....   x-----x-x-----x-|x-----x-----....   x---x---x---x---|x---x-------....
..x-x-x-x---x---|x-----------....   x--x--x---x---x-|----------......   x---x-x---x-x---|x-----------....   x-----x-x-x-x---|x-----------....   x--x--x-........|x--x--x-........
x-----x---x-....|x-----x---x-....   x---x---x-x-x---|x-----------....   ..x-x---x-x-x---|x-----------....   x---x-x---x---x-|----------......   x-x-x-----x-----|x-----x-----....
x-x-x-x-x---x---|x-----------....   x---x-x-x---x-x-|x-----------....   x--x--x-x--x--x-|x-----------....   x---x---x---x---|x---x---x---....   x-x-x---x-x-x---|x-----------....
x--x--x---x-x---|x-----x-----....   x-----x-x---x---|x---x-x-----....   x---x-x-x-------|x---x-x-x---....   ..x-x-x---x-x-x-|----------......   x-x-x---....x-x-|x-----------....
x-x-x-x-x-x-x---|x-----------....   x-x-x---x-x-x---|x---x-------....   x--x--x-x--x--x-|x---x-------....   x---x-x-x---x-x-|x---x-------....   x--x--x-..x-x---|x--x--x-........
x-x-x-x-x-x-x-x-|x-----------....   x-xx--x-x-xx--x-|x-----------....   x--x--x-x--x--x-|x--x--x-----....   x-x-x-x-x---x---|x-x-x-------....`.trim().split(/\s+/).map(read);

// the rhythms of dance records: one bar, or two, struck again and again
const RIFFS = `
x--x--x--x--x-x-   x--x--x---x-x---   x-----x--x--x---   x--x--x-..x-x---   ..x-..x-..x-..x-   x-x-..x-..x-..x-   x--x--x-x--x--x-   x---x--x--x-x---
x--x--x--x--x-x-|x--x--x--x--x---   x--x--x---x--x--|x-x---x---x-x---   x-----x-..x-x-x-|x-----x---x-....   x-x-x--x--x--x--|x-x-x--x--x-....   ..x--x--x-x--x--|..x--x--x-x-x---
x--x-x-x--x-x---|x--x-x-x--x---..   x---..x-x--x--x-|x---..x-x--x--..   x-x---x-x---x-x-|..x---x-x---x---`.trim().split(/\s+/).map(read);

function read(s) {                                 // a drawn rhythm -> [[onset, length], ...]
  const t = s.replace(/\|/g, ''), out = []; for (let i = 0; i < t.length; i++) { if (t[i] !== 'x') continue; let n = 1; while (t[i + n] === '-') n++; out.push([i, n]); } out.n = t.length; return out;
}
const lean = on => sum(on.map(s => s % 8 === 0 ? 0 : s % 4 === 0 ? 0.1 : s % 2 === 0 ? 0.55 : 1)) / Math.max(1, on.length);      // how far a rhythm leans away from the beat
const PLANS = [[0, 5, 2, 6], [0, 5, 3, 4], [0, 3, 5, 6], [0, 6, 5, 4], [0, 2, 5, 6], [5, 3, 0, 4], [0, 6, 3, 5], [5, 6, 0, 0], [0, 0, 5, 6], [0, 3, 0, 4], [0, 4, 5, 3], [0, 6, 5, 6]];      // the chords a tune has in mind while it is written
const tone = (i, deg) => { for (const d of [0, -1, 1, -2, 2]) { const k = mod(i + d - deg, 7); if (k === 0 || k === 2 || k === 4) return i + d; } return i; };

// ---------- one phrase: a shape, drawn over a rhythm. Notes that matter stand on the chord, the others walk between them
const SHAPES = {
  arch: x => Math.sin(Math.PI * Math.min(1, x * 1.05)), fall: x => 1 - x, rise: x => x, valley: x => 1 - Math.sin(Math.PI * x), hang: x => x < 0.55 ? 1 : 1 - (x - 0.55) / 0.45, wave: x => 0.5 + 0.5 * Math.sin(x * 5.2), late: x => x < 0.5 ? 0.12 : Math.sin(Math.PI * (x - 0.5)), leap: x => x < 0.02 ? 0 : 1 - 0.75 * x,
};
function phrase(r, on, base, chords, c, o = {}) {
  const kind = o.kind || r.pick(['arch', 'arch', 'fall', 'rise', 'valley', 'hang', 'wave', 'late', 'leap', 'leap', 'leap']), f = SHAPES[kind], tall = o.tall ?? lerp(2.2, 6, r.next() * 0.5 + c.leap * 0.5), end = on[on.length - 1][0] || 1, sticky = 0.16 + 0.16 * r.next(), out = []; let was = null;
  on.forEach(([s, len], i) => {
    const deg = chords[(s >> 4) % chords.length], strong = s % 8 === 0 || len >= 6, want = base + f(s / end) * tall + r.R(-0.45, 0.45); let k = Math.round(want);
    if (was !== null) {
      const far = kind === 'leap' && i === 1 ? 7 : strong ? 3 : 1 + (r.chance(c.leap * 0.4) ? 1 : 0); k = clamp(k, was - far, was + far); if (k !== was && Math.abs(want - was) < 1.4 && r.chance(sticky)) k = was;
    }
    if (strong) { const x = tone(k, deg); k = was === null || Math.abs(x - was) < 5 || kind === 'leap' ? x : k; }
    if (i === on.length - 1 && o.to !== undefined) k = o.to; out.push({ s, len, idx: k }); was = k;
  });
  if (o.to !== undefined && out.length > 2) { const n = out.length, a = out[n - 2]; if (Math.abs(a.idx - o.to) > 2 || a.idx === out[n - 3].idx && r.chance(0.6)) a.idx = o.to + r.pick([1, 1, 2, -1]); }      // the last step home is a small one
  return out;
}
const shift = (p, k) => p.map(e => ({ ...e, idx: e.idx + k }));
function reend(p, to, r) { const o = p.map(e => ({ ...e })), n = o.length; o[n - 1].idx = to; if (n > 2 && Math.abs(o[n - 2].idx - to) > 3) o[n - 2].idx = to + Math.sign(o[n - 2].idx - to) * r.pick([1, 2]); return o; }      // the same phrase with another ending

function draft(r, c, o) {                          // eight bars. o: want (notes to a phrase), base (where it lies), home (where it ends)
  const pool = PHRASES.map(p => [p, Math.exp(-Math.abs(p.length - o.want) * 1.15 - Math.abs(lean(p.map(x => x[0])) - c.sync * 0.62) * 4.5)]), one = () => { let q = r.next() * sum(pool.map(p => p[1])); for (const [p, w] of pool) if ((q -= w) <= 0) return p; return pool[0][0]; };
  const plan = o.plan || r.pick(PLANS), slow = o.slow ?? r.chance(0.5), at = b => plan[slow ? (b >> 1) % 4 : b % 4], ch = b => [at(b), at(b + 1)], A = one(), half = r.pick([4, 1, 4, 6, 2]), rest = c.breath;
  const base = o.base + r.pick([0, 0, 2, 4, -1]), a = phrase(r, A, base, ch(0), c), last = a[a.length - 1].idx, form = r.weigh(o.forms || { 'a A a z': 3, 'a A f z': 2.6, 'a s a z': 2, 'a b a z': 3, 'a s S z': 1.8, 'a a A z': 2.2, 'a . A .': 1.4 * rest, 'a b A z': 2, 'a . a z': 1.6 * rest });
  const step = r.pick([-1, -1, 1, 1, -2, 2]), ev = []; let b = 0;
  for (const k of form.split(' ')) {
    const C = ch(b), put = p => { for (const e of p) ev.push({ ...e, s: e.s + b * 16 }); };
    if (k === 'a') put(a); else if (k === 'A') put(reend(a, tone(b >= 6 ? o.home : r.pick([half, last + step, last - 1]), C[1]), r)); else if (k === 's') put(shift(a, step)); else if (k === 'S') put(shift(a, 2 * step));
    else if (k === 'b') put(phrase(r, r.chance(0.5) ? A : one(), base + r.pick([-2, 2, 3, 1]), C, c, { to: tone(half, C[1]) }));
    else if (k === 'f') { const head = a.filter(e => e.s < 16), h = head.length > 1 ? head : [a[0], { ...a[0], s: 8, len: 4 }], up = r.pick([1, 2, -1]); put(h.map(e => ({ ...e, len: Math.min(e.len, 16 - e.s) }))); put(h.map(e => ({ ...e, s: e.s + 16, len: Math.min(e.len, 16 - e.s), idx: e.idx + up }))); }      // the head of it alone, twice, a step apart: the tune is getting impatient
    else if (k === 'z') { const Z = A.length > 6 && r.chance(0.5) ? one() : A, p = phrase(r, Z, r.chance(0.5) ? base : base + r.pick([1, 2, 3]), C, c, { to: o.home, kind: r.pick(['fall', 'fall', 'arch', 'hang']) }); if (r.chance(0.6)) { const n = Math.min(3, p.length - 2, a.length); for (let i = 0; i < n; i++) if (p[i].s === a[i].s) p[i].idx = a[i].idx; } put(p); }      // it sets out like the first phrase and finds the way home
    b += 2;
  }
  const breath = Math.round(lerp(3, 9, rest)); ev.sort((x, y) => x.s - y.s);
  ev.forEach((e, i) => { const nx = i + 1 < ev.length ? ev[i + 1].s : 128, room = nx - e.s, two = (e.s >> 5) + 1 << 5; if (nx >= two || i === ev.length - 1) e.len = clamp(two - breath - e.s, 4, Math.max(4, e.len)); e.len = Math.min(e.len, room); e.strong = e.s % 8 === 0 || e.len >= 6; });
  const hi = Math.max(...ev.map(e => e.idx)), lo = Math.min(...ev.map(e => e.idx)); for (const e of ev) e.vel = (e.s % 8 === 0 ? 0.97 : e.s % 4 === 0 ? 0.9 : 0.8) + 0.08 * (hi > lo ? (e.idx - lo) / (hi - lo) : 0) + (e.len >= 6 ? 0.03 : 0);
  return { ev, a, A, form, plan, slow };
}

// ---------- what makes it a tune
function judge(d, sc, c, o) {
  const ev = d.ev, n = ev.length, m = ev.map(e => semi(sc, e.idx)), hi = Math.max(...m), lo = Math.min(...m), a = d.a; if (n < 6) return -99; let v = 0, steps = 0, leaps = 0, same = 0, run = 0;
  for (let i = 1; i < n; i++) {
    const j = Math.abs(m[i] - m[i - 1]), st = Math.abs(ev[i].idx - ev[i - 1].idx), gap = ev[i].s - ev[i - 1].s - ev[i - 1].len > 1;
    if (!st) { same++; if (++run > 2) v -= 0.7; } else run = 0; if (st === 1) steps++; if (st > 2) { leaps++; const nx = i + 1 < n ? ev[i + 1].idx - ev[i].idx : 0; if (Math.sign(nx) === Math.sign(ev[i].idx - ev[i - 1].idx) && Math.abs(nx) > 1) v -= 1; else v += 0.18; if (ev[i].len >= 4 || ev[i].strong) v += 0.2; }      // a leap lands on something, and turns back
    if (j > 5.5 && j < 6.5) v -= 1.4; if (j > 9.5) v -= gap ? 1 : 2.4; if (j > 12.5) v -= 3;
  }
  const w = n - 1; v = v / w * 9; v -= Math.abs((steps + same) / w - lerp(0.86, 0.6, c.leap)) * 7; v -= Math.abs(same / w - 0.2) * 3; v -= Math.max(0, Math.abs(leaps / w - lerp(0.05, 0.22, c.leap)) - 0.04) * 8;
  v -= Math.abs(hi - lo - (o.span ?? c.span)) * 0.2; const top = ev.filter((e, i) => m[i] === hi); v -= Math.max(0, top.length - 3) * 0.25; if (top.some(e => e.s >= 48 && e.s < 112)) v += 0.7;
  const last = ev[n - 1], pen = ev[n - 2]; if (last.idx === o.home) v += 0.6; if (Math.abs(pen.idx - last.idx) === 1) v += 0.5; if ([0, 2, 4].includes(mod(ev[0].idx, 7))) v += 0.3;
  const own = new Set(a.map(e => e.idx)).size; v -= Math.abs(own - clamp(a.length * 0.62, 2.4, 5)) * 0.5; const turns = a.slice(2).filter((e, i) => (e.idx - a[i + 1].idx) * (a[i + 1].idx - a[i].idx) < 0).length; v -= Math.max(0, turns - 2) * 0.8;      // few notes, few corners
  v -= Math.abs(d.A.length - o.want) * 0.45 + Math.abs(lean(d.A.map(x => x[0])) - c.sync * 0.62) * 2; v -= ev.filter(e => e.idx < o.base - 5 || e.idx > o.base + 10).length * 0.6;
  const good = ev.filter(e => e.strong && [0, 2, 4].includes(mod(e.idx - d.plan[d.slow ? (e.s >> 5) % 4 : (e.s >> 4) % 4], 7))).length / Math.max(1, ev.filter(e => e.strong).length); return v + good * 2.2;
}

function makeTheme(c) {
  const r = rng(c.s.theme, 'tune'), sc = MODES.aeolian[0], best = (q, o, more) => { let b = null, bs = -1e9; for (let i = 0; i < 420; i++) { const d = draft(q, c, o), s = judge(d, sc, c, o) + (more ? more(d) : 0) + q.R(0, 0.5); if (s > bs) { bs = s; b = d; } } b.score = bs; return b; };
  const A = best(r, { want: c.notes, base: 0, home: r.pick([0, 0, 0, 0, 2, 7]) }), mean = l => sum(l.map(e => e.idx * e.len)) / sum(l.map(e => e.len)), mA = mean(A.ev);
  // the bridge: somewhere else, with other notes in it, ending on a question that the tune answers
  const q = rng(c.s.theme, 'bridge'), up = q.pick([2, 3, 3, 4]), rA = A.A.map(x => x[0]).join(), B = best(q, { want: clamp(c.notes + q.pick([-2, -2, -1, 2]), 3, 9), base: Math.round(mA + up - 2), home: q.pick([4, 4, 1, 6]), span: Math.max(5, c.span - 3), plan: q.pick(PLANS.filter(p => p[0] !== A.plan[0] || p[1] !== A.plan[1])), forms: { 'a A a z': 2, 'a s S z': 3, 'a s a z': 2, 'a b a z': 1 } }, d => (d.A.map(x => x[0]).join() === rA ? -2 : 0) - Math.abs(mean(d.ev) - mA - up) * 0.5);
  const line = { n: 16, bars: 8, ev: A.ev }, germ = A.ev.filter(e => e.s < 32), t = { line, bridge: { n: 16, bars: 8, ev: B.ev }, germ, plan: A.plan, slow: A.slow, form: A.form, score: A.score, cell: germ.map(e => e.s), start: germ[0].idx, shape: germ.map(e => e.idx - germ[0].idx), len: 2 };
  t.bone = { n: 16, bars: 8, ev: bones(A.ev) }; t.answer = { n: 16, bars: 8, ev: answers(A.ev, rng(c.s.theme, 'answer')) }; t.bars = Array.from({ length: 8 }, (_, b) => A.ev.filter(e => e.s >> 4 === b).map(e => ({ ...e, s: e.s % 16 })));
  t.riff = rng(c.s.theme, 'riff').best(RIFFS, x => -Math.abs(lean(x.map(y => y[0])) - 0.25 - 0.4 * c.sync) * 3 + rng(c.s.theme, 'riff', x.join()).R(0, 1.2)); t.shadow = shadowOf(t, rng(c.s.theme, 'shadow'));
  return t;
}
function bones(ev) {                               // of every bar the note that carries most weight, held until the next one
  const out = []; for (let b = 0; b < 8; b++) { const L = ev.filter(e => e.s >> 4 === b); if (!L.length) continue; const e = L.reduce((x, y) => weight(y) > weight(x) ? y : x); out.push({ ...e, s: b * 16 + (e.s % 16 < 6 ? 0 : 8), strong: true, vel: 0.92 }); }
  const kept = out.filter((e, i) => !i || e.idx !== out[i - 1].idx || e.s % 32 === 0); kept.forEach((e, i) => { const nx = kept[i + 1] ? kept[i + 1].s : 128; e.len = Math.min(nx - e.s, 28) - (nx % 32 === 0 ? 5 : 0); }); return kept.filter(e => e.len > 2);
}
const weight = e => Math.min(12, e.len) + (e.s % 16 === 0 ? 5 : e.s % 8 === 0 ? 3 : e.s % 4 === 0 ? 1 : 0);
function answers(ev, r) {                          // in the breaths: the last few notes, said again by somebody else, higher up
  const out = [], far = r.pick([7, 7, 9, 4]), cut = r.pick([2, 3, 3]); ev.forEach((e, i) => { const nx = ev[i + 1] ? ev[i + 1].s : 128, from = Math.ceil((e.s + Math.min(e.len, 6)) / 4) * 4, room = nx - from; if (room < 8) return; const tail = ev.slice(Math.max(0, i - cut + 1), i + 1), gap = room >= 14 ? 4 : 2; tail.forEach((x, k) => { const s = from + k * gap; if (s < nx - 1) out.push({ s, len: k === tail.length - 1 ? Math.min(8, nx - s - 1) : gap, idx: x.idx + far, strong: false, vel: 0.8 - 0.06 * k }); }); }); return out;
}
function shadowOf(t, q) {                          // the motif upside down, squeezed into the hard intervals, in the holes the motif leaves
  const taken = new Set(t.cell.map(s => s % 16)), hard = [[1, 6], [6, 12], [1, 12], [3, 6], [-1, 3], [1, 13]], col = q.pick(hard);
  const cells = [[0, 3, 6], [0, 3, 6, 8, 11, 14], [0, 1, 3, 4, 6, 7], [0, 2, 3, 6, 10], [2, 5, 8, 11, 14], [0, 6, 8, 14], [0, 4, 6, 7, 12, 14], [0, 3, 4, 8, 11, 12], [0, 5, 10, 14], [0, 3, 7, 10, 13]], pickCell = () => q.best(cells, x => -x.filter(s => taken.has(s) && s).length * 0.5 + q.R(0, 1.6)), a = pickCell(), b = pickCell();
  const bar = (x, k, end) => x.map((s, i) => { const n = t.shape.length, dir = t.shape[i % n] - t.shape[Math.max(0, i % n - 1)]; return { s: k * 16 + s, len: Math.min((x[i + 1] ?? 16) - s, 4), idx: 0, semi: end && i === x.length - 1 ? q.pick([12, col[0]]) : dir > 0 ? col[0] : dir < 0 ? (q.chance(0.5) ? col[1] : 0) : 0, vel: s % 4 === 0 ? 1 : 0.88, strong: true }; });
  return { n: 16, bars: 8, shadow: true, ev: [a, a, a, b, a, a, a, b].flatMap((x, k) => bar(x, k, k >= 6)) };
}

// ---------- the tune as a dance record plays it: at every stroke of the riff, the note the tune is standing on. Where the tune breathes, so does the riff, except for the strokes that carry it over
function struck(ev, riff, bars) {
  const out = [], n = riff.n; for (let k = 0; k * n < bars * 16; k++) for (const [s0, l] of riff) { const s = k * n + s0; if (s >= bars * 16) break; let e = null; for (const x of ev) if (x.s <= s + 1) e = x; if (!e) e = ev[0]; if (s > e.s + e.len + 5) continue; const p = out[out.length - 1]; out.push({ s, len: Math.min(l, 4), idx: e.idx, strong: s % 8 === 0, vel: (s % 4 === 0 ? 1 : 0.88) * (p && p.idx === e.idx ? 0.94 : 1) }); }
  return out;
}
Object.assign(ALBUM, { makeTheme, PHRASES, RIFFS, lean, struck, readRhythm: read });
})(typeof window === 'undefined' ? globalThis : window);
