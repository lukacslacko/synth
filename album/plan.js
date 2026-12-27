// ======================================================================================
// The plan: from one seed to everything an album is before its notes are written.
//
//   recipe   { seed, pins }. Every setting has a value drawn from the seed; pins are the ones a person has fixed by hand
//   arc      a story of seven to ten stations, each with an energy, a light, a harshness, a depth and a brokenness
//   theme    one tune (tune.js). The whole album is made of it, and also shaped by it: the keys and the lengths of the tracks
//            follow its notes, so the album is the theme played once, very slowly
//   home     one point on the map of styles where the album lives. The story moves the tracks around it, in short steps
//   route    where each track sits between (or beyond) two styles of the atlas, each chosen to follow well from the one before
//   form     sections and bars, fitted so that the album lasts exactly as long as it was asked to
//
// Nothing here uses Math.random: every choice comes from a generator seeded with the names of what is being chosen, so
// rerolling one thing leaves all the others alone.
// ======================================================================================
(root => {
const ALBUM = root.ALBUM, { GENES, STYLES, STYLE_IDS, blend } = ALBUM;
const TAU = Math.PI * 2, mod = (a, n) => ((a % n) + n) % n, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), lerp = (a, b, t) => a + (b - a) * t;
const ramp = (x, a, b) => clamp((x - a) / (b - a), 0, 1), sum = a => a.reduce((x, y) => x + y, 0);

// ---------- chance
function hash(str) {
  let a = 0xdeadbeef, b = 0x41c6ce57;
  for (let i = 0; i < str.length; i++) { const ch = str.charCodeAt(i); a = Math.imul(a ^ ch, 2654435761); b = Math.imul(b ^ ch, 1597334677); }
  a = Math.imul(a ^ (a >>> 16), 2246822507) ^ Math.imul(b ^ (b >>> 13), 3266489909);
  return a >>> 0;
}
class Rng {
  constructor(key) { this.a = typeof key === 'number' ? key : hash(key); }
  next() { this.a = this.a + 0x6D2B79F5 | 0; let t = Math.imul(this.a ^ this.a >>> 15, 1 | this.a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; }
  R(a, b) { return a + this.next() * (b - a); }
  int(n) { return Math.floor(this.next() * n); }
  pick(a) { return a[Math.floor(this.next() * a.length)]; }
  chance(p) { return this.next() < p; }
  shuffle(a) { const o = a.slice(); for (let i = o.length - 1; i > 0; i--) { const j = this.int(i + 1), t = o[i]; o[i] = o[j]; o[j] = t; } return o; }
  weigh(m, pow = 1) { const k = Object.keys(m), w = k.map(x => Math.pow(Math.max(0, m[x]), pow)); let x = this.next() * sum(w); for (let i = 0; i < k.length; i++) if ((x -= w[i]) <= 0) return k[i]; return k[k.length - 1]; }
  best(items, score) { let b = null, bs = -Infinity; for (const it of items) { const s = score(it); if (s > bs) { bs = s; b = it; } } return b; }
}
const rng = (...k) => new Rng(k.join('/'));
const code = n => (n >>> 0).toString(36).slice(-5).padStart(5, '0');

// ---------- the settings. auto() is what the seed says; the panel is built from this list
const NOTE = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const pct = v => Math.round(v * 100) + '%', off = v => Math.abs(v) < 0.005 ? '0' : (v > 0 ? '+' : '−') + Math.abs(Math.round(v * 100));
const near0 = w => r => r.R(-w, w);
const PARAMS = [];
let group = '';
const P = (id, label, min, max, step, auto, show, hint) => PARAMS.push({ id, group, label, min, max, step, auto, show, hint });
const SEL = (id, label, options, auto, hint) => PARAMS.push({ id, group, label, options, auto, hint });

group = 'Album';
P('len', 'Length', 8, 180, 1, r => Math.round(36 + 42 * (r.next() + r.next()) / 2), v => v + ' min', 'How long the whole album lasts, to the second.');
P('n', 'Tracks', 2, 30, 1, (r, c) => clamp(Math.round(c.len / r.R(4.7, 7.4)), 2, 26), v => v, 'How many tracks the album is divided into.');
SEL('arc', 'Story', () => Object.keys(ARCS).map(k => [k, ARCS[k].name]), r => r.pick(Object.keys(ARCS)), 'The dramatic curve of the whole album: where it is quiet, where it burns, where it opens.');
P('contrast', 'Contrast', 0, 1.5, 0.01, r => r.R(0.85, 1.2), pct, 'How far apart the quietest and the wildest moments are.');
P('peak', 'Climax at', 0.15, 0.96, 0.01, (r, c) => clamp(Math.round(100 * (arcPeak(c.arc) + r.R(-0.05, 0.05))) / 100, 0.15, 0.96), pct, 'How far into the album the highest point comes.');
P('nested', 'Follow the theme', 0, 1, 0.01, r => r.R(0.55, 1), pct, 'The keys and lengths of the tracks follow the notes of the theme: the album is the theme, played once, very slowly.');
P('gaps', 'Silence between', 0, 1, 0.01, r => r.pick([0.05, 0.15, 0.25, 0.4]), pct, 'At 0 every track flows or mixes into the next. At 100% they stand apart.');
SEL('sing', 'Singing', () => [['none', 'Nobody sings'], ['few', 'In a few songs'], ['half', 'In half of the songs'], ['all', 'In every song that can be sung']], () => 'half', 'A singer with words of her own for every title. Only the tracks that are sung change; the others stay as they are.');

group = 'Theme';
P('notes', 'Notes in a phrase', 3, 9, 1, r => r.pick([4, 4, 5, 5, 6, 6, 7]), v => v, 'How many notes the first phrase has. A phrase is two bars, and the theme grows from it.');
P('breath', 'Rests', 0, 1, 0.01, r => r.R(0.35, 0.9), pct, 'How long the tune breathes between its phrases. Low: it sings on. High: a phrase, a silence, a phrase.');
P('leap', 'Leaps', 0, 1, 0.01, r => r.R(0.15, 0.7), pct, 'Low: the tune moves by step. High: it jumps.');
P('sync', 'Syncopation', 0, 1, 0.01, r => r.R(0.15, 0.8), pct, 'Low: the tune sits on the beat. High: it leans away from it.');
P('span', 'Range', 5, 19, 1, r => 8 + r.int(6), v => v + ' st', 'Distance from the lowest to the highest note, in semitones.');
P('presence', 'Presence', 0, 1, 0.01, r => r.R(0.55, 0.95), pct, 'How often, and how openly, the theme is heard.');
P('mutate', 'Mutation', 0, 1, 0.01, r => r.R(0.4, 0.9), pct, 'How far the theme is bent on its way through the album.');
P('shadow', 'Shadow', 0, 1, 0.01, r => r.R(0.3, 0.85), pct, 'A dark counter-theme made from the theme upside down. It takes over in the harsh places and fights the theme at the climax.');

group = 'Harmony';
SEL('key', 'Home key', () => NOTE.map((n, i) => [String(i), n]), r => String(r.int(12)), 'The key the album leaves from and comes home to.');
P('light', 'Dark to bright', -1, 1, 0.01, near0(0.35), off, 'Moves every track towards darker or brighter scales.');
P('rich', 'Chord richness', -1, 1, 0.01, r => r.R(-0.3, 0.4), off, 'Bare fifths at one end, ninths and elevenths at the other.');
P('move', 'Chord movement', -1, 1, 0.01, r => r.R(-0.3, 0.4), off, 'Low: one chord held for minutes. High: a new chord every bar.');
P('roam', 'Key travel', 0, 1, 0.01, r => r.R(0.35, 0.95), pct, 'How far from home the tracks may modulate.');
P('tuning', 'Strange tunings', 0, 1, 0.01, r => Math.pow(r.next(), 2.6) * 0.65, pct, 'Chance of scales that no piano has: pure ratios, seven equal steps, quarter tones, the overtone series.');

group = 'Styles';
const FIRST = STYLE_IDS.slice(0, 65), LATER = STYLE_IDS.slice(65);      // styles that joined later take their share of the seeds without moving the homes of the others
const homeOf = c => { const r = rng(c.seed, 'home'), k = r.pick(FIRST), S = STYLES[r.chance(LATER.length / STYLE_IDS.length) ? r.pick(LATER) : k]; return [50 + (S.x - 50) * 0.88, 50 + (S.y - 50) * 0.9]; };      // any style may be home, moved in from the edge so that there is room on every side
P('hx', 'Calm to furious', 0, 100, 0.5, (r, c) => Math.round(homeOf(c)[0] * 2) / 2, v => Math.round(v) + '%', 'Where the album is at home on the map, from left to right. Dragging the home mark on the map does the same.');
P('hy', 'Straight to broken', 0, 100, 0.5, (r, c) => Math.round(homeOf(c)[1] * 2) / 2, v => Math.round(v) + '%', 'Where the album is at home on the map, from top to bottom. Dragging the home mark on the map does the same.');
P('reach', 'Reach', 0, 1, 0.01, r => r.R(0.2, 0.45), pct, 'How far from home the story may carry a track. It gets there in short steps, so that one track always leads to the next.');
SEL('route', 'Route', () => [['story', 'Follow the story'], ['two', 'Between two styles'], ['one', 'One home style']], r => r.pick(['story', 'story', 'story', 'two']), 'How the tracks are spread around home. Follow the story: calmer ones to the left, wilder ones to the right. Between two styles: every track is a mix of the same two. One home style: every track is the style nearest to home, coloured by a neighbour.');
P('blend', 'Blend', 0, 1, 0.01, r => r.R(0.35, 1), pct, 'At 0 tracks stay close to one style. At 100% they sit halfway between two.');
P('beyond', 'Push past', 0, 1, 0.01, r => r.R(0.25, 0.9), pct, 'How often, and how far, a track goes past a style instead of towards it.');
P('morph', 'Drift', 0, 1, 0.01, r => r.R(0.15, 0.75), pct, 'How much a track changes style between its first bar and its last.');
P('exag', 'Exaggerate', 0.2, 2, 0.01, r => r.R(0.95, 1.35), pct, 'Below 100% styles fade towards the average of all of them; above, each becomes a caricature of itself.');
P('hard', 'Gentle to brutal', -1, 1, 0.01, r => r.R(-0.3, 0.45), off, 'Makes every track softer or harsher than its style is, wherever it is on the map.');
P('odd', 'Strange ideas', 0, 1, 0.01, r => r.R(0.15, 0.85), pct, 'Chance that a track is built on an unusual idea: bells rung in permutations, a tempo that never stops rising, two clocks at once.');

group = 'Rhythm';
P('tempo', 'Tempo', 0.55, 1.7, 0.01, r => r.R(0.96, 1.05), v => '×' + v.toFixed(2), 'Multiplies the tempo of every track.');
P('pull', 'One pulse', 0, 1, 0.01, r => r.R(0, 0.55), pct, 'Pulls all tracks towards tempos related to a single one, by simple ratios.');
P('swing', 'Swing', -1, 1, 0.01, r => r.R(-0.1, 0.3), off, 'Delays every other sixteenth.');
P('dens', 'Drum density', -1, 1, 0.01, r => r.R(-0.2, 0.3), off, 'Fewer or more hits in every pattern.');
P('human', 'Looseness', 0, 1, 0.01, r => r.R(0.15, 0.6), pct, 'Small deviations in timing and strength.');
P('poly', 'Cross rhythms', 0, 1, 0.01, r => r.R(0.15, 0.75), pct, 'Loops of different lengths running against each other.');
P('meter', 'Odd meters', 0, 1, 0.01, r => Math.pow(r.next(), 1.6) * 0.7, pct, 'Chance of a track in 7/8, 5/4, 3/4 or stranger.');
P('fills', 'Fills', 0, 2, 0.01, r => r.R(0.7, 1.3), pct, 'How often the drummer shows off.');

group = 'Shape';
P('patience', 'Patience', 0, 1, 0.01, r => r.R(0.25, 0.7), pct, 'How long things stay the same before they change.');
P('drama', 'Builds and drops', 0, 1.6, 0.01, r => r.R(0.8, 1.3), pct, 'How much is made of the way into a climax.');
P('hush', 'Depth of quiet', 0, 1, 0.01, r => r.R(0.4, 0.9), pct, 'How empty the quiet passages get.');
P('layers', 'Layers', -1, 1, 0.01, r => r.R(-0.15, 0.3), off, 'Fewer or more things sounding at once.');

group = 'Sound';
P('bright', 'Brightness', -1, 1, 0.01, near0(0.25), off, 'Opens or closes the filters.');
P('drive', 'Drive', -1, 1, 0.01, near0(0.25), off, 'Distortion on drums, bass and acid lines.');
P('space', 'Space', -1, 1, 0.01, r => r.R(-0.2, 0.35), off, 'Dry room or cathedral.');
P('echo', 'Echo', -1, 1, 0.01, r => r.R(-0.2, 0.35), off, 'Delay: how much, and how long it keeps repeating.');
P('width', 'Width', 0, 1.4, 0.01, r => r.R(0.8, 1.1), pct, 'Mono to very wide.');
P('tape', 'Tape age', 0, 1, 0.01, r => Math.pow(r.next(), 2) * 0.6, pct, 'Wow, flutter and dullness, like a worn cassette.');
P('damage', 'Digital damage', 0, 1, 0.01, r => Math.pow(r.next(), 2) * 0.6, pct, 'Fewer bits, stuck samples.');
P('hybrid', 'Crossbreeding', 0, 1, 0.01, r => r.R(0.3, 0.95), pct, 'How strongly the instruments of two styles are bred into new ones.');
P('acid', 'Acid', -1, 1, 0.01, r => r.R(-0.2, 0.4), off, 'Fewer or more squelching bass lines, even where they do not belong.');
P('voices', 'Voices', -1, 1, 0.01, r => r.R(-0.3, 0.4), off, 'Chopped syllables and wordless singing.');
P('texture', 'Weather', -1, 1, 0.01, r => r.R(-0.1, 0.4), off, 'How loud the place is that the album is set in: rain, surf, birds, trains, the hum of a building.');
SEL('climate', 'Where it is', () => Object.keys(ALBUM.CLIMATES).map(k => [k, ALBUM.CLIMATES[k].name]), (r, c) => { const w = {}; for (const k of STYLE_IDS) { const d = onMap(STYLES[k].x - c.hx, STYLES[k].y - c.hy), tex = STYLES[k].c.tex, all = sum(Object.values(tex)); if (d < 22) for (const n in tex) w[n] = (w[n] || 0) + tex[n] / all / (4 + d); } const all = sum(Object.values(w)) || 1; for (const n in w) w[n] /= all; return r.weigh(ALBUM.airOf(w)); }, 'The album takes place somewhere, and every track is another spot there. The styles around home suggest where.');
P('pump', 'Pump', -1, 1, 0.01, near0(0.25), off, 'How far everything ducks under the kick.');
P('low', 'Low end', -1, 1, 0.01, r => r.R(-0.1, 0.25), off, 'Weight of kick and bass.');

const SEEDS = [                                    // the dice behind each part of the work
  ['story', 'Story', 'How the arc is dealt out to the tracks'], ['theme', 'Theme', 'The tune itself'], ['harmony', 'Harmony', 'Chords, keys and scales'],
  ['route', 'Route', 'Which styles each track moves between'], ['shape', 'Shape', 'Sections, builds and transitions'], ['groove', 'Groove', 'Drum and bass patterns'],
  ['sound', 'Sound', 'Instruments and drum kits'], ['weather', 'Weather', 'Where the tracks take place, and what is heard there'], ['detail', 'Detail', 'Fills, ornaments, small variations'], ['words', 'Words', 'Titles, lyrics, and which tracks are sung'],
];
const byId = {}; for (const p of PARAMS) byId[p.id] = p;
const optionsOf = p => p.options();

function resolve(rec) {                            // recipe -> every setting, with the pins laid over what the seed drew
  const c = { seed: String(rec.seed), pins: rec.pins || {}, auto: {}, s: {} };
  for (const p of PARAMS) {
    const a = p.auto(rng(c.seed, 'set', p.id), c); c.auto[p.id] = a; let v = a;
    if (p.id in c.pins) { const x = c.pins[p.id]; if (p.options) { if (optionsOf(p).some(o => o[0] === String(x))) v = String(x); } else if (isFinite(parseFloat(x))) v = clamp(Math.round(parseFloat(x) / p.step) * p.step, p.min, p.max); }
    c[p.id] = v;
  }
  c.n = clamp(c.n, 2, Math.floor(c.len * 2));      // a track of less than half a minute is not a track
  for (const [k] of SEEDS) c.s[k] = c.pins['seed.' + k] !== undefined ? String(c.pins['seed.' + k]) : code(hash(c.seed + '/sub/' + k));
  c.ban = new Set(String(c.pins.ban || '').split(',').filter(x => STYLES[x]));
  if (c.ban.size > STYLE_IDS.length - 2) c.ban = new Set();
  c.t = (i, k) => c.pins['t' + (i + 1) + '.' + k];
  return c;
}

// ---------- stories. name, energy, light (-1..1), harshness, depth, brokenness, relative length
const arc = (name, line, ...st) => ({ name, line, st: st.map(([name, e, l, h, d, c, w]) => ({ name, e, l, h, d, c, w })) });
const ARCS = {
  night: arc('One night', 'From dusk to the first train.', ['Dusk', .12, .3, 0, .8, .3, .7], ['First lights', .42, .2, .05, .5, .25, 1], ['The crowd', .66, .2, .2, .35, .3, 1.1], ['Heat', .8, 0, .4, .3, .2, 1.1], ['The tunnel', .96, -.7, .85, .35, .35, 1.2],
    ['Four in the morning', .14, -.3, .05, .95, .6, .7], ['Second wind', .86, .3, .3, .4, .25, 1.2], ['Grey light', .48, .3, .05, .6, .6, 1], ['The first train', .16, .8, 0, .8, .3, .8]),
  descent: arc('Down and back', 'All the way to the lowest room, and up again by another stair.', ['The threshold', .2, .2, 0, .7, .4, .8], ['Stairs', .5, -.1, .1, .4, .3, 1], ['Lower rooms', .68, -.4, .35, .4, .4, 1], ['No windows', .84, -.7, .6, .35, .3, 1.1], ['The floor', .98, -1, 1, .3, .6, 1.1],
    ['Silence down there', .05, -.8, .2, 1, .6, .7], ['A rope', .38, -.2, .05, .6, .55, .9], ['Climbing', .74, .3, .2, .4, .3, 1.1], ['Daylight', .9, 1, .1, .5, .2, 1.2], ['Afterwards', .12, .7, 0, .8, .3, .8]),
  tide: arc('Three tides', 'It comes in three times, each time further up the beach.', ['Low water', .08, .1, 0, .9, .4, .8], ['The first wave', .56, .3, .1, .45, .3, 1], ['Undertow', .3, -.3, .1, .7, .65, .8], ['The second wave', .76, .1, .35, .4, .4, 1.1], ['Slack water', .14, .2, 0, .9, .5, .7],
    ['The third wave', .97, .4, .6, .4, .3, 1.3], ['What it left', .34, .5, .05, .7, .7, .9], ['Salt', .1, .6, 0, .9, .4, .7]),
  icarus: arc('Too close to the sun', 'A long climb, a short fall, a wide sea.', ['Wax', .14, .1, 0, .6, .5, .7], ['Lift', .48, .4, .05, .4, .3, 1], ['Altitude', .7, .8, .1, .5, .2, 1.1], ['The sun', 1, 1, .35, .4, .2, 1.2], ['Melting', .9, -.2, .9, .4, .9, 1], ['The fall', .58, -.7, .5, .6, .95, .8],
    ['Water', .1, -.5, .1, 1, .5, .8], ['A feather', .05, .6, 0, .9, .3, .6]),
  storm: arc('Storm', 'Two walls of weather with an eye between them.', ['Stillness', .07, 0, 0, .8, .3, .7], ['Wind', .42, -.1, .1, .5, .4, 1], ['The first wall', .86, -.5, .7, .35, .4, 1.1], ['The eye', .1, .9, 0, 1, .3, .7], ['The second wall', 1, -.8, 1, .35, .7, 1.2],
    ['Wreckage', .36, -.3, .3, .6, .95, .9], ['Clearing', .55, .6, .05, .5, .4, 1], ['Blue', .15, 1, 0, .8, .2, .8]),
  chrysalis: arc('Metamorphosis', 'Hunger, a sealed room, and something with wings.', ['Egg', .07, 0, 0, .8, .4, .6], ['Hunger', .56, -.1, .2, .3, .4, 1], ['Skin after skin', .74, -.3, .5, .3, .55, 1.1], ['Sealed', .05, -.2, .05, 1, .4, .7], ['Dissolving', .34, -.4, .35, .7, 1, .9],
    ['A crack', .68, .2, .35, .4, .6, 1], ['Wings', .96, 1, .15, .5, .2, 1.3], ['Air', .32, .9, 0, .8, .3, .9]),
  ember: arc('Burning down', 'It starts at full blaze and learns to be small.', ['Flare', .9, .5, .4, .3, .3, 1], ['Blaze', 1, 0, .8, .3, .4, 1.2], ['Coals', .76, -.3, .45, .4, .25, 1.1], ['Red', .56, -.2, .15, .5, .35, 1], ['Ash', .3, -.4, .1, .7, .8, .9], ['Cold', .08, -.6, .1, 1, .5, .7], ['One spark', .24, .6, 0, .8, .4, .8]),
  mirror: arc('Palindrome', 'The second half is the first half remembered backwards.', ['One', .28, .3, 0, .6, .4, .9], ['Two', .58, .1, .15, .4, .3, 1], ['Three', .86, -.3, .6, .35, .4, 1.1], ['The glass', .1, 0, 0, 1, .5, .7], ['Three, backwards', .92, -.3, .65, .35, .4, 1.1], ['Two, backwards', .55, .2, .1, .4, .3, 1], ['One, backwards', .22, .6, 0, .7, .4, .9]),
  spiral: arc('The same place, higher', 'The same circle three times, faster and further up.', ['Ground', .1, 0, 0, .8, .4, .7], ['A turn', .42, 0, .1, .5, .3, 1], ['Higher', .6, .1, .2, .4, .3, 1], ['The same window', .18, .2, 0, .8, .5, .7], ['Faster', .66, .1, .35, .4, .35, 1], ['Higher still', .84, .2, .5, .35, .3, 1.1],
    ['The window again', .22, .4, 0, .8, .5, .7], ['Out of breath', .9, .2, .7, .35, .5, 1], ['The top', 1, .9, .4, .5, .25, 1.2], ['Looking down', .14, .7, 0, .9, .3, .8]),
  signal: arc('Contact', 'Static, a pattern, an answer.', ['Static', .1, -.3, .3, .8, .8, .6], ['A pattern', .3, -.1, .1, .6, .5, .9], ['Carrier wave', .52, 0, .15, .5, .25, 1], ['The message', .72, .3, .2, .4, .3, 1.1], ['The reply', .88, .7, .2, .45, .2, 1.2], ['Interference', .97, -.5, 1, .35, .95, 1],
    ['Loss of signal', .3, -.5, .3, .8, .8, .8], ['Nothing', .04, -.2, 0, 1, .4, .5], ['An echo', .2, .5, 0, .9, .4, .8]),
  city: arc('Twenty-four hours', 'One day in a large city.', ['Four a.m.', .09, -.2, 0, .9, .4, .7], ['Rush', .62, 0, .3, .3, .75, 1], ['Noon', .7, .7, .1, .3, .3, 1], ['Offices', .46, 0, .1, .3, .5, .9], ['Rain at six', .3, -.2, 0, .7, .75, .9], ['The queue', .64, .1, .2, .4, .3, 1], ['Basement', .97, -.6, .75, .35, .35, 1.3],
    ['Taxi', .34, -.1, 0, .7, .6, .9], ['Four a.m. again', .1, .3, 0, .9, .4, .7]),
  glacier: arc('Very slowly', 'A thousand years of weight, and then the edge.', ['Snow', .05, .4, 0, 1, .3, .8], ['Weight', .14, .1, .05, .9, .4, .9], ['Blue ice', .26, .2, .05, .8, .4, 1], ['An inch a year', .4, 0, .1, .6, .3, 1], ['Grinding', .58, -.4, .4, .5, .4, 1.1], ['The edge', .78, -.2, .5, .45, .3, 1.1],
    ['Calving', 1, .4, .8, .5, .4, 1.3], ['Open water', .16, .8, 0, .9, .3, .9]),
  machine: arc('The machine learns to sing', 'It begins with drills and finds a mistake it likes.', ['Power on', .3, -.5, .4, .4, .2, .8], ['Drill', .66, -.6, .75, .25, .3, 1], ['A fault', .5, -.3, .5, .4, 1, .9], ['It likes the fault', .42, .2, .15, .5, .8, 1], ['Practice', .68, .1, .3, .35, .4, 1], ['Asleep', .07, .1, 0, .9, .4, .6],
    ['Practice again', .8, .3, .3, .4, .3, 1.1], ['Singing', .95, 1, .1, .55, .2, 1.3], ['Night shift', .24, .3, .05, .7, .3, .8]),
};
const arcPeak = k => { const st = ARCS[k].st; let b = 0; st.forEach((s, i) => { if (s.e > st[b].e) b = i; }); return (b + 0.5) / st.length; };

function dealArc(c) {                              // spread the stations over the tracks, with the climax where it was asked for
  const A = ARCS[c.arc].st, S = A.length, N = c.n, r = rng(c.s.story, 'deal'), out = [];
  let top = 0; A.forEach((s, i) => { if (s.e > A[top].e) top = i; });
  let ptop = clamp(Math.floor(c.peak * N), 0, N - 1); if (N > 2 && top > 0 && ptop === 0) ptop = 1; if (N > 2 && top < S - 1 && ptop === N - 1) ptop = N - 2;
  for (let i = 0; i < N; i++) {
    let x = i === ptop ? top : i < ptop ? (ptop ? i / ptop * top : 0) : top + (i - ptop) / Math.max(1, N - 1 - ptop) * (S - 1 - top);
    const k = Math.floor(x + 1e-9), f0 = x - k, f = f0 < 1e-6 ? 0 : 0.5 - 0.5 * Math.cos(Math.PI * f0), a = A[k], b = A[Math.min(S - 1, k + 1)], o = { name: f0 < 0.5 ? a.name : b.name, at: Math.round(x) };
    for (const q of ['e', 'l', 'h', 'd', 'c', 'w']) o[q] = lerp(a[q], b[q], f);
    const j = i === ptop ? 0 : r.R(-0.05, 0.05);
    o.e = clamp(0.52 + (o.e - 0.52) * c.contrast + j, 0.02, 1); o.l = clamp(o.l * (0.5 + 0.5 * c.contrast), -1, 1); o.h = clamp(o.h + c.hard * 0.3 * (o.e > 0.3 ? 1 : 0.3), 0, 1.1); 
    o.peak = i === ptop; out.push(o);
  }
  const names = {}; out.forEach(o => { names[o.name] = (names[o.name] || 0) + 1; });
  const seen = {}; out.forEach(o => { if (names[o.name] > 1) { seen[o.name] = (seen[o.name] || 0) + 1; if (seen[o.name] > 1) o.name += ', ' + ['', '', 'again', 'once more', 'still', 'yet again', 'and on', 'and on', 'and on'][Math.min(8, seen[o.name])]; } });
  return out;
}

// ---------- scales. Everything melodic is a scale index (0 = tonic, 7 = the octave). b is how bright the scale is
const MODES = {
  locrian: [[0, 1, 3, 5, 6, 8, 10], -3], phrygian: [[0, 1, 3, 5, 7, 8, 10], -2], aeolian: [[0, 2, 3, 5, 7, 8, 10], -1], dorian: [[0, 2, 3, 5, 7, 9, 10], 0], mixolydian: [[0, 2, 4, 5, 7, 9, 10], 1], ionian: [[0, 2, 4, 5, 7, 9, 11], 2], lydian: [[0, 2, 4, 6, 7, 9, 11], 3],
  'harmonic minor': [[0, 2, 3, 5, 7, 8, 11], -1.35], 'Phrygian dominant': [[0, 1, 4, 5, 7, 8, 10], -2.2], 'Hungarian minor': [[0, 2, 3, 6, 7, 8, 11], -1.75], 'double harmonic': [[0, 1, 4, 5, 7, 8, 11], -2.35], 'melodic minor': [[0, 2, 3, 5, 7, 9, 11], 0.35], 'Lydian dominant': [[0, 2, 4, 6, 7, 9, 10], 1.6],
};
const PURE = { 0: 0, 1: 1.117, 2: 2.039, 3: 3.156, 4: 3.863, 5: 4.98, 6: 5.902, 7: 7.02, 8: 8.137, 9: 8.844, 10: 9.96, 11: 10.883 };
const ALIEN = {                                    // scales that no piano has
  'seven equal steps': [[0, 1.714, 3.429, 5.143, 6.857, 8.571, 10.286], -0.5], 'neutral thirds': [[0, 2, 3.5, 5, 7, 9, 10.5], 0.4], 'three-quarter tones': [[0, 1.5, 3, 5, 7, 8, 10], -1.6],
  'overtones 8 to 14': [[0, 2.04, 3.86, 5.51, 7.02, 8.41, 9.69], 1.4], 'pelog': [[0, 1.2, 2.7, 5.4, 6.7, 7.85, 9.5], -2],
};
const semi = (sc, idx, ch) => { const k = mod(idx, 7); return sc[k] + 12 * Math.floor(idx / 7) + (ch && ch.maj && k === 6 ? 1 : 0); };
const inChord = (idx, ch) => { const k = mod(idx - ch.deg, 7); return k === 0 || k === 2 || k === 4; };
const snap = (idx, ch) => { for (const d of [0, -1, 1, -2, 2]) if (inChord(idx + d, ch)) return idx + d; return idx; };
const fold = (m, lo) => lo + mod(m - lo, 12);

function modeFor(c, i, md, r, wantAlien, alienName, joy = 0) {
  const pin = c.t(i, 'mode');
  if (pin && (MODES[pin] || ALIEN[pin])) { const m = (MODES[pin] || ALIEN[pin]); return { name: pin, sc: m[0], b: m[1], alien: !!ALIEN[pin] }; }
  if (wantAlien) return { name: alienName, sc: ALIEN[alienName][0], b: ALIEN[alienName][1], alien: true };
  const exotic = ['harmonic minor', 'Phrygian dominant', 'Hungarian minor', 'double harmonic', 'melodic minor', 'Lydian dominant'];
  const name = r.best(Object.keys(MODES), k => -Math.abs(MODES[k][1] - md) - (exotic.includes(k) ? 0.4 + 2 * joy : 0) - (k === 'locrian' ? 1.3 + joy : k === 'phrygian' || k === 'lydian' ? 1.1 * joy : 0) + r.R(0, 0.9));
  return { name, sc: MODES[name][0], b: MODES[name][1], alien: false };
}

// ---------- harmony: for a given tune, find the chord loops that carry it. A beam search over the chords of the scale, with a head start for the
// loops that generations of songs have found to work, and for the chords the tune had in mind
const LOOPS = { minor: ['0526', '0626', '0265', '0656', '0654', '5600', '5602', '0362', '0356', '0536', '0563', '0056', '0566', '5264', '0346', '3560', '0465', '5634'], major: ['0453', '0534', '5304', '3405', '0345', '0354', '0304', '3450', '5345', '0533', '3054', '1453', '0513', '0634'] };
function progressions(r, line, sc, slots, o = {}) {
  const triad = d => { const th = semi(sc, d + 2) - semi(sc, d), fi = semi(sc, d + 4) - semi(sc, d); return { th, fi, dim: fi < 6.55, aug: fi > 7.45, maj: th > 3.6 }; };
  const chords = [0, 1, 2, 3, 4, 5, 6].map(deg => ({ deg, maj: false })); if (sc[6] < 10.2 && sc[6] > 9.8 && !triad(4).maj && sc[1] > 1.5) chords.push({ deg: 4, maj: true });
  const per = line.bars * 16 / slots, fit = chords.map(ch => Array.from({ length: slots }, (_, k) => {
    let v = 0, w = 0; for (const e of line.ev) { const a = Math.max(e.s, k * per), b = Math.min(e.s + e.len, (k + 1) * per); if (b <= a) continue; const g = (b - a) * (e.strong ? 1.6 : 1), rel = mod(e.idx - ch.deg, 7), clash = [0, 2, 4].some(t => { const x = mod(semi(sc, e.idx) - semi(sc, ch.deg + t, ch), 12); return x > 0.4 && x < 1.3; });
      v += g * (rel === 0 ? 1 : rel === 2 || rel === 4 ? 0.92 : rel === 6 ? 0.3 : rel === 1 ? 0.12 : rel === 5 ? 0 : -0.15) - (clash ? g * 0.55 : 0); w += g; }
    return w ? v / w : 0.3; }));
  const color = chords.map(ch => { const t = triad(ch.deg); return (t.dim && !ch.maj ? -1.1 : 0) + (t.aug ? -0.9 : 0) + (ch.maj ? -0.25 : 0) + (ch.deg === 0 ? 0.12 : 0) + (o.light || 0) * (t.maj ? 0.3 : -0.1); });
  const moveW = [-0.45, 0.22, 0.12, 0.36, 0.2, 0.32, 0.26], move = (a, b) => moveW[mod(b.deg - a.deg, 7)] + (a.maj && b.deg !== 0 && b.deg !== 5 ? -0.6 : 0);
  let beam = chords.map((ch, i) => ({ p: [i], v: fit[i][0] * 1.5 + color[i] + (ch.deg === 0 ? 0.55 : ch.deg === 5 || ch.deg === 3 ? 0.1 : -0.25) - (ch.maj ? 1 : 0) + r.R(0, 0.35) }));
  const known = slots >= 4 ? LOOPS[sc[2] > 3.4 ? 'major' : 'minor'] : [], had = o.plan ? Array.from({ length: slots }, (_, k) => { const b = Math.floor(k * 8 / slots); return o.plan.plan[o.plan.slow ? (b >> 1) % 4 : b % 4]; }) : null;
  const bonus = p => { const d = p.map(i => chords[i].deg), four = slots === 8 ? d.every((x, i) => x === d[i % 4]) || d.every((x, i) => x === d[i - i % 2]) : true, s = (slots === 8 && !d.every((x, i) => x === d[i % 4]) ? d.filter((_, i) => i % 2 === 0) : d.slice(0, 4)).join(''); return (four && known.includes(s) ? 0.55 + 2.4 * (o.joy || 0) : 0) + (had && had.every((x, i) => x === d[i]) ? 0.7 : 0); };
  for (let k = 1; k < slots; k++) {
    const nx = []; for (const b of beam) chords.forEach((ch, i) => { let v = b.v + fit[i][k] * 1.5 + color[i] + move(chords[b.p[k - 1]], ch) + r.R(0, 0.25); if (slots === 8 && k >= 4 && b.p[k - 4] === i) v += 0.22; if (k === slots - 1) v += move(ch, chords[b.p[0]]) * 1.2 + (ch.deg === 0 ? -0.5 : 0) - (ch.maj ? 0 : 0) + (ch.maj ? 0.35 : 0); else if (ch.maj) v -= 0.35; nx.push({ p: [...b.p, i], v }); });
    nx.sort((x, y) => y.v - x.v); beam = nx.slice(0, 90);
  }
  // the known loops, and the tune's own chords, are always among the candidates, even where the search has passed them by
  const rate = p => { let v = fit[p[0]][0] * 1.5 + color[p[0]] + (chords[p[0]].deg === 0 ? 0.55 : chords[p[0]].deg === 5 || chords[p[0]].deg === 3 ? 0.1 : -0.25); for (let k = 1; k < slots; k++) v += fit[p[k]][k] * 1.5 + color[p[k]] + move(chords[p[k - 1]], chords[p[k]]) + (slots === 8 && k >= 4 && p[k - 4] === p[k] ? 0.22 : 0); return v + move(chords[p[slots - 1]], chords[p[0]]) * 1.2 + (chords[p[slots - 1]].deg === 0 ? -0.5 : 0); };
  const ways = known.flatMap(s => { const d = [...s].map(Number); return slots === 8 ? [[...d, ...d], d.flatMap(x => [x, x])] : [d]; }); if (had) ways.push(had); const there = new Set(beam.map(b => b.p.join())); for (const p of ways) if (!there.has(p.join())) { there.add(p.join()); beam.push({ p, v: rate(p) + r.R(0, 0.3) }); } for (const b of beam) b.v += bonus(b.p);
  const seen = new Set((o.avoid || []).map(p => p.join())), out = [];
  for (const b of beam) { const key = b.p.map(i => chords[i].deg + (chords[i].maj ? 'M' : '')); const penal = seen.has(key.join()); if (new Set(b.p).size < Math.min(slots, 3) - (slots > 2 ? 1 : 0)) continue; out.push({ ch: b.p.map(i => chords[i]), key, v: b.v - (penal ? 1.5 : 0) }); }
  out.sort((x, y) => y.v - x.v); return out;
}
const eight = (ch, slots) => Array.from({ length: 8 }, (_, b) => ch[Math.floor(b * slots / 8) % ch.length]);
function tension(sc) {                             // where a build stands before it falls home
  const last = sc[1] < 1.6 ? { deg: 1, maj: false } : sc[6] > 10.6 || !(sc[6] > 9.8 && sc[6] < 10.2) || semi(sc, 6) - semi(sc, 4) > 3.6 ? { deg: 4, maj: false } : { deg: 4, maj: true };
  return last;
}

// ---------- how the theme shows itself. e, h: the energy and harshness it suits; pos: 0 opening, 1 before the climax, 2 the climax, 3 after, 4 the end
const TREATS = {
  germ:     { name: 'First notes only', say: 'only the first notes of the theme, far away', e: 0.15, h: 0, pos: [0, 4], open: 0.35 },
  bells:    { name: 'As slow bells', say: 'the theme as bells, four times slower', e: 0.12, h: 0, pos: [0, 3, 4], open: 0.6 },
  hum:      { name: 'Sung softly', say: 'the whole theme, sung softly', e: 0.3, h: 0, pos: [0, 1, 3, 4], open: 0.8 },
  bass:     { name: 'Hidden in the bass', say: 'the theme hidden in the bass line', e: 0.6, h: 0.3, pos: [1, 3], open: 0.4, need: ['bas', 0.6] },
  acid:     { name: 'Dissolved in acid', say: 'the theme dissolved into the acid line', e: 0.75, h: 0.45, pos: [1, 2, 3], open: 0.45, need: ['acd', 0.3] },
  arp:      { name: 'Scattered in the arpeggio', say: 'the theme scattered through the arpeggio', e: 0.5, h: 0.1, pos: [1, 3], open: 0.5, need: ['arp', 0.3] },
  full:     { name: 'In full', say: 'the theme stated in full', e: 0.72, h: 0.2, pos: [1, 3], open: 1, need: ['led', 0.35] },
  anthem:   { name: 'As an anthem', say: 'the theme in full, harmonised, at full height', e: 0.92, h: 0.25, pos: [2], open: 1.2, need: ['led', 0.3] },
  inverted: { name: 'Upside down', say: 'the theme upside down', e: 0.6, h: 0.35, pos: [1, 3], open: 0.8 },
  retro:    { name: 'Backwards', say: 'the notes of the theme backwards, in its own rhythm', e: 0.4, h: 0.1, pos: [3, 4], open: 0.7 },
  bones:    { name: 'Its bare bones', say: 'the few long notes that hold the theme up', e: 0.36, h: 0.05, pos: [0, 1, 3, 4], open: 0.75 },
  trade:    { name: 'Question and answer', say: 'two instruments sharing the theme, one asking and one answering', e: 0.56, h: 0.15, pos: [1, 3], open: 0.95, need: ['led', 0.3] },
  slow:     { name: 'As harmony', say: 'the theme stretched until it becomes the harmony', e: 0.25, h: 0.05, pos: [0, 3, 4], open: 0.5 },
  shards:   { name: 'In pieces', say: 'the theme in pieces, with silence between them', e: 0.55, h: 0.4, pos: [1, 3], open: 0.6 },
  shadow:   { name: 'Replaced by its shadow', say: 'the shadow in the place of the theme', e: 0.88, h: 0.85, pos: [1, 2], open: 0.8 },
  duel:     { name: 'Against its shadow', say: 'the theme and its shadow fighting over the same bars', e: 0.94, h: 0.65, pos: [2, 1], open: 1 },
  drums:    { name: 'Handed to the drums', say: 'the theme handed to the drums, which know its tune', e: 0.62, h: 0.35, pos: [1, 3], open: 0.5, need: ['prc', 0.25] },
  ghost:    { name: 'Rhythm only', say: 'only the rhythm of the theme, its notes gone', e: 0.55, h: 0.25, pos: [1, 3], open: 0.3 },
};

// ---------- unusual ideas a track can be built on. fit(tr) says how well one suits a track
const beat = t => t.g.kick > 0.45 && t.e > 0.3, calm = t => t.e < 0.45, PARTY = { pause: 1.2, accel: 0.7, memory: 0.3, canon: 0.2, halving: 0.2 };      // what can happen to a party without ending it
const IDEAS = {
  phase:     { name: 'Phasing', say: 'two copies of the motif start together and slip apart by a sixteenth at a time until they meet again', fit: t => 0.6 + t.g.arp * 0.7 - t.h * 0.6 },
  canon:     { name: 'Canon', say: 'the theme follows itself, a few beats behind', fit: t => 0.6 + t.g.led * 0.5 - t.h * 0.3 },
  accrete:   { name: 'One note more', say: 'the theme starts as a single note and gains another each time round', fit: t => 0.8 - t.h * 0.3 + (t.i === 0 ? 0.5 : 0) },
  erode:     { name: 'One note fewer', say: 'the theme loses a note each time round, until only its rests are left', fit: t => 0.6 + (t.pos >= 3 ? 0.8 : 0) - t.h * 0.3 },
  accel:     { name: 'Never the same speed', say: 'the tempo climbs from the first bar to the last', fit: t => (beat(t) ? 0.8 : 0.1) + (t.pos === 1 ? 0.3 : 0) },
  ringing:   { name: 'Change ringing', say: 'bells ring the notes of the theme in every order, as church ringers do', fit: t => (calm(t) ? 1.1 : 0.35) - t.h },
  automaton: { name: 'Cellular automaton', say: 'the hats and percussion grow by a rule, each bar the child of the one before, from the rhythm of the theme', fit: t => (beat(t) ? 0.8 : 0) + t.g.prc * 0.3 },
  morse:     { name: 'Morse', say: 'a high tone taps out the title of the track in Morse code', fit: t => 0.55 + (t.h < 0.6 ? 0.2 : 0) },
  mirror:    { name: 'Palindrome', say: 'the second half plays the first half backwards', fit: t => t.pos === 2 ? -0.6 : 1.1 },
  fib:       { name: 'Fibonacci bars', say: 'its sections last 3, 5, 8, 13 and 21 bars', fit: t => 0.6 + (calm(t) ? 0.2 : 0) },
  cross:     { name: 'Three, five, seven', say: 'loops of three, five and seven steps turn against the beat', fit: t => (beat(t) ? 0.9 : 0.3) },
  shepard:   { name: 'Endless stair', say: 'a line that climbs for ever and never gets higher', fit: t => 0.6 + t.g.arp * 0.3 + (t.pos === 1 ? 0.2 : 0) },
  stuck:     { name: 'Stuck record', say: 'the needle sticks, and the bar repeats its own first beats', fit: t => 0.4 + t.g.stu * 0.7 },
  vertical:  { name: 'All at once', say: 'every note of the theme sounded together, as one chord', fit: t => calm(t) ? 1 : 0.2 },
  overtones: { name: 'One string', say: 'every pitch is an overtone of a single low note', fit: t => (calm(t) ? 0.9 : 0.4) },
  breath:    { name: 'Breathing tempo', say: 'the tempo breathes in and out', fit: t => (calm(t) ? 0.9 : 0.35) - t.h * 0.3 },
  hocket:    { name: 'Hocket', say: 'three voices share the theme, one note each', fit: t => 0.6 + t.g.led * 0.3 },
  negative:  { name: 'The holes', say: 'the drums stay silent exactly where the theme would sound', fit: t => (beat(t) ? 0.8 : 0) },
  clocks:    { name: 'Two clocks', say: 'one layer runs four beats against everyone else’s three', fit: t => 0.7 },
  tides:     { name: 'Tides', say: 'layers rise and fall every 5, 7 and 11 bars and never agree', fit: t => 0.7 + (calm(t) ? 0.3 : 0) },
  memory:    { name: 'A memory', say: 'an earlier track is heard through the wall', fit: t => t.i > 1 ? 0.75 + (calm(t) ? 0.5 : 0) : -9 },
  halving:   { name: 'Halving', say: 'each section is half as long as the one before', fit: t => (beat(t) ? 0.7 : 0) + t.h * 0.2 },
  pause:     { name: 'General pause', say: 'at its height everything stops for one bar', fit: t => (beat(t) ? 0.75 : 0) + (t.pos === 2 ? 0.2 : 0) },
  pedal:     { name: 'One bass note', say: 'the bass never leaves its first note, whatever the chords do', fit: t => 1.1 },
};

// ---------- form: sections with a kind, a length in bars and an intensity, fitted to a number of bars
const sec = (k, bars, I, o) => ({ k, bars: Math.max(1, Math.round(bars)), I, ...o });
const beaten = g => Math.max(g.kick, g.brk || 0) > 0.3;
function formKind(c, t, r) {
  const pin = c.t(t.i, 'form'); if (pin && FORMS[pin]) return pin;
  const w = { ...t.mix.c.form }, beat = beaten(t.g), calm = t.mix.calm; if (calm) { w.swell = (w.swell || 0) + 0.9 * calm; for (const k of ['club', 'strobe', 'asc']) if (w[k]) w[k] *= 1 - calm; } if (w.club) w.club *= 0.4 + c.drama * 0.6; if (beat) w.club = (w.club || 0) + 0.3 * c.drama * ramp(t.e, 0.35, 0.8); for (const k in w) w[k] *= r.R(0.6, 1.4);
  if (t.g.joy > 0.5 && t.n === 16) w.go = (w.go || 0) + 0.5 * t.g.joy;
  if (t.peak && beat && c.drama > 0.1) return r.weigh({ go: (w.go || 0) * 1.3, club: 0.6 * (1 - 0.7 * Math.min(1, t.g.joy)) + (w.club || 0), strobe: (w.strobe || 0) + 0.35 * ramp(t.g.hrd, 0.4, 0.9), asc: 0.2 + (w.asc || 0) }, 1.5);      // the height of the album is a climb and a drop, whatever its style is used to
  return r.weigh(w, 1.5);
}
// lift: whether a form that could do without a climax has one
const FORMS = {
  club(B, N, g, r) {                               // groove, breakdown, build, drop: once, twice or three times, each higher
    const cyc = N < B * 5.6 ? 1 : N < B * 12.5 ? 2 : 3, F = [sec('intro', B, 0.32)], bl = B >= 16 ? 8 : 4;
    for (let c = 0; c < cyc; c++) { const last = c === cyc - 1, p = cyc === 1 ? 1 : lerp(0.8, 1, c / (cyc - 1));
      if (c === 0 || r.chance(0.65)) F.push(sec('groove', B, 0.56 + 0.06 * c)); F.push(sec('break', last ? B * 1.5 : B, 0.16 + 0.05 * c), sec('build', last ? bl * 2 : bl, 0.75, { amt: last ? 1 : 0.7 }), sec('drop', B, 0.9 * p, { amt: p }), sec('drop', B, p, { second: true, amt: p })); }
    F.push(sec('outro', B, 0.36)); return F;
  },
  hyp(B, N, g, r, lift) {                          // one groove, changed so slowly that the changes are the music. With a lift, the last time it empties out it does not just come back
    const m = clamp(Math.round(N / B) - (lift ? 1 : 0), 4, 18), top = lift ? clamp(Math.round(m * r.R(0.58, 0.76)), 2, m - 2) : -1, shape = r.pick(['rise', 'arch', 'wave', 'plateau']), F = [];
    for (let j = 0; j < m; j++) { const x = j / (m - 1), y = shape === 'rise' ? 0.35 + 0.6 * x : shape === 'arch' ? 0.35 + 0.6 * Math.sin(Math.PI * Math.min(1, x * 0.85 + 0.08)) : shape === 'wave' ? 0.6 + 0.28 * Math.sin(TAU * (x * 1.5 - 0.2)) + 0.12 * x : 0.45 + 0.4 * ramp(x, 0, 0.35);
      const hole = m > 5 && (j === Math.round(m * 0.45) || (m > 9 && j === Math.round(m * 0.76)));
      if (j === top) F.push(sec('void', B / 2, 0.22), sec('build', B >= 16 ? 8 : 4, 0.72, { amt: 0.8 }), sec('drop', B, clamp(y + 0.2, 0.8, 1), { amt: 0.9 })); else F.push(j === 0 ? sec('intro', B, 0.3) : j === m - 1 ? sec('outro', B, 0.35) : hole && (top < 0 || top - j > 2) ? sec('void', B / 2, 0.25) : sec('groove', B, clamp(y, 0.3, 0.97))); }
    return F;
  },
  swell(B, N, g, r) {                              // no beat to hang on to: long shapes that overlap
    const m = clamp(Math.round(N / Math.max(8, B * 0.6)), 3, 9), top = r.R(0.45, 0.75), F = [];
    for (let j = 0; j < m; j++) { const x = (j + 0.5) / m, y = x < top ? x / top : (1 - x) / (1 - top); F.push(sec('drift', N / m, 0.2 + 0.75 * Math.pow(y, 0.8))); }
    const faces = r.shuffle(['tune', 'chords', 'arp', 'low', 'bells', 'bare']); F.forEach((s, j) => { s.face = j === 0 ? 'bare' : Math.abs((j + 0.5) / m - top) < 0.5 / m ? 'all' : j === m - 1 ? 'tune' : faces[j % 6]; }); return F;
  },
  song(B, N, g, r, lift) {
    const F = [sec('intro', B / 2, 0.3), sec('verse', B, 0.5), sec('chorus', B, 0.82)]; if (N > B * 5) F.push(sec('verse', B, 0.55), sec('chorus', B, 0.88)); if (N > B * 9) F.push(sec('groove', B, 0.6), sec('chorus', B, 0.85));
    F.push(sec('break', B, 0.2), ...(lift ? [sec('build', 4, 0.7, { amt: 0.7 })] : []), sec('chorus', B * 1.5, 1, { second: true, amt: 0.8 }), sec('outro', B / 2, 0.3)); return F;
  },
  thru(B, N, g, r, lift) {                         // never the same thing twice
    const m = clamp(Math.round(N / (B * 0.8)), 4, 16), F = [], kinds = ['verse', 'drift', 'groove', 'drop', 'void', 'chorus', 'groove']; let last = '';
    for (let j = 0; j < m; j++) { const x = j / (m - 1); let k = j === 0 ? 'intro' : j === m - 1 ? 'outro' : Math.abs(x - 0.78) < 0.5 / m ? 'drop' : r.pick(kinds.filter(y => y !== last)); last = k; if (lift && k === 'drop' && Math.abs(x - 0.78) < 0.5 / m) F.push(sec('build', B >= 16 ? 8 : 4, 0.75, { amt: 0.85 })); F.push(sec(k, B * r.pick([0.5, 0.75, 1, 1, 1.25]), k === 'drop' ? 0.95 : k === 'void' || k === 'drift' ? r.R(0.15, 0.4) : clamp(0.4 + 0.5 * x + r.R(-0.15, 0.15), 0.25, 0.95))); }
    return F;
  },
  asc(B, N, g, r) {                                // one long climb, a held breath, the top, and away
    const m = clamp(Math.round(N / B) - 2, 3, 14), F = []; for (let j = 0; j < m; j++) { const x = j / m; if (m > 5 && j === Math.round(m * 0.68)) F.push(sec('void', B / 2, 0.3)); F.push(sec(j === 0 ? 'intro' : 'groove', B, 0.14 + 0.72 * Math.pow(x, 1.1))); }
    F.push(sec('build', B >= 16 ? 8 : 4, 0.85, { amt: 0.9 }), sec('drop', B, 1, { amt: 1 }), sec('drop', B / 2, 1, { second: true, amt: 1 }), sec('outro', B / 2, 0.22)); return F;
  },
  go(B, N, g, r) {                                 // no patience at all: the first drop inside a minute, a verse to catch your breath, and up again, each round higher
    const o = r.pick(['tease', 'tease', 'cold', 'straight']), F = o === 'cold' ? [sec('break', 8, 0.34, { cold: true }), sec('build', 4, 0.75, { amt: 0.8 }), sec('drop', 16, 0.88, { amt: 0.85 })] : o === 'straight' ? [sec('intro', 8, 0.5), sec('groove', 8, 0.62), sec('build', 4, 0.75, { amt: 0.8 }), sec('drop', 16, 0.88, { amt: 0.85 })] : [sec('intro', 8, 0.45), sec('groove', 8, 0.6), sec('break', 8, 0.3), sec('build', r.pick([4, 8]), 0.78, { amt: 0.85 }), sec('drop', 16, 0.9, { amt: 0.88 })];
    const end = [sec('verse', 8, 0.62), sec('break', 16, 0.24), sec('build', 8, 0.95, { amt: 1 }), sec('drop', 16, 0.97, { amt: 1 }), sec('drop', 16, 1, { second: true, amt: 1, top: true }), sec('outro', 8, 0.42)], have = () => sum(F.map(s => s.bars)) + sum(end.map(s => s.bars));
    const rounds = [() => [sec('verse', 16, 0.62), sec('break', 8, 0.28), sec('build', 4, 0.8, { amt: 0.88 }), sec('drop', 16, 0.94, { amt: 0.92 })], () => [sec('groove', 8, 0.64), sec('break', 16, 0.24), sec('build', 8, 0.85, { amt: 0.92 }), sec('drop', 16, 0.94, { second: true, amt: 0.94 })], () => [sec('verse', 16, 0.64), sec('void', 2, 0.3), sec('drop', 16, 0.93, { second: true, amt: 0.9 })]]; let j = r.int(3);
    while (have() < N - 22 && F.length < 40) F.push(...rounds[j++ % 3]()); return [...F, ...end];
  },
  strobe(B, N, g, r) {                             // loud and empty cut against each other, in waves, each wave cut finer than the last
    const F = [sec('intro', B / 2, 0.42), sec('groove', B, 0.62)], waves = N > B * 13 ? 3 : N > B * 7 ? 2 : 1;
    for (let w = 0; w < waves; w++) { const cuts = 2 + w; for (let j = 0; j < cuts; j++) F.push(sec('drop', Math.max(4, B * r.pick([1, 1, 1.5]) / (w + 1)), clamp(0.76 + 0.08 * w + 0.03 * j, 0, 0.96), { second: j % 2 === 1, amt: 0.8 }), j === cuts - 1 ? sec('break', B, 0.18) : sec('void', Math.max(2, B / 4 / (w + 1)), 0.24)); }
    F.push(sec('build', B >= 16 ? 8 : 4, 0.9, { amt: 1 }), sec('drop', B, 0.97, { amt: 1 }), sec('drop', B, 1, { second: true, amt: 1 }), sec('outro', B / 4, 0.4)); return F;
  },
};
const FORM_NAMES = { club: 'Builds and drops', hyp: 'Hypnotic', swell: 'Swells', song: 'Song', thru: 'Always new', asc: 'One long climb', strobe: 'Cut-up', go: 'Go, go, go' };
const FLEX = { intro: [4, 32, 1], groove: [4, 64, 3], break: [4, 48, 2], build: [4, 16, 0.2], drop: [4, 48, 2], outro: [4, 24, 1], drift: [4, 40, 3], verse: [4, 32, 2], chorus: [4, 32, 2], void: [2, 16, 0.6] };
const WORTH = { void: 0, groove: 1, verse: 1, drift: 2, break: 2, intro: 4, build: 5, outro: 6, chorus: 7, drop: 7 }, worth = s => s.second && s.k === 'drop' ? 3 : WORTH[s.k] + s.I;
function fitForm(F, N, unit = 4) {                 // stretch or squeeze to N bars, in whole phrases
  // a track longer than its form can stretch goes round again, more quietly the first times; a very short one gives up its least important sections
  for (let g = 0; g < 9 && sum(F.map(s => FLEX[s.k][1])) < N * 1.05; g++) { const mid = F.slice(1, -1).map(s => ({ ...s, I: s.I * 0.93 })); if (mid.length) F.splice(1, 0, ...mid); else break; }
  while (F.length > 1 && sum(F.map(s => FLEX[s.k][0])) > N) F.splice(F.reduce((b, s, i) => worth(s) < worth(F[b]) - 1e-9 ? i : b, 0), 1);
  const total = sum(F.map(s => s.bars)), k = N / total;
  for (const s of F) { const [lo, hi, fx] = FLEX[s.k], want = s.bars * lerp(1, k, Math.min(1, fx)); s.want = want; s.bars = clamp(Math.round(want / unit) * unit, Math.max(lo, Math.min(unit, hi)), hi); }
  for (let guard = 0; guard < 200; guard++) { const d = N - sum(F.map(s => s.bars)); if (Math.abs(d) <= unit / 2) break; const u = Math.sign(d) * unit; let b = null, bs = -1e9; for (const s of F) { const [lo, hi, fx] = FLEX[s.k], nb = s.bars + u; if (nb < lo || nb > hi || fx < 0.5) continue; const v = -Math.abs(nb - s.want) / s.want; if (v > bs) { bs = v; b = s; } } if (!b) break; b.bars += u; }
  return F;
}
const FIB = [1, 2, 3, 5, 8, 13, 21, 34];
function makeForm(tr, N, c) {
  const r = rng(tr.key('shape'), 'form'), g = tr.g, kind = tr.form, barSec = tr.n * 15 / tr.bpm; const party = ramp(g.joy, 0.3, 0.8); let B0 = clamp(g.blk * lerp(1, 0.6, party), 6, 48); while (B0 * barSec < 13) B0 *= 2; while (kind !== 'swell' && B0 * barSec > lerp(66, 34, party) && B0 > 8) B0 /= 2;      // patience is felt in seconds, not in bars
  const B = [8, 12, 16, 24, 32, 40].reduce((a, b) => Math.abs(b - B0) < Math.abs(a - B0) ? b : a);
  let F;
  if (tr.idea === 'halving' && N >= 44) { F = []; const rounds = Math.max(1, Math.round(N / 230)); F.push(sec('intro', 8, 0.35)); for (let q = 0; q < rounds; q++) { let b = clamp(Math.pow(2, Math.floor(Math.log2(N / rounds / 2.6))), 8, 64), j = 0; while (b >= 1) { F.push(sec(j % 2 ? 'drop' : 'groove', b, clamp(0.5 + 0.08 * j, 0, 0.95), { amt: 0.8, cutup: b <= 4 })); b = b / 2; j++; } F.push(sec('drop', 16, q === rounds - 1 ? 1 : 0.9, { second: true, amt: 1 })); } F.push(sec('outro', 8, 0.35)); const d = N - sum(F.map(s => s.bars)); if (d >= 4) { const e = Math.round(d / 4) * 4; F.splice(1, 0, sec('groove', Math.min(e, 64), 0.45)); } return F; }
  const lift = beaten(g) && rng(tr.key('shape'), 'lift').chance(clamp(c.drama * (0.3 + 0.7 * tr.e) * (0.6 + 0.8 * g.drp), 0, 0.95));
  F = FORMS[kind](B, N, g, r, lift);
  if (tr.idea === 'mirror') { const half = fitForm(F.slice(0, Math.ceil(F.length / 2)).filter(s => s.k !== 'outro'), Math.max(8, N / 2 - 2)), back = half.slice().reverse().map(s => ({ ...s, back: true, k: s.k === 'intro' ? 'outro' : s.k === 'build' ? 'verse' : s.k })); return [...half, sec('void', 4, 0.12, { glass: true }), ...back]; }
  fitForm(F, N); if (g.joy > 0.5 && kind !== 'swell') { const top = F.filter(s => s.k === 'drop' || s.k === 'chorus').pop(), z = rng(tr.key('shape'), 'gear'); if (top && F.length > 6 && z.chance(0.5 * g.joy)) { let on = false; for (const s of F) { if (s === top) on = true; if (on && s.k !== 'outro') s.lift = 2; } if (z.chance(0.5)) for (const s of F) if (s.lift) s.lift = 1; F[F.length - 1].lift = top.lift; } }      // the oldest trick there is: the last chorus a step higher
  if (tr.idea === 'fib') for (const s of F) s.bars = FIB.reduce((a, b) => Math.abs(b - s.bars) < Math.abs(a - s.bars) ? b : a, 3);
  return F;
}

// ---------- how far apart two styles are, to the ear: their drums, weight, speed, harshness and players, and a little of the map. Two styles at random are 1 apart
const HEAR = { kick: 1.4, kdrv: 0.8, snl: 0.8, hat: 0.8, brk: 1.2, bas: 0.6, bdr: 0.8, pad: 0.8, chd: 0.5, arp: 0.4, acd: 0.6, vrb: 0.7, hrd: 1.6, lou: 1.4, stu: 0.5, crm: 0.4, bpm: 2.2, swing: 0.4 };
const IX = Object.fromEntries(STYLE_IDS.map((id, i) => [id, i])), KINDS = STYLE_IDS.length, APART = (() => {
  const val = (id, k) => k === 'bpm' ? Math.log(STYLES[id].g[k]) : STYLES[id].g[k], unit = {}; for (const k in HEAR) { const v = STYLE_IDS.map(id => val(id, k)), m = sum(v) / v.length; unit[k] = HEAR[k] / Math.sqrt(sum(v.map(x => (x - m) ** 2)) / v.length); }
  const names = {}; for (const id of STYLE_IDS) for (const q of ['bass', 'chord', 'lead', 'pads']) for (const n in STYLES[id].c[q]) names[q + ' ' + n] = 1;
  const V = STYLE_IDS.map(id => { const S = STYLES[id], v = [S.x / 16, S.y / 26]; for (const k in HEAR) v.push(val(id, k) * unit[k]); for (const q of ['K', 'S']) for (const x of S.p[q].on) v.push(x * 0.45); for (const n in names) { const [q, i] = n.split(' '); v.push((S.c[q][i] || 0) / sum(Object.values(S.c[q])) * 0.8); } return v; });
  const D = new Float64Array(KINDS * KINDS); let all = 0; for (let i = 0; i < KINDS; i++) for (let j = 0; j < KINDS; j++) { D[i * KINDS + j] = sum(V[i].map((x, k) => (x - V[j][k]) ** 2)); all += Math.sqrt(D[i * KINDS + j]); }
  const mean = all / (KINDS * (KINDS - 1)); return D.map(x => x / mean / mean);
})();
function apart(p, x, q, y) {                       // from the point x of the way p.a to p.b, to the point y of the way q.a to q.b
  const i = IX[p.a] * KINDS, j = IX[p.b] * KINDS, k = IX[q.a], l = IX[q.b], a = 1 - x, b = x, c = y - 1, d = -y;
  return Math.sqrt(Math.max(0, -(a * b * APART[i + IX[p.b]] + a * c * APART[i + k] + a * d * APART[i + l] + b * c * APART[j + k] + b * d * APART[j + l] + c * d * APART[k * KINDS + l])));
}

// ---------- the route through the atlas. An album tells one story in one voice: it has a home on the map, the story carries the
// tracks around it, and no track is more than a short step from the one before. What a step cannot say, the playing does (lean2)
const onMap = (dx, dy) => Math.hypot(dx, dy * 0.7), spot = (s, t) => { const a = STYLES[s.a], b = STYLES[s.b]; return [lerp(a.x, b.x, t), lerp(a.y, b.y, t)]; };
const reachOf = c => lerp(4, 44, c.reach), nearestTo = (x, y, ok = STYLE_IDS) => ok.reduce((a, b) => onMap(STYLES[b].x - x, STYLES[b].y - y) < onMap(STYLES[a].x - x, STYLES[a].y - y) ? b : a);
function walk(c, st) {                             // where on the map the story wants each track: calm to the left of home, wild to the right, and nowhere a leap
  const far = reachOf(c), step = 5 + far * 0.4, r = rng(c.s.route, 'walk'), W = sum(st.map(s => s.w)), me = sum(st.map(s => s.e * s.w)) / W, mc = sum(st.map(s => s.c * s.w)) / W;
  const want = st.map(s => [clamp(c.hx + (s.e - me) * 2 * far, 2, 98), clamp(c.hy + ((s.c - mc) * 1.7 + r.R(-0.25, 0.25)) * far, 2, 98)]), at = want.map(p => p.slice());
  for (let k = 0; k < 120; k++) {
    const pull = k < 80 ? 0.15 : 0; at.forEach((p, i) => { p[0] += (want[i][0] - p[0]) * pull; p[1] += (want[i][1] - p[1]) * pull; });
    for (let i = 1; i < at.length; i++) { const p = at[i - 1], q = at[i], dx = q[0] - p[0], dy = q[1] - p[1], d = onMap(dx, dy); if (d <= step) continue; const m = (d - step) / d / 2; p[0] += dx * m; p[1] += dy * m; q[0] -= dx * m; q[1] -= dy * m; }
  }
  return at;
}
// how much of a head start each style needs to be chosen about as often as the others (measured over a few thousand albums)
const HEAD = { drone: -0.2, ambient: -0.7, darkamb: -0.4, nocturne: 1.5, shoegaze: -1.3, berlin: -0.6, downtempo: -2.5, triphop: -1.2, lofi: -0.7, vapor: 0, witch: 1.8, dub: -0.9, dubtechno: -1.4, microhouse: -2.3, minimal: -2.1, deephouse: -0.9, jackin: -0.9, french: -0.4, italo: -0.6, synthwave: 0.3, prog: -0.1, melodic: -0.9, trance: 0.4, goa: 0.3, psy: 0.4, eurodance: 0.8, acidhouse: 0.6, bleep: -1.9, detroit: -1.2, electro: -2.3, newbeat: -2, ebm: -0.3, hypnotic: -1.2, tribal: -1, peak: -1.2, acidtechno: -0.1, hardacid: 1.6, schranz: 1.1, industrial: 1.2, powernoise: 4, hardstyle: 2.8, happyhc: 4, gabber: 3.3, speedcore: 4, singeli: 4, motorik: -0.9, bigbeat: 1.8, rave: 0.9, garage: -1.6, amapiano: -2, gqom: 0.4, dembow: -1, dubstep: 0.3, grime: -0.5, trap: -1.5, liquid: 0.4, jungle: 3.3, neuro: 0.5, breakcore: 4, footwork: 2.3, idm: -0.9, glitch: 0.7, chip: 0.1, hyperpop: 3.7, halftime: 0.6, disco: -0.5, pianohouse: -0.7, electrohouse: 0, handsup: 0.2, latin: -1.5, hinrg: 0.1, afro: -1.7 };
function chooseStyles(c, st) {
  const ok = STYLE_IDS.filter(k => !c.ban.has(k)), aim = walk(c, st), far = reachOf(c), hub = nearestTo(c.hx, c.hy, ok); let pair = null;
  if (c.route === 'two') {                         // two styles with home between them, one on the calm side and one on the wild side
    const r = rng(c.s.route, 'poles'), like = {}; for (const k of STYLE_IDS) like[k] = r.R(0, 1.5); let bs = 1e9;
    for (const a of ok) for (const b of ok) { const A = STYLES[a], B = STYLES[b], dx = B.x - A.x, dy = B.y - A.y, L = onMap(dx, dy); if (a === b || dx < 0) continue; const v = (onMap((A.x + B.x) / 2 - c.hx, (A.y + B.y) / 2 - c.hy) / 7) ** 2 + ((L - clamp(far * 1.6, 12, 60)) / 9) ** 2 + 4 * (1 - dx / L) + like[a] + like[b]; if (v < bs) { bs = v; pair = { a, b }; } }
    pair = pair || { a: hub, b: ok.find(k => k !== hub) };
  }
  // for every track, the few dozen ways of being near its place
  const lists = st.map((s, i) => {
    const r = rng(c.s.route, 'track', i), [X, Y] = aim[i], like = {}; for (const k of FIRST) like[k] = r.R(0, 1.3) - (HEAD[k] || 0); for (const k of LATER) like[k] = rng(c.s.route, 'track', i, k).R(0, 1.3) - (HEAD[k] || 0);
    // how far from a towards b: usually in between, sometimes past one of them. And how far it drifts along that line while it plays
    let t = r.R(0.1, 0.55) * c.blend * 1.1; const wild = r.chance(c.beyond * 0.62), past = r.chance(0.6) ? 1 + c.beyond * r.R(0.12, 0.55) : -c.beyond * r.R(0.12, 0.45), m = c.morph * r.R(0.35, 1) * (wild ? 0.35 : 0.6); if (wild) t = past;
    if (pair) { const A = STYLES[pair.a], B = STYLES[pair.b], dx = B.x - A.x, dy = (B.y - A.y) * 0.7, over = c.beyond * 0.25, x = clamp(((X - A.x) * dx + (Y - A.y) * 0.7 * dy) / (dx * dx + dy * dy || 1), -over, 1 + over); return [1, -1].map(z => ({ ...pair, t0: x - z * m / 2, t1: x + z * m / 2, v: 0 })); }
    const near = ok.map(k => [k, onMap(STYLES[k].x - X, STYLES[k].y - Y)]).sort((a, b) => a[1] - b[1]).slice(0, 13).map(x => x[0]), out = [];
    for (const a of c.route === 'one' ? [hub] : near) for (const b of near) {
      if (a === b) continue; const A = STYLES[a], B = STYLES[b], [x, y] = spot({ a, b }, t), hrd = lerp(A.g.hrd, B.g.hrd, t), md = lerp(A.g.md, B.g.md, t);
      const v = (onMap(x - X, y - Y) / 6) ** 2 + ((onMap(A.x - B.x, A.y - B.y) - 14) / 11) ** 2 * 0.5 + 5 * apart({ a, b }, 0, { a, b }, 1) ** 2 + ((hrd - s.h) / 0.42) ** 2 * 0.4 + ((md - s.l * 2) / 2.4) ** 2 * 0.35 + like[a] + like[b] * 0.5;
      out.push({ a, b, t0: t - m / 2, t1: t + m / 2, v }, { a, b, t0: t + m / 2, t1: t - m / 2, v });
    }
    return out.sort((x, y) => x.v - y.v).slice(0, 56);
  });
  // of those, the ones that make the best chain: the end of a track close to the beginning of the next, and no style worn out
  const leap = d => 11 * d * d + 70 * Math.max(0, d - 0.45) ** 2, sty = [], cost = (o, i) => { let v = o.v; const p = sty[i - 1], q = sty[i + 1]; if (p) v += leap(apart(p, p.t1, o, o.t0)); if (q) v += leap(apart(o, o.t1, q, q.t0)); if (!pair) sty.forEach((z, j) => { if (j !== i) v += (z.a === o.a && c.route !== 'one' ? 1.5 : 0) + (z.b === o.b ? 0.8 : 0) + (z.a === o.b || z.b === o.a ? 0.5 : 0); }); return v; };
  for (let k = 0, moved = true; moved && k < 9; k++) { moved = false; lists.forEach((L, i) => { let best = sty[i], bs = best ? cost(best, i) - 1e-9 : 1e9; for (const o of L) if (o !== sty[i]) { const v = cost(o, i); if (v < bs) { bs = v; best = o; } } if (best !== sty[i]) { sty[i] = best; moved = true; } }); }
  // what somebody has set by hand is laid over the finished route, so that moving one track never moves another. free: how much
  // the story still has to say about how loud a track is. The further it has been moved, the more it is simply its new style
  return sty.map((x, i) => {
    const o = { a: x.a, b: x.b, t0: x.t0, t1: x.t1, free: 1 }, own = spot(o, (o.t0 + o.t1) / 2), pa = c.t(i, 'a'), pb = c.t(i, 'b'); if (pa && STYLES[pa]) o.a = pa; if (pb && STYLES[pb]) o.b = pb; if (o.a === o.b) o.b = pa === o.a && !(pb && STYLES[pb]) && x.a !== o.a ? x.a : ok.find(k => k !== o.a) || 'ambient';
    for (const k of ['t0', 't1']) { const v = parseFloat(c.t(i, k)); if (isFinite(v)) o[k] = clamp(v, -0.8, 1.8); } const now = spot(o, (o.t0 + o.t1) / 2); o.free = 1 - ramp(onMap(now[0] - own[0], now[1] - own[1]), 4, 28); return o;
  });
}
function lean2(m, c, s, gap = 0) {                 // what the story and the panel do to a style's genes. gap: how much more (or less) energy the story asks for than such a style has by itself
  const g = m.g, add = (k, x) => { g[k] = clamp(g[k] + x, GENES[k][1], GENES[k][2]); }, has = k => g[k] > 0.05, H = (s.h - g.hrd) * 0.3 + c.hard * 0.28;
  add('hrd', H); for (const [k, w] of [['kdrv', 0.7], ['crs', 0.6], ['bdr', 0.7], ['acq', 0.8]]) add(k, H * w + c.drive * 0.3);
  add('md', s.l * 0.95 + c.light * 1.9); add('brt', s.l * 0.12 + c.bright * 0.4); add('padb', s.l * 0.15 + c.bright * 0.35);
  add('ext', c.rich * 1.3); g.hr = clamp(g.hr * Math.pow(2, c.move * 1.1), GENES.hr[1], GENES.hr[2]);
  add('vrb', (s.d - 0.45) * 0.35 + c.space * 0.45); add('siz', (s.d - 0.45) * 0.35 + c.space * 0.4); add('dly', (s.d - 0.45) * 0.15 + c.echo * 0.45); add('dfb', c.echo * 0.2);
  add('wid', (c.width - 0.85) * 0.7); add('tap', (c.tape - 0.12) * 0.8); add('crm', (c.damage - 0.1) * 0.6); add('stu', (c.damage - 0.15) * 0.5);
  if (has('acd') || c.acid > 0.25) add('acd', c.acid * 0.6); add('vox', c.voices * 0.45); add('tex', (s.d - 0.4) * 0.25 + c.texture * 0.5); if (has('pmp')) add('pmp', c.pump * 0.5);
  // the band stays the same: it plays under its breath, or at full stretch
  const calm = m.calm = ramp(-gap, 0.12, 0.72), rise = Math.max(ramp(gap, 0.12, 0.72), s.peak ? 0.5 * (1 - calm) : 0);
  if (calm) { for (const k of ['kick', 'snl', 'hat', 'shk', 'ride', 'brk', 'prc', 'crs', 'fil', 'gho']) g[k] *= 1 - 0.8 * calm; for (const k of ['kdrv', 'bdr', 'hrd', 'acd', 'bwb', 'stu', 'pmp']) g[k] *= 1 - 0.5 * calm; g.drp *= 1 - calm; g.hr *= 1 - 0.4 * calm; add('pad', 0.35 * calm); add('bln', 0.3 * calm); add('chl', 0.3 * calm); add('vrb', 0.22 * calm); add('siz', 0.2 * calm); add('led', -0.12 * calm); add('lay', -0.1 * calm); add('lou', -0.24 * calm); }
  if (rise) { for (const [k, w] of [['kick', 0.2], ['snl', 0.15], ['hat', 0.15], ['bas', 0.12], ['drm', 0.12], ['fil', 0.2], ['chd', 0.12]]) if (has(k)) add(k, w * rise); add('drp', 0.45 * rise); add('lay', 0.2 * rise); add('led', 0.12 * rise); add('brt', 0.08 * rise); add('hrd', 0.06 * rise); add('lou', 0.16 * rise); }
  if (s.peak) g.lay = Math.max(g.lay, 1.05 + Math.min(0, c.layers) * 0.4);      // at the height of the album everybody plays, however gentle the style
  if (has('bas')) add('bas', c.low * 0.2); if (has('kick')) add('kick', c.low * 0.12); add('swing', c.swing * 0.25); add('lay', (s.e - 0.5) * 0.18 + c.layers * 0.4); if (g.drp > 0.05) add('drp', (c.drama - 1) * 0.6);
  g.blk = clamp(g.blk * Math.pow(2, (c.patience - 0.5) * 1.3), 6, 44); add('fil', (c.fills - 1) * 0.6); add('lou', (s.e - 0.5) * 0.16 * c.contrast); if (has('pad')) add('pad', (s.d - 0.45) * 0.2);
  return m;
}

// ---------- names
const WORDS = [
  { n: 'harbour buoy keel estuary lighthouse breakwater ferry shoal anchor wake fathom gull rope pier tide', m: 'salt kelp spindrift brine', a: 'tidal sunken brackish landlocked drifting low outgoing' },
  { n: 'furnace rivet girder anvil turbine piston lathe weld hinge pulley crane valve boiler', m: 'rust slag iron solder', a: 'molten galvanised cold-rolled hollow riveted blunt' },
  { n: 'cloud front squall barometer gale isobar drizzle puddle umbrella horizon', m: 'fog hail static thunder sleet', a: 'overcast unsettled northerly distant clearing humid' },
  { n: 'orchard fern root trellis thistle greenhouse seed branch hedge moth lichen nettle', m: 'moss pollen ivy clover', a: 'overgrown dormant grafted wild late-flowering green' },
  { n: 'comet satellite orbit eclipse antenna crater perihelion telescope meteor moon umbra', m: 'dust starlight vacuum helium', a: 'orbital distant unnamed red-shifted dark elliptical' },
  { n: 'escalator underpass kiosk tram platform stairwell antenna crossing billboard rooftop basement taxi', m: 'neon concrete asphalt exhaust', a: 'empty fluorescent municipal nocturnal numbered elevated' },
  { n: 'drawer kettle corridor window lamp curtain staircase keyhole attic chair mirror cupboard', m: 'dust varnish lace candlelight', a: 'unlit borrowed half-open quiet inherited spare' },
  { n: 'prism lens bulb filament halo mirror chandelier beam aperture shard', m: 'glass quartz mercury light', a: 'refracted translucent cut frosted ultraviolet dim' },
  { n: 'relay transistor cable fuse antenna modem switch circuit receiver tower amplifier', m: 'copper solder voltage hum', a: 'grounded shortwave overloaded analogue unplugged live' },
  { n: 'glacier avalanche icicle sledge reindeer stove mitten fjord drift lantern', m: 'frost snow sleet ice', a: 'frozen white thawing northern bare snowbound' },
  { n: 'fossil canyon quarry fault cavern pebble geyser dune crater vein plateau', m: 'basalt obsidian chalk granite', a: 'volcanic sedimentary buried porous weathered deep' },
  { n: 'letter index footnote ledger map stamp margin envelope catalogue postcard', m: 'ink paper vellum carbon', a: 'unsent handwritten folded misfiled annotated blank' },
  { n: 'wing feather swarm nest heron moth cicada starling beetle hive', m: 'honey down silk wax', a: 'migrating nocturnal iridescent folded flightless restless' },
  { n: 'pulse rib eyelid spine lung palm shoulder heartbeat fingerprint', m: 'breath blood skin sleep', a: 'sleepless tender left-handed weightless held warm' },
  { n: 'teapot spoon colander pantry saucepan recipe sieve biscuit ladle toaster', m: 'sugar marmalade steam cinnamon flour', a: 'lukewarm simmering unsalted overripe chipped second-best' },
  { n: 'comma semicolon ellipsis vowel alphabet glossary chapter pronoun asterisk preface', m: 'punctuation grammar silence', a: 'italic unabridged conditional silent well-read parenthetical' },
  { n: 'theorem remainder polygon fraction asymptote integer axis tangent lemma', m: 'geometry arithmetic probability zero', a: 'irrational prime oblique imaginary approximate congruent' },
  { n: 'suitcase timetable compass passport carriage turnstile junction signal ticket', m: 'luggage distance steam', a: 'delayed eastbound overnight missed connecting one-way' },
  { n: 'clerk receipt permit counter queue signature department cabinet paperclip', m: 'paperwork carbon small-print', a: 'provisional certified overdue temporary unofficial countersigned' },
  { n: 'understudy projector balcony usher trapdoor intermission matinee spotlight wig', m: 'applause limelight velvet sawdust', a: 'rehearsed unscripted dubbed sold-out off-stage slow-motion' },
  { n: 'octopus jellyfish barnacle whale anemone seahorse limpet squid lobster', m: 'plankton coral ink phosphorescence', a: 'bioluminescent spineless amphibious deep-sea buoyant' },
  { n: 'hedgehog owl badger magpie snail fox hare mole wren', m: 'straw birdsong mud', a: 'shy feral hibernating tame half-asleep' },
  { n: 'pendulum sundial hourglass calendar metronome minute anniversary stopwatch', m: 'sand brass time', a: 'punctual belated hourly backward unhurried' },
  { n: 'button pocket thimble sleeve scarf needle zip hem umbrella', m: 'wool linen thread corduroy', a: 'unbuttoned threadbare reversible pleated hand-me-down' },
  { n: 'atlas meridian border peninsula equator contour island legend', m: 'latitude altitude driftwood', a: 'unmapped disputed uninhabited offshore north-facing' },
  { n: 'lobby minibar souvenir elevator doorbell parasol poolside chandelier', m: 'chlorine sunscreen gin', a: 'out-of-season complimentary vacant air-conditioned' },
  { n: 'cursor password checksum gradient parameter spreadsheet robot token footnote', m: 'latency entropy attention memory', a: 'recursive idle deprecated well-meaning overfitted helpful' },
  { n: 'beaker catalyst isotope crystal pipette flame magnet', m: 'neon iodine ether sulphur argon', a: 'volatile inert noble unstable soluble' },
  { n: 'archway scaffold cathedral chimney cellar bridge gargoyle cloister', m: 'plaster marble mortar ivy', a: 'load-bearing unfinished vaulted abandoned lopsided' },
  { n: 'kite marble trampoline seesaw treehouse yo-yo balloon carousel', m: 'chalk glue glitter confetti', a: 'make-believe inflatable barefoot home-made' },
  { n: 'mango papaya lime olive pomegranate chestnut walnut quince', m: 'nectar saffron vinegar pepper', a: 'unripe sun-dried candied bittersweet pickled' },
].map(f => ({ n: f.n.split(' '), m: f.m.split(' '), a: f.a.split(' ') }));
const IRREG = { jellyfish: 'jellyfish', squid: 'squid', ellipsis: 'ellipses', axis: 'axes', poolside: 'poolsides', mango: 'mangoes', 'yo-yo': 'yo-yos', gull: 'gulls', heartbeat: 'heartbeats', reindeer: 'reindeer', cloud: 'clouds', switch: 'switches', branch: 'branches', kiosk: 'kiosks', index: 'indices', fuse: 'fuses', lens: 'lenses', torch: 'torches', platform: 'platforms', isobar: 'isobars', eclipse: 'eclipses', estuary: 'estuaries', ferry: 'ferries', quarry: 'quarries', pulley: 'pulleys', valve: 'valves', aperture: 'apertures', bench: 'benches' };
const plural = w => IRREG[w] || (/(s|sh|ch|x)$/.test(w) ? w + 'es' : /[^aeiou]y$/.test(w) ? w.slice(0, -1) + 'ies' : w + 's');
const Cap = s => s.charAt(0).toUpperCase() + s.slice(1), an = w => (/^([aeiou]|hour)/.test(w) && !/^(uni|eu|one)/.test(w) ? 'an ' : 'a ') + w;
const NUM = ['two', 'three', 'four', 'five', 'six', 'seven', 'nine', 'eleven', 'twelve', 'forty', 'a hundred'], TIMES = ['noon', 'four', 'dawn', 'low tide', 'closing time', 'half speed', 'midnight', 'rest', 'full stretch', 'sea level', 'arm’s length', 'second glance', 'room temperature', 'walking pace', 'twenty paces', 'first light', 'the last minute', 'the wrong address', 'thirty thousand feet', 'the far end', 'a quarter to'];
const WHOM = ['nobody', 'the way down', 'later', 'the others', 'Sunday', 'two', 'absent friends', 'the night shift', 'beginners', 'emergencies', 'whoever is awake', 'the left hand', 'the journey back', 'a rainy day', 'no particular reason', 'the birds', 'next time', 'sleepwalkers', 'the neighbours'];
function invent(r) { const c1 = ['v', 'k', 'th', 'l', 'm', 'r', 's', 'z', 'br', 'kr', 'n', 'gl', 'h', 't', 'f'], v = ['a', 'e', 'i', 'o', 'u', 'ae', 'y', 'ei', 'ou'], c2 = ['l', 'r', 'n', 'x', 'sk', 'st', 'm', 'th', 'rn', 'ld', 'k', 'v']; let s = r.pick(c1) + r.pick(v) + r.pick(c2) + r.pick(v) + (r.chance(0.5) ? r.pick(c2) : ''); return Cap(s) + (r.chance(0.25) ? ' ' + (2 + r.int(8)) : ''); }
function makeWords(c, trs) {
  // the album and every track draw from a stream of their own, so that changing one track, or the length, does not rename the others
  let r = rng(c.s.words, 'words'); const fs = r.shuffle(WORDS).slice(0, 3), used = new Set(), take = k => { for (let q = 0; q < 40; q++) { const w = r.pick(r.pick(fs)[k]); if (!used.has(w)) { used.add(w); return w; } } return r.pick(fs[0][k]); };
  const T = [() => Cap(take('a')) + ' ' + take('n'), () => Cap(take('a')) + ' ' + take('m'), () => 'The ' + take('n') + ' and the ' + take('n'), () => Cap(take('m')) + ' at ' + r.pick(TIMES), () => Cap(take('n')) + ' without ' + (r.chance(0.5) ? take('m') : plural(take('n'))), () => Cap(r.pick(NUM)) + ' ' + plural(take('n')),
    () => Cap(an(take('n'))) + ' for ' + r.pick(WHOM), () => Cap(plural(take('n'))) + ' in ' + take('m'), () => Cap(take('m')) + ' ' + take('n'), () => 'Last ' + take('n'), () => Cap(take('n')) + ' theory', () => 'What the ' + take('n') + ' kept', () => Cap(take('n')), () => Cap(take('m')), () => 'Under the ' + take('n'), () => Cap(take('n')) + ', slowly', () => 'No ' + take('n'), () => Cap(plural(take('n'))),
    () => Cap(an(take('n'))) + ' is not ' + an(take('n')), () => 'Notes towards ' + an(take('n')), () => 'Please mind the ' + take('n'), () => 'In praise of ' + (r.chance(0.5) ? take('m') : plural(take('n'))), () => 'The ' + take('n') + '’s day off', () => 'Some ' + take('m') + ', no ' + take('n'), () => 'How the ' + take('n') + ' got its ' + take('m'),
    () => 'All the ' + plural(take('n')) + ' at once', () => Cap(take('m')) + ', mostly', () => 'The other ' + take('n'), () => 'Half ' + an(take('n')), () => 'Ask the ' + take('n'), () => 'Letter to ' + an(take('n')), () => 'An apology to the ' + take('n'), () => Cap(an(take('n'))) + ' and its consequences', () => Cap(take('n')) + ', seen from above', () => 'The last ' + take('n') + ' but one',
    () => 'Not quite ' + take('m'), () => 'Between ' + take('n') + ' and ' + take('n'), () => Cap(take('n')) + r.pick([', interrupted', ', continued', ', but kindly', ', eventually', ', left running', ', upside down']), () => 'The weight of ' + take('m'), () => 'Everything but the ' + take('n'), () => 'The ' + take('n') + ' was here first', () => 'Somewhere ' + an(take('n')), () => 'If ' + plural(take('n')) + ' could',
    () => 'Good evening, ' + take('n'), () => Cap(an(take('a')) + ' sort of ' + take('n')), () => 'Never lend ' + an(take('n')), () => 'My ' + take('n') + ' and I', () => Cap(take('n')) + ' to ' + take('n'), () => 'The ' + take('n') + ' hums along', () => 'Mostly ' + plural(take('n')), () => 'One ' + take('n') + ' later', () => 'Nobody told the ' + take('n')];
  const A = [() => Cap(take('a')) + ' ' + plural(take('n')), () => 'The ' + take('n') + ' ' + r.pick(['returns', 'answers', 'turns over', 'remembers', 'opens']), () => Cap(take('m')) + ' music', () => 'Everything the ' + take('n') + ' knew', () => 'A short history of ' + take('m'), () => Cap(take('n')) + ' weather', () => Cap(plural(take('n'))) + ' for ' + plural(take('n')), () => Cap(take('a')) + ' ' + take('m'), () => 'Slow ' + take('n'), () => Cap(take('m')) + ' and ' + take('m'), () => 'How to fold ' + an(take('n')), () => 'The inside of ' + an(take('n')),
    () => 'A field guide to ' + plural(take('n')), () => 'The secret life of ' + plural(take('n')), () => 'Letters from the ' + take('n'), () => 'The museum of ' + take('m'), () => 'The ' + take('n') + ' and other stories', () => 'An atlas of ' + take('m'), () => Cap(take('m')) + ' for beginners', () => 'What ' + plural(take('n')) + ' dream of', () => 'Songs the ' + take('n') + ' forgot', () => 'The long way round the ' + take('n'),
    () => Cap(r.pick(NUM)) + ' ways to leave ' + an(take('n')), () => 'The opposite of ' + take('m'), () => 'Directions to the ' + take('n'), () => 'The ' + take('n') + ' will see you now', () => 'Thank you for the ' + take('m'), () => 'Further adventures of ' + an(take('n')), () => 'An introduction to ' + (r.chance(0.5) ? take('m') : plural(take('n'))), () => 'Nobody’s ' + take('n'), () => 'Lessons in ' + take('m'), () => Cap(an(take('n'))) + ' of one’s own',
    () => 'The year of the ' + take('n'), () => 'Small ' + plural(take('n')) + ', large ' + plural(take('n')), () => 'In case of ' + take('m'), () => 'The ' + take('n') + ' orchestra', () => 'Conversations with ' + an(take('n')), () => 'A brief stay in ' + take('m')];
  const order = r.shuffle(T); r = rng(c.s.words, 'album'); const title = r.pick(A)();
  for (const t of trs) { r = rng(c.s.words, 'title', t.i); const odd = r.chance(0.45), own = order[t.i % order.length](); t.title = (t.own = odd && (t.g.stu > 0.6 || t.g.hrd > 0.85) ? invent(r) : own, c.t(t.i, 'title') || t.own); }      // own: what the seed calls it. Its words follow that one, so that a new name on the sleeve does not change the song
  return { title: c.pins.title || title, fields: fs };
}

// ---------- putting the plan together
const near = [[1, 1], [2, 1], [1, 2], [3, 2], [2, 3], [4, 3], [3, 4], [5, 4], [4, 5]];
function plan(rec) {
  const c = resolve(rec), st = dealArc(c), theme = ALBUM.makeTheme(c), sty = chooseStyles(c, st), N = st.length, peakAt = st.findIndex(s => s.peak);
  const notes = theme.line.ev.filter((e, i, a) => !i || a[i - 1].idx !== e.idx), alienName = rng(c.s.harmony, 'alien').pick(Object.keys(ALIEN)), trs = [];
  for (let i = 0; i < N; i++) {
    const s = { ...st[i] }, pe = parseFloat(c.t(i, 'e')); const joy = clamp(lerp(STYLES[sty[i].a].g.joy, STYLES[sty[i].b].g.joy, clamp((sty[i].t0 + sty[i].t1) / 2, 0, 1)), 0, 1); s.e = lerp(s.e, 0.45 + 0.55 * s.e, 0.85 * joy); s.h *= 1 - 0.55 * joy; s.l = lerp(s.l, Math.max(s.l, 0.1), 0.7 * joy); if (isFinite(pe)) s.e = clamp(pe, 0, 1);      // a story told at a party: even its quiet chapters dance
    if (isFinite(pe)) sty[i].free = 1; const roll = c.t(i, 'seed') || '', tr = { i, st: s, e: s.e, h: s.h, l: s.l, d: s.d, chapter: s.name, sty: sty[i], peak: s.peak, pos: i === 0 ? 0 : s.peak ? 2 : i === N - 1 ? 4 : i < peakAt ? 1 : 3 };
    tr.key = k => c.s[k] + '/' + k + '/t' + i + '/' + roll;
    const cache = {}; tr.at = p => { const q = Math.round(clamp(p, 0, 1) * 24); if (cache[q]) return cache[q]; const x = lerp(tr.sty.t0, tr.sty.t1, q / 24); return cache[q] = lean2(blend([[tr.sty.a, 1 - x], [tr.sty.b, x]], c.exag), c, s, (s.e - ramp(spot(tr.sty, x)[0], 4, 92)) * tr.sty.free); };
    tr.mix = tr.at(0.5); tr.g = tr.mix.g; trs.push(tr);
  }
  // tempo: the style's own, pulled towards simple ratios of one common pulse
  const mids = trs.filter(t => t.e > 0.35), ref = Math.exp(sum((mids.length ? mids : trs).map(t => Math.log(t.g.bpm))) / (mids.length || trs.length));
  for (const t of trs) { const own = Math.log2(t.g.bpm), goal = near.map(([a, b]) => Math.log2(ref * a / b)).reduce((a, b) => Math.abs(b - own) < Math.abs(a - own) ? b : a); let bpm = Math.pow(2, lerp(own, goal, c.pull)) * c.tempo; const p = parseFloat(c.t(t.i, 'bpm')); t.bpm = clamp(isFinite(p) ? p : bpm, 36, 300); }
  // keys: the notes of the theme, one per track, as far from home as allowed; the album closes where it opened, and peaks at home
  const home = 29 + mod(parseInt(c.key, 10) - 5, 12), fifths = x => { const k = mod(Math.round(x) * 7, 12); return Math.min(k, 12 - k); };
  for (const t of trs) {
    const r = rng(t.key('harmony'), 'key'), nt = notes[t.i % notes.length], want = mod(semi(MODES.aeolian[0], nt.idx) + 6, 12) - 6, lim = 6.4 * c.roam, anywhere = r.pick([-5, -4, -3, -2, 2, 3, 5]);
    const goal = r.chance(c.nested) ? want : anywhere; let iv = [0, 1, 2, 3, 4, 5, 6, -1, -2, -3, -4, -5].filter(x => fifths(x) <= lim).reduce((a, b) => Math.abs(b - goal) < Math.abs(a - goal) ? b : a, 0);
    if (t.i === 0 || t.i === N - 1 || (t.peak && c.roam < 0.9)) iv = 0; const p = c.t(t.i, 'root'); t.iv = iv; t.root = p !== undefined && isFinite(parseInt(p, 10)) ? 29 + mod(parseInt(p, 10) - 5, 12) : 29 + mod(home + iv - 29, 12);
  }
  // meter, tuning, the unusual idea, how the theme appears
  const usedIdea = {}, usedTreat = {}, usedPlace = {};
  for (const t of trs) {
    const zp = rng(t.key('weather'), 'place'), auto = ALBUM.placeOf(c.climate, zp, st[t.i].e, usedPlace), [pc, pi0] = String(c.t(t.i, 'place') ?? '').split('.'), own = ALBUM.CLIMATES[pc] && ALBUM.CLIMATES[pc].places[+pi0]; t.place = ALBUM.visit(own ? pc : c.climate, own ? +pi0 : auto, zp);
    const r = rng(t.key('shape'), 'traits'), q = rng(t.key('harmony'), 'mode'), joy = ramp(t.g.joy, 0.15, 0.75);
    const pm = parseInt(c.t(t.i, 'n'), 10); t.n = [16, 12, 14, 20, 10, 18, 22].includes(pm) ? pm : r.chance(c.meter * 0.75 * (t.g.drp > 0.95 ? 0.5 : 1) * (1 - joy)) ? r.pick([14, 14, 14, 12, 12, 20, 20, 10, 18, 22]) : 16;
    const pi = c.t(t.i, 'idea'); t.idea = pi !== undefined ? (IDEAS[pi] ? pi : '') : r.chance((0.05 + 0.85 * c.odd) * (1 - 0.65 * joy)) && c.odd > 0 ? r.best(Object.keys(IDEAS), k => IDEAS[k].fit(t) + (PARTY[k] ?? -3) * joy + r.R(0, 1.7) - (usedIdea[k] || 0) * 1.6) : ''; if (t.idea) usedIdea[t.idea] = (usedIdea[t.idea] || 0) + 1;
    const alien = t.idea === 'overtones' || q.chance(c.tuning * 0.85 * (t.peak && c.tuning < 0.9 ? 0.4 : 1) * (1 - joy)); t.mode = modeFor(c, t.i, t.g.md, q, alien, t.idea === 'overtones' ? 'overtones 8 to 14' : alienName, joy);
    t.pure = !t.mode.alien && c.tuning > 0.12 && t.e < 0.4; if (t.pure) t.mode = { ...t.mode, sc: t.mode.sc.map(x => PURE[Math.round(x)]) };
    const pt = c.t(t.i, 'treat'), w = k => { const T = TREATS[k]; if (T.need && t.g[T.need[0]] < T.need[1]) return -9; return -Math.abs(T.e - t.e) * 2.6 - Math.abs(T.h - t.h) * 1.5 + (T.pos.includes(t.pos) ? 0.9 : 0) - (usedTreat[k] || 0) * 1.3 + (T.open - 0.7) * (c.presence - 0.5) * 2 + (k === 'shadow' || k === 'duel' ? (c.shadow - 0.55) * 2.2 - 2.4 * ramp(0.55 - t.g.hrd, 0, 0.4) : 0) + joy * (['full', 'anthem', 'trade', 'hum'].includes(k) ? 0.9 : k === 'bones' || k === 'bass' ? 0 : -0.9) + (['inverted', 'retro', 'shards', 'ghost'].includes(k) ? (c.mutate - 0.6) * 2 : 0) + r.R(0, 0.8); };
    t.treat = pt && TREATS[pt] ? pt : r.best(Object.keys(TREATS), w); usedTreat[t.treat] = (usedTreat[t.treat] || 0) + 1;
    t.form = formKind(c, t, rng(t.key('shape'), 'kind'));
  }
  layTime(c, trs, notes);
  const album = { c, theme, home: { x: c.hx, y: c.hy, reach: reachOf(c), near: nearestTo(c.hx, c.hy) }, arc: ARCS[c.arc], tracks: trs, dur: trs.dur, peakAt }; Object.assign(album, makeWords(c, trs)); if (ALBUM.song) ALBUM.song.cast(c, trs, rec);
  return album;
}

// ---------- time: how long each track is, how it hands over to the next, and the small stretch that makes the total exact
function layTime(c, trs, notes) {
  const N = trs.length, total = c.len * 60, tail = Math.min(5, total * 0.012), r = rng(c.s.shape, 'links');
  const mean = sum(notes.map(e => e.len)) / notes.length;
  let w = trs.map(t => { const p = parseFloat(c.t(t.i, 'w')); const own = t.st.w * lerp(1, clamp(notes[t.i % notes.length].len / mean, 0.55, 1.9), c.nested * 0.75) * rng(t.key('shape'), 'len').R(0.88, 1.14); return own * (isFinite(p) ? p : 1); });
  const beatAt = (t, p) => t.at(p).g.kick > 0.4;
  for (let i = 0; i < N; i++) {                    // how track i hands over to i + 1
    const a = trs[i], b = trs[i + 1]; if (!b) { a.link = { k: 'end', over: 0, gap: 0 }; break; }
    const q = Math.log2(b.bpm / a.bpm), beats = beatAt(a, 1) && beatAt(b, 0), pin = c.t(i, 'link'), ratio = near.slice(1).map(([x, y]) => [x, y, Math.abs(q - Math.log2(x / y))]).sort((x, y) => x[2] - y[2])[0];
    let k = r.chance(c.gaps * c.gaps * 1.1) ? 'gap' : beats && a.n === b.n && Math.abs(q) < 0.17 && a.idea !== 'accel' && a.idea !== 'breath' && b.idea !== 'breath' && b.idea !== 'accel' ? 'mix' : beats && ratio[2] < 0.07 && r.chance(0.12 + 0.35 * c.odd) ? 'pivot' : b.e - a.e > 0.3 && r.chance(0.45) ? 'cut' : a.e - b.e > 0.4 && r.chance(0.35) ? 'cut' : 'fade';
    if (['gap', 'mix', 'pivot', 'cut', 'fade'].includes(pin)) k = pin; if (k === 'mix' && a.n !== b.n) k = 'fade';
    if (k === 'pivot') { b.bpm = clamp(a.bpm * ratio[0] / ratio[1], 36, 300); a.link = { k, over: 0, gap: 0, r: ratio }; }
    else a.link = { k, over: k === 'mix' ? 8 : 0, fade: k === 'fade' ? r.R(3, 8) : 0, gap: k === 'gap' ? r.R(1.5, 3.8) : 0 };
  }
  const minSec = Math.min(70, total / N * 0.45);
  const target = total - tail - sum(trs.map(t => (t.link.gap || 0) - (t.link.fade || 0)));
  w = w.map(x => x / sum(w)); for (let k = 0; k < 6; k++) { const s = w.map(x => Math.max(x * target, minSec)), z = sum(s); w = s.map(x => x / z); }
  const run = t => sum(t.d) * t.n, over = t => t.link.k === 'mix' ? sum(t.d.slice(t.bars - t.link.over)) * t.n : 0; let f = 1, ask = 1;
  for (let pass = 0; pass < 6; pass++) {            // some forms cannot be cut to any length: if the album comes out too long or too short, it is laid out again with that in mind
    let carry = 0;
    trs.forEach((t, i) => {
      if (t.link.k === 'mix') t.link.over = 8;
      const barSec = t.n * 15 / t.bpm, want = w[i] * target * ask + carry + (t.link.over || 0) * barSec, bars = Math.max(8, Math.round(want / barSec)); t.secs = makeForm(t, bars, c); t.bars = sum(t.secs.map(s => s.bars));
      t.d = Array.from({ length: t.bars }, (_, b) => { const x = (b + 0.5) / t.bars, d = 15 / t.bpm; return t.idea === 'accel' ? d / lerp(0.8, 1.24, x) : t.idea === 'breath' ? d * (1 + 0.075 * Math.sin(TAU * b / 8)) : d; });
      carry = want - sum(t.d) * t.n; carry = clamp(carry, -40, 40);
    });
    trs.forEach((t, i) => { const b = trs[i + 1]; if (b && t.link.k === 'mix') { const k = Math.min(8, t.secs[t.secs.length - 1].bars, b.secs[0].bars); t.link.over = k; for (let j = 0; j < k; j++) { const d = 15 / lerp(t.bpm, b.bpm, (j + 0.5) / k); t.d[t.bars - k + j] = d; b.d[j] = d; } } });
    f = target / sum(trs.map(t => run(t) - over(t))); if (Math.abs(Math.log(f)) < 0.035) break; ask *= f;
  }
  f = clamp(f, 0.6, 1.6);                           // and one factor, a percent or two, applied to every bar, lands it on the second
  let at = 0;
  trs.forEach((t, i) => {
    t.d = t.d.map(x => x * f); t.bpm /= f; t.start = at; t.barT = [0]; for (const d of t.d) t.barT.push(t.barT[t.barT.length - 1] + d * t.n); t.len = t.barT[t.bars];
    at += t.len - over(t) - (t.link.fade || 0) + (t.link.gap || 0); let b = 0; for (const s of t.secs) { s.at = b; b += s.bars; s.t = t.barT[s.at]; s.dur = t.barT[b] - s.t; }
  });
  trs.dur = Math.abs(at + tail - total) < 0.01 ? total : at + tail; trs.stretch = f;
}

// ---------- in words
function sayStyle(s) {
  const A = STYLES[s.a].name, B = STYLES[s.b].name, t = (s.t0 + s.t1) / 2;
  if (t > 1.08) return `${B}, pushed ${Math.round((t - 1) * 100)}% past itself, away from ${A}`;
  if (t < -0.08) return `${A}, pushed ${Math.round(-t * 100)}% past itself, away from ${B}`;
  if (t < 0.1) return A; if (t > 0.9) return B;
  if (t < 0.36) return `${A} with some ${B}`; if (t > 0.64) return `${B} with some ${A}`; return `halfway between ${A} and ${B}`;
}
const keyName = t => NOTE[mod(t.root, 12)] + (t.mode.name === 'aeolian' ? ' minor' : t.mode.name === 'ionian' ? ' major' : t.mode.alien ? ', ' + t.mode.name : ' ' + t.mode.name);
const meterName = n => ({ 16: '4/4', 12: '3/4', 14: '7/8', 20: '5/4', 10: '5/8', 18: '9/8', 22: '11/8' })[n];

// how a track comes in and leaves, in seconds, for the mixer and for the picture alike. In a mix the bass changes hands at one moment, half way, and only then does the old track start to go
const swapAt = over => Math.ceil(over / 2);
const edges = (al, t) => {
  const a = t.i ? al.tracks[t.i - 1].link : null, z = t.link, bars = (x, y) => t.barT[y] - t.barT[x];
  return { inn: a && a.k === 'fade' ? a.fade * 0.75 : a && a.k === 'mix' ? bars(0, a.over) * 0.35 : t.i === 0 && t.e < 0.4 ? 3 : 0, out: z.k === 'fade' ? z.fade : z.k === 'mix' ? bars(t.bars - z.over + swapAt(z.over), t.bars) : z.k === 'end' ? Math.min(12, t.len * 0.1) : 0 };
};
const faded = x => x < 0.5 ? x * 1.44 : 0.72 + (x - 0.5) * 0.56;                 // two tracks half way through a fade are both at 0.72, so that together they are as loud as one
Object.assign(ALBUM, { edges, swapAt, faded, Rng, rng, hash, code, clamp, lerp, ramp, mod, sum, PARAMS, SEEDS, ARCS, MODES, ALIEN, NOTE, TREATS, IDEAS, FORMS, FORM_NAMES, resolve, plan, route: c => chooseStyles(c, dealArc(c)), apart, walk, onMap, spot, nearestTo, semi, snap, fold, inChord, progressions, eight, tension, sayStyle, keyName, meterName, optionsOf, paramById: byId, NAMES: { WORDS, NUM, TIMES, WHOM, plural, an } });
})(typeof window === 'undefined' ? globalThis : window);
