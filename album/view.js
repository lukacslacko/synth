// ======================================================================================
// The picture. It is drawn from the same score that is played, so everything in it can be heard.
//
//   Score    the whole album as a line of light, wrapped into a few rows of equal time:
//              height      how much is going on           inside      the notes, low ones at the bottom
//              colour      the key, after Scriabin's keyboard of light: a step along the circle of fifths is a step round the wheel
//              weave       the drum pattern, enlarged     hollow foot the low end has been filtered away
//              grain       harshness                      haze        reverb
//              white line  the theme, and its contour wherever it is heard. Red: its shadow
//   Loupe    half a minute around the playhead, note by note
//   Atlas    the map of styles and the album's way across it
//   Glyph    the theme by itself
// ======================================================================================
(root => {
const ALBUM = root.ALBUM, { clamp, lerp, ramp, mod, hash, STYLES, STYLE_IDS, NOTE } = ALBUM;
const TAU = Math.PI * 2, still = root.matchMedia ? root.matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };

// ---------- colour: an even wheel (OKLCH), so that no key shouts louder than another
const HUES = 72, LEVELS = 64, WHEEL = new Float32Array(HUES * LEVELS * 3);
const gam = v => 255 * (v <= 0 ? 0 : v >= 1 ? 1 : v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055);
function oklch(L, C, h) {
  for (let k = 0; k < 14; k++, C *= 0.86) {
    const a = C * Math.cos(h * TAU / 360), b = C * Math.sin(h * TAU / 360), l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3, m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3, s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
    const r = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, g = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, u = -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s;
    if (k === 13 || Math.min(r, g, u) > -0.004 && Math.max(r, g, u) < 1.004) return [gam(r), gam(g), gam(u)];
  }
}
for (let h = 0; h < HUES; h++) for (let i = 0; i < LEVELS; i++) { const x = i / (LEVELS - 1), c = oklch(0.05 + 0.92 * Math.pow(x, 0.8), 0.215 * Math.pow(Math.sin(Math.PI * Math.pow(x, 0.72)), 0.8), h * 360 / HUES), k = Math.min(1, x * 9); for (let j = 0; j < 3; j++) WHEEL[(h * LEVELS + i) * 3 + j] = c[j] * k; }
const hueOf = pc => mod(Math.round((25 + mod(Math.round(pc) * 7, 12) * 30) / (360 / HUES)), HUES);      // C is red, G orange, D yellow, and so on round the fifths
const cssMemo = new Map();
function css(h, x, a = 1) { const i = clamp(Math.round(x * (LEVELS - 1)), 0, LEVELS - 1), A = Math.round(clamp(a, 0, 1) * 50), k = (h * LEVELS + i) * 64 + A; let s = cssMemo.get(k); if (!s) { const o = (h * LEVELS + i) * 3; cssMemo.set(k, s = `rgba(${WHEEL[o] | 0},${WHEEL[o + 1] | 0},${WHEEL[o + 2] | 0},${A / 50})`); } return s; }
const inkOf = pc => { const c = oklch(0.47, 0.17, hueOf(pc) * 360 / HUES); return `rgb(${c.map(Math.round).join(',')})`; };      // the same colour as ink on the grey map
const FACE = 'Archivo, "Lucida Grande", "Segoe UI Symbol", sans-serif', WHITE = '#fff', SHADOW = [255, 62, 48];

// ---------- what the picture needs to know about a track, bar by bar
// the shape of the mouth for each word that is sung: width and height
const MOUTH = {}; for (const [xy, words] of [[[5, 5.5], 'a ah na da la ya yeah dum'], [[6, 3.4], 'hey bay day'], [[7, 1.9], 'bee me'], [[3.6, 5], 'oh go whoa now'], [[2.4, 3.4], 'ooh new hoo'], [[6, 0.7], 'mm']]) for (const w of words.split(' ')) MOUTH[w] = xy;
const BINS = 26, PLO = 27, PHI = 97, TOPS = { hat: 1, open: 1, ride: 1, shaker: 0.6 }, MIDS = { snare: 1, clap: 1, rim: 0.5, shout: 0.7, brk: 0.7, dirt: 0.8, tom: 0.7, perc: 0.4 };
function laneAt(L, x, v) { let j = 0; while (j < L.length && L[j][0] <= x) v = L[j++][1]; if (j && j < L.length && L[j][2]) { const [t0, v0] = L[j - 1], [t1, v1, k] = L[j], f = clamp((x - t0) / (t1 - t0 || 1), 0, 1); v = k === 2 && v0 > 0 && v1 > 0 ? v0 * Math.pow(v1 / v0, f) : lerp(v0, v1, f); } return v; }
function profile(t) {
  if (t.pro && t.pro.full === !!t.ev) return t.pro; const B = t.bars, N = t.n, P = t.pro = { full: !!t.ev, e: new Float32Array(B + 1), hue: new Uint8Array(B), pc: new Int8Array(B), low: new Float32Array(B), shut: new Float32Array(B), rough: new Float32Array(B), haze: new Float32Array(B), edge: new Uint8Array(B), kick: null, mid: null, top: null, pitch: null }, h0 = hueOf(t.root);
  P.hue.fill(h0); P.pc.fill(mod(t.root, 12)); P.crush = clamp(t.g.crm, 0, 1.2);
  for (const S of t.secs) { if (S.at && (S.k === 'drop' || S.k === 'void' || S.k === 'break' || S.k === 'chorus' || t.secs[S.i - 1] && ['void', 'build', 'break'].includes(t.secs[S.i - 1].k))) P.edge[S.at] = 1; for (let b = S.at; b < S.at + S.bars; b++) { const g = t.at(b / B).g; P.e[b] = clamp(S.I * 0.8, 0.05, 1); P.rough[b] = clamp(g.hrd, 0, 1.1); P.haze[b] = clamp(0.25 + 0.6 * g.vrb + 0.25 * g.dly, 0, 1.2); } }
  if (!t.ev) return P;
  const K = P.kick = new Float32Array(B * N), M = P.mid = new Float32Array(B * N), T = P.top = new Float32Array(B * N), H = P.pitch = new Float32Array(B * BINS), root = new Float32Array(B).fill(999), seen = new Uint8Array(B);
  for (const e of t.ev) {
    const c = Math.min(B * N - 1, Math.max(0, e.b * N + Math.round(e.s)));
    if (e.p === 'kick') K[c] = Math.max(K[c], e.v); else if (TOPS[e.p]) T[c] = Math.max(T[c], TOPS[e.p] * e.v); else if (MIDS[e.p]) M[c] = Math.max(M[c], MIDS[e.p] * e.v);
    if (e.n === null || e.n === undefined || e.p === 'fx' || e.p === 'tex') continue; const ns = Array.isArray(e.n) ? e.n : [e.n], bar = t.d[e.b] * N, end = Math.min(B - 1, e.b + Math.floor((e.s + e.l - 0.01) / N));
    for (let b = e.b; b <= end; b++) { const part = clamp((Math.min(e.t + e.d, t.barT[b + 1]) - Math.max(e.t, t.barT[b])) / bar * 2.6, 0.05, 1); for (const n of ns) { const x = clamp((n - PLO) / (PHI - PLO), 0, 0.999) * BINS | 0; H[b * BINS + x] += e.v * (0.35 + 0.65 * part); } if ((e.p === 'bass' && seen[b] < 2) || ((e.p === 'chord' || e.p === 'pad') && !seen[b])) { root[b] = Math.min(...ns); seen[b] = e.p === 'bass' ? 2 : 1; } }
  }
  for (let b = 0; b < B; b++) { const m = t.meas[b], mid = t.barT[b] + t.d[b] * N * 0.5; P.e[b] = clamp((m.e - 0.06) / 1.32, 0.035, 1.05); P.low[b] = ramp(Math.log2(laneAt(t.lanes.hp, mid, 20)), 5.8, 10); P.shut[b] = 1 - ramp(Math.log2(laneAt(t.lanes.lp, mid, 20000)), 8, 13.6); P.rough[b] = clamp(P.rough[b] * (0.35 + 0.9 * P.e[b]), 0, 1.1); P.haze[b] *= clamp(laneAt(t.lanes.hall, mid, 1), 0.4, 2);
    if (root[b] < 900) { const pc = mod(Math.round(root[b]), 12), k = mod((pc - t.root) * 7 + 6, 12) - 6; P.pc[b] = pc; P.hue[b] = mod(h0 + Math.round(k * 1.25), HUES); } else if (b) { P.pc[b] = P.pc[b - 1]; P.hue[b] = P.hue[b - 1]; } }
  P.e[B] = P.e[B - 1];
  for (let b = 0; b < B; b++) for (let x = 0; x < BINS; x++) H[b * BINS + x] = 1 - Math.exp(-1.25 * H[b * BINS + x]);
  // the strands of the theme: every voice that carries it, as runs of [time, pitch]
  const S = P.strands = []; const by = {}; for (const e of t.ev) if (e.m && e.n !== null && e.n !== undefined && !(e.p === 'pad' && t.treat !== 'slow')) (by[e.p + e.m] = by[e.p + e.m] || { m: e.m, p: e.p, ev: [] }).ev.push([e.t, Array.isArray(e.n) ? Math.max(...e.n) : e.n, e.d]);
  for (const k in by) { const { m, p, ev } = by[k], mean = ev.reduce((s, x) => s + x[1], 0) / ev.length, gap = t.d[0] * N * 1.6; let run = null; for (const [at, n, d] of ev) { if (!run || at - run.end > gap) S.push(run = { m, p, pts: [], end: at }); run.pts.push([at, n - mean, Math.min(d, t.d[0] * N)]); run.end = at + Math.min(d, gap); } }
  const lead = {}; for (const s of S) if (s.m === 1) lead[s.p] = (lead[s.p] || 0) + s.pts.reduce((v, x) => v + x[2], 0) * ({ lead: 3, soft: 3, bell: 2, bass: 1.2, acid: 1.2, lead2: 1 }[s.p] || 0.5); P.front = Object.keys(lead).sort((a, b) => lead[b] - lead[a])[0]; P.strands = S.filter(s => s.m === 2 || s.p === P.front || ['lead', 'soft', 'lead2', 'bass', 'acid', 'bell', 'arp'].includes(s.p));
  return P;
}
const secAt = (t, x) => { let s = t.secs[0]; for (const q of t.secs) if (q.t <= x + 1e-6) s = q; return s; };
const envAt = (al, t, x) => { const { inn, out } = ALBUM.edges(al, t); return ALBUM.faded(Math.min(inn ? clamp(x / inn, 0, 1) : 1, out ? clamp((t.len - x) / out, 0, 1) : 1)); };      // how a track fades in and out at its ends, as the mixer does it
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, w); c.height = Math.max(1, h); return c; };
const NOISE = new Float32Array(1 << 16); { let a = 1; for (let i = 0; i < NOISE.length; i++) { a = Math.imul(a ^ a >>> 15, 0x2c1b3c6d) + 0x9e3779b9 | 0; NOISE[i] = ((a ^ a >>> 13) >>> 0) / 4294967296; } }

// ---------- the whole album
class Score {
  constructor(box, on) {
    this.box = box; this.on = on; this.pic = box.querySelector('.pic'); this.over = box.querySelector('.over'); this.names = box.querySelector('.names'); this.tip = box.querySelector('.tip'); this.hover = null; this.sel = -1; this.painted = new Set();
    const at = e => { const r = box.getBoundingClientRect(); return this.timeAt(e.clientX - r.left, e.clientY - r.top); };
    box.addEventListener('pointermove', e => { if (e.target.closest('.names button')) { this.hover = null; this.tell(null); return; } this.hover = at(e); this.tell(e); });
    box.addEventListener('pointerleave', () => { this.hover = null; this.tell(null); }); box.addEventListener('click', e => { if (e.target.closest('.names button')) return; const p = at(e); if (p !== null) on.jump(p); });
  }
  layout() {
    const r = this.box.getBoundingClientRect(), W = Math.max(200, r.width), H = Math.max(80, r.height), q = this.q = Math.min(2, root.devicePixelRatio || 1), D = this.al.dur; let best = 1, bs = 1e9;
    for (let n = 1; n <= 12; n++) { const s = Math.log(H / n / 108) ** 2 + 0.55 * Math.log(W / (D / 60 / n) / 78) ** 2 + (H / n < 62 ? 9 : 0); if (s < bs) { bs = s; best = n; } }
    Object.assign(this, { W, H, rows: best, rowT: D / best, rowH: H / best }); const h = this.rowH; this.head = clamp(h * 0.24, 17, 26); this.foot = clamp(h * 0.16, 13, 18); this.body = h - this.head - this.foot;
    for (const c of [this.pic, this.over]) { c.width = Math.round(W * q); c.height = Math.round(H * q); } this.raw = canvas(this.pic.width, this.pic.height); this.lines = canvas(this.pic.width, this.pic.height); this.tiny = canvas(this.pic.width >> 3, this.pic.height >> 3); this.painted.clear();
  }
  setAlbum(al) { this.al = al; this.layout(); this.label(); this.show(); }
  resize() { if (this.al) { this.layout(); this.label(); this.show(); } }
  xy(p) { const r = clamp(Math.floor(p / this.rowT), 0, this.rows - 1); return [(p - r * this.rowT) / this.rowT * this.W, r]; }
  timeAt(x, y) { if (!this.al || y < 0 || y >= this.H) return null; return clamp((Math.floor(y / this.rowH) + clamp(x / this.W, 0, 0.99999)) * this.rowT, 0, this.al.dur - 0.05); }
  each(t, f) { const a = t.start, b = Math.min(this.al.dur, t.start + t.len); for (let r = Math.floor(a / this.rowT); r < this.rows && r * this.rowT < b - 1e-6; r++) { const p0 = Math.max(a, r * this.rowT), p1 = Math.min(b, (r + 1) * this.rowT); if (p1 > p0) f(r, p0, p1, (p0 - r * this.rowT) / this.rowT * this.W, (p1 - r * this.rowT) / this.rowT * this.W); } }
  // one track, pixel by pixel
  paint(t) {
    if (this.painted.has(t.i)) return; this.painted.add(t.i); const P = profile(t), q = this.q, N = t.n, raw = this.raw.getContext('2d'), Hd = Math.round((this.head + this.body) * q), bodyD = this.body * q * 0.87, step = Math.max(1, Math.round(1.75 * q)), tile = N * step, seed = hash(t.key('detail')) & 65535, hz = 3 + 15 * q, wob = clamp(t.g.tap - 0.2, 0, 1) * 1.6 * q;
    raw.globalCompositeOperation = 'lighter';
    this.each(t, (r, p0, p1, xa, xb) => {
      const X0 = Math.round(xa * q), w = Math.max(1, Math.round(xb * q) - X0), img = new ImageData(w, Hd), D = img.data, perPx = this.rowT / (this.W * q); let b = 0;
      for (let x = 0; x < w; x++) {
        const tm = (X0 + x + 0.5) * perPx + r * this.rowT - t.start; while (b < t.bars - 1 && t.barT[b + 1] <= tm) b++; const f = clamp((tm - t.barT[b]) / (t.barT[b + 1] - t.barT[b]), 0, 1), crush = P.crush > 0.3 ? 2 + Math.round(P.crush * 3) : 1, xx = x - x % crush, nz = NOISE[(xx * 7 + seed) & 65535];
        let en = P.edge[b + 1] ? P.e[b] : lerp(P.e[b], P.e[b + 1], f); const env = envAt(this.al, t, tm), rough = P.rough[b], haze = P.haze[b]; en *= 0.25 + 0.75 * env;
        const hgt = Math.max(1.5, en * bodyD * (1 + (nz - 0.55) * rough * 0.42)), hue = P.hue[b] * LEVELS, sway = wob ? Math.sin((X0 + x) * 0.05 / q) * wob : 0, low = P.low[b], shut = P.shut[b], amp = (0.52 + 0.55 * en) * env, cell = Math.floor(((X0 + x) % tile) / step), lit = ((X0 + x) % tile) % step < step - 1 || step === 1, c = b * N + cell, k = P.kick ? P.kick[c] : 0, m = P.kick ? P.mid[c] : 0, h = P.kick ? P.top[c] : 0;
        const yTop = Hd - hgt + sway; for (let y = Math.max(0, Math.floor(yTop - hz * 3.2)); y < Hd; y++) {
          const d = y - yTop; let I;
          if (d >= 0) {
            const v = clamp((Hd - y) / hgt, 0, 1); I = 0.09 + 0.1 * v; if (P.pitch) { const u = v * BINS - 0.5, i0 = clamp(Math.floor(u), 0, BINS - 1), i1 = Math.min(BINS - 1, i0 + 1), g = clamp(u - i0, 0, 1), o = b * BINS; I += 0.6 * (P.pitch[o + i0] * (1 - g) + P.pitch[o + i1] * g); }
            if (lit) { if (k && v < 0.62) I += 0.5 * k * (1 - v / 0.62); if (m && v > 0.2 && v < 0.8) I += 0.4 * m * (1 - Math.abs(v - 0.5) / 0.3); if (h && v > 0.74) I += 0.34 * h; }
            if (low > 0.02) I *= 1 - low * (1 - ramp(v, low * 0.7 - 0.15, low * 0.7 + 0.15)); if (shut > 0.05) I *= 1 - 0.62 * shut * v; I += 0.5 * Math.exp(-d / (1.3 * q)) * (0.45 + 0.55 * en); if (rough > 0.12) I *= 1 + (NOISE[(xx * 131 + (y - y % crush) * 977 + seed) & 65535] - 0.5) * rough * 1.25;
          } else I = 0.27 * haze * Math.exp(d / (hz * (0.35 + haze))) * (0.35 + 0.65 * en);
          I *= amp; if (I < 0.012) continue; const o = (hue + Math.min(LEVELS - 1, I * (LEVELS - 1) | 0)) * 3, z = (y * w + x) * 4; D[z] = WHEEL[o]; D[z + 1] = WHEEL[o + 1]; D[z + 2] = WHEEL[o + 2]; D[z + 3] = 255;
        }
      }
      const tmp = canvas(w, Hd); tmp.getContext('2d').putImageData(img, 0, 0); raw.drawImage(tmp, X0, Math.round(r * this.rowH * q));
    });
    this.thread(t, P); this.marks(t);
  }
  skyline(t) { const P = profile(t), n = 5, out = new Float32Array(t.bars); for (let b = 0; b < t.bars; b++) { let s = 0, w = 0; for (let j = -n; j <= n; j++) { const c = clamp(b + j, 0, t.bars - 1), g = Math.exp(-j * j / 7); s += P.e[c] * g; w += g; } out[b] = s / w; } return out; }
  thread(t, P) {                                   // the theme never leaves the picture: a faint line where it is silent, its contour where it is heard
    if (!P.strands) return; const g = this.lines.getContext('2d'), q = this.q, sky = this.skyline(t), lift = 5 + this.body * 0.06, swing = Math.min(0.42, this.body * 0.0062), Y = (x, r) => { let b = 0; while (b < t.bars - 1 && t.barT[b + 1] <= x) b++; const f = (x - t.barT[b]) / (t.barT[b + 1] - t.barT[b]); return Math.max(this.head + 4, this.head + this.body - lerp(sky[b], sky[Math.min(t.bars - 1, b + 1)], f) * this.body * 0.87 - lift) + r * this.rowH; };
    g.setTransform(q, 0, 0, q, 0, 0); g.lineJoin = g.lineCap = 'round'; const X = (x, r) => (t.start + x - r * this.rowT) / this.rowT * this.W;
    this.each(t, (r, p0, p1, xa, xb) => { g.save(); g.beginPath(); g.rect(xa - 1, r * this.rowH, xb - xa + 2, this.rowH); g.clip(); g.globalAlpha = 0.38; g.strokeStyle = WHITE; g.lineWidth = 0.9; g.beginPath(); for (let x = xa; x <= xb; x += 2) g.lineTo(x, Y(clamp((x / this.W + r) * this.rowT - t.start, 0, t.len - 0.01), r)); g.stroke();
      for (const S of P.strands) { const a = S.pts[0][0] + t.start, z = S.end + t.start; if (z < p0 || a > p1) continue; const col = S.m === 2 ? `rgb(${SHADOW})` : WHITE, line = () => { g.beginPath(); for (const [at, n, d] of S.pts) { const y = Y(at, r) - clamp(n, -17, 17) * swing; g.lineTo(X(at, r), y); g.lineTo(X(at + d * 0.7, r), y); } g.stroke(); }; const main = S.p === P.front || S.m === 2; g.strokeStyle = col; if (main) { g.globalAlpha = 0.2; g.lineWidth = 4.5; line(); } g.globalAlpha = main ? 1 : 0.4; g.lineWidth = main ? 1.3 : 0.7; line(); }
      g.restore(); });
  }
  marks(t) {                                       // a drop is a flash of light, a build is the wedge that leads up to it
    const g = this.lines.getContext('2d'), q = this.q, P = profile(t), h = hueOf(t.root), env = b => P.e[clamp(b, 0, t.bars - 1)]; g.setTransform(q, 0, 0, q, 0, 0); g.globalAlpha = 1;
    t.secs.forEach((S, i) => {
      const [x, r] = this.xy(t.start + S.t), base = r * this.rowH + this.head + this.body, y = b => base - env(b) * this.body * 0.87;
      if (S.at) { g.fillStyle = 'rgba(255,255,255,.55)'; g.fillRect(x - 0.4, base + 1.5, 0.9, 2.5); } if (S.k === 'build') { const w = S.dur / this.rowT * this.W; g.strokeStyle = 'rgba(255,255,255,.8)'; g.lineWidth = 0.9; g.beginPath(); g.moveTo(x, base); g.lineTo(x + w, y(S.at + S.bars)); g.moveTo(x + w * 0.35, base); g.lineTo(x + w, y(S.at + S.bars)); g.moveTo(x + w * 0.7, base); g.lineTo(x + w, y(S.at + S.bars)); g.stroke(); }
      const pv = t.secs[i - 1]; if (S.k === 'drop' && pv && pv.k !== 'drop') { const top = y(S.at) - 7, w = Math.min(16 + 26 * (S.amt || 0.7), S.dur / this.rowT * this.W), G = g.createLinearGradient(x, 0, x + w, 0); G.addColorStop(0, css(h, 0.95, 0.75)); G.addColorStop(0.12, css(h, 0.8, 0.36)); G.addColorStop(1, css(h, 0.6, 0)); g.globalCompositeOperation = 'lighter'; g.fillStyle = G; g.fillRect(x, top, w, base - top); g.fillStyle = WHITE; g.fillRect(x - 0.6, top - 3, 1.5, base - top + 3); g.globalCompositeOperation = 'source-over'; }
    });
  }
  ghost(g, t) {                                    // a track whose notes are not written yet: only its sections
    const h = hueOf(t.root); this.each(t, (r, p0, p1) => { for (const S of t.secs) { const a = Math.max(p0, t.start + S.t), b = Math.min(p1, t.start + S.t + S.dur); if (b <= a) continue; const X = p => (p - r * this.rowT) / this.rowT * this.W, y = S.I * 0.8 * this.body * 0.87; g.fillStyle = css(h, 0.3, 0.5); g.fillRect(X(a), r * this.rowH + this.head + this.body - y, X(b) - X(a), y); } });
  }
  show() {                                         // lay the painted tracks over black, with a glow around whatever is bright
    const g = this.pic.getContext('2d'), q = this.q, t0 = this.tiny.getContext('2d'); g.setTransform(1, 0, 0, 1, 0, 0); g.globalCompositeOperation = 'source-over'; g.globalAlpha = 1; g.fillStyle = '#000'; g.fillRect(0, 0, this.pic.width, this.pic.height); g.drawImage(this.raw, 0, 0);
    t0.globalCompositeOperation = 'source-over'; t0.clearRect(0, 0, this.tiny.width, this.tiny.height); t0.drawImage(this.raw, 0, 0, this.tiny.width, this.tiny.height); t0.globalCompositeOperation = 'lighter'; t0.drawImage(this.lines, 0, 0, this.tiny.width, this.tiny.height);
    g.globalCompositeOperation = 'lighter'; g.imageSmoothingQuality = 'high'; g.globalAlpha = 0.42; g.drawImage(this.tiny, 0, 0, this.pic.width, this.pic.height); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.drawImage(this.lines, 0, 0);
    g.setTransform(q, 0, 0, q, 0, 0); for (const t of this.al.tracks) if (!this.painted.has(t.i)) this.ghost(g, t);
    const perMin = this.W / (this.rowT / 60), every = [1, 2, 5, 10, 15].find(k => k * perMin > 86) || 20; g.font = `500 10.5px ${FACE}`; g.textBaseline = 'middle'; g.fillStyle = '#8b9194';
    for (let r = 0; r < this.rows; r++) { const y = r * this.rowH + this.head + this.body + this.foot * 0.6; for (let m = Math.ceil(r * this.rowT / 60 - 1e-6); m * 60 < (r + 1) * this.rowT && m * 60 <= this.al.dur; m++) { const x = (m * 60 - r * this.rowT) / this.rowT * this.W; if (m % every) { g.fillRect(x, y - 1.5, 0.8, 3); continue; } const s = m + ' min', w = g.measureText(s).width; g.textAlign = x < w ? 'left' : x > this.W - w ? 'right' : 'center'; g.fillText(s, x < w ? 1 : x, y + 0.5); } }
  }
  label() {                                        // the names are real buttons, so that the album can be walked through with the keyboard
    const seg = this.al.tracks.map(t => { const s = []; this.each(t, (r, p0, p1, xa, xb) => s.push([r, xa, xb])); return s.length > 1 && s[0][2] - s[0][1] < 130 && s[1][2] - s[1][1] > s[0][2] - s[0][1] ? s[1] : s[0]; });
    this.names.replaceChildren(...this.al.tracks.map((t, i) => { const [r, xa, xb] = seg[i], nx = seg[i + 1], end = nx && nx[0] === r ? nx[1] : xb, b = document.createElement('button'), n = document.createElement('b'), s = document.createElement('span'); n.textContent = `${i + 1}  ${t.sung ? '♪ ' : ''}${t.title}`; s.textContent = ALBUM.sayStyle(t.sty); b.append(n, s); b.type = 'button'; b.title = `${t.title}\n${ALBUM.sayStyle(t.sty)}\nClick to change this track, double-click to play it`; b.style.cssText = `left:${xa.toFixed(1)}px;top:${(r * this.rowH + 1).toFixed(1)}px;max-width:${Math.max(14, end - xa - 7).toFixed(1)}px;height:${Math.min(20, this.head - 1).toFixed(1)}px`; b.onclick = () => this.on.pick(i); b.ondblclick = () => this.on.jump(t.start); return b; })); const S = [...this.names.querySelectorAll('span')], w = S.map(s => s.offsetWidth); S.forEach((s, i) => { if (w[i] < 40) s.hidden = true; }); this.select(this.sel);
  }
  select(i) { this.sel = i; [...this.names.children].forEach((b, k) => { b.classList.toggle('on', k === i); b.setAttribute('aria-pressed', k === i); }); }
  tell(e) {                                        // what is under the pointer, in words
    const tip = this.tip, p = this.hover; if (!e || p === null || !this.al) { tip.hidden = true; return; } const L = this.al.tracks.filter(t => t.start <= p && t.start + t.len > p), t = L[L.length - 1], r = this.box.getBoundingClientRect(); if (!t) { tip.replaceChildren(document.createTextNode('Silence')); } else {
      const x = p - t.start, S = secAt(t, x), row = (tag, s) => { const n = document.createElement(tag); n.textContent = s; return n; }, now = playing(t, x); tip.replaceChildren(row('b', `${secName(S)}, ${mmss(p)}`), row('span', `${t.i + 1}. ${t.title}, ${Math.round(t.bpm)} bpm, ${ALBUM.keyName(t)}`)); if (now.length) tip.append(row('span', now.join(', '))); if (t.ev) { const m = themeAt(t, x); if (m) tip.append(row('span', m)); const l = lineAt(t, x); if (l) tip.append(row('span', `“${l.text}”`)); } }
    tip.hidden = false; const w = tip.offsetWidth, h = tip.offsetHeight, X = e.clientX - r.left, Y = e.clientY - r.top; tip.style.left = clamp(X + 14, 2, this.W - w - 2) + 'px'; tip.style.top = (Y + h + 20 > this.H ? Y - h - 10 : Y + 16) + 'px';
  }
  frame(p, beat = 0) {                             // the moving parts: the playhead, how far we are, what is under the pointer
    if (!this.al) return; const g = this.over.getContext('2d'), q = this.q; g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, this.over.width, this.over.height); g.setTransform(q, 0, 0, q, 0, 0); const base = r => r * this.rowH + this.head + this.body + 0.5, [px, pr] = this.xy(p);
    for (let r = 0; r < this.rows; r++) { g.fillStyle = 'rgba(255,255,255,.2)'; g.fillRect(0, base(r), this.W, 0.8); if (r <= pr) { g.fillStyle = 'rgba(255,255,255,.85)'; g.fillRect(0, base(r) - 0.2, r < pr ? this.W : px, 1.2); } }
    const T = this.al.tracks[this.sel]; if (T) { g.fillStyle = WHITE; this.each(T, (r, a, b, xa, xb) => g.fillRect(xa, base(r) + 1.4, Math.max(1, xb - xa - 1.5), 1.6)); }
    if (this.hover !== null && this.hover !== undefined) { const h = this.hover, L = this.al.tracks.filter(t => t.start <= h && t.start + t.len > h), t = L[L.length - 1], [hx, hr] = this.xy(h); if (t) { const S = secAt(t, h - t.start), a = Math.max(hr * this.rowT, t.start + S.t), b = Math.min((hr + 1) * this.rowT, t.start + S.t + S.dur), X = x => (x - hr * this.rowT) / this.rowT * this.W; g.fillStyle = 'rgba(255,255,255,.1)'; g.fillRect(X(a), hr * this.rowH + this.head * 0.9, X(b) - X(a), this.body + this.head * 0.1); } g.fillStyle = 'rgba(255,255,255,.7)'; g.fillRect(hx - 0.5, hr * this.rowH + this.head * 0.8, 1, this.body + this.head * 0.2); }
    const top = pr * this.rowH + this.head * 0.7, gh = base(pr) - top, w = 9 + 12 * beat, G = g.createLinearGradient(px - w, 0, px + w, 0); G.addColorStop(0, 'rgba(255,255,255,0)'); G.addColorStop(0.5, `rgba(255,255,255,${0.32 + 0.35 * beat})`); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; g.fillRect(px - w, top, 2 * w, gh); g.fillStyle = WHITE; g.fillRect(px - 0.8, top - 2, 1.6, gh + 5);
  }
}

// ---------- words for what is happening at a moment
const mmss = s => { s = Math.max(0, Math.floor(s + 1e-6)); const h = Math.floor(s / 3600), m = Math.floor(s / 60) % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(s % 60).padStart(2, '0'); };
const FACES = { bare: 'almost nothing', tune: 'the tune', chords: 'chords', arp: 'arpeggio', low: 'low end', bells: 'voices', all: 'everything' }, KINDS = { song: 'the tune', arp: 'arpeggio', dub: 'echoes', half: 'half time', machine: 'machines', solo: 'one voice', voice: 'voices', skins: 'drums only', acid: 'acid' };
const secName = S => ({ intro: 'Intro', groove: 'Groove', verse: 'Verse', chorus: 'Chorus', break: 'Break', build: 'Build', drop: S.second ? 'Drop, part two' : 'Drop', void: S.glass ? 'The mirror' : 'Held breath', drift: 'Swell', outro: 'Outro' })[S.k] + (S.k === 'break' && KINDS[S.kind] ? ', ' + KINDS[S.kind] : S.k === 'drift' && FACES[S.face] ? ', ' + FACES[S.face] : '');
const PARTN = { kick: 'kick', snare: 'snare', clap: 'clap', hat: 'hats', open: 'open hats', ride: 'ride', shaker: 'shaker', perc: 'percussion', brk: 'breakbeat', dirt: 'crushed noise', tom: 'toms', rim: 'rim', bass: 'bass', acid: 'acid line', acid2: 'second acid line', chord: 'chords', pad: 'pad', arp: 'arpeggio', lead: 'lead', lead2: 'second lead', soft: 'soft voice', high: 'high strings', bell: 'bells', vox: 'chopped voice', tuned: 'tuned drums', morse: 'Morse code', song: 'singing', wall: 'an earlier track through the wall', hand: 'resonance', tex: 'weather' };
function playing(t, x) { if (!t.ev) return []; const S = secAt(t, x), b = S.at + clamp(Math.floor((x - S.t) / (S.dur / S.bars)), 0, S.bars - 1), a = t.barT[Math.max(S.at, b - 1)], z = t.barT[Math.min(t.bars, b + 2)], n = {}; for (const e of t.ev) { if (e.t > z) break; if (PARTN[e.p] && (e.t >= a || e.t + e.d > x)) n[e.p] = 1; } return Object.keys(PARTN).filter(k => n[k]).map(k => PARTN[k]); }
function themeAt(t, x) { const P = profile(t), S = (P.strands || []).filter(s => s.pts[0][0] <= x + 0.5 && s.end >= x - 0.5); if (!S.length) return ''; const sh = S.some(s => s.m === 2), th = S.some(s => s.m === 1); return sh && th ? 'the theme against its shadow' : sh ? 'the shadow of the theme' : 'the theme, ' + ({ inverted: 'upside down', retro: 'backwards', shards: 'in pieces', bells: 'as slow bells', bass: 'in the bass', acid: 'in the acid line', arp: 'in the arpeggio', drums: 'on the drums', germ: 'its first notes', slow: 'as harmony', anthem: 'at full height' }[t.treat] || 'in the ' + (PARTN[S[0].p] || 'air')); }

const lineAt = (t, x) => (t.words || []).filter(l => l.t - 0.5 <= x && l.end + 0.9 > x).pop();      // what is being sung at this moment

// ---------- half a minute, note by note
const LOOK = { bass: [5, 0.62, 0.95], tuned: [4, 0.6, 0.9], chord: [3.4, 0.6, 0.62], pad: [8, 0.42, 0.26], hand: [6, 0.6, 0.2], arp: [2.6, 0.75, 0.9], bell: [2.6, 0.85, 0.9], lead: [3.8, 0.82, 1], lead2: [2.8, 0.7, 0.8], soft: [3.4, 0.8, 0.95], high: [2.4, 0.8, 0.5], morse: [2, 0.95, 0.9], wall: [6, 0.35, 0.4] };
class Loupe {
  constructor(cv, on) { this.cv = cv; this.span = 26; cv.addEventListener('click', e => { const r = cv.getBoundingClientRect(); on.jump(clamp(this.p + ((e.clientX - r.left) / r.width - 0.3) * this.span, 0, this.al.dur - 0.05)); }); }
  setAlbum(al) { this.al = al; } resize() { const r = this.cv.getBoundingClientRect(), q = Math.min(2, root.devicePixelRatio || 1); this.W = r.width; this.H = r.height; this.q = q; this.cv.width = Math.round(r.width * q); this.cv.height = Math.round(r.height * q); }
  draw(p, live) {
    this.p = p; const g = this.cv.getContext('2d'), { W, H, q, al } = this; if (!al || !W) return; g.setTransform(q, 0, 0, q, 0, 0); g.globalCompositeOperation = 'source-over'; g.fillStyle = '#000'; g.fillRect(0, 0, W, H); const x0 = W * 0.3, pps = W / this.span, A = p - x0 / pps - 0.2, Z = p + (W - x0) / pps, dr = clamp(H * 0.25, 22, 44), head = 17, Y = n => head + 4 + (1 - clamp((n - 26) / 74, 0, 1)) * (H - dr - head - 10), X = s => x0 + (s - p) * pps, floor = H - 2;
    for (const t of al.tracks) {
      if (t.start > Z || t.start + t.len < A) continue; const P = profile(t), a = A - t.start, z = Z - t.start, o = t.start; g.textAlign = 'left'; g.textBaseline = 'middle';
      for (const S of t.secs) { if (S.t > z || S.t + S.dur < a) continue; const x = X(o + S.t), hot = S.k === 'drop'; g.globalCompositeOperation = 'source-over'; if (S.k === 'build') { const G = g.createLinearGradient(x, 0, X(o + S.t + S.dur), 0); G.addColorStop(0, css(P.hue[S.at], 0.4, 0)); G.addColorStop(1, css(P.hue[S.at], 0.5, 0.36)); g.fillStyle = G; g.beginPath(); g.moveTo(x, floor); g.lineTo(X(o + S.t + S.dur), head); g.lineTo(X(o + S.t + S.dur), floor); g.fill(); } g.fillStyle = hot ? WHITE : 'rgba(255,255,255,.3)'; g.fillRect(x, 0, hot ? 1.6 : 0.8, H); g.font = `${hot ? 700 : 500} 11.5px ${FACE}`; g.fillStyle = hot ? WHITE : '#a9afb2'; const nx = X(o + S.t + S.dur) - 6, s = secName(S), lx = clamp(x + 6, 6, Math.max(x + 6, nx - g.measureText(s).width)); if (S.at || !t.i) g.fillText(s, lx, 9.5); else { g.fillStyle = WHITE; g.font = '700 11.5px ' + FACE; g.fillText(`${t.i + 1}. ${t.title}`, lx, 9.5); } }
      if (!t.ev) continue; if (!t.long) { t.long = t.ev.filter(e => e.d > 2.5); } const ev = t.ev; let lo = 0, hi = ev.length; while (lo < hi) { const m = (lo + hi) >> 1; if (ev[m].t < a - 2.5) lo = m + 1; else hi = m; }
      g.globalCompositeOperation = 'lighter'; for (const e of t.long) if (e.t < a - 2.5 && e.t + e.d > a) this.mark(g, t, P, e, X, Y, o, p, live, dr, floor, head, pps); let acid = null; for (let i = lo; i < ev.length && ev[i].t < z; i++) { const e = ev[i]; if (e.p === 'acid') { const y = Y(e.n), x = X(o + e.t), x1 = X(o + e.t + e.d), c = css(P.hue[Math.min(e.b, t.bars - 1)], 0.6 + 0.3 * Math.min(1, e.o || 0.5), 0.95); g.strokeStyle = c; g.lineWidth = e.acc ? 3.4 : 2; g.beginPath(); if (acid && e.sl) { g.moveTo(acid[0], acid[1]); g.quadraticCurveTo(x, acid[1], x, y); } else g.moveTo(x, y); g.lineTo(x1, y); g.stroke(); acid = [x1, y]; } else this.mark(g, t, P, e, X, Y, o, p, live, dr, floor, head, pps); }
    }
    g.globalCompositeOperation = 'source-over'; const G = g.createLinearGradient(x0 - 14, 0, x0 + 14, 0); G.addColorStop(0, 'rgba(255,255,255,0)'); G.addColorStop(0.5, 'rgba(255,255,255,.2)'); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; g.fillRect(x0 - 14, 0, 28, H); g.fillStyle = WHITE; g.fillRect(x0 - 0.8, 0, 1.6, H);
    for (const t of al.tracks) { const x = p - t.start; if (x < 0 || x > t.len) continue; const l = lineAt(t, x); if (l) this.sing(g, l, x, H - dr); }
  }
  sing(g, l, x, y) {                               // the words, as they are sung
    const w = l.text.split(' '); let s = clamp(this.H * 0.12, 15, 23), all; for (;; s -= 1) { g.font = `700 ${s}px ${FACE}`; all = g.measureText(l.text).width; if (all < this.W - 20 || s < 11) break; }
    let at = (this.W - all) / 2; y -= s * 0.72; g.globalAlpha = clamp((x - l.t + 0.5) / 0.3, 0, 1) * clamp((l.end + 0.9 - x) / 0.4, 0, 1); g.fillStyle = 'rgba(0,0,0,.72)'; g.beginPath(); g.roundRect(at - 9, y - s * 0.78, all + 18, s * 1.5, 5); g.fill(); g.textAlign = 'left'; g.textBaseline = 'middle'; w.forEach((k, i) => { g.fillStyle = x >= l.parts[i] - 0.06 ? WHITE : '#8b9396'; g.fillText(k, at, y); at += g.measureText(k + ' ').width; }); g.globalAlpha = 1;
  }
  mark(g, t, P, e, X, Y, o, p, live, dr, floor, head, pps) {
    const x = X(o + e.t), hue = P.hue[Math.min(e.b, t.bars - 1)], since = p - o - e.t, on = live && since >= 0 && since < Math.max(0.12, e.d), past = since > e.d ? 0.62 : 1, rough = P.rough[Math.min(e.b, t.bars - 1)], flash = live && since >= 0 && since < 0.22 ? 1 - since / 0.22 : 0;
    switch (e.p) {
      case 'kick': g.fillStyle = css(hue, 0.62, 0.1 * e.v + 0.25 * flash); g.fillRect(x - 0.5, head, 1.4 + 3 * flash, floor - head); g.fillStyle = css(hue, 0.7 + 0.3 * flash, 0.95 * past); g.fillRect(x, floor - dr * 0.36 * e.v, 3.4, dr * 0.36 * e.v); return;
      case 'snare': case 'clap': case 'tom': g.fillStyle = css(hue, 0.82 + 0.18 * flash, 0.9 * past); g.fillRect(x, floor - dr * 0.7, 3, dr * 0.27 * e.v); return;
      case 'brk': case 'dirt': case 'perc': case 'rim': case 'zap': { g.fillStyle = css(hue, 0.6 + 0.4 * flash, 0.8 * past); const k = (e.k || 0) * 3.1; if (e.p === 'dirt' || rough > 0.7) for (let j = 0; j < 4; j++) g.fillRect(x + j * 1.5, floor - dr * (0.42 + 0.32 * NOISE[(e.b * 31 + e.s * 7 + j * 13) & 65535]), 1.1, dr * 0.22 * e.v); else g.fillRect(x, floor - dr * 0.44 - k, 2.4, 2.8 + 2 * e.v); return; }
      case 'hat': case 'open': case 'ride': case 'shaker': g.fillStyle = css(hue, 0.9, (0.75 * e.v + 0.25) * past); g.fillRect(x, floor - dr * 0.98, e.p === 'open' || e.p === 'ride' ? 4.2 : 1.4, dr * 0.2 * (0.3 + e.v)); return;
      case 'vox': { const [rx, ry] = MOUTH[e.y] || MOUTH.a, y = Y(e.n); g.strokeStyle = css(hue, 0.92, 0.95 * past); g.lineWidth = 1.5 + 1.5 * flash; g.beginPath(); g.ellipse(x + 5, y, rx * (1 + 0.5 * flash), ry * (1 + 0.5 * flash), 0, 0, TAU); g.stroke(); return; }
      case 'song': { const from = o + e.t + 0.4; g.lineCap = 'round'; for (const [,, , z, v, P] of e.syl) P.forEach(([a, n], i) => { const x = X(from + a), x1 = X(from + (P[i + 1] ? P[i + 1][0] : z)) - 3, y = Y(n), now = live && p >= from + a && p < from + z; if (now) { g.strokeStyle = 'rgba(255,255,255,.22)'; g.lineWidth = 13; g.beginPath(); g.moveTo(x + 2, y); g.lineTo(Math.max(x + 2.5, x1), y); g.stroke(); } g.strokeStyle = `rgba(255,255,255,${(now ? 1 : 0.86) * past})`; g.lineWidth = now ? 5.4 : 3.6 * v + 0.6; g.beginPath(); g.moveTo(x + 2, y); g.lineTo(Math.max(x + 2.5, x1), y); g.stroke(); }); g.lineCap = 'butt'; return; }
      case 'shout': g.strokeStyle = css(hue, 0.95, 0.9 * past); g.lineWidth = 1.4 + 1.6 * flash; for (const k of [0.5, 1]) { g.beginPath(); g.arc(x, floor - dr * 0.62, (4 + 9 * k * e.v) * (1 + 0.6 * flash), -0.9, 0.9); g.stroke(); } return;
      case 'call': g.strokeStyle = css(hue, 0.85, (0.28 + 0.5 * flash) * past); g.lineWidth = 1; for (const k of [5, 10, 15]) { g.beginPath(); g.arc(x, head + 12, k * (1 + 0.4 * flash), 0.35, 1.2); g.stroke(); } return;
      case 'tex': case 'wallkick': return;
      case 'fx': { const w = e.d * pps; if (e.k === 'rise' || e.k === 'rev') { const G = g.createLinearGradient(x, 0, x + w, 0); G.addColorStop(0, 'rgba(255,255,255,0)'); G.addColorStop(1, `rgba(255,255,255,${0.3 * clamp(e.v * 2, 0.2, 1)})`); g.fillStyle = G; const m = head + (floor - dr - head) * 0.5; g.beginPath(); g.moveTo(x, m); g.lineTo(x + w, head); g.lineTo(x + w, floor - dr); g.fill(); } else if (e.k === 'crash' || e.k === 'boom' || e.k === 'fall') { const L = e.k === 'fall' ? w : 46, G = g.createLinearGradient(x, 0, x + L, 0); G.addColorStop(0, `rgba(255,255,255,${0.5 * clamp(e.v, 0.2, 1)})`); G.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = G; if (e.k === 'boom') g.fillRect(x, floor - dr * 0.5, L * 1.6, dr * 0.5); else g.fillRect(x, head, L, floor - dr - head); } else if (e.k === 'tone') { g.strokeStyle = css(hue, 0.9, 0.8); g.lineWidth = 1.2; g.beginPath(); for (let j = 0; j < 3; j++) { g.moveTo(x, Y((e.n || 57) + j * 7)); g.lineTo(x + w, Y((e.n || 57) + 12 + j * 7)); } g.stroke(); } return; }
    }
    if (e.n === null || e.n === undefined) return; const [h, lum, al] = LOOK[e.p] || [3, 0.7, 0.8], ns = Array.isArray(e.n) ? e.n : [e.n], w = Math.max(2, e.d * pps - 1), theme = e.m === 1, shade = e.m === 2, a = al * past * clamp(0.45 + 0.6 * e.v, 0, 1);
    // The longer a chord is held, the less it lights up, down to half the glow of one single note: its notes lie so close together that theirs would add up to a white bar and hide everything played over it
    const lit = ns.length > 1 ? clamp(0.9 / e.d, 0, 1) ** 2 : 1, soft = (held, full) => lit < 1 ? lerp(held, full, lit) : full, glow = soft(0.5 / ns.length, 1);
    for (const n of ns) { const y = Y(n), c = shade ? `rgba(${SHADOW},${a})` : theme ? `rgba(255,255,255,${soft(a * (on ? 0.8 : 0.5), Math.max(a, 0.75 * past))})` : css(hue, on ? soft(Math.min(1, lum + 0.18), 1) : lum, a); if (theme || shade || on) { g.fillStyle = shade ? `rgba(${SHADOW},${0.13 * glow})` : theme ? `rgba(255,255,255,${0.075 * glow})` : css(hue, 0.7, 0.14 * glow); for (const k of on ? [7, 4.5, 2] : [4.5, 2.4]) { g.beginPath(); g.roundRect(x - k, y - h / 2 - k, w + 2 * k, h + 2 * k, h / 2 + k); g.fill(); } } g.fillStyle = c; if (theme || shade) { g.beginPath(); g.roundRect(x, y - h / 2, w, h, h / 2); g.fill(); } else g.fillRect(x, y - h / 2, w, h); if ((e.p === 'bell' || e.p === 'morse') && flash) { g.strokeStyle = css(hue, 0.9, flash); g.lineWidth = 1; g.beginPath(); g.arc(x + 2, y, 4 + 16 * (1 - flash), 0, TAU); g.stroke(); } }
  }
}

// ---------- the theme by itself
function glyph(cv, al, prog = -1) {
  const q = Math.min(2, root.devicePixelRatio || 1), r = cv.getBoundingClientRect(), W = r.width, H = r.height; if (!W) return; cv.width = W * q; cv.height = H * q; const g = cv.getContext('2d'); g.setTransform(q, 0, 0, q, 0, 0); g.clearRect(0, 0, W, H); const sc = ALBUM.MODES.aeolian[0], ev = al.theme.line.ev.map(e => [e.s, ALBUM.semi(sc, e.idx), e.len]), hi = Math.max(...ev.map(e => e[1])), lo = Math.min(...ev.map(e => e[1])), X = s => 5 + s / 128 * (W - 10), Y = n => 7 + (hi - n) / Math.max(1, hi - lo) * (H - 14); g.lineCap = g.lineJoin = 'round';
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1; g.beginPath(); for (const [s, n, l] of ev) { g.lineTo(X(s), Y(n)); g.lineTo(X(s + l * 0.8), Y(n)); } g.stroke(); for (const [s, n, l] of ev) { const on = prog >= s && prog < s + l; g.strokeStyle = prog < 0 || prog >= s ? '#fff' : 'rgba(255,255,255,.5)'; g.lineWidth = on ? 6 : 3; g.beginPath(); g.moveTo(X(s), Y(n)); g.lineTo(X(s + Math.max(0.6, l * 0.8 - 0.8)), Y(n)); g.stroke(); }
}

// ---------- the map of styles, printed in black on the faceplate, with the album's way across it in colour
const NS = 'http://www.w3.org/2000/svg', el = (tag, at, ...kids) => { const n = document.createElementNS(NS, tag); for (const k in at) n.setAttribute(k, at[k]); n.append(...kids); return n; };
class Atlas {
  constructor(svg, on) {
    this.svg = svg; this.on = on; this.sel = -1; this.hand = -1; this.tapped = -1e9;
    // the home of the album: dragging it takes every track along that nobody has placed by hand
    svg.addEventListener('pointerdown', e => { if (this.locked || !e.target.closest('.home')) return; e.preventDefault(); const r = svg.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY, [hx, hy] = this.pin; let moved = false; svg.setPointerCapture(e.pointerId); const move = m => { const dx = m.clientX - x0, dy = m.clientY - y0; if (!moved && Math.hypot(dx, dy) < 4) return; moved = true; this.held = [clamp(hx + dx, 9, this.W - 9), clamp(hy + dy, 9, this.H - 9)]; on.home(this.from(...this.held), false); }, up = () => { svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up); svg.removeEventListener('pointercancel', up); this.held = null; const now = performance.now(), twice = !moved && now - this.tapped < 400; this.tapped = moved || twice ? -1e9 : now; if (moved) on.home(null, true); else if (twice) on.home(undefined, true); }; svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up); });
    svg.addEventListener('pointerdown', e => { const d = e.target.closest('[data-t]'); if (!d) return; const i = +d.dataset.t; on.pick(i); if (this.locked) return; e.preventDefault(); const r = svg.getBoundingClientRect(), x0 = e.clientX, y0 = e.clientY; let moved = false; svg.setPointerCapture(e.pointerId); const move = m => { if (!moved && Math.hypot(m.clientX - x0, m.clientY - y0) < 4) return; moved = true; this.hand = i; on.drag(i, this.nearest(m.clientX - r.left, m.clientY - r.top), false); }, up = () => { svg.removeEventListener('pointermove', move); svg.removeEventListener('pointerup', up); svg.removeEventListener('pointercancel', up); this.hand = -1; if (moved) on.drag(i, null, true); }; svg.addEventListener('pointermove', move); svg.addEventListener('pointerup', up); svg.addEventListener('pointercancel', up); });
  }
  resize() {                                       // where the names go: as near to their true place as they can be without covering each other
    const r = this.svg.getBoundingClientRect(), W = this.W = Math.max(280, r.width), H = this.H = Math.max(120, r.height), fs = this.fs = W < 700 || H < 200 ? 10.5 : 11.5, m = document.createElement('canvas').getContext('2d'); m.font = `600 ${fs}px ${FACE}`; this.svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    const B = STYLE_IDS.map(id => { const S = STYLES[id], w = m.measureText(S.name).width * 0.92 + 13; return { id, w, h: fs + 3.4, x: 14 + S.x / 100 * (W - w - 34), y: 12 + S.y / 100 * (H - 26) }; }); B.forEach(b => { b.x0 = b.x; b.y0 = b.y; });
    for (let k = 0, tight = 1; k < 420 || tight && k < 1200; k++) { const pull = k < 330 ? 0.012 : 0; tight = 0; for (const b of B) { b.x += (b.x0 - b.x) * pull; b.y += (b.y0 - b.y) * pull; } for (let i = 0; i < B.length; i++) for (let j = i + 1; j < B.length; j++) { const a = B[i], b = B[j], dx = (a.w + b.w) / 2 + 5 - Math.abs(a.x + a.w / 2 - b.x - b.w / 2), dy = (a.h + b.h) / 2 - Math.abs(a.y - b.y); if (dx <= 0 || dy <= 0) continue; if (dx > 5 && dy > 0.5) tight = 1; if (dy * 1.6 < dx) { const s = (a.y < b.y ? -1 : 1) * dy * 0.5; a.y += s; b.y -= s; } else { const s = (a.x + a.w / 2 < b.x + b.w / 2 ? -1 : 1) * dx * 0.5; a.x += s; b.x -= s; } } for (const b of B) { b.x = clamp(b.x, 5, W - b.w - 5); b.y = clamp(b.y, 9, H - 9); } }
    this.at = {}; for (const b of B) this.at[b.id] = [b.x + 3.5, b.y, b.w]; if (this.al) this.draw(this.al);
  }
  to(x, y) {                                       // from the map as it was meant to the map as it is printed: the names around a point have been pushed about, and it goes with them
    const sx = (this.W - 120) / 100, sy = (this.H - 26) / 100; let n = 0.15, dx = 0, dy = 0; for (const id of STYLE_IDS) { const S = STYLES[id], [px, py] = this.at[id], w = Math.exp(-((S.x - x) ** 2 + ((S.y - y) * 0.7) ** 2) / 98); n += w; dx += w * (px - 17.5 - S.x * sx); dy += w * (py - 12 - S.y * sy); }
    return [17.5 + x * sx + dx / n, 12 + y * sy + dy / n];
  }
  from(px, py) { const sx = (this.W - 120) / 100, sy = (this.H - 26) / 100; let x = (px - 17.5) / sx, y = (py - 12) / sy; for (let k = 0; k < 24; k++) { const [qx, qy] = this.to(x, y); x = clamp(x + (px - qx) / sx * 0.6, 0, 100); y = clamp(y + (py - qy) / sy * 0.6, 0, 100); } return [x, y]; }
  place(s, t) { const a = this.at[s.a], b = this.at[s.b]; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t)]; }
  draw(al) {
    this.al = al; if (!this.at) return; const used = new Set(); for (const t of al.tracks) { used.add(t.sty.a); used.add(t.sty.b); } const names = el('g', { class: 'styles' }), legs = el('g', {}), way = el('g', { class: 'way' }), inner = ([x, y]) => [clamp(x, 9, this.W - 9), clamp(y, 9, this.H - 9)], heart = this.pin = this.held || inner(this.to(al.home.x, al.home.y)), pts = this.settle(al.tracks.map(t => inner(this.place(t.sty, (t.sty.t0 + t.sty.t1) / 2))), heart);
    // home, and around it the ground that the story may cover
    const [hx, hy] = heart, rx = al.home.reach * (this.W - 120) / 100, ry = Math.min(this.H, al.home.reach / 0.7 * (this.H - 26) / 100), ht = el('title', {}), home = el('g', { class: 'home' + (this.held ? ' held' : '') }, ht, el('circle', { cx: hx, cy: hy, r: 14, class: 'grip' }), el('circle', { cx: hx, cy: hy, r: 8.5, class: 'ring' }), el('circle', { cx: hx, cy: hy, r: 3.6, class: 'dot' }));
    ht.textContent = `Home of the album, near ${STYLES[al.home.near].name}. Drag it to move the whole album. Double-click to put it back`;
    const ground = el('ellipse', { cx: hx, cy: hy, rx: Math.max(12, rx), ry: Math.max(12, ry), class: 'ground' });
    for (const id of STYLE_IDS) { const [x, y] = this.at[id], off = al.c.ban.has(id), G = el('g', { class: 'st' + (used.has(id) ? ' used' : '') + (off ? ' off' : ''), tabindex: 0, role: 'button', 'aria-label': STYLES[id].name }), tx = el('text', { x: x + 6, y: y + this.fs * 0.35, 'font-size': this.fs }); tx.textContent = STYLES[id].name; const ti = el('title', {}); ti.textContent = `${STYLES[id].name}. ${STYLES[id].desc}`; G.append(ti, el('rect', { x: x - 5, y: y - 8, width: this.at[id][2] + 4, height: 16, fill: 'transparent' }), el('circle', { cx: x, cy: y, r: used.has(id) ? 2.8 : 1.9 }), tx); const go = e => { e.stopPropagation(); this.on.style(id, G); }; G.addEventListener('click', go); G.addEventListener('keydown', e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(e); } }); names.append(G); }
    // the way: a thin line from track to track, bowed a little so that a return can be told from a departure
    for (let i = 1; i < pts.length; i++) { const [a, b] = pts[i - 1], [c, d] = pts[i], L = Math.hypot(c - a, d - b) || 1, k = Math.min(16, L * 0.13); legs.append(el('path', { d: `M${a.toFixed(1)} ${b.toFixed(1)}Q${((a + c) / 2 - (d - b) / L * k).toFixed(1)} ${((b + d) / 2 + (c - a) / L * k).toFixed(1)} ${c.toFixed(1)} ${d.toFixed(1)}`, class: 'leg' })); }
    al.tracks.forEach((t, i) => { const [x, y] = pts[i], col = inkOf(t.root), a = this.at[t.sty.a], b = this.at[t.sty.b], G = el('g', { class: 'tr' + (i === this.sel ? ' on' : ''), 'data-t': i }), inside = ([x, y]) => [clamp(x, 4, this.W - 4), clamp(y, 4, this.H - 4)], [ux, uy] = inside(this.place(t.sty, t.sty.t0)), [vx, vy] = inside(this.place(t.sty, t.sty.t1)), mx = (ux + vx) / 2, my = (uy + vy) / 2; if (i === this.sel) legs.append(el('line', { x1: a[0], y1: a[1], x2: b[0], y2: b[1], class: 'axis' })); legs.append(el('line', { x1: x, y1: y, x2: mx, y2: my, stroke: col, 'stroke-width': 1.4 }), el('line', { x1: ux, y1: uy, x2: vx, y2: vy, stroke: col, 'stroke-width': 5, 'stroke-linecap': 'round', opacity: 0.6 })); G.append(el('circle', { cx: x, cy: y, r: i === this.sel ? 10 : 8, fill: col })); const n = el('text', { x, y: y + 3.7, 'text-anchor': 'middle', 'font-size': 10.5, class: 'num' }), ti = el('title', {}); n.textContent = i + 1; ti.textContent = `${i + 1}. ${t.title}: ${ALBUM.sayStyle(t.sty)}. Drag it across the map to change its style`; G.append(ti, n); way.append(G); });
    this.svg.replaceChildren(ground, legs, names, home, way);
  }
  settle(pts, heart) {                                    // each number stands at its true place, or if a name or another number is there, at the best free spot near it. The one in hand stays under the hand
    const R = 9.5, D = 18, P = pts.map(p => p.slice()), used = new Set(this.al.tracks.flatMap(t => [t.sty.a, t.sty.b])), box = STYLE_IDS.map(id => { const [x, y, w] = this.at[id]; return [x - 3, y - 6, x + w - 8, y + 5.5, used.has(id) ? 1.5 : 1]; }), spots = [[0, 0]]; for (const r of [5, 9, 13, 17, 21, 26, 31]) for (let a = 0; a < 20; a++) spots.push([r * Math.cos(a * TAU / 20), r * Math.sin(a * TAU / 20)]);
    const bad = (x, y, i) => { let c = 0; if (x < 9 || y < 9 || x > this.W - 9 || y > this.H - 9) return 99; for (const [x0, y0, x1, y1, k] of box) { const dx = Math.max(x0 - x, 0, x - x1), dy = Math.max(y0 - y, 0, y - y1); if (dx >= R || dy >= R) continue; const d = Math.hypot(dx, dy); if (d < R) c += k * (1 - d / R + (d ? 0 : 0.7)); } for (let j = 0; j < P.length; j++) if (j !== i && j !== this.hand) { const d = Math.hypot(x - P[j][0], y - P[j][1]); if (d < D) c += 4 * (1 - d / D); } const h = Math.hypot(x - heart[0], y - heart[1]); if (h < D + 1) c += 5 * (1 - h / (D + 1)); return c; };
    for (let k = 0; k < 4; k++) P.forEach((p, i) => { if (i === this.hand) return; let best = 1e9; for (const [dx, dy] of spots) { const x = pts[i][0] + dx, y = pts[i][1] + dy, c = bad(x, y, i) + Math.hypot(dx, dy) * 0.013; if (c < best - 1e-9) { best = c; p[0] = x; p[1] = y; } } }); return P;
  }
  select(i) { this.sel = i; if (this.al) this.draw(this.al); }
  nearest(x, y) {                                  // which pair of styles, and how far between or past them, describes a point of the map
    const near = STYLE_IDS.map(id => [id, Math.hypot(this.at[id][0] - x, this.at[id][1] - y)]).sort((a, b) => a[1] - b[1]), A = near[0][0], [ax, ay] = this.at[A]; let best = null, bs = 1e9; if (near[0][1] < 7) return { a: A, b: near[1][0], t: 0 };
    for (const [B] of near.slice(1, 26)) { const [bx, by] = this.at[B], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy, t = clamp(((x - ax) * dx + (y - ay) * dy) / L, -0.6, 1.6), off = Math.hypot(ax + dx * t - x, ay + dy * t - y), s = off + Math.sqrt(L) * 0.06 + (t < 0 || t > 1 ? 9 : 0); if (s < bs) { bs = s; best = { a: A, b: B, t }; } } return best;
  }
}

Object.assign(ALBUM, { FACE, Score, Loupe, Atlas, glyph, hueOf, inkOf, css, oklch, profile, secAt, secName, mmss, playing, themeAt, lineAt, PARTN, still });
})(typeof window === 'undefined' ? globalThis : window);
