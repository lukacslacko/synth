# Words -> how they are pronounced, and an open voice (Kokoro-82M, Apache 2.0) saying them, with the time of every sound
import os, json, importlib.util
os.environ.setdefault('HF_HUB_DISABLE_TELEMETRY', '1')
import torch, numpy as np
if not hasattr(torch.jit, 'script'): torch.jit.script = lambda f=None, *a, **k: f if f else (lambda g: g)
from kokoro.model import KModel
from huggingface_hub import hf_hub_download
D = importlib.util.find_spec('misaki').submodule_search_locations[0] + '/data/'
GOLD, SILVER = json.load(open(D + 'us_gold.json')), json.load(open(D + 'us_silver.json'))
FIX = {'the': 'ðə', 'a': 'ə', 'an': 'ən', 'to': 'tu', 'of': 'ʌv', 'i': 'ˈI', "i'm": 'ˈIm', "it's": 'ˈɪts', 'and': 'ænd', 'that': 'ðæt', 'was': 'wʌz', 'for': 'fɔɹ', 'your': 'jɔɹ', 'my': 'mˈI', 'is': 'ɪz'}
FIX.update({'rehearsed': 'ɹɪhˈɜɹst'})
def phon0(w):
    k = w.lower()
    if k in FIX: return FIX[k]
    for q in (k, k.capitalize()):
        for d in (GOLD, SILVER):
            if q in d: v = d[q]; return v if isinstance(v, str) else v['DEFAULT']
    for end, f in ((("'s", 's'), None), (('ies',), 'y'), (('es',), ''), (('s',), '')):
        for e in end:
            if k.endswith(e):
                stem = k[:-len(e)] + (f or '')
                for d in (GOLD, SILVER):
                    if stem in d: p = d[stem]; p = p if isinstance(p, str) else p['DEFAULT']; return p + ('s' if p[-1] in 'ptkfθ' else 'ᵻz' if p[-1] in 'szʃʒʧʤ' else 'z')
    raise KeyError(w)
def phon(w):                                         # the dictionary, and rules for what it lacks: pairs with a hyphen, and the past
    def look(x):
        try: return phon0(x) or None
        except Exception: return None
    p = look(w)
    if p: return p
    if '-' in w: q = [phon(x) for x in w.split('-')]; return ''.join([q[0]] + [x.replace('ˈ', 'ˌ') for x in q[1:]])
    if w in ('treehouse', 'treehouses'): return phon('tree') + phon(w[4:]).replace('ˈ', 'ˌ')
    if w.endswith('ed'):
        for b in (w[:-2], w[:-1], w[:-3] if len(w) > 4 and w[-3] == w[-4] else '', w[:-3] + 'y' if w.endswith('ied') else ''):
            q = look(b) if b else None
            if q: return q + ('ᵻd' if q[-1] in 'td' else 't' if q[-1] in 'pkfsʃʧθ' else 'd')
    if w.endswith('ing'):
        for b in (w[:-3], w[:-3] + 'e'):
            q = look(b)
            if q: return q + 'ɪŋ'
    if w.startswith('un'): return 'ˌʌn' + phon(w[2:])
    if w.startswith('mis'): return 'ˌmɪs' + phon(w[3:])
    if w.startswith('re'): return 'ɹi' + phon(w[2:])
    if w.startswith('over'): return 'ˌOvəɹ' + phon(w[4:])
    raise KeyError(w)

FS = 24000; V = set('AIOWYæɑəiuɔɛɜɪʊʌᵊᵻ'); ONS = {'pɹ','bɹ','tɹ','dɹ','kɹ','ɡɹ','fɹ','θɹ','ʃɹ','pl','bl','kl','ɡl','fl','sl','sp','st','sk','sm','sn','sw','tw','dw','kw','ɡw','θw','spɹ','stɹ','skɹ','spl','skw','hj','kj','mj','fj','pj','bj','vj'}
def syllables(ph):                                  # [(phoneme, a, b)] of one word -> [{on: [...], v: (c, a, b), coda: [...], stress}]
    seq, st, t0 = [], 0, None
    for c, a, b in ph:
        if c in 'ˈˌ': st = 2 if c == 'ˈ' else 1; t0 = a; continue
        seq.append([c, a if t0 is None or c not in V else t0, b, st if c in V else 0]); 
        if c in V: st = 0
        t0 = None
    vi = [i for i, x in enumerate(seq) if x[0] in V]; out = []
    for k, i in enumerate(vi):
        lo = vi[k - 1] + 1 if k else 0; cons = seq[lo:i]; n = len(cons)
        if k:                                       # share the consonants between the two vowels: as many as English allows go to the right
            take = 0
            for m in range(1, n + 1):
                cl = ''.join(x[0] for x in cons[n - m:])
                if (m == 1 and cl not in 'ŋʒ') or cl in ONS: take = m
                else: break
            out[-1]['coda'] = cons[:n - take]; cons = cons[n - take:]
        out.append({'on': cons, 'v': seq[i], 'coda': [], 'st': seq[i][3]})
    out[-1]['coda'] = seq[vi[-1] + 1:]; return out

class Say:
    def __init__(self, dev='cpu'): self.m = KModel(repo_id='hexgrad/Kokoro-82M').to(dev).eval(); self.v = {}; self.dev = dev
    def voice(self, name):
        if name not in self.v: self.v[name] = torch.load(hf_hub_download('hexgrad/Kokoro-82M', f'voices/{name}.pt'), weights_only=True).to(self.dev)
        return self.v[name]
    def __call__(self, ps, voice='af_heart', speed=1.0):      # -> audio at 24 kHz, [(phoneme, from, to) in seconds]
        pack = self.voice(voice); out = self.m(ps, pack[min(len(ps), 510) - 1], speed, return_output=True); a = out.audio.cpu().numpy(); d = out.pred_dur.cpu().numpy(); ids = [c for c in ps if c in self.m.vocab]; t = np.concatenate([[0], np.cumsum(d)]) * 600 / 24000; return a, [(c, float(t[i + 1]), float(t[i + 2])) for i, c in enumerate(ids)]
