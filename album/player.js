// ======================================================================================
// Playing an album: getting tracks ready ahead of time, starting anywhere, following changes made while it plays, and
// writing it to a file.
// ======================================================================================
(root => {
const ALBUM = root.ALBUM, { clamp, lerp, compose, stock, stocked, level, loudest, master, Engine, Bank, shopping, renderAudio } = ALBUM;
const SR = 44100, wait = ms => new Promise(ok => setTimeout(ok, ms));
// how many tracks are kept ready ahead of the one that plays. Their instruments are recordings, which take room, and a phone has less of it
const AHEAD = root.matchMedia && root.matchMedia('(pointer: coarse)').matches ? 1 : 3;
const active = (al, a, b) => al.tracks.filter(t => t.start < b && t.start + t.len > a);

class Player {
  constructor(on) { this.on = on; this.state = 'off'; this.at = 0; this.volume = 0.85; this.faders = {}; this.token = 0; this.kicks = []; this.busy = new Map(); }
  open() {
    if (this.ctx) return this.ctx; const C = root.AudioContext || root.webkitAudioContext, ctx = this.ctx = new C({ latencyHint: 'playback' }); this.M = master(ctx); this.M.vol.gain.value = 0; this.M.out.connect(ctx.destination);
    document.addEventListener('visibilitychange', () => this.tick()); this.timer = setInterval(() => this.tick(), 200); return ctx;
  }
  get rate() { return this.ctx ? this.ctx.sampleRate : 48000; }
  get pos() { if (!this.eng || this.state !== 'playing') return this.at; return clamp(this.ctx.currentTime - (this.ctx.outputLatency || 0) - this.eng.t0, 0, this.eng.al.dur); }
  get running() { return this.state === 'playing' || this.state === 'waiting'; }
  set(state, info) { this.state = state; this.on.state(state, info); }
  // a track is ready when its notes are written, its sounds made, and its loudness measured
  ready(al, t, rush) {
    const rate = this.rate; if (t.trim && stocked(t, rate)) return null; const k = this.busy.get(t); if (k) return k; const p = (async () => { compose(al, t); await stock(t, rate, rush); await level(al, t); if (this.rate !== rate) await stock(t, this.rate, rush); })().finally(() => this.busy.delete(t)); this.busy.set(t, p); return p;
  }
  async play(al, p, o = {}) {
    const my = ++this.token, ctx = this.open(); if (ctx.state !== 'running') ctx.resume(); p = clamp(p, 0, al.dur - 0.05); const was = this.pos; if (!o.swap || !this.eng) { this.at = p; } const need = active(al, p, p + 4).filter(t => o.only === undefined || t.i === o.only), jobs = need.map(t => this.ready(al, t, true)).filter(Boolean);
    if (jobs.length) { if (!(o.swap && this.eng)) { if (this.eng) { this.eng.stop(); this.eng = null; } this.set('waiting', need.find(t => !t.trim) || need[0]); } await Promise.all(jobs); if (my !== this.token) return false; }
    if (o.swap && this.eng && o.map) p = o.map(this.state === 'playing' ? this.pos : was); const old = this.eng, eng = this.eng = new Engine(ctx, al, this.M.in, { faders: this.faders, only: o.only, onkick: (t, v) => this.kicks.push([t, v]) }); this.kicks.length = 0; this.o = o;
    eng.begin(p, ctx.currentTime + 0.1); eng.pump(p + 1.3); if (old) old.stop(); this.at = p; this.until = o.until; this.M.vol.gain.cancelScheduledValues(ctx.currentTime); this.M.vol.gain.setTargetAtTime(this.volume ** 2, ctx.currentTime + 0.05, 0.03); this.set('playing'); this.prepare(al); return true;
  }
  pause() { if (this.state !== 'playing') { this.token++; if (this.state === 'waiting') this.set('paused'); return; } this.at = this.pos; this.token++; const ctx = this.ctx, my = this.token; this.M.vol.gain.setTargetAtTime(0, ctx.currentTime, 0.02); this.set('paused'); setTimeout(() => { if (my === this.token && this.state === 'paused') { ctx.suspend(); } }, 120); }
  resume() { if (!this.eng) return false; const ctx = this.ctx; this.token++; ctx.resume(); this.M.vol.gain.cancelScheduledValues(ctx.currentTime); this.M.vol.gain.setTargetAtTime(this.volume ** 2, ctx.currentTime, 0.03); this.set('playing'); return true; }
  drop() { if (this.eng) { this.eng.stop(); this.eng = null; } }                    // forget what is loaded; the next start is a fresh one
  tick() {
    if (this.state !== 'playing' || !this.eng) return; const e = this.eng, p = this.ctx.currentTime - e.t0, al = e.al, now = al.tracks.findIndex(t => p < t.start + t.len); if (now !== this.now) { this.now = now; this.prepare(al); } e.pump(Math.min(al.dur + 1, p + (document.hidden ? 3.2 : 1.4)));
    if (e.late !== undefined) { const t = al.tracks[e.late]; e.late = undefined; this.ready(al, t, true); } if (this.until !== undefined && p >= this.until) { const f = this.o.done; this.until = undefined; if (f) f(); return; } if (p >= al.dur) { this.at = 0; this.drop(); this.set('ended'); }
  }
  beat() { const now = this.ctx ? this.ctx.currentTime - (this.ctx.outputLatency || 0) : 0; let b = 0; while (this.kicks.length > 1 && this.kicks[1][0] <= now) this.kicks.shift(); const k = this.kicks[0]; if (k && k[0] <= now && this.state === 'playing') b = Math.min(1, k[1]) * Math.exp(-(now - k[0]) / 0.11); return b; }
  fader(name, v) { this.faders[name] = v; if (this.eng) this.eng.fader(name, v); }
  loud(v) { this.volume = v; if (this.ctx && this.state === 'playing') this.M.vol.gain.setTargetAtTime(v ** 2, this.ctx.currentTime, 0.03); }
  // while nothing urgent is going on, the next tracks are made ready
  async prepare(al) {
    this.whose = al; if (al.tracks.some(t => t.sung)) ALBUM.voice(); if (this.preparing) return; this.preparing = true;
    try { for (;;) { const A = this.whose, p = this.at > 0 || this.running ? this.pos : 0, t = this.near(A, p).find(t => !(t.trim && stocked(t, this.rate)) && !this.busy.has(t)); if (!t || this.exporting) break; await this.ready(A, t); this.on.ready && this.on.ready(A, t); await wait(this.state === 'playing' ? 250 : 40); } if (!this.exporting) this.tidy(this.whose); } finally { this.preparing = false; }
  }
  near(al, p) { return al.tracks.filter(t => p < t.start + t.len).slice(0, 1 + AHEAD); }
  tidy(al) { const keep = new Set(), p = this.pos; for (const t of al.tracks) if (t.shop && (this.near(al, p).includes(t) || this.busy.has(t) || t.start < p + 1 && t.start + t.len > p - 20)) for (const [fn, s, a] of t.shop) keep.add(Bank.key(fn, s, a)); Bank.drop(keep); }
  async audition(id, c, done) {                    // one style by itself, playing this album's theme: the tune follows from its seed and from four settings
    const S = ALBUM.STYLES[id], other = id === 'drone' ? 'ambient' : 'drone', al = ALBUM.plan({ seed: 'hear', pins: { len: 11, n: 3, exag: 1, hybrid: 0, odd: 0, 'seed.theme': c.s.theme, notes: c.notes, leap: c.leap, sync: c.sync, span: c.span, key: c.key, 't2.a': id, 't2.b': other, 't2.t0': 0, 't2.t1': 0, 't2.idea': '', 't2.n': 16, 't2.treat': 'full', sing: 'none', 't2.e': clamp((S.x - 4) / 88, 0.08, 1) } }), t = al.tracks[1]; compose(al, t);
    const p = moment(al, t); return this.play(al, p, { only: 1, until: p + 20, done });
  }
}
function moment(al, t) { compose(al, t); const d = t.secs.find((S, i) => S.k === 'drop' && i && t.secs[i - 1].k !== 'drop' && (S.amt || 0) > 0.6), x = d ? d.t - 5 : loudest(t)[0] - 1; return t.start + clamp(x, 0, Math.max(0, t.len - 16)); }      // the few seconds that say most about a track

// ---------- a file: the album is rendered in overlapping windows, three at a time, and joined where they agree
function wavHead(frames, rate) { const b = new ArrayBuffer(44), d = new DataView(b), s = (o, x) => { for (let i = 0; i < x.length; i++) d.setUint8(o + i, x.charCodeAt(i)); }; s(0, 'RIFF'); d.setUint32(4, 36 + frames * 4, true); s(8, 'WAVEfmt '); d.setUint32(16, 16, true); d.setUint16(20, 1, true); d.setUint16(22, 2, true); d.setUint32(24, rate, true); d.setUint32(28, rate * 4, true); d.setUint16(32, 4, true); d.setUint16(34, 16, true); s(36, 'data'); d.setUint32(40, frames * 4, true); return b; }
function cutsOf(al, from, to, win) {               // where to join: on a downbeat, best where a section begins, because there every held sound is changing anyway
  const out = [from]; while (to - out[out.length - 1] > win * 1.5) { const want = out[out.length - 1] + win; let best = want, bs = 1e9; for (const t of al.tracks) if (t.start < want + win * 0.4 && t.start + t.len > want - win * 0.4) t.barT.forEach((x, b) => { const p = t.start + x - 0.034, S = t.secs.find(S => S.at === b), s = Math.abs(p - want) / win * 2 + (b === t.bars ? 0.6 : S ? (['drop', 'void', 'break'].includes(S.k) ? 0 : 0.25) : b % 4 ? 1.6 : 1) + (active(al, p, p + 0.1).length > 1 ? 0.8 : 0); if (Math.abs(p - want) < win * 0.4 && s < bs) { bs = s; best = p; } }); out.push(best); } return [...out, to].map(x => x - from);
}
async function writeWav(al, from, to, o) {         // o: write(bytes), progress(0..1), only, faders, stopped()
  const rate = SR, WIN = o.win || 40, JOIN = Math.round(0.03 * rate), first = Math.round(from * rate), total = Math.round(to * rate) - first, cuts = cutsOf(al, from, to, WIN), n = cuts.length - 1, stop = () => { if (o.stopped && o.stopped()) throw new Error('stopped'); };
  const doing = new Map(), set = t => { if (!doing.has(t)) doing.set(t, (async () => { compose(al, t); await stock(t, rate, true); await level(al, t); })()); return doing.get(t); }, over = p => { const keep = new Set(); for (const t of al.tracks) if (t.shop && t.start + t.len + 8 > p) for (const [fn, s, a] of t.shop) keep.add(Bank.key(fn, s, a)); Bank.drop(keep); };      // instruments are made when the first window needs them, and dropped after the last
  await o.write(wavHead(total, rate)); const out = new Map(); let next = 0, made = 0, tail = null, seed = 0x2545f491; const rnd = () => { seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5; return (seed >>> 0) / 4294967296; };
  const worker = async () => { while (next < n) { const k = next++; while (k > made + 4) { await wait(60); stop(); } stop(); const a = cuts[k], b = cuts[k + 1]; for (const t of active(al, from + a - 9.1, from + b + 1)) if (o.only === undefined || t.i === o.only) await set(t); const { buf, skip } = await renderAudio(al, from + a, Math.min(al.dur + 6, from + b + 0.05), { only: o.only, faders: o.faders, pre: 9 }); out.set(k, [buf, skip, Math.round((from + a) * rate) - first, Math.round((from + b) * rate) - first]); } };
  const writer = async () => { while (made < n) { const w = out.get(made); if (!w) { await wait(30); stop(); continue; } out.delete(made); const [buf, skip, a, b] = w, L = buf.getChannelData(0), R = buf.getChannelData(1), len = Math.min(b, total) - a, pcm = new Int16Array(len * 2), cl = v => { v = Math.round(v * 32767 + rnd() - rnd()); return v < -32768 ? -32768 : v > 32767 ? 32767 : v; }; const next = new Float32Array(JOIN * 2);
    for (let i = 0; i < len; i++) { let l = L[skip + i] || 0, r = R[skip + i] || 0; if (tail && i < JOIN) { const x = (i + 0.5) / JOIN; l = l * x + tail[2 * i] * (1 - x); r = r * x + tail[2 * i + 1] * (1 - x); } if (o.only !== undefined) { const left = total - a - i; if (left < rate * 0.05) { const g = left / (rate * 0.05); l *= g; r *= g; } } pcm[2 * i] = cl(l); pcm[2 * i + 1] = cl(r); } for (let i = 0; i < JOIN; i++) { next[2 * i] = L[skip + len + i] || 0; next[2 * i + 1] = R[skip + len + i] || 0; } tail = next; await o.write(pcm.buffer); made++; over(from + cuts[made] - 10); o.progress(made / n); } };
  await Promise.all([writer(), ...Array.from({ length: Math.min(3, n) }, worker)]); return total;
}

Object.assign(ALBUM, { Player, moment, writeWav, cutsOf, activeAt: active });
})(typeof window === 'undefined' ? globalThis : window);
