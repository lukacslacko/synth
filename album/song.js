// ======================================================================================
// Songs. In some tracks somebody sings, and there the track is laid out as a song: the verses have the second tune of the album and
// chords of their own, the chorus has the theme and the title, and between them nobody sings at all.
//
// The tune was there first; every line of the words is laid over one phrase of it. A singer sings one syllable to a note, starts a
// little early with the small words ("the ROOFtop"), splits a long note when there are more syllables than notes, and draws one
// syllable over two notes when there are fewer. What costs least is what is sung: stressed syllables belong on strong and long notes.
// Of all the verses that could be sung here, the ones that fit the tune best are taken.
// ======================================================================================
(root => {
const ALBUM = root.ALBUM, { clamp, ramp, mod, semi, rng, hash } = ALBUM, PRE = 0.4, SMALL = new Set('the a an and of to in for it is was were be by at on or as that with who than from but so if they we i you he she my your our their its do not no have has had are am will can would could should like'.split(' '));

// ---------- words onto notes
const grid = (s, N) => { const p = mod(s, N); return p === 0 ? 1 : p === 8 && N === 16 ? 0.85 : p % 4 === 0 ? 0.6 : p % 2 === 0 ? 0.35 : 0.2; }, weight = (n, N) => Math.min(1, grid(n.s, N) * 0.75 + 0.06 * Math.min(6, n.l));
const wordOf = w => /^I('|$)/.test(w) ? w : w.toLowerCase(), wordsOf = s => s.replace(/[^A-Za-z' -]/g, '').split(' ').filter(Boolean).map(wordOf);
function syllables(text) {                          // -> the different words of a line, and its syllables with their stress. null if there is a word the voice has never said
  const said = wordsOf(text), words = [...new Set(said)], syl = []; for (const w of said) { const P = ALBUM.SAY[w]; if (!P) return null; [...P].forEach((x, j) => syl.push({ w: words.indexOf(w), k: j, st: P.length > 1 ? [0, 0.6, 1][x] : w === 'a' || w === 'the' ? 0 : SMALL.has(w) ? 0.25 : 0.95 })); } return { words, syl };
}
function fit(syl, notes, six, bar = 16) {            // syl: [{ st }], notes: [{ s, l, t, d, n }] -> for every syllable the notes it is sung on, and what it cost
  const N = notes.length, M = syl.length, INF = 1e9, best = Array.from({ length: N + 1 }, () => new Float64Array(M + 1).fill(INF)), from = Array.from({ length: N + 1 }, () => new Int8Array(M + 1)), miss = (st, w) => (st - w) ** 2 * (st > w ? 1.6 : 1.25);
  const u = six < 0.17 ? 2 : 1, up = [0, 0.04, 0.35, 0.9]; for (let p = 0; p <= Math.min(3, M); p++) { let c = up[p]; for (let j = 0; j < p; j++) c += miss(syl[j].st, 0.1) * 1.3; best[0][p] = c; from[0][p] = p; }
  const cuts = (n, last) => ({ 2: last && n.l >= 6 ? [0, n.l - Math.min(4, Math.round(n.l * 0.38))] : [0, Math.ceil(n.l / 2)], 3: [0, Math.round(n.l / 3), Math.round(2 * n.l / 3)] });
  for (let i = 0; i < N; i++) for (let j = 0; j <= M; j++) { const b = best[i][j]; if (b >= INF) continue; const n = notes[i], last = i === N - 1, C = cuts(n, last), rest = i > 0 && n.t - notes[i - 1].t - notes[i - 1].d > 2.2 * six;      // no word is broken by a rest, and no "the" is left hanging before one
    for (let k = 0; k <= 3 && j + k <= M; k++) {
      let c = b; if (rest) { if (!k) c += 0.3; else if (j && syl[j].k > 0) c += 1.6; else if (j && syl[j - 1].st < 0.3) c += 0.6; }
      if (k === 0) { if (!j) continue; c += syl[j - 1].st > 0.5 ? 0.55 : 1.4; if (syl[j - 1].st < 0.5) c += 0.3; }
      else if (k === 1) { c += miss(syl[j].st, weight(n, bar)); if (n.d < 0.17) c += 0.12; }
      else { const at = C[k], short = n.l * six / k; if (short < 0.14) continue; c += (k === 2 ? (last ? 0.06 : 0.34) : 0.8) + (short < 0.21 ? 0.3 : 0); for (let q = 0; q < k; q++) c += miss(syl[j + q].st, q ? 0.7 * grid(n.s + at[q], bar) * (last ? 0.4 : 1) : weight(n, bar)); }
      if (c < best[i + 1][j + k]) { best[i + 1][j + k] = c; from[i + 1][j + k] = k; }
    } }
  if (best[N][M] >= INF) return null; const take = []; let j = M; for (let i = N; i > 0; i--) { const k = from[i][j]; take.unshift(k); j -= k; } const p = j, out = syl.map(() => []), t0 = notes[0].t; for (let q = 0; q < p; q++) out[q].push({ a: t0 - (p - q) * u * six, z: t0 - (p - q - 1) * u * six, of: 0, up: 1 }); let at = p;
  for (let i = 0; i < N; i++) { const n = notes[i], k = take[i], nx = notes[i + 1], end = nx && nx.t - n.t - n.d < 0.16 ? nx.t : n.t + n.d; if (!k) { out[at - 1].push({ a: n.t, z: end, of: i }); continue; } const C = k > 1 ? cuts(n, i === N - 1)[k] : [0]; for (let q = 0; q < k; q++) out[at + q].push({ a: n.t + C[q] * six, z: q + 1 < k ? n.t + C[q + 1] * six : end, of: i }); at += k; }
  return { cost: best[N][M] / M, out };
}

// ---------- the ways of singing
// takes: detuned by, late by, where, how loud, which notes (0 the tune, 1 a harmony below, 2 an octave below, 3 an octave above), and how
// loosely it follows the first one. Every take is sung anew, by somebody with a throat a little longer or shorter: a choir, not an effect
const HOW = {
  hush: { o: { inhale: 0.18, breath: 0.6, air: 0.7, shine: 0.1, vib: 0.08, scoop: 0.5, glide: 0.06, takes: [[0, 0, 0, 1, 0, 0], [8, 0.012, 0.62, 0.46, 0, 1], [-8, 0.02, -0.62, 0.46, 0, 1]] }, v: 0.98, hall: 0.34, give: 0.64 },
  verse: { o: { inhale: 0.14, breath: 0.42, air: 0.6, shine: 0.25, vib: 0.12, scoop: 0.5, glide: 0.055, takes: [[0, 0, 0, 1, 0, 0], [7, 0.01, 0.6, 0.36, 0, 1], [-7, 0.018, -0.6, 0.36, 0, 1]] }, v: 1.12, hall: 0.24, give: 0.52 },
  chorus: { o: { inhale: 0.1, breath: 0.34, air: 0.55, shine: 0.4, vib: 0.16, scoop: 0.6, glide: 0.05, takes: [[0, 0, 0, 1, 0, 0], [8, 0.008, 0.85, 0.44, 0, 1], [-8, 0.016, -0.85, 0.44, 0, 1], [3, 0.012, 0.45, 0.3, 1, 1.2], [-4, 0.02, -0.5, 0.3, 1, 1.2]] }, v: 1.22, hall: 0.2, give: 0.48 },
  all: { o: { inhale: 0.08, breath: 0.3, air: 0.55, shine: 0.5, vib: 0.2, scoop: 0.6, glide: 0.05, takes: [[0, 0, 0, 1, 0, 0], [9, 0.008, 0.9, 0.46, 0, 1], [-9, 0.016, -0.9, 0.46, 0, 1], [3, 0.012, 0.5, 0.34, 1, 1.2], [-4, 0.02, -0.55, 0.34, 1, 1.2], [5, 0.014, 0.25, 0.2, 3, 1.2]] }, v: 1.28, hall: 0.18, give: 0.46 },
};

// ---------- which tracks are songs. Half of them, unless somebody says otherwise: those with words in the title, a tune that is left whole, and room for a voice.
// They are chosen, and the verses dealt to them, as if no track had been touched: whoever changes one track wants the others to stay as they are
const SHARE = { none: 0, few: 0.25, half: 0.5, all: 1 }, BROKEN = new Set(['mirror', 'accrete', 'erode', 'hocket', 'stuck', 'canon', 'memory']);
let asIs = {};
function cast(c, trs, rec) {
  const mine = Object.keys(rec.pins || {}).filter(k => /^t\d+\./.test(k)); if (!mine.length) { choose(c, trs); return; }
  const pins = { ...rec.pins }; for (const k of mine) delete pins[k]; const key = JSON.stringify([rec.seed, pins]); if (asIs.key !== key) asIs = { key, hands: ALBUM.plan({ ...rec, pins }).tracks.map(t => t.sung ? t.hand : null) };
  const n = (asIs.hands.find(Boolean) || [0, Math.min(trs.length, 7)])[1]; for (const t of trs) { const own = asIs.hands[t.i], pin = c.t(t.i, 'sing'); t.sung = pin === '1' || pin !== '0' && !!own && !BROKEN.has(t.idea) && t.len >= 60; t.hand = own || [t.i % n, n]; }
}
function choose(c, trs) {
  const want = Math.round((SHARE[c.sing] ?? 0.5) * trs.length), sits = t => {
    const g = t.g; if (BROKEN.has(t.idea) || t.len < 60) return -9; return (ALBUM.kindOf(t.own) ? 0 : -1.4) - (['slow', 'shadow', 'duel', 'acid', 'drums', 'ghost'].includes(t.treat) ? 0.5 : 0) - 1.6 * ramp(g.stu, 0.45, 0.9) - 1.2 * ramp(g.hrd, 0.5, 1) + 0.5 * g.joy - (t.mode.alien ? 1.3 : 0) - (t.n % 4 ? 0.5 : 0) - (t.bpm > 185 ? 0.5 : 0) - (t.len < 120 ? 0.6 : 0) + (t.secs.some(S => S.k === 'chorus') ? 0.5 : 0) + rng(c.s.words, 'sits', t.i).R(0, 1.1);
  };
  for (const t of trs) t.sung = false; const left = trs.map(t => [t, sits(t)]).filter(x => x[1] > -5); let n = 0;
  while (n < want && left.length) { const near = t => (trs[t.i - 1] && trs[t.i - 1].sung ? 0.7 : 0) + (trs[t.i + 1] && trs[t.i + 1].sung ? 0.7 : 0); let b = 0; left.forEach((x, i) => { if (x[1] - near(x[0]) > left[b][1] - near(left[b][0])) b = i; }); left[b][0].sung = true; left.splice(b, 1); n++; }
  trs.filter(t => t.sung).forEach((t, i) => { t.hand = [i, n]; });
}

// ---------- the form of a song: what is sung in which section. V a verse, C the chorus, H the break, where it is nearly whispered, T only the title
const cut = (list, a, z, to) => list.flatMap(q => q.z <= a || q.a >= z ? [q] : [...(q.a < a ? [{ ...q, z: a }] : []), ...(to ? [to(q, Math.max(a, q.a), Math.min(z, q.z))] : []), ...(q.z > z ? [{ ...q, a: z, ...(q.x ? { x: { ...q.x, off: (q.x.off || 0) + z - q.a } } : {}) }] : [])]).filter(Boolean);
function form(C) {
  const { t } = C, U = 8 * C.fast, q = rng(t.key('words'), 'form'), can = t.secs.filter(S => !S.back && !['intro', 'outro', 'build', 'void'].includes(S.k) && S.bars >= U / 2), tops = can.filter(S => S.k === 'drop' || S.k === 'chorus'), role = new Map(); let verses = 0;
  if (tops.length) {
    const songlike = tops.some(S => S.k === 'chorus'); tops.forEach((S, i) => role.set(S, i === tops.length - 1 || songlike || (tops.length - 1 - i) % 2 === 0 ? 'C' : 'T')); if (!songlike && tops.length > 2) role.set(tops[0], 'T');
    for (const S of can) { if (role.has(S)) continue; if (S.k === 'break') role.set(S, 'H'); else if (S.k === 'verse' || verses < 1 && S !== can[0]) { if (verses++ < 3) role.set(S, 'V'); } } if (!verses) { const S = can.find(S => S.k === 'groove'); if (S) { role.set(S, 'V'); verses++; } }
  } else {                                         // a track without a climax: verse, chorus and a rest, going round
    const list = can.length > 3 ? can.slice(1) : can, turn = list.length < 4 ? ['V', 'C', 'C'] : q.pick([['V', 'C', '', 'V', 'C', '', 'C'], ['V', '', 'C', 'V', 'C', '', 'C'], ['V', 'C', '', 'C', 'V', 'C', '']]); list.forEach((S, i) => { const r = turn[i % turn.length]; if (r && (i < 9 || i === list.length - 1)) role.set(S, r); });
  }
  // a song is not talked to pieces: where more than half of it would be sung, some of it is left to the band
  const secs = S => S.dur / S.bars * U * Math.max(1, Math.min(2, Math.floor(S.bars / U))) * (role.get(S) === 'V' ? 0.7 : 1), all = () => [...role.keys()].reduce((a, S) => a + secs(S), 0), of = (k, from) => [...role].filter(x => x[1] === k).slice(from).map(x => x[0]).reverse(), spare = [...of('H', 2), ...of('T', 1), ...of('V', 3), ...of('H', 1).slice(-1), ...of('C', 1).slice(1)]; while (spare.length && all() > 0.46 * t.len) role.delete(spare.shift());
  return { U, q, role, last: [...role].filter(x => x[1] === 'C').pop() };
}
function plan(C) {                                 // after the instruments know who has the tune: give it to the singer, and let them play along softly
  const { t } = C; if (!t.sung) return; const { U, q, role, last } = form(C), main = { inverted: 'inverted', retro: 'retro' }[t.treat] || 'theme', P = 2 * C.fast, S0 = C.song = [], joy = t.g.joy > 0.45; let nth = 0, hush = 0;
  for (const [S, r] of role) { if (r === 'C') nth++; if (r === 'H') hush++;
    const units = Math.floor(S.bars / U), n = Math.max(1, units), big = r === 'C' || r === 'T', end = last && last[0] === S, sing = (j, line, what, how) => {
      const a = units ? j * U : 0, z = units ? a + U : Math.floor(S.bars / P) * P, own = S.cues.find(c => (c.p === 'lead' || c.p === 'soft') && a >= c.a && a < c.z), p = big && own ? own.p : 'soft';
      S.cues = cut(S.cues, a, z); S.turn = cut(S.turn.map(([a, z]) => ({ a, z })), a, z).map(x => [x.a, x.z]); if (S.stab) S.stab = cut(S.stab, a, z, (s, a, z) => ({ ...s, a, z, line: line === 'bridge' ? 'riff2' : s.line === 'riff2' ? 'riff' : s.line })); if (line === 'bridge') S.turn.push([a, z]);
      S.cues.push({ a, z, p, line, v: (big ? 0.34 : 0.24) * (joy ? 0.85 : 1), harm: 0, ans: what !== 'T' && q.chance(big ? 0.5 : 0.35) ? 0.9 : 0, x: { hall: 0.3 } }); S0.push({ S, a, z, line, what, how });
    };
    if (r === 'T') sing(0, main, 'T', 'chorus');
    else if (r === 'C') for (let j = 0; j < n; j++) { if (j > 2 || n > 2 && j === 1 && !end) continue; sing(j, main, j % 2 ? (nth % 2 || end ? 'B' : 'D') : 'A', end && (j || n < 2) ? 'all' : 'chorus'); }
    else if (r === 'H') { if (n > 1) sing(0, 'bridge', 'V', 'hush'); if (n < 2 || hush % 2) sing(n - 1, main, hush > 1 ? 'D' : 'A', 'hush'); }
    else { const two = n > 1 && q.chance(0.45), j = two ? 0 : n > 1 && q.chance(0.5) ? 1 : 0; sing(j, 'bridge', 'V', 'verse'); if (two) sing(1, 'bridge', 'V', 'verse'); }
  }
}

// ---------- singing it
const tuneOf = (C, line, j, at = () => ({ deg: 0, maj: false }), b0 = 0) => {      // phrase j of a tune: its notes, with their places in the bar
  const L = C.line(line), F = C.fast, N = C.N, out = []; for (let k = 0; k < 2 * F; k++) for (const e of L.at[mod(j * 2 * F + k, L.bars)]) { const s = (k * N + e.s) / F; if (s < 2 * N - 4) out.push({ e, k, s, l: Math.max(1, e.len / F) }); } return out;
};
function words(C) {                                // every verse that might be sung, and how well each would sit on its tune
  const { t, al } = C, six = t.d[t.bars >> 1] * C.fast, mood = t.g.joy > 0.45 ? 'party' : t.g.hrd > 0.55 ? 'dark' : '', W = ALBUM.writeWords(t.own, t.key('words'), al.fields, mood, ...t.hand, al.c.s.words), main = { inverted: 'inverted', retro: 'retro' }[t.treat] || 'theme';
  const sits = (stanza, line) => { let c = 0; stanza.forEach((text, j) => { const y = syllables(text), n = tuneOf(C, line, j).map(x => ({ s: x.s, l: x.l, t: x.s * six, d: x.l * six * 0.94 })); const F = y && n.length ? fit(y.syl, n, six, C.N) : null; c += y ? F ? F.cost : 1 : 99; }); return c / 4; };
  const by = (list, line, k) => list.map((x, i) => ({ x, c: sits(x, line) + k * i })).filter(x => x.c < 20).sort((a, b) => a.c - b.c); const ch = by(W.chorus, main, 0.015), vs = by(W.verse, 'bridge', 0.01); return { A: (ch[0] || vs[0]).x, B: (ch[1] || ch[0] || vs[0]).x, D: (ch[2] || ch[0] || vs[0]).x, V: vs.map(v => v.x) };
}
function sing(C) {
  const { t, sc } = C; t.words = []; if (!C.song || !C.song.length) return; const W = words(C), F = C.fast, N = C.N, P = 2 * F, z = rng(t.key('words'), 'voice'), size = 1 + rng(C.al.c.s.sound, 'singer').R(-0.03, 0.035); let v = 0, last = null; const list = C.song.sort((a, b) => a.S.at + a.a - b.S.at - b.a);
  // one octave for the whole song, where words are clear: low rather than high
  const all = []; for (const q of list) for (let k = q.a; k < q.z; k += P) for (const x of tuneOf(C, q.line, (k - q.a) / P)) { C.lift = q.S.lift || 0; all.push(C.pitch(x.e, C.chordOf(q.S, k + x.k))); } C.lift = 0; all.sort((a, b) => a - b); const at = x => all[Math.floor(x * (all.length - 1))]; let low = 0, bs = 1e9; for (const o of [-24, -12, 0, 12]) { const s = Math.abs(at(0.5) + o - 60.5) + 1.5 * Math.max(0, at(0.95) + o - 70) + 1.5 * Math.max(0, 51 - at(0.05) - o); if (s < bs) { bs = s; low = o; } }
  const tones = (S, k) => { const ch = C.chordOf(S, k); return [0, 2, 4].map(x => mod(C.home() + semi(sc, ch.deg + x, ch), 12)); }, below = (n, S, k) => { const T = tones(S, k); for (let m = 3; m < 10; m++) if (T.some(x => { const d = mod(n - m - x, 12); return d < 0.3 || d > 11.7; })) return n - m; return n - 12; }, r = x => Math.round(x * 1000) / 1000;
  for (const { S, a, z: end, line, what, how } of list) {
    const H = HOW[how], stanza = what === 'V' ? W.V[v++ % Math.max(1, W.V.length)] : what === 'T' ? W.A : W[what]; if (!stanza) continue; C.lift = S.lift || 0;
    for (let k = a, j = 0; k + P <= end; k += P, j++) {
      if (what === 'T' && j % 2) continue; let text = stanza[what === 'T' ? 0 : j % 4]; const notes = tuneOf(C, line, j).map(x => { const b = S.at + k + x.k, t0 = C.pos(b, x.e.s); return { s: x.s, l: x.l, t: t0, d: C.pos(b, x.e.s + x.e.len * 0.94) - t0, n: C.pitch(x.e, C.chordOf(S, k + x.k)) + low, k: k + x.k }; }); if (!notes.length || S.at + k >= t.bars) continue;
      const six = t.d[S.at + k] * F; let y = syllables(text); if (y.syl.length <= notes.length / 2) y = syllables(text += ', ' + text); const fitted = fit(y.syl, notes, six, N); if (!fitted) continue; const start = fitted.out[0][0].a; if (start < PRE || C.pauseAt !== undefined && t.barT[C.pauseAt] < notes[notes.length - 1].t && t.barT[C.pauseAt + 1] > start) continue;
      const syl = fitted.out.map((A, i) => [y.syl[i].w, y.syl[i].k, r(A[0].a - start), r(A[A.length - 1].z - start), r(A[0].up ? 0.74 : 0.8 + 0.2 * y.syl[i].st), A.map(x => { const n = notes[x.of]; return [r(x.a - start), r(n.n), r(below(n.n, S, n.k)), r(n.n - 12)]; })]);
      if (last && last.end > start - 0.1) { const e = last.syl[last.syl.length - 1]; e[3] = r(Math.max(e[2] + 0.12, e[3] - (last.end - start + 0.12))); }
      const full = S.k === 'drop' ? 1 : S.k === 'chorus' ? 0.6 : S.k === 'break' ? 0 : 0.35, e = C.put('song', S.at + k, 0, 1, null, 1, { text, say: y.words, syl, how, size: r(size), give: H.give, hall: H.hall, seed: hash(text + how) % 9973 }); if (!e) continue; e.v = H.v * Math.pow(10, (4.5 * full + 3 * ramp(t.g.lou, 0.88, 1.05)) / 20); e.t = start - PRE; e.d = syl[syl.length - 1][3] + PRE + 0.35; const stop = start + syl[syl.length - 1][3]; last = { syl, end: stop };
      for (const x of C.ev) if (x.t < stop + 0.05 && x.t + x.d > start - 0.15 && (x.p === 'vox' || x.p === 'shout' && !x.fx)) x.v = 0;
      let i = 0; const parts = wordsOf(text).map((w, q) => { const s = syl[i]; i += ALBUM.SAY[w].length; return r(start + s[2]); }); t.words.push({ t: r(start), end: r(stop), text, how, parts, b: S.at + k });
    }
  }
  C.lift = 0;
}

// ---------- the voice itself is a large file, and is fetched only when there is something to sing
const here = typeof document !== 'undefined' && document.currentScript ? document.currentScript.src : ''; let coming = null;
function voice() {
  if (ALBUM.VOICE) return Promise.resolve(true); if (coming) return coming; if (typeof document === 'undefined') return Promise.resolve(false);
  return coming = new Promise(ok => { const s = document.createElement('script'); s.src = here.replace('song.js', 'voice.js'); s.onload = () => ok(!!ALBUM.VOICE); s.onerror = () => { coming = null; ok(false); }; document.head.append(s); });
}
const lineOf = e => ['line', e.seed, [e.say, e.syl, e.how, e.size]], lineArgs = ([say, syl, how, size]) => { const V = ALBUM.VOICE; return [{ K: V.K, M: V.M, step: V.step }, say.map(w => ({ n: V.words[w].n, s: V.words[w].s, d: V.words[w].d })), syl, { ...HOW[how].o, size, pre: PRE }]; };
Object.assign(ALBUM, { song: { cast, plan, sing }, voice, fit, syllables, lineArgs, lineOf, HOW, wordsOf });
})(typeof window === 'undefined' ? globalThis : window);
