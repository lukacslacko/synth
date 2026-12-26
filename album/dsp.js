// ======================================================================================
// The workshop: everything that is not synthesised live is rendered here from numbers, in background threads, never from recordings:
// drum hits, wavetables, struck and plucked instruments, syllables, weather, rooms.
// DSP is one self-contained function, because its source text is what the background threads are given to run. The makers of instruments
// (models.js) and of weather (weather.js) are two more such functions, and get their tools from this one.
// Each call gets a seed, so the same album makes the same sounds on every machine.
// ======================================================================================
function DSP(...more) {                            // more: further workshops (models.js, weather.js), which are handed these tools and add their own products
  const SR = 44100, TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t, ramp = (x, a, b) => clamp((x - a) / (b - a), 0, 1), mtof = m => 440 * Math.pow(2, (m - 69) / 12);
  let seed = 1; const rnd = () => { seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  const nz = () => rnd() * 2 - 1, R = (a, b) => a + rnd() * (b - a), pick = a => a[Math.floor(rnd() * a.length)], chance = p => rnd() < p, exp = Math.exp, sin = Math.sin, tanh = Math.tanh;

  function svf(type, fc, q = 0.7) {
    let g = Math.tan(Math.PI * Math.min(fc, SR * 0.45) / SR), k = 1 / q, a1 = 1 / (1 + g * (g + k)), a2 = g * a1, a3 = g * a2, i1 = 0, i2 = 0;
    const f = x => { const v3 = x - i2, v1 = a1 * i1 + a2 * v3, v2 = i2 + a2 * i1 + a3 * v3; i1 = 2 * v1 - i1; i2 = 2 * v2 - i2; return type === 'lp' ? v2 : type === 'bp' ? v1 * k : x - k * v1 - v2; };
    f.set = (fc, q2 = q) => { g = Math.tan(Math.PI * Math.min(fc, SR * 0.45) / SR); k = 1 / q2; a1 = 1 / (1 + g * (g + k)); a2 = g * a1; a3 = g * a2; }; return f;
  }
  function render(sec, fn, peak = 1) { const n = Math.round(sec * SR), d = new Float32Array(n); let m = 1e-6; for (let i = 0; i < n; i++) { d[i] = fn(i / SR, i); m = Math.max(m, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] *= peak / m * Math.min(1, (n - i) / 130); return d; }
  const mono = (sec, fn, peak) => [render(sec, fn, peak)];
  const even = (d, target, pow) => { let e = 0; for (const x of d) e += x * x; const m = Math.min(1.1, Math.pow(target / e, pow)); for (let i = 0; i < d.length; i++) d[i] *= m; return d; };      // long, hot hits are much louder than short ones at the same peak
  function fft(re, im) {
    const n = re.length; for (let i = 1, j = 0; i < n; i++) { let b = n >> 1; for (; j & b; b >>= 1) j ^= b; j ^= b; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let len = 2; len <= n; len <<= 1) { const h = len >> 1, cs = Math.cos(TAU / len), sn = Math.sin(TAU / len); for (let i = 0; i < n; i += len) for (let k = 0, wr = 1, wi = 0; k < h; k++) { const a = i + k, b = a + h, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; const t = wr * cs - wi * sn; wi = wr * sn + wi * cs; wr = t; } }
  }
  // PADsynth (Nasca): smear every partial into a narrow band, give it random phases, one inverse FFT: an ensemble that loops perfectly
  function padWave(f0, bw, amp, stretch = 0) {
    const N = 1 << 17, re = new Float32Array(N), im = new Float32Array(N);
    for (let h = 1; h * f0 < 15000 && h < 400; h++) { const f = f0 * h * Math.sqrt(1 + stretch * h * h), a = amp(h, f); if (a < 1e-4 || f > 16000) continue; const w = (Math.pow(2, bw / 1200) - 1) * f / (2 * SR) * N, c = f / SR * N, r = Math.ceil(w * 3) + 1; for (let i = Math.max(1, Math.floor(c - r)); i < Math.min(N / 2, c + r); i++) { const x = (i - c) / Math.max(0.6, w), m = a * exp(-x * x) / Math.sqrt(Math.max(0.6, w)), p = rnd() * TAU; re[i] += m * Math.cos(p); im[i] += m * sin(p); } }
    fft(re, im); let e = 0; for (let i = 0; i < N; i++) e += re[i] * re[i]; const g = 0.2 / Math.sqrt(e / N), L = new Float32Array(N), Q = new Float32Array(N); for (let i = 0; i < N; i++) { L[i] = re[i] * g; Q[i] = re[(i + 39119) % N] * g; } return [L, Q];
  }
  const saw = (ph, dt) => { let y = 2 * ph - 1; if (ph < dt) { const t = ph / dt; y -= t + t - t * t - 1; } else if (ph > 1 - dt) { const t = (ph - 1) / dt; y -= t * t + t + t + 1; } return y; };
  function sawStack(f0, voices) {
    const sec = 3, n = sec * SR, L = new Float32Array(n), Q = new Float32Array(n);
    for (const [cents, lvl, pan, pw] of voices) { const f = Math.round(f0 * Math.pow(2, cents / 1200) * sec) / sec, dt = f / SR; let ph = rnd(); const gl = lvl * Math.cos((pan + 1) * Math.PI / 4), gr = lvl * sin((pan + 1) * Math.PI / 4), lfo = TAU * pick([1, 2]) / n, p0 = rnd() * TAU; for (let i = 0; i < n; i++) { let y = saw(ph, dt); if (pw) { let p2 = ph + 0.5 + pw * sin(i * lfo + p0); p2 -= Math.floor(p2); y = (y - saw(p2, dt)) * 0.8; } L[i] += y * gl; Q[i] += y * gr; ph += dt; if (ph >= 1) ph -= 1; } }
    let e = 0; for (let i = 0; i < n; i += 7) e += L[i] * L[i] + Q[i] * Q[i]; const g = 0.2 / Math.sqrt(e / (2 * n / 7)); for (let i = 0; i < n; i++) { L[i] *= g; Q[i] *= g; } return [L, Q];
  }
  const formant = (peaks, floor, tilt = 0.6) => (h, f) => { let s = floor; for (const [c, w, g] of peaks) { const x = (f - c) / w; s += g * exp(-x * x); } return s / Math.pow(h, tilt); };
  const SPEC = {                                    // spectra that can be bred with each other
    strings: { bw: 42, a: h => 1 / Math.pow(h, 1.05) }, choir: { bw: 30, a: formant([[650, 160, 1], [1080, 180, 0.6], [2650, 350, 0.22], [3500, 500, 0.1]], 0.012) }, ooh: { bw: 24, a: formant([[340, 130, 1], [760, 160, 0.4], [2500, 300, 0.05]], 0.006) },
    glass: { bw: 14, a: h => [0, 1, 0.5, 0.05, 0.35, 0.02, 0.18, 0, 0.16, 0, 0, 0, 0.08][h] || 0 }, drone: { bw: 68, a: h => (h % 2 ? 1 : 0.55) / Math.pow(h, 1.35) }, breath: { bw: 170, a: formant([[500, 200, 0.7], [1500, 500, 0.5], [3800, 1200, 0.45]], 0.05, 0.4) },
    reed: { bw: 18, a: h => (h % 2 ? 1 : 0.12) / Math.pow(h, 0.85) }, organ: { bw: 9, a: h => ({ 1: 1, 2: 0.8, 3: 0.55, 4: 0.4, 6: 0.28, 8: 0.24 })[h] || 0 }, hollow: { bw: 34, a: h => [0, 1, 0, 0.6, 0, 0, 0.3, 0, 0, 0.22, 0, 0, 0, 0.16][h] || 0 }, comb: { bw: 26, a: h => (0.5 + 0.5 * Math.cos(h * 0.9)) / Math.pow(h, 0.7) },
  };
  const STACK = {
    supersaw: [[-24, 0.6, -0.9], [-14, 0.75, 0.7], [-6, 0.8, -0.4], [0, 1, 0], [6, 0.8, 0.4], [15, 0.75, -0.7], [23, 0.6, 0.9]], hoover: [[-18, 0.8, -0.7, 0.35], [0, 1, 0, 0.3], [17, 0.8, 0.7, 0.35], [-1200, 0.7, 0], [1206, 0.25, 0.3]], pulse: [[-4, 1, -0.25, 0.32], [5, 1, 0.25, 0.22]],
  };
  // ---------- struck and plucked things: a list of partials [ratio, level, decay], each a damped sine
  function modal(f, sec, partials, noise) {
    const n = Math.round(sec * SR), d = new Float32Array(n);
    for (const [r, a, dec, det = 0] of partials) { const w = TAU * f * r * (1 + det) / SR; if (w > 2.9) continue; const k = 2 * Math.cos(w), damp = exp(-1 / (dec * SR)); let y1 = 0, y2 = -sin(w), e = a; for (let i = 0; i < n; i++) { const y = k * y1 - y2; y2 = y1; y1 = y; d[i] += y * e; e *= damp; if (e < 1e-5) break; } }
    if (noise) { const [lvl, dec, fc] = noise, b = svf('bp', fc, 0.8); for (let i = 0; i < Math.min(n, dec * SR * 8); i++) d[i] += b(nz()) * lvl * exp(-i / SR / dec); }
    let m = 1e-6; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] *= 0.7 / m * Math.min(1, i / 20) * Math.min(1, (n - i) / 3000); return [d];
  }
  function karplus(f0, sec, damp, bright, pos = 0) {
    const n = Math.round(sec * SR), d = new Float32Array(n), len = SR / f0 - 0.5, D = Math.floor(len), fr = len - D, line = new Float32Array(D + 2), lp = svf('lp', bright, 0.6); for (let i = 0; i < D + 2; i++) line[i] = lp(nz()); if (pos) { const c = line.slice(), k = Math.max(1, Math.round(D * pos)); for (let i = 0; i < D + 2; i++) line[i] = c[i] - c[(i + k) % (D + 2)]; }
    let w = 0, prev = 0, ap = 0; for (let i = 0; i < n; i++) { const r = (w + 1) % (D + 1), x = line[r], y = 0.5 * (x + prev) * damp; prev = x; const o = y * (1 - fr) + ap * fr; ap = y; line[w] = o; w = r; d[i] = x; }
    let m = 0; for (let i = 0; i < n; i++) m = Math.max(m, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] *= 0.7 / m * Math.min(1, (n - i) / 3000); return [d];
  }
  const FORMANTS = [[730, 1090, 2440, 3400], [530, 1840, 2480, 3500], [300, 2290, 3010, 3700], [570, 840, 2410, 3300], [330, 870, 2240, 3200]];
  function syllable(f0, y) {                        // a buzz, a throat, a mouth that moves from one vowel towards another
    const a = FORMANTS[y], b = FORMANTS[(y + 1 + Math.floor(rnd() * 3)) % 5], sh = f0 > 200 ? 1.14 : 1, bp = a.map((f, i) => svf('bp', f * sh, 9 - i)), lv = [1, 0.62, 0.32, 0.18], cons = pick([0, 0, 1, 2]), cb = svf('bp', cons === 1 ? 3800 : 1700, 1.2), slide = R(0.12, 0.5); let ph = 0, br = svf('hp', 2500);
    return render(0.95, (t, i) => { if (i % 64 === 0) bp.forEach((q, j) => q.set(lerp(a[j], b[j], slide * ramp(t, 0.05, 0.4)) * sh)); const f = f0 * (1 + 0.006 * sin(TAU * 5.3 * t) * ramp(t, 0.15, 0.4) - 0.05 * exp(-t / 0.03)), dt = f / SR; ph += dt; if (ph >= 1) ph -= 1; const g = saw(ph, dt) * 0.7 + nz() * 0.05; let s = 0; for (let j = 0; j < 4; j++) s += bp[j](g) * lv[j]; return (s + br(nz()) * 0.012) * Math.min(1, t / 0.018) * exp(-Math.max(0, t - 0.55) / 0.1) + (cons ? cb(nz()) * 0.5 * exp(-t / 0.012) : 0); }, 0.7);
  }
  const SMP = {
    piano(f) { const B = 0.00032 * Math.pow(f / 110, 0.9), T = 5.2 / Math.pow(f / 65, 0.55), P = []; for (let n = 1; n < 44 && f * n < 11000; n++) { const st = n * Math.sqrt(1 + B * n * n), a = Math.abs(sin(n * Math.PI * 0.122)) * exp(-n * 0.045 * Math.pow(f / 220, 0.35)) / Math.pow(n, 0.72), d = T / (1 + 0.16 * n + 0.004 * n * n); P.push([st, a * 0.75, d * 0.32, 0.00022], [st, a * 0.42, d, -0.00025]); } return modal(f, Math.min(5, T * 1.15), P, [0.5, 0.012, 900]); },
    kalimba: f => modal(f, 1.6, [[1, 1, 0.55], [2.01, 0.12, 0.2], [5.9, 0.28, 0.05], [9.2, 0.1, 0.02]], [0.7, 0.004, 2600]), marimba: f => modal(f, 1.1, [[1, 1, 0.3], [3.93, 0.26, 0.07], [9.5, 0.1, 0.025]], [0.45, 0.006, 700]), musicbox: f => modal(f, 2.6, [[1, 1, 0.9], [2.0, 0.22, 0.55], [4.24, 0.24, 0.3], [6.8, 0.1, 0.16]], [0.3, 0.003, 5200]),
    churchbell: f => modal(f, 6, [[0.5, 0.55, 3.2], [1, 0.9, 1.9], [1.19, 0.42, 1.5], [1.5, 0.3, 1.1], [2, 0.8, 1.2], [2.52, 0.24, 0.6], [3.01, 0.26, 0.5], [4.1, 0.18, 0.3], [5.3, 0.1, 0.18]].map((p, i) => [...p, (i % 2 ? 1 : -1) * 0.0007]), [0.4, 0.006, 3000]),
    harpsi: f => { const a = karplus(f, 2.2, 0.9975, 9500, 0.11)[0], b = karplus(f * 2, 2.2, 0.996, 11000, 0.09)[0]; for (let i = 0; i < a.length; i++) a[i] = 0.7 * a[i] + 0.35 * b[i]; return [a]; }, string: f => karplus(f, 2.4, 0.996, 5200),
    skin: f => { let p = 0; const lp = svf('lp', 1800); return mono(0.8, t => { p += f * (1 + 0.6 * exp(-t / 0.018)) / SR; return tanh(1.5 * sin(TAU * p) * exp(-t / 0.17)) + 0.4 * sin(TAU * p * 1.59) * exp(-t / 0.05) + lp(nz()) * 0.5 * exp(-t / 0.007); }, 0.8); },
  };
  // ---------- drums, shaped by the genes of the track's style (k)
  const metal = f => { const r = [1, 1.342, 1.2312, 1.6532, 1.9523, 2.1523].map(x => x * f / SR), ph = r.map(() => rnd()); return () => { let s = 0; for (let i = 0; i < 6; i++) { ph[i] += r[i]; if (ph[i] >= 1) ph[i] -= 1; s += ph[i] < 0.5 ? 1 : -1; } return s / 6; }; };
  const dusty = (d, k) => { const lp = svf('lp', lerp(15000, 3800, clamp(k.tap, 0, 1)), 0.7), cr = clamp(k.crm - 0.15, 0, 1), hold = 1 + Math.round(cr * 7); let h = 0, q = Math.pow(2, lerp(12, 4.5, cr)); for (let i = 0; i < d.length; i++) { if (cr > 0.02) { if (i % hold === 0) h = Math.round(d[i] * q) / q; d[i] = h; } d[i] = lp(d[i]); } return d; };      // what an old sampler or a worn tape does to a drum
  const hatTone = k => R(320, 460), DRUM = {
    kick(k) {
      const hard = ramp(k.kdrv, 0.48, 0.8) * Math.PI / 2, dec = lerp(0.032, 0.34, Math.pow(clamp(k.kdec, 0, 1.3), 1.55)), hold = lerp(0.006, 0.075, clamp(k.kdec, 0, 1)), out = new Float32Array(Math.round(Math.min(1.9, hold + 0.2 + dec * 5.5) * SR));
      if (hard < 1.5) { let ph = 0; const hp = svf('hp', 2200), dr = lerp(1.1, 8, clamp(k.kdrv, 0, 0.8) / 0.8), g = tanh(dr), p1 = lerp(6, 28, k.kpt), p2 = lerp(1.6, 4.6, k.kpt), t2 = lerp(0.05, 0.022, clamp(k.kpt, 0, 1)), ck = lerp(0.03, 0.42, k.kpt); const d = even(render(out.length / SR, t => { ph += k.f0 * (1 + p1 * exp(-t / 0.0045) + p2 * exp(-t / t2)) / SR; const e = t < hold ? 1 : exp(-(t - hold) / dec); return tanh(dr * sin(TAU * ph) * e) / g + hp(nz()) * ck * exp(-t / 0.0035); }), 2100, 0.35); for (let i = 0; i < d.length; i++) out[i] += d[i] * Math.cos(hard); }
      if (hard > 0.05) { const gab = ramp(k.kdec, 0.42, 0.6), x = clamp(k.kdrv, 0.5, 1.4), h = { hold: lerp(R(0.05, 0.1), R(0.13, 0.2), gab), dec: lerp(R(0.05, 0.09), R(0.03, 0.05), gab), p2: lerp(R(3, 5), R(4, 7), gab), glide: lerp(R(0.2, 0.6), R(0.7, 1.6), gab), drive: lerp(3, 13, ramp(x, 0.5, 1.3)), mid: lerp(R(180, 380), R(260, 520), gab), dirt: lerp(R(0.4, 1.1), 0.1, gab) * ramp(k.crs, 0.1, 0.8) }; if (k.kdec < 0.3) { h.hold *= 0.6; h.dec *= 0.7; } let ph = 0; const mid = svf('bp', h.mid, 0.9), top = svf('lp', 7500), low = svf('lp', 700); const d = even(render(Math.min(out.length / SR, h.hold + h.dec * 6), t => { ph += k.f0 * (1 + 22 * exp(-t / 0.004) + h.p2 * exp(-t / 0.028) + h.glide * exp(-t / 0.11)) / SR; const e = t < h.hold ? 1 : exp(-(t - h.hold) / h.dec), y = clamp((sin(TAU * ph) + 0.12) * h.drive * e, -1, 1) + low(nz()) * h.dirt * e; return top(tanh((y + 1.6 * mid(y)) * 1.7)); }), 4200, 0.4); for (let i = 0; i < d.length; i++) out[i] += d[i] * sin(hard); }
      return [dusty(out, k)];
    },
    snare(k) { const f = R(168, 215), s = clamp(k.snt, 0, 1.3), hp = svf('hp', lerp(1500, 700, s)), lp = svf('lp', 9000), dn = lerp(0.045, 0.16, Math.min(1, s)), gate = s > 0.7 ? lerp(0.12, 0.3, (s - 0.7) / 0.6) : 0, dr = 1.6 + 3 * k.crs; let p1 = 0, p2 = 0; return [dusty(even(render(0.3 + dn * 4 + gate, t => { p1 += f * (1 + 1.2 * exp(-t / 0.012)) / SR; p2 += f * 1.78 / SR; const body = (sin(TAU * p1) + 0.5 * sin(TAU * p2)) * exp(-t / lerp(0.04, 0.09, s)) * 0.8, tail = gate ? (t < gate ? 0.62 : 0.62 * exp(-(t - gate) / 0.012)) : 0; return tanh(dr * (body + lp(hp(nz())) * 1.1 * Math.max(exp(-t / dn), tail * 0.8))); }), 900, 0.3), k)]; },
    clap(k) { const c = R(950, 1500), s = clamp(k.snt, 0, 1.3), tail = lerp(0.04, 0.16, Math.min(1, s)); const side = () => { const b = svf('bp', c, 1.1), h = svf('hp', 550), o = [0, 0.009, 0.019, 0.028].map(x => x * R(0.8, 1.3)); return dusty(render(0.3 + tail * 4, t => { let e = 0; for (const x of o) if (t >= x) e = Math.max(e, exp(-(t - x) / 0.005)); if (t >= o[3]) e = Math.max(e, 0.75 * exp(-(t - o[3]) / tail)); return tanh((1.2 + 3 * k.crs) * h(b(nz())) * e); }), k); }; return [side(), side()]; },
    hatlike(k, sec, dec, a, x = 1) { const m = metal(hatTone(k) * x), mix = clamp(k.met * 0.9, 0.05, 0.9), hp = R(6000, 7800) * lerp(0.85, 1.12, k.brt), h1 = svf('hp', hp), h2 = svf('hp', hp); return [dusty(render(sec, t => h2(h1(m() * mix * 2 + nz() * (1 - mix) * 0.8)) * Math.min(1, t / a) * exp(-t / dec)), k)]; },
    hat: k => DRUM.hatlike(k, 0.16, lerp(0.007, 0.042, k.hdec), 0.0005), hat2: k => DRUM.hatlike(k, 0.24, lerp(0.022, 0.075, k.hdec), 0.001), open: k => DRUM.hatlike(k, 0.75, lerp(0.07, 0.24, k.hdec), 0.001),
    ride(k) { const m = metal(hatTone(k) * 1.13), h = svf('hp', 5200), b = svf('bp', R(3200, 4200), 3); return mono(1.1, t => { const x = m() + nz() * 0.25; return h(x) * exp(-t / 0.22) + b(x) * 0.55 * exp(-t / 0.35); }); },
    shaker() { const b = svf('bp', R(5200, 7800), 1.2); return mono(0.16, t => b(nz()) * Math.min(1, t / 0.018) * exp(-Math.max(0, t - 0.018) / 0.026)); },
    tom() { const lp = svf('lp', 1200); let p = 0; return mono(0.7, t => { p += 92 * (1 + 0.9 * exp(-t / 0.035)) / SR; return tanh(1.7 * sin(TAU * p) * exp(-t / 0.14)) + lp(nz()) * 0.35 * exp(-t / 0.01); }); },
    rim() { const a = R(1500, 1900), b = R(420, 560); return mono(0.12, t => tanh(2 * (sin(TAU * a * t) + sin(TAU * b * t)) * exp(-t / 0.009)) + nz() * 0.25 * exp(-t / 0.002)); },
    zap() { let p = 0; const q = R(0.02, 0.05); return mono(0.3, t => { p += (70 + 5200 * exp(-t / q)) / SR; return sin(TAU * p) * exp(-t / 0.09); }); },
    perc(k, i) {                                    // four voices, from skins (0) through wood (0.5) to splinters of noise (1). None may ring: two partials a fifth or so apart are a cowbell
      const x = clamp(k.prk + R(-0.16, 0.16), 0, 1);
      if (x < 0.32) { const f0 = [R(230, 320), R(150, 215), R(330, 450), R(100, 140)][i]; let p = 0; const lp = svf('lp', 2600), slap = i === 2; return mono(0.45, t => { p += f0 * (1 + 0.35 * exp(-t / 0.012)) / SR; return sin(TAU * p) * exp(-t / (slap ? 0.035 : 0.085)) + lp(nz()) * (slap ? 0.8 : 0.3) * exp(-t / 0.006); }); }
      if (x < 0.6) { const f0 = [R(850, 1150), R(1250, 1700), R(520, 700), R(1900, 2500)][i], r = R(2.35, 2.9), d = R(0.006, 0.011), b = svf('bp', f0 * 1.9, 0.8); return mono(0.12, t => tanh(1.5 * (sin(TAU * f0 * t) + 0.35 * sin(TAU * f0 * r * t) * exp(-t / 0.005)) * exp(-t / d)) * 0.8 + b(nz()) * 0.9 * exp(-t / 0.007)); }
      const b = svf('bp', i % 2 ? R(1600, 5200) : R(1000, 3400), i % 2 ? R(0.9, 2) : R(1.2, 2.6)), hold = 1 + Math.floor(R(1, i % 2 ? 9 : 5)), d = i % 2 ? 0.013 : R(0.008, 0.022); let h = 0; return mono(0.12, (t, n) => { if (n % hold === 0) h = nz(); return tanh(3 * b(h)) * exp(-t / d); });
    },
    dirt(k, i) {                                    // 0, 1: crushed noise through a torn speaker (or struck metal, for industrial). 2: a burst of power noise, gated shut
      if (i === 2) { const b = svf('bp', R(900, 3200), R(0.7, 1.6)), len = R(0.035, 0.09); return mono(len + 0.02, t => tanh(7 * b(nz())) * (t < len ? 1 : exp(-(t - len) / 0.004))); }
      if (k.ring > 0.45) { const f0 = R(180, 620), ps = Array.from({ length: 7 }, () => [f0 * R(1, 7.5), R(0.03, 0.2), rnd()]), rm = f0 * R(0.3, 1.7), dr = R(2, 5), hp = svf('hp', 220); return mono(0.8, t => { let x = nz() * exp(-t / 0.004); for (const [f, d, a] of ps) x += a * sin(TAU * f * t) * exp(-t / d); return hp(tanh(dr * x * (0.55 + 0.45 * sin(TAU * rm * t)))); }); }
      const a = svf('bp', R(1500, 2600), 0.8), b = svf('bp', R(3600, 6200), 0.9), hp = svf('hp', 700), len = R(0.05, 0.11), hold = R(3, 9), fall = R(1, 4); let c = 0, q = 0; return mono(len + 0.05, t => { if (--c <= 0) { c = hold * (1 + fall * t / len); q = nz(); } const x = 0.6 * q + 0.4 * nz(); return hp(tanh(6 * (a(x) + 0.7 * b(x)))) * (t < len ? 1 - 0.5 * t / len : 0.5 * exp(-(t - len) / 0.006)); });
    },
    brk(k, i) {                                     // a drummer in a small room, recorded hot and sampled at twelve bits
      const crunch = d => { const n = d.length, o = new Float32Array(n), lp = svf('lp', 9500, 0.7); let h = 0, ph = 0; for (let j = 0; j < n; j++) { ph += 27000 / SR; if (ph >= 1) { ph -= 1; h = Math.round(tanh(1.7 * d[j]) * 900) / 900; } o[j] = lp(h); } return [o]; }, room = svf('bp', 900, 0.4), air = t => room(nz()) * 0.1 * exp(-t / 0.07);
      if (i === 0) { let p = 0; const lp = svf('lp', 3000); return crunch(render(0.32, t => { p += 62 * (1 + 1.5 * exp(-t / 0.012)) / SR; return sin(TAU * p) * exp(-t / 0.075) + lp(nz()) * 0.55 * exp(-t / 0.006) + air(t); })); }
      if (i === 1 || i === 2) { const f = R(182, 225), g = i === 2 ? 0.4 : 1, hp = svf('hp', 1300); let p = 0; return crunch(render(0.34, t => { p += f * (1 + 0.5 * exp(-t / 0.01)) / SR; return sin(TAU * p) * 0.8 * exp(-t / 0.045) + sin(TAU * p * 1.62) * 0.3 * exp(-t / 0.03) + hp(nz()) * (i === 2 ? 0.55 : 0.95) * exp(-t / (0.05 + 0.05 * g)) + air(t) * 1.6; })); }
      const m = metal(R(360, 460)), h = svf('hp', 5200); return crunch(render(i === 3 ? 0.12 : 0.42, t => h(m() * 0.8 + nz() * 0.7) * exp(-t / (i === 3 ? 0.02 : 0.11)) + air(t) * 0.4));
    },
    shout(k, i) {                                   // a crowd: twenty throats, no two of them on time. 0: hey, 1: oh
      const V = i ? [[570, 840, 2410], [430, 780, 2350]] : [[560, 1750, 2500], [330, 2250, 2950]], n = Math.round(0.62 * SR), out = [new Float32Array(n), new Float32Array(n)], len = i ? 0.3 : 0.22;
      for (let v = 0; v < 18; v++) { const f0 = (v % 3 ? R(150, 235) : R(260, 390)), at = R(0, 0.035), sh = f0 > 250 ? 1.16 : R(0.96, 1.05), bp = V[0].map((f, j) => svf('bp', f * sh, [5, 8, 9][j])), hs = svf('bp', 1500 * sh, 0.7), pan = (R(-0.9, 0.9) + 1) * Math.PI / 4, gl = Math.cos(pan), gr = sin(pan), L = len * R(0.75, 1.25), rough = R(0.02, 0.06), g = R(0.6, 1); let ph = rnd(), j = 0;
        for (let q = Math.round(at * SR); q < n; q++) { const t = q / SR - at; if (j++ % 48 === 0) { const x = ramp(t, 0.05, 0.2); bp.forEach((b, m) => b.set(lerp(V[0][m], V[1][m], x) * sh)); } const f = f0 * (1 + 0.16 * Math.min(1, t / 0.05) - 0.3 * ramp(t, L * 0.6, L * 1.6)) * (1 + rough * nz()), dt = f / SR; ph += dt; if (ph >= 1) ph -= 1; const e = Math.min(1, t / 0.03) * (t < L ? 1 : exp(-(t - L) / 0.05)), b = (saw(ph, dt) + nz() * 0.12) * e; let y = bp[0](b) + bp[1](b) * 0.75 + bp[2](b) * 0.4; if (!i) y += hs(nz()) * 0.35 * exp(-t / 0.03); out[0][q] += y * g * gl; out[1][q] += y * g * gr; } }
      for (const d of out) { let m = 1e-6; for (let q = 0; q < n; q++) m = Math.max(m, Math.abs(d[q])); for (let q = 0; q < n; q++) d[q] = tanh(1.8 * d[q] / m) * 0.8 * Math.min(1, (n - q) / 400); } return out;
    },
    crash() { const side = () => { const m = metal(R(420, 460)), h = svf('hp', 3200), s = svf('bp', 6500, 0.6); return render(2.6, t => { const x = m() * 0.9 + nz() * 0.8; return (h(x) + s(x) * 0.6) * (exp(-t / 0.55) + 0.6 * exp(-t / 0.05)); }); }; return [side(), side()]; },
    boom() { let p = 0; const lp = svf('lp', 420); return mono(2.2, t => { p += (31 + 62 * exp(-t / 0.16)) / SR; return tanh(2.2 * sin(TAU * p) * exp(-t / 0.5)) + lp(nz()) * 1.2 * exp(-t / 0.12); }); },
  };
  // ---------- weather: ten seconds that close on themselves
  function loop(sec, make) { const n = Math.round(sec * SR), x = SR, out = [0, 1].map(c => { const f = make(c), d = new Float32Array(n + x); for (let i = 0; i < n + x; i++) d[i] = f(i / SR, i); for (let i = 0; i < x; i++) { const a = Math.sqrt(i / x), b = Math.sqrt(1 - i / x); d[i] = d[i] * a + d[n + i] * b; } return d.slice(0, n); }); let e = 0; for (const d of out) for (let i = 0; i < n; i += 5) e += d[i] * d[i]; const g = 0.09 / Math.sqrt(e / (2 * n / 5) + 1e-9); for (const d of out) for (let i = 0; i < n; i++) d[i] = clamp(d[i] * g, -1, 1); return out; }
  const wander = (lo, hi, rate) => { let v = R(lo, hi), to = v; return () => { if (chance(rate / SR)) to = R(lo, hi); v += (to - v) * 0.00004; return v; }; };
  const drops = (rate, make) => { const live = []; return () => { if (chance(rate / SR)) live.push(make()); let s = 0; for (let i = live.length - 1; i >= 0; i--) { const x = live[i](); if (x === null) live.splice(i, 1); else s += x; } return s; }; };
  const ping = (f0, f1, dec, a) => { let p = 0, t = 0; return () => { t += 1 / SR; if (t > dec * 7) return null; p += (f1 + (f0 - f1) * exp(-t / (dec * 0.6))) / SR; return sin(TAU * p) * a * Math.min(1, t / 0.0008) * exp(-t / dec); }; };
  const TEX = {
    rain: () => { const h = svf('hp', 900), l = svf('lp', 7000), d = drops(70, () => ping(R(2500, 7000), R(1500, 3000), R(0.002, 0.009), R(0.05, 0.27) ** 2)); return () => l(h(nz())) * 0.06 + d(); },      // no single drop may stick out, or it is heard as crackle
    wind: () => { const b = svf('bp', 400, 2.2), w = wander(180, 1000, 0.9), a = wander(0.2, 1, 0.7); return (t, i) => { const f = w(), v = a(); if (i % 64 === 0) b.set(f); return b(nz()) * v; }; },
    sea: c => { const l = svf('lp', 600), h = svf('hp', 90); return (t, i) => { const s = Math.pow(0.5 + 0.5 * sin(TAU * (t / 5 + c * 0.06)), 2.2); if (i % 64 === 0) l.set(350 + 4200 * s); return h(l(nz())) * (0.12 + s); }; },
    birds: () => { const d = drops(1.1, () => { const f = R(2600, 5400), n = 1 + Math.floor(R(1, 6)), g = R(0.07, 0.15), up = R(-900, 1400), a = R(0.05, 0.35) ** 1.5; let t = 0, p = 0; return () => { t += 1 / SR; if (t > n * g) return null; const x = (t % g) / g; p += (f + up * x + 300 * sin(TAU * 31 * t)) / SR; return sin(TAU * p) * a * sin(Math.PI * Math.min(1, x * 1.5)) * (x < 0.667 ? 1 : 0); }; }), b = svf('bp', 1500, 0.5); return () => d() + b(nz()) * 0.012; },
    hum: () => { const l = svf('lp', 220), a = R(0, 6), b = R(0, 6); return t => 0.5 * sin(TAU * 50 * t) + 0.35 * sin(TAU * 100.2 * t + a) * (0.7 + 0.3 * sin(TAU * 0.2 * t)) + 0.14 * sin(TAU * 150 * t + b) + 0.08 * sin(TAU * 300.3 * t) * (0.5 + 0.5 * sin(TAU * 0.3 * t + b)) + l(nz()) * 0.5; },
    static: () => { const h = svf('hp', 1200), g = wander(0, 1, 3); let hold = 0, v = 0, on = 0; return () => { if (chance(9 / SR)) on = chance(0.5) ? R(0.3, 1) : 0; if (--hold <= 0) { hold = R(2, 14); v = nz(); } return h(v) * on * 0.35 * g() + h(nz()) * 0.05; }; },
    room: () => { const l = svf('lp', 300), h = svf('hp', 40), d = drops(0.5, () => ping(R(140, 380), R(70, 160), R(0.02, 0.05), R(0.05, 0.25))), m = svf('bp', 1100, 0.6); return () => h(l(nz())) * 0.5 + m(nz()) * 0.03 + d(); },
    train: () => { const l = svf('lp', 190), m = svf('bp', 800, 1.4), k = svf('bp', 1500, 1.2); return t => { const x = t % 1.25, c = [0, 0.13, 0.42, 0.55].reduce((s, o) => s + (x >= o ? exp(-(x - o) / 0.018) : 0), 0); return l(nz()) * 1.1 * (0.8 + 0.2 * sin(TAU * 0.8 * t)) + (m(nz()) * 0.8 + k(nz()) * 0.3) * c; }; },
    cicada: c => { const b = svf('bp', 5200 + 400 * c, 5), b2 = svf('bp', 6900, 6); return t => { const e = Math.pow(0.5 + 0.5 * sin(TAU * (t / 2.5 + c * 0.3)), 0.7), tr = 0.5 + 0.5 * Math.sign(sin(TAU * 44 * t)); return b(nz()) * e * (0.35 + 0.65 * tr) + b2(nz()) * (0.4 + 0.4 * sin(TAU * 0.4 * t)) * 0.4; }; },
    radio: () => { const h = svf('hp', 700), b1 = svf('bp', 900, 4), f = wander(300, 2600, 1.4), a = wander(0, 1, 1.2); let p = 0, y = 0; return (t, i) => { p += f() / SR; if (i % 3000 === 0) b1.set(R(400, 2600)); if (chance(5 / SR)) y = R(0, 1); return sin(TAU * p) * 0.12 * a() + b1(nz()) * 0.7 * y * (0.5 + 0.5 * sin(TAU * 120 * t)) + h(nz()) * 0.07; }; },
    crowd: () => { const vs = Array.from({ length: 9 }, () => { const b = svf('bp', R(350, 1500), R(3, 7)), r = R(2, 5), ph = R(0, 6); return t => b(nz()) * Math.max(0, sin(TAU * r * t + ph + 2 * sin(t * 1.3 + ph))) ** 2; }), l = svf('lp', 2600); return t => { let s = 0; for (const v of vs) s += v(t); return l(s); }; },
    underwater: () => { const l = svf('lp', 260), d = drops(3.5, () => { const f = R(260, 800), n = R(0.03, 0.09), a = R(0.1, 0.45); let t = 0, p = 0; return () => { t += 1 / SR; if (t > n) return null; p += f * (1 + 1.6 * t / n) / SR; return sin(TAU * p) * a * sin(Math.PI * t / n); }; }); return t => l(nz()) * 1.2 * (0.7 + 0.3 * sin(TAU * 0.2 * t)) + d() * 0.4; },
  };
  const OUT = {
    wave: (name, midi) => STACK[name] ? sawStack(mtof(midi), STACK[name]) : padWave(mtof(midi), SPEC[name].bw, SPEC[name].a),
    bred: (x, midi) => { const A = SPEC[x.a], B = SPEC[x.b], na = norm(A.a, midi), nb = norm(B.a, midi); return padWave(mtof(midi), lerp(A.bw, B.bw, x.x) * x.wide, (h, f) => (Math.pow(A.a(h, f) / na + 1e-5, 1 - x.x) * Math.pow(B.a(h, f) / nb + 1e-5, x.x)) * (1 + 1.6 * exp(-(((f - x.bump) / (x.bump * 0.18)) ** 2))), x.stretch); },      // a timbre between two others, with a bump and a warp of its own
    smp: (name, midi) => SMP[name](mtof(midi)), vox: (y, midi) => [syllable(mtof(midi), y)], drum: (name, k, i) => DRUM[name](k, i), tex: name => loop(10, TEX[name]), noise: sec => [render(sec, nz), render(sec, nz)],
    room: (sec, dec, dark, pre, rate) => [0, 1].map(() => { let y = 0; const d = new Float32Array(Math.round(sec * rate)); for (let i = Math.round(pre * rate * R(0.8, 1.2)); i < d.length; i++) { const t = i / rate, a = exp(-t * dark) * 0.75 + 0.06; y += a * (nz() - y); d[i] = y / Math.sqrt(a) * exp(-t / dec) * Math.min(1, (d.length - i) / 2000); } return d; }),
  };
  const norm = (a, midi) => { let s = 0; const f = mtof(midi); for (let h = 1; h < 60; h++) s = Math.max(s, a(h, h * f)); return s || 1; };
  const TOOLS = { SR, TAU, clamp, lerp, ramp, mtof, rnd, nz, R, pick, chance, svf, render, saw, fft, loop, wander, drops, ping, modal, padWave }; for (const m of more) Object.assign(OUT, m(TOOLS));
  return (fn, s, args) => { seed = s | 0; return OUT[fn](...args); };
}
if (typeof module !== 'undefined') module.exports = DSP;
