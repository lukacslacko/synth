// ======================================================================================
// The singer. There are no recordings of a voice in here. For every word it is known what a mouth does while saying it: the shape of
// the spectrum, and how much of it is breath (voice.js). A throat of our own, a pulse for every opening of the vocal cords and noise
// for the breath, sings through that mouth on any note, for as long as the note lasts.
//
// A vowel begins on the beat and its consonants before it, as singers do. Only the middle of the vowel is stretched. Where several
// people sing, each of them sings the line anew: a little early here, a little flat there, with a throat of another length.
//
// SINGER is one self-contained function, like the other workshops: its source text is what the background threads run.
// ======================================================================================
function SINGER({ clamp, lerp, ramp, rnd, nz, TAU }) {
  const FS = 24000, N = 1024, H = N / 2, STEP = 0.005, { exp, log, sin, cos, min, max, round, floor, abs, sqrt, PI } = Math;
  const cs = new Float64Array(H), sn = new Float64Array(H), rev = new Uint16Array(N); for (let i = 0; i < H; i++) { cs[i] = cos(TAU * i / N); sn[i] = -sin(TAU * i / N); } for (let i = 0; i < N; i++) { let r = 0; for (let b = 1, k = i; b < N; b <<= 1, k >>= 1) r = r << 1 | k & 1; rev[i] = r; }
  function fft(re, im) {
    for (let i = 0; i < N; i++) { const j = rev[i]; if (i < j) { let t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; } }
    for (let h = 1, st = H; h < N; h <<= 1, st >>= 1) for (let k = 0; k < h; k++) { const wr = cs[k * st], wi = sn[k * st]; for (let a = k; a < N; a += h << 1) { const b = a + h, xr = re[b] * wr - im[b] * wi, xi = re[b] * wi + im[b] * wr; re[b] = re[a] - xr; im[b] = im[a] - xi; re[a] += xr; im[a] += xi; } }
  }
  const mel = f => 1127.01048 * log(f / 700 + 1), TOP = mel(FS / 2), bytes = s => { const b = atob(s), u = new Int8Array(b.length); for (let i = 0; i < u.length; i++) u[i] = b.charCodeAt(i); return u; };
  const DCT = {}, table = (K, M) => DCT[K] || (DCT[K] = Array.from({ length: K }, (_, k) => Float64Array.from({ length: M }, (_, m) => sqrt((k ? 2 : 1) / M) * cos(PI * (m + 0.5) * k / M))));

  function open(w, K) {                            // a packed word -> every frame of it
    if (w.f) return w; const n = w.n, d = bytes(w.d), at = [], v = [], q = 2 * n; let t = 0; for (let i = 0; i < n; i++) { at.push(t += d[i]); v.push(d[n + i]); } const b = (d.length - 2 * n - K * n) / n, ap = Array.from({ length: b }, (_, k) => d.subarray(q + k * n, q + k * n + n)), c = Array.from({ length: K }, (_, k) => d.subarray(q + (b + k) * n, q + (b + k + 1) * n));
    w.f = { at, v, ap, c, len: at[n - 1] }; return w;
  }
  // what the mouth looks like at one moment -> how it answers a click, and how it colours noise. Both at minimum phase, both with one set of transforms
  const G0 = new Float64Array(H + 1), G1 = new Uint16Array(H + 1); let warp = 0;
  function mouth(w, V, x, o, size) {
    const F = w.f, n = F.at.length; let i = 0; while (i < n - 2 && F.at[i + 1] <= x) i++; const u = clamp((x - F.at[i]) / max(1, F.at[i + 1] - F.at[i]), 0, 1), K = V.K, M = V.M, T = table(K, M), L = new Float64Array(M);
    for (let k = 0; k < K; k++) { const a = lerp(F.c[k][i], F.c[k][i + 1], u) * V.step[k], t = T[k]; for (let m = 0; m < M; m++) L[m] += a * t[m]; }
    if (warp !== size) { warp = size; for (let k = 0; k <= H; k++) { const y = min(M - 1.001, mel(min(FS / 2, k * FS / N / size)) / TOP * (M - 1)); G1[k] = y; G0[k] = y - G1[k]; } }
    let up = 0, all = 0; const voiced = u < 0.5 ? F.v[i] : F.v[i + 1], A = [-60, ...F.ap.map(a => -4 * lerp(a[i], a[i + 1], u)), 0], re = new Float64Array(N), im = new Float64Array(N);
    for (let k = 0; k <= H; k++) {
      const m = G1[k], f = k * FS / N, s = 0.5 * lerp(L[m], L[m + 1], G0[k]) + o.shine * exp(-(((f - 3100) / 900) ** 2)) + o.air * ramp(f, 5000, 9000), y = min(A.length - 1.001, f / 3000), j = floor(y), a = voiced ? min(1, Math.pow(10, lerp(A[j], A[j + 1], y - j) / 20) + o.breath * ramp(f, 300, 4000)) : 1;
      const q = exp(2 * s); all += q; if (f > 4300) up += q; re[k] = s + 0.5 * log(max(1e-5, 1 - a * a)); im[k] = s + log(max(1e-4, a)); if (k && k < H) { re[N - k] = re[k]; im[N - k] = im[k]; }
    }
    fft(re, im); re[0] /= N; im[0] /= N; re[H] /= N; im[H] /= N; for (let k = 1; k < H; k++) { re[k] *= 2 / N; im[k] *= 2 / N; re[H + k] = im[H + k] = 0; }
    fft(re, im); const pr = new Float64Array(N), pi = new Float64Array(N);
    for (let k = 0; k <= H; k++) {
      const j = N - k & N - 1, a = exp((re[k] + re[j]) / 2), x1 = (im[k] - im[j]) / 2, b = exp((im[k] + im[j]) / 2), x2 = (re[j] - re[k]) / 2, ar = a * cos(x1), ai = a * sin(x1), br = b * cos(x2), bi = b * sin(x2);
      pr[k] = ar - bi; pi[k] = ai + br; if (k && k < H) { pr[j] = ar + bi; pi[j] = br - ai; }
    }
    // back into time: the inverse transform is the forward one with the two parts swapped
    fft(pi, pr); for (let k = 0; k < N; k++) { pr[k] /= N; pi[k] /= N; } let e = 0; for (let k = 0; k < N; k++) e += pi[k] * pi[k] + (voiced ? pr[k] * pr[k] : 0); return { click: pr, noise: pi, voiced, loud: sqrt(e), hiss: up / (all + 1e-12) };
  }

  // one line. V: the shape of the packing; words: the packed words; syl: [word, syllable, start of the vowel, end, loudness, [[time, midi, harmony, octave below], ...]]; o: the way it is sung
  function line(V, words, syl, o) {
    o = { size: 1, shine: 0, air: 0, breath: 0, glide: 0.05, scoop: 1, vib: 0.3, rate: 5.6, wob: 0.06, level: 0.14, bite: 1.5, hiss: 0.42, inhale: 0, ...o }; const ws = words.map(w => open(w, V.K)), pre = o.pre, end = syl[syl.length - 1][3] + 0.3, n = Math.ceil((end + pre) * FS), sung = syl.map(([w, k, a, b, v, pitch]) => { const s = ws[w].s[k]; return { w: ws[w], id: w, on: s[0], v0: s[1], v1: s[2], co: s[3], glide: s[5], kind: s[7] || 0, gain: v * exp(-0.5 * s[6]), a, b, pitch }; });
    if (sung[0].kind === 1) sung[0].on = min(sung[0].on, sung[0].v0);
    const seen = new Map(), look = (s, y, size) => { const q = round(y * 2) / 2, k = (s.id * 10000 + q * 2) * (size === o.size ? 1 : -1) - 1; let m = seen.get(k); if (!m) seen.set(k, m = mouth(s.w, V, q, o, size)); return m; };
    for (const s of sung) s.ref = look(s, (s.v0 + s.v1) / 2, o.size).loud;      // an s or z may be half as loud as its vowel, never more
    const tame = (m, s) => m.hiss > 0.35 ? min(m.voiced ? 1 : o.bite, o.hiss * s.ref / m.loud) : m.voiced ? 1 : min(o.bite, s.ref / m.loud);

    // when each part of each word is said, by somebody who comes in a little early or late every time
    const time = loose => {
      const S = sung.map(s => ({ ...s })), late = S.map(() => loose * 0.013 * nz()); S.forEach((s, i) => { s.a += late[i]; s.b += i < S.length - 1 ? late[i + 1] : loose * 0.03 * nz(); if (s.b < s.a + 0.07) s.b = s.a + 0.07; });
      S.forEach((s, i) => { const nx = S[i + 1], tied = nx && abs(nx.a - s.b) < 0.1; s.lead = min((s.v0 - s.on) * STEP, i && S[i - 1].tied ? 0.2 : 0.24); s.tied = tied; s.tail = min((s.co - s.v1) * STEP, 0.24); });
      S.forEach((s, i) => { const nx = S[i + 1], room = s.b - s.a; if (nx && nx.v0 > nx.on) nx.lead = max(nx.lead, nx.kind === 1 ? 0.085 : 0.05); if (s.tied) nx.lead = min(nx.lead, max(0.06, 0.5 * room)); s.tail = min(s.tail, max(0.02, 0.62 * room - (s.tied ? nx.lead : 0))); s.L = max(0.045, (s.tied ? nx.a - nx.lead : s.b) - s.tail - s.a); });
      return S;
    };
    const place = (S, t) => {                      // a moment -> who sings, and where in the word
      let i = S.length - 1; while (i > 0 && t < S[i].a - S[i].lead) i--; const s = S[i], x = t - s.a, L = s.L, span = (s.v1 - s.v0) * STEP, e0 = 0.035, e1 = s.glide ? 0.1 : 0.045; if (x < -s.lead || x >= L + s.tail) return null;
      let y; if (x < 0) y = s.kind === 1 ? s.v0 + x / s.lead * (s.v0 - s.on) : max(s.on, s.v0 + x / STEP); else if (x >= L) y = s.v1 + (x - L) / s.tail * (s.co - s.v1); else if (L <= span) y = s.v0 + x / L * (s.v1 - s.v0);
      else { const c0 = s.glide ? e0 : span * 0.3, c1 = max(c0 + 0.001, s.glide ? span * 0.45 : min(span - e1, span * 0.72)), h = 0.04; let q; if (x < e0) q = x; else if (x > L - e1) q = span - (L - x); else if (x < e0 + h) q = lerp(e0, c0, (x - e0) / h); else if (x > L - e1 - h) q = lerp(span - e1, c1, (L - e1 - x) / h); else { const u = (x - e0 - h) / max(0.01, L - e0 - e1 - 2 * h); q = c0 + (c1 - c0) * (0.5 - 0.5 * cos(PI * u * max(1, round(L / 0.5) | 1))); } y = s.v0 + clamp(q, 0, span) / STEP; }
      return [s, clamp(y, 0, s.w.f.len - 0.01), (i && S[i - 1].tied ? 1 : 0.15 + 0.85 * ramp(x + s.lead, 0, 0.045)) * (s.tied ? 1 : (x < L ? 1 - 0.55 * ramp(x, L - 0.22, L) : 0.8) * ramp(L + s.tail - x, 0, 0.05))];
    };

    const mix = [new Float32Array(n), new Float32Array(n)], other = o.size * (o.size > 1 ? 0.965 : 1.035);
    o.takes.forEach(([cents, late, pan, gain, which, loose], nth) => {
      const S = time(loose), size = loose > 1 ? other : o.size, out = new Float32Array(n + N), w1 = rnd() * TAU, w2 = rnd() * TAU, w3 = rnd() * TAU, r1 = 0.7 + rnd() * 0.5, r2 = 2.1 + rnd(), vp = rnd() * TAU, vr = o.rate * (0.96 + 0.08 * rnd()), wob = o.wob * (loose ? 1.3 : 1);
      const steps = []; S.forEach((s, i) => { s.pitch.forEach((p, j) => steps.push({ t: j ? p[0] : s.a, m: (which === 3 ? p[1] + 12 : p[which + 1]) + 0.09 * loose * nz(), dip: rnd() < 0.3 ? 0.35 * o.scoop : 0, w: 0.75 + 0.6 * rnd() })); }); steps.sort((a, b) => a.t - b.t);
      const held = t => { for (const s of S) { const P = s.pitch, p = P.length > 1 ? P[P.length - 1][0] : s.a; if (t >= p && t < s.b) return s.b - p > 0.4 ? ramp(t - p, 0.2, 0.55) : 0; } return 0; };
      const note = t => { let m = steps[0].m - o.scoop * (1 - ramp(t, steps[0].t - o.glide, steps[0].t + o.glide * 1.6)); for (let i = 1; i < steps.length; i++) { const p = steps[i], g = o.glide * p.w, x = ramp(t, p.t - g, p.t + g * 0.5); if (x <= 0) break; m = lerp(m, p.m, x * x * (3 - 2 * x)); if (p.dip) m -= p.dip * exp(-(((t - p.t - g * 0.4) / 0.04) ** 2)); } return m; };
      const swell = t => (1 + 0.1 * sin(PI * clamp(t / max(0.5, end - 0.3), 0, 1))) * (1 + 0.05 * sin(w3 + TAU * 0.9 * t));      // a line is a breath: it grows a little and gives way again
      // the cords
      let t = -pre + rnd() * 0.004; const stop = end - late;
      while (t < stop) {
        const p = place(S, t); if (!p) { t += 0.002; continue; } const s = p[0], m = look(s, p[1], size); if (!m.voiced) { t += 0.0025; continue; }
        const f = 440 * Math.pow(2, (note(t) + cents / 100 + wob * (sin(w1 + TAU * r1 * t) + 0.6 * sin(w2 + TAU * r2 * t)) + o.vib * held(t) * sin(vp + TAU * vr * t) - 69) / 12), g = s.gain * gain * p[2] * swell(t) * tame(m, s) * sqrt(FS / f) * (1 + 0.03 * nz()), x = (t + pre + late) * FS, i0 = floor(x), u = x - i0, c = m.click, len = 700;
        const a0 = -u * (u - 1) * (u - 2) / 6, a1 = (u + 1) * (u - 1) * (u - 2) / 2, a2 = -(u + 1) * u * (u - 2) / 2, a3 = (u + 1) * u * (u - 1) / 6;      // a pulse falls between two samples: cubic interpolation, turned round
        for (let k = 0; k < len; k++) out[i0 + k] += g * (a0 * c[k + 1] + a1 * c[k] + a2 * (k ? c[k - 1] : 0) + a3 * (k > 1 ? c[k - 2] : 0)); t += 1 / f;
      }
      // the breath. Whoever sings along keeps the consonants back, so that they are heard once and not five times
      const tl = 96, hop = 120, seg = new Float64Array(2 * hop), d = round(late * FS); for (let j = 0; j < n - 2 * hop - d; j += hop) { const p = place(S, (j + hop) / FS - pre); if (!p) continue; const s = p[0], m = look(s, p[1], size), h = m.noise, g = s.gain * gain * p[2] * tame(m, s) * 1.7320508 * (nth && !m.voiced ? 0.45 : 1); for (let k = 0; k < 2 * hop; k++) seg[k] = nz() * g * sqrt(1 - abs(k - hop + 0.5) / hop); for (let i = 0; i < tl; i++) { const w = h[i]; for (let k = 0, q = j + d + i; k < 2 * hop; k++, q++) out[q] += seg[k] * w; } }
      if (o.inhale && !nth) { const s0 = S[0], m = mouth(s0.w, V, s0.v0 + 2, { ...o, breath: 3, shine: 0, air: 0 }, size).noise, z = floor((pre - s0.lead - 0.05) * FS), len = min(z - 1, floor(0.3 * FS)); for (let k = 0; k < len; k++) { const u = k / len, s = nz() * 1.73 * s0.gain * o.inhale * sin(PI * Math.pow(u, 1.5)) * (0.4 + 0.6 * u), q = z - len + k; for (let i = 0; i < tl; i++) out[q + i] += s * m[i]; } }
      mix.forEach((d, c) => { const g = (c ? sin : cos)((pan + 1) * PI / 4) * 1.414; for (let i = 0; i < n; i++) d[i] += out[i] * g; });
    });
    for (const d of mix) { let x1 = 0, y1 = 0; for (let i = 0; i < n; i++) { const x = d[i]; y1 = 0.972 * (y1 + x - x1); x1 = x; d[i] = y1; } }
    // every line as loud as the others, measured where it is loudest
    const [L, R] = mix, hop = 1200, pw = []; for (let i = 0; i + hop <= n; i += hop) { let e = 0; for (let k = i; k < i + hop; k++) e += L[k] * L[k] + R[k] * R[k]; pw.push(e / hop / 2); } const few = pw.sort((a, b) => b - a).slice(0, max(3, pw.length >> 2)), g = o.level / sqrt(few.reduce((a, b) => a + b, 0) / few.length + 1e-12), soft = x => abs(x) < 0.6 ? x : Math.sign(x) * (0.6 + 0.35 * Math.tanh((abs(x) - 0.6) / 0.35)); for (const d of mix) for (let i = 0; i < n; i++) d[i] = soft(d[i] * g);
    return mix;
  }
  return { line };
}
if (typeof module !== 'undefined') module.exports = SINGER;
