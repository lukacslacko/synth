# The singer's voice. Every word of the lyrics (album/lyrics.js) and of the titles (album/plan.js) is said once by an open voice and turned into what the
# mouth does while saying it: the shape of the spectrum and how much of it is breath, every few hundredths of a second. No sound is kept.
#   python voice/pack.py          voice the words that are new, and forget those that are no longer used
#   python voice/pack.py --all    all of them again (about ten minutes)
# Every word is said several times, in different company, and the best take is kept: every vowel really voiced, none swallowed, and something to stretch.
import os, sys, json, time, base64, subprocess, numpy as np, pyworld as pw
from say import Say, phon, syllables, FS
from align import align
K, M, TOL, STEP = 32, 96, 4.2, 0.7
mel = lambda f: 1127.01048 * np.log(np.asarray(f, float) / 700 + 1); FFT = pw.get_cheaptrick_fft_size(FS); BINS = np.arange(FFT // 2 + 1) * FS / FFT; GRID = 700 * (np.exp(np.linspace(0, mel(FS / 2), M) / 1127.01048) - 1)
DCT = np.sqrt(2 / M) * np.cos(np.pi * (np.arange(M) + .5)[None] * np.arange(K)[:, None] / M); DCT[0] /= np.sqrt(2)
def code(sp): return np.array([np.interp(GRID, BINS, np.log(s + 1e-14)) for s in sp]) @ DCT.T
WEI = np.concatenate([[2.2], np.full(5, 1.6), np.full(K - 6, 1.0)])      # the first numbers are large, the rest are small
V0 = set('AIOWYæɑəiuɔɛɜɪʊʌᵊᵻ'); dB = lambda x: 10 * np.log10(x + 1e-14); BINS = np.arange(pw.get_cheaptrick_fft_size(FS) // 2 + 1) * FS / pw.get_cheaptrick_fft_size(FS)
LONG = {**{c: 16 for c in 'ð'}, **{c: 20 for c in 'vbdɡhɾ'}, **{c: 24 for c in 'mnlɹwjŋ'}, **{c: 28 for c in 'ptkfθz'}, **{c: 36 for c in 'sʃʧʤʒ'}}      # how long a consonant can be, in frames of 5 ms
def one(W):
    syl, f0, sp, ap = W['syl'], W['f0'], W['sp'], W['ap']; n = len(f0); fr = lambda t: int(round(t / .005)); v = f0 > 0; full = np.convolve(dB(sp.sum(1)), [.25, .5, .25], 'same'); en = np.convolve(dB(sp[:, (BINS > 200) & (BINS < 3600)].sum(1)), [.25, .5, .25], 'same'); d = np.diff(en, prepend=en[0]); S = []; bad = 0
    lo = fr(min(q['on'][0][1] if q['on'] else q['v'][1] for q in syl)); hi = min(n - 1, fr(max(q['coda'][-1][2] if q['coda'] else q['v'][2] for q in syl))); top = full[lo:hi + 1].max()
    for q in syl:
        a, b = fr(q['v'][1]), min(n - 1, fr(q['v'][2])); on = fr(q['on'][0][1]) if q['on'] else a; co = min(n - 1, fr(q['coda'][-1][2])) if q['coda'] else b
        w = np.where(v[a:b + 1], en[a:b + 1], -99); p = a + int(np.argmax(w)) if len(w) else a; pk = en[p]; e = p
        while e < b and v[e + 1] and en[e + 1] > pk - 16: e += 1
        s = p
        while s > a and v[s - 1] and en[s - 1] > pk - 20: s -= 1
        a, e = s, max(e, s + 6); c = max(e, co)
        while c > e and full[c] < top - 44: c -= 1
        c = max(c, e + 2) if q['coda'] or c > e else e
        most = sum(LONG.get(x[0], 24) for x in q['on']); over = a - on - most
        if over > 0: bad += over * .06; on = a - most
        while on < a and full[on] < top - 46: on += 1
        least = 5 * len(q['on']); bad += .15 * max(0, least - (a - on))
        S.append([on, a, e, c, q['st'], 1 if q['v'][0] in 'AIOWY' else 0, 0 if not q['on'] else 1 if q['on'][-1][0] in 'mnlɹwj' and len(q['on']) == 1 else 2]); bad += (0 if v[a:e].mean() > .9 else 3) + max(0, 14 - (e - a)) * .12
    for x, y in zip(S, S[1:]): x[3] = min(x[3], y[0]); x[2] = min(x[2], x[3])
    i0, i1 = max(0, S[0][0] - 2), min(n, S[-1][3] + 4); c = code(sp[i0:i1]); ba = pw.code_aperiodicity(ap[i0:i1].copy(order='C'), FS); vv = v[i0:i1]; m = len(c); lev = []
    for q in S: a, b = q[1] - i0, q[2] - i0; mid = slice(a + (b - a) // 4, max(a + 1 + (b - a) // 4, b - (b - a) // 4)); lev.append(float(np.log(np.mean(np.exp(np.array([np.interp([350, 600, 900, 1300, 1900, 2700], GRID, x @ DCT) for x in c[mid]]))) + 1e-12)))
    bad += sum(max(0, 4.34 * (max(lev) - x) - 9) * .15 for x in lev); best = max(lev); lev = [max(x, best - 2.5) for x in lev]      # never lift a swallowed vowel by more than it can bear
    keep = [0]; i = 0
    while i < m - 1:
        j = i + 1
        while j + 1 < m and j + 1 - i <= 14 and (vv[i:j + 2] == vv[i]).all():
            k = np.arange(i + 1, j + 1); f = ((k - i) / (j + 1 - i))[:, None]; e = np.sqrt((((1 - f) * c[i] + f * c[j + 1] - c[k]) ** 2).sum(1)).max()
            if e > TOL * (1 if vv[i] else 1.6): break
            j += 1
        keep.append(j); i = j
    k = np.array(keep); q = np.clip(np.round(c[k] / STEP / WEI), -127, 127).astype(np.int8); a = np.clip(np.round(-ba[k] / 4), 0, 15).astype(np.uint8); raw = np.concatenate([np.diff(np.concatenate([[0], k])).astype(np.uint8).view(np.int8), vv[k].astype(np.int8), a.T.reshape(-1).view(np.int8), q.T.reshape(-1)])
    return {'n': len(k), 's': [[int(x - i0) for x in y[:4]] + [y[4], y[5], round(z, 2), y[6]] for y, z in zip(S, lev)], 'd': base64.b64encode(raw.tobytes()).decode()}, raw.tobytes(), bad
def pack(words, voice, speeds, log=False):
    say = Say(); best, t0 = {}, time.time(); L = list(dict.fromkeys(words)); rng = np.random.default_rng(3)
    for r, speed in enumerate(speeds):
        todo = L if r < 2 else [w for w in L if w not in best or best[w][2] > .5]; todo = list(rng.permutation(todo)) if r else todo      # the first two rounds for everybody, further ones only for those who need it
        for i in range(0, len(todo), 6):
            g = [str(w) for w in todo[i:i + 6]]; ps = ', '.join(phon(w) for w in g) + ', ' + phon('one') + '.'; a, ph = say(ps, voice, speed); a = a.astype(np.float64); f0, t = pw.harvest(a, FS, f0_floor=65, f0_ceil=480, frame_period=5.0); f0 = pw.stonemask(a, f0, t, FS); sp = pw.cheaptrick(a, f0, t, FS); ap = pw.d4c(a, f0, t, FS); parts, cur = [], []
            for c, x, y in align(a, ph) + [('.', 0, 0)]:
                if c in ', .': parts, cur = (parts + [cur], []) if cur else (parts, cur)
                else: cur.append((c, x, y))
            if len(parts) != len(g) + 1: print('odd group', g, len(parts), ps, flush=True); continue
            for w, p in zip(g, parts):
                if not any(c in V0 for c, _, _ in p): continue
                x = one({'syl': syllables(p), 'f0': f0, 'sp': sp, 'ap': ap})
                if w not in best or x[2] < best[w][2]: best[w] = x
        if log: print('round', r + 1, 'speed', speed, len(todo), 'words', round(time.time() - t0), 's; still doubtful:', [(w, round(x[2], 1)) for w, x in best.items() if x[2] > .5][:20], flush=True)
    out = {}
    for w in L: out[w] = best[w][0]; out[w]['p'] = phon(w)
    return out, [best[w][1] for w in L]
def stress(p):                                       # 2 the syllable that carries it, 1 half of it, 0 none
    k, s = [], 0
    for c in p:
        if c == 'ˈ': s = 2
        elif c == 'ˌ': s = 1
        elif c in V0: k.append(s); s = 0
    return k
if __name__ == '__main__':
    A = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'album', ''); HEAD = '(typeof window === "undefined" ? globalThis : window).ALBUM.VOICE = '; need = subprocess.run(['node', os.path.join(os.path.dirname(os.path.abspath(__file__)), 'words.cjs')], capture_output=True, text=True, check=True).stdout.split()
    V = json.loads(open(A + 'voice.js').read().split(HEAD, 1)[1].rstrip().rstrip(';')) if os.path.exists(A + 'voice.js') and '--all' not in sys.argv else {'voice': 'af_heart', 'K': K, 'M': M, 'step': [round(float(STEP * x), 4) for x in WEI], 'words': {}}
    new = [w for w in need if w not in V['words']]; print(len(need), 'words are sung,', len(new), 'of them are new:', ' '.join(new[:20])); old = [w for w in V['words'] if w not in set(need)]
    if new:
        got, _ = pack(new, V['voice'], [.8, .7, .9, .6, .8, .75], True)
        for w, x in got.items():
            k = stress(x.pop('p')); assert len(k) == len(x['s']), w
            for s, n in zip(x['s'], k): s[4] = n
            V['words'][w] = x
    for w in old: del V['words'][w]
    by = {}
    for w, x in V['words'].items(): by.setdefault(''.join(str(s[4]) for s in x['s']), []).append(w)
    open(A + 'voice.js', 'w').write('// Made by voice/pack.py, not by hand: for each word, what a mouth does while saying it. Spoken once by Kokoro-82M (Apache 2.0, voice af_heart), taken apart with WORLD, and packed. singer.js sings with it\n' + HEAD + json.dumps(V, ensure_ascii=False, separators=(',', ':')) + ';\n')
    open(A + 'words.js', 'w').write("// Made by voice/pack.py together with voice.js: every word the singer knows, sorted by its syllables. 2 is the one that carries the stress, 1 half of it, 0 none\n(root => { const SAY = root.ALBUM.SAY = {}; for (const line of `\n" + '\n'.join(k + ' ' + ' '.join(sorted(ws)) for k, ws in sorted(by.items())) + "\n`.trim().split('\\n')) { const [k, ...words] = line.split(' '); for (const w of words) SAY[w] = k; } })(typeof window === 'undefined' ? globalThis : window);\n")
    print(len(V['words']), 'words written,', len(new), 'new,', len(old), 'no longer needed')
