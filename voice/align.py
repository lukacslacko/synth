# where is every sound of a sentence really? The order of the sounds is known, and roughly how long each should be. Every kind of sound has its own look:
# vowels are loud and low, s is all treble, m has no treble, a p is a hole and then a puff. The cheapest way of cutting the recording into that order wins.
import numpy as np
FS = 24000; HOP = 120; V = set('AIOWYæɑəiuɔɛɜɪʊʌᵊᵻ')
LOOK = {'V': [(-2, 5), (-13, 9), (-36, 12)], 'N': [(-6, 5), (-27, 8), (-44, 10)], 'L': [(-5, 5), (-21, 9), (-40, 10)], 'v': [(-14, 7), (-25, 8), (-36, 12)], 'z': [(-14, 8), (-21, 9), (-14, 8)], 's': [(-42, 10), (-24, 9), (-12, 8)], 'f': [(-42, 10), (-35, 9), (-29, 9)], 'h': [(-24, 12), (-26, 10), (-33, 10)],
        'c': [(-46, 11), (-50, 11), (-50, 11)], 'b': [(-38, 12), (-25, 10), (-22, 10)], 'C': [(-27, 12), (-44, 12), (-50, 11)], 'B': [(-20, 12), (-25, 10), (-29, 12)], 'r': [(-12, 8), (-25, 8), (-39, 10)], '_': [(-58, 9), (-58, 9), (-58, 9)]}
KIND = {**{c: 'V' for c in V}, **{c: 'N' for c in 'mnŋ'}, **{c: 'L' for c in 'lɹwj'}, 'v': 'v', 'ð': 'v', 'z': 'z', 'ʒ': 'z', 's': 's', 'ʃ': 's', 'f': 'f', 'θ': 'f', 'h': 'h', 'p': 'cb', 't': 'cb', 'k': 'cb', 'b': 'CB', 'd': 'CB', 'ɡ': 'CB', 'ʧ': 'cs', 'ʤ': 'Cz', 'ɾ': 'r', 'ʔ': 'c'}
def levels(a):
    w = np.hanning(288); n = len(a) // HOP; p = np.pad(a, 200); X = np.abs(np.fft.rfft(np.stack([p[i * HOP + 200 - 144 + 60:][:288] for i in range(n)]) * w, 512)) ** 2 / 288; F = np.fft.rfftfreq(512, 1 / FS); B = np.stack([10 * np.log10(X[:, (F >= lo) & (F < hi)].sum(1) / 256 + 1e-11) for lo, hi in [(80, 1000), (1000, 4000), (4000, 11000)]], 1); tot = B.max(1); k = 50; pad = np.pad(tot, k, constant_values=-99); peak = np.array([pad[i:i + 2 * k + 1].max() for i in range(n)]); peak = np.maximum(peak, tot.max() - 14); return np.maximum(B - peak[:, None], -62)
def align(a, ph):                                    # ph: [(sound, from, to)] as the voice model believes -> the same, as it is
    S = []                                           # [sound, nominal length]; stress marks lend their time to the vowel
    lend = 0
    for c, x, y in ph:
        if c in 'ˈˌ': lend += y - x; continue
        if c in ' ,.!?;:—': 
            if S and S[-1][0] == '_': S[-1][1] += y - x
            else: S.append(['_', y - x])
            continue
        S.append([c, y - x + (lend if c in V else 0)]); lend = 0 if c in V else lend
    if S[0][0] != '_': S.insert(0, ['_', .1])
    if S[-1][0] != '_': S.append(['_', .1])
    U = []                                           # the states: a p is two of them
    for i, (c, d) in enumerate(S):
        k = '_' if c == '_' else KIND[c]
        for j, q in enumerate(k): U.append((i, q, d * (1 if len(k) == 1 else .55 if j == 0 else .45), 0 if len(k) == 2 or c == '_' else 6 if q == 'V' else 3))
    B = levels(a); n = len(B); G = 5; m = n // 1; cost = {q: np.concatenate([[0], np.cumsum(sum(.5 * np.minimum(((B[:, j] - mu) / sd) ** 2, 9) for j, (mu, sd) in enumerate(L)) / 3)]) for q, L in LOOK.items()}
    D = np.full(n + 1, 1e9); D[0] = 0; back = []
    for i, q, nom, least in U:
        c = cost[q]; most = min(n, 160 if q == '_' else max(110, int(nom * 340)) if q == 'V' else 45); E = np.full(n + 1, 1e9); P = np.zeros(n + 1, int)
        for d in range(least, most + 1):
            pen = .9 * np.log((d * .005 + .02) / (nom + .02)) ** 2 * (0.15 if q == '_' else 1) ; x = D[:n + 1 - d] + c[d:] - c[:n + 1 - d] + pen; y = E[d:]; w = x < y; y[w] = x[w]; P[d:][w] = d
        back.append(P); D = E
    t = n; cut = []
    for P in reversed(back): d = P[t]; cut.append((t - d, t)); t -= d
    cut = cut[::-1]; out = []
    for (i, q, _, _), (x, y) in zip(U, cut):
        if out and out[-1][3] == i: out[-1][2] = y * .005
        else: out.append([S[i][0], x * .005, y * .005, i])
    return [(c if c != '_' else ',', x, y) for c, x, y, _ in out]
