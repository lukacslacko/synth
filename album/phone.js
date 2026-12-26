// ======================================================================================
// Inside the Android app (see android/). There the page only composes and renders. The playing is done by the phone itself:
// the album is rendered ahead in bursts, much faster than it plays, and handed over as plain samples. The app keeps them in a
// file, the tape, and plays from there. Between two bursts the processor can rest, the screen may be off, and what has been
// rendered once is never rendered again. In a browser there is no window.native, and this file does nothing.
//
// To the app:    hello, tape (an album and its tracks), names, cover, load (the album on show), play, pause, resume, warm (have
//                this moment ready), failed, open/close/abort (a file to save), share, copy; and samples, as bytes
// From the app:  state (what is really playing), make (render this window), drop (never mind), warm, wrote, link, dark (nobody is looking),
//                which (album is on show? somebody has pressed the button on the headphones)
// ======================================================================================
(root => {
const port = root.native, ALBUM = root.ALBUM; if (!port) return;
const { clamp, compose, stock, level, renderAudio, cutsOf, activeAt, Pool, Bank, Player } = ALBUM, SR = 44100, JOIN = Math.round(0.03 * SR), HEAD = 32;
const say = m => port.postMessage(JSON.stringify(m)), HOME = 'https://lukacslacko.github.io/synth/album/';
const idOf = s => { let a = 0xdeadbeef, b = 0x41c6ce57; for (let i = 0; i < s.length; i++) { const c = s.charCodeAt(i); a = Math.imul(a ^ c, 2654435761); b = Math.imul(b ^ c, 1597334677); } a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909); b = Math.imul(b ^ (b >>> 16), 2246822507) ^ Math.imul(a ^ (a >>> 13), 3266489909); return (b >>> 0).toString(16).padStart(8, '0') + (a >>> 0).toString(16).padStart(8, '0'); };
const names = al => ({ title: al.title, line: al.arc.name, tracks: al.tracks.map(t => [t.title, Math.round(t.start * SR), ALBUM.sayStyle(t.sty)]) });
const head = (out, magic, a, b) => { const d = new DataView(out); d.setUint32(0, magic, true); d.setUint32(4, a, true); d.setFloat64(8, b, true); return out; };      // every block of bytes starts with 32 bytes that say what it is

class Phone extends Player {
  constructor(on) { super(on); this.phone = true; this.tapes = new Map(); this.deck = { id: '', frame: 0, stamp: 0 }; this.count = 0; this.job = 0; this.tail = null; this.warmth = null; this.noise = 0; this.kicksOf = new WeakMap(); port.onmessage = e => this.hear(JSON.parse(e.data)); }
  hello(al) { this.tape(al); this.greeting = true; say({ do: 'hello' }); }
  tell(m) { say({ ...m, n: ++this.count }); }          // orders are counted, so that news from before the last one can be told apart
  get far() { return !!(this.eng && this.eng.far); }   // is the phone playing, or, in a detour, the page itself?
  get pos() { if (!this.far) return super.pos; const d = this.deck; return this.state === 'playing' && d.playing ? clamp((d.frame + (performance.now() - d.stamp) / 1000 * SR) / SR, 0, this.eng.al.dur) : this.at; }
  trackAt(al, p) { return al.tracks.filter(t => t.start <= p + 0.01).pop() || al.tracks[0]; }

  // the tape of an album. Names do not change the sound, faders do
  tape(al, show = true) {
    const faders = Object.fromEntries(Object.entries(this.faders).filter(([, v]) => v !== 1)), id = idOf(al.recipe.split('&').filter(p => !/^(title|t\d+\.title|mix\.[^=]*)=/.test(p)).join('&') + JSON.stringify(faders)), T = this.tapes.get(id); if (show) this.shown = al; this.tapes.delete(id); this.tapes.set(id, { id, al, faders });
    if (!T || T.al !== al) say({ do: 'tape', id, recipe: al.recipe, frames: Math.round(al.dur * SR), ...names(al) }); if (this.tapes.size > 5) this.tapes.delete(this.tapes.keys().next().value); return id;
  }
  named(al) { for (const T of this.tapes.values()) if (T.al === al) say({ do: 'names', id: T.id, recipe: al.recipe, ...names(al) }); }
  cover(al, pic) {                                     // a square of the album's own picture, for the lock screen
    const S = 512, c = document.createElement('canvas'), g = c.getContext('2d'), k = Math.max(S / pic.width, S / pic.height); c.width = c.height = S; g.fillStyle = '#000'; g.fillRect(0, 0, S, S); g.imageSmoothingQuality = 'high'; g.drawImage(pic, 0, 0, pic.width * k, pic.height * k); const img = c.toDataURL('image/jpeg', 0.86).split(',')[1]; for (const T of this.tapes.values()) if (T.al === al) say({ do: 'cover', id: T.id, img });
  }

  // ---------- playing
  async play(al, p, o = {}) {
    if (o.only !== undefined || o.until !== undefined) { if (this.far) { this.at = this.pos; this.eng = null; } this.tell({ do: 'pause' }); return super.play(al, p, o); }      // a short detour is played by the page itself
    clearTimeout(this.refit); const my = ++this.token, id = this.tape(al), same = this.far && this.eng.id === id && this.state === 'playing', frame = x => clamp(Math.round(x * SR), 0, Math.round(al.dur * SR) - 4000);
    this.goal = { al, map: o.map }; if (o.swap && this.far && this.running) { p = o.map ? o.map() : p; await this.warm(id, frame(p), 9); if (my !== this.token) return false; p = o.map ? o.map() : p; }      // the old version plays on until the first seconds of the new one are there
    else { if (this.eng && !this.far) super.drop(); this.at = p; }
    if (this.ctx && this.ctx.state === 'running') this.ctx.suspend(); this.eng = { al, id, far: true, stop() {}, fader() {} }; this.o = o; this.at = p; this.deck = { id, frame: frame(p), stamp: 0 }; this.set(same ? 'playing' : 'waiting', this.trackAt(al, p)); this.tell({ do: 'play', id, frame: frame(p) }); return true;
  }
  pause() { if (!this.far) { super.pause(); return; } if (!this.running) return; this.at = this.pos; this.token++; this.deck.playing = false; this.tell({ do: 'pause' }); this.set('paused'); }
  resume() { if (!this.far) return super.resume(); this.token++; this.deck.playing = false; this.tell({ do: 'resume' }); this.set('playing'); return true; }
  drop() { if (!this.far) { super.drop(); return; } if (this.running) this.tell({ do: 'pause' }); this.eng = null; }
  fader(name, v) {                                     // a fader moved while the phone plays: the rest of the album is rendered again with it, and takes over after a few seconds
    const was = this.faders[name] ?? 1; super.fader(name, v); if (was === v || !this.far) return; clearTimeout(this.refit); if (!this.running) { this.at = this.pos; this.eng = null; return; }
    this.refit = setTimeout(() => { const g = this.goal; if (this.far && this.running) this.play(g ? g.al : this.eng.al, this.pos, { swap: true, map: g && g.al !== this.eng.al && g.map ? g.map : () => this.pos }); }, 400);
  }
  soon(al) { say({ do: 'warm', id: this.tape(al, false), frame: 0, want: 20 * SR }); }      // the album after this one
  warm(id, frame, sec) { this.warmth && this.warmth.ok(); return new Promise(ok => { this.warmth = { id, ok }; say({ do: 'warm', id, frame, want: Math.round(sec * SR) }); }); }
  prepare(al) { if (this.eng && !this.far || this.running || this.exporting) return; const id = this.tape(al); this.tell({ do: 'load', id, frame: Math.round(clamp(this.at, 0, al.dur - 1) * SR), want: 15 * SR }); }      // the album on show: the button on the headphones would start this one, and its first seconds should be there
  beat() {
    if (!this.far) return super.beat(); if (this.state !== 'playing') return 0; const p = this.pos, t = this.trackAt(this.eng.al, p); if (!t.ev) return 0; let K = this.kicksOf.get(t); if (!K) this.kicksOf.set(t, K = t.ev.filter(e => e.p === 'kick' || e.p === 'wallkick').map(e => [e.t, e.v]).sort((a, b) => a[0] - b[0]));
    const x = p - t.start; let a = 0, b = K.length; while (a < b) { const m = (a + b) >> 1; if (K[m][0] <= x) a = m + 1; else b = m; } return a ? Math.min(1, K[a - 1][1]) * Math.exp(-(x - K[a - 1][0]) / 0.11) : 0;
  }

  // ---------- what the app says
  hear(m) {
    if (m.is === 'make') this.make(m); else if (m.is === 'which') { if (this.shown) this.prepare(this.shown); } else if (m.is === 'drop') { if (m.job === this.job) this.job = 0; } else if (m.is === 'state') this.follow(m); else if (m.is === 'warm') { const w = this.warmth; if (w && w.id === m.id) { this.warmth = null; w.ok(); } } else if (m.is === 'wrote') { const f = this.file; if (f && f.n === m.file) m.why ? f.no(new Error(m.why)) : f.ok(); } else if (this.on[m.is]) this.on[m.is](m);
  }
  follow(m) {                                          // what is really going on: a button on the headphones may have been pressed, or a call come in
    const hi = this.greeting; if (m.n < this.count && !hi) return; this.greeting = false; const T = this.tapes.get(m.id); this.deck = { ...m, stamp: performance.now() };
    if (!this.far) { if (!m.playing && !(hi && !this.eng)) return; if (!T || T.al !== this.shown) { if (m.playing && m.recipe && this.on.show) this.on.show(m.recipe); return; } if (this.eng) { super.drop(); this.token++; this.on.home && this.on.home(); } this.eng = { al: T.al, id: m.id, far: true, stop() {}, fader() {} }; }      // the page has just been opened, or the button on the headphones started the music
    if (m.id !== this.eng.id) return; const s = m.ended ? 'ended' : m.waiting ? 'waiting' : m.playing ? 'playing' : 'paused', al = this.eng.al; this.at = clamp(m.frame / SR, 0, al.dur); if (s === 'ended') { this.at = 0; this.eng = null; } if (s !== this.state || s === 'waiting') this.set(s, this.trackAt(al, this.at)); if (s === 'playing' && this.on.last && this.trackAt(al, this.at).i === al.tracks.length - 1) this.on.last();
  }

  // ---------- rendering one window: from an exact sample to the next good place for a seam
  async make(m) {
    const my = this.job = m.job, off = () => this.job !== my, t0 = performance.now(); let T = this.tapes.get(m.id);
    try {
      if (!T) { const r = ALBUM.recipe.read(m.recipe), al = ALBUM.plan(r), faders = {}; al.recipe = m.recipe; for (const k in r.pins) if (k.startsWith('mix.')) faders[k.slice(4)] = +r.pins[k]; this.tapes.set(m.id, T = { id: m.id, al, faders }); }      // the app was started by the headphones, and plays something the page has not shown yet
      const { al, faders } = T, a = m.from, from = a / SR, end = m.to / SR, win = m.want / SR, cuts = cutsOf(al, from, Math.min(end, from + 3 * win), win), b = cuts.length > 2 ? Math.min(m.to, Math.round((from + cuts[1]) * SR)) : m.to;
      const keys = (x, y) => { const s = new Set(); for (const t of activeAt(al, x, y)) if (t.shop) for (const [fn, q, z] of t.shop) s.add(Bank.key(fn, q, z)); return s; };
      for (const t of activeAt(al, from - 9.1, b / SR + 1)) { compose(al, t); await stock(t, SR, true); await level(al, t); if (off()) return; } Bank.held = keys(from - 9.1, b / SR + 1); const t1 = performance.now();
      const { buf, skip } = await renderAudio(al, from, Math.min(al.dur + 6, b / SR + 0.05), { faders, pre: 9, off }); if (off()) return; const t2 = performance.now();
      const block = await this.samples(m, buf, skip, a, b); if (off()) return; port.postMessage(block); this.took = { sec: (b - a) / SR, tune: Math.round(t1 - t0), render: Math.round(t2 - t1), send: Math.round(performance.now() - t2) };
      Bank.held = null; if (!this.exporting && (!this.eng || this.far)) Bank.drop(keys(b / SR - 10, b / SR + 20));      // recordings the next window will not need
    } catch (e) { Bank.held = null; say({ do: 'failed', job: m.job, why: String(e && e.message || e) }); }
  }
  async samples(m, buf, skip, a, b) {                  // 16 bits, made by a worker, so that the picture keeps moving; the first 30 ms are blended with what the window before had there
    const n = b - a, [L, R] = [0, 1].map(c => { const x = buf.getChannelData(c), d = new Float32Array(n); d.set(x.subarray(skip, Math.min(x.length, skip + n))); return d; }), was = this.tail && this.tail.id === m.id && this.tail.at === a ? this.tail.d : null, d = new Float32Array(JOIN * 2);
    for (let c = 0; c < 2; c++) { const x = buf.getChannelData(c); for (let i = 0; i < JOIN; i++) d[2 * i + c] = x[skip + n + i] || 0; } this.tail = { id: m.id, at: b, d };
    const [out] = await Pool.run('pcm', ++this.noise, [L, R, was], true, [L.buffer, R.buffer]); head(out.buffer, 0x45504154, m.job, a); return out.buffer;
  }

  // ---------- files, links
  async save(name, mime) {                             // a file in the phone's Music or Pictures folder
    const n = this.files = (this.files || 0) + 1, step = f => new Promise((ok, no) => { this.file = { n, ok, no }; f(); }); await step(() => say({ do: 'open', file: n, name, mime }));
    return { write: b => step(() => { const out = head(new ArrayBuffer(HEAD + b.byteLength), 0x45564153, n, 0); new Uint8Array(out, HEAD).set(new Uint8Array(b)); port.postMessage(out); }), close: () => step(() => say({ do: 'close', file: n })), abort: async () => say({ do: 'abort', file: n }) };
  }
  share(hash, title) { say({ do: 'share', url: HOME + '#' + hash, title }); }
  copy(text) { say({ do: 'copy', text }); }
}
Phone.HOME = HOME; ALBUM.Phone = Phone;
})(typeof window === 'undefined' ? globalThis : window);
