// ======================================================================================
// The atlas: 72 electronic styles as points in one space, so a track can sit on a style, between two of them, or past one.
//
// A style is three things, and all three can be mixed:
//   genes     about sixty numbers (GENES below): how hard the kick is, how late the snare, how long the reverb, how many chords
//   patterns  16 or 32 steps for K kick, S snare or clap, H closed hat, O open hat, P percussion, B bass, C chords.
//             A digit from 3 to 9 is a hit and its strength; 1 and 2 are ghosts that only turn up now and then
//   casts     weighted lists of who plays: lead, soft, chord, pads, arps, bass, tex(ture), and form, the shape of the track
//
// x and y are the style's place on the map: x runs from still to furious, y from straight and tuneful to broken.
// ======================================================================================
(root => {
const ALBUM = root.ALBUM = root.ALBUM || {};

const GENES = {   // [default, lowest, highest]. The limits are wider than any style, which leaves room to go past them
  swing: [0, 0, 0.62],   lag: [0, 0, 1.3],       kick: [0.8, 0, 1.15],   kdec: [0.35, 0, 1.3],  kdrv: [0.25, 0, 1.3], kpt: [0.4, 0, 1.2],
  snr: [0.4, 0, 1],      snl: [0.7, 0, 1.15],    snt: [0.3, 0, 1.3],     hat: [0.6, 0, 1.15],   hdec: [0.3, 0, 1.2],  met: [0.5, 0, 1],
  shk: [0.15, 0, 1],     ride: [0.1, 0, 1],      brk: [0, 0, 1.25],      prc: [0.3, 0, 1.2],    prk: [0.3, 0, 1],     crs: [0.1, 0, 1.2],
  drm: [0.25, 0, 1.2],   fil: [0.4, 0, 1.4],     gho: [0.2, 0, 1],       bas: [0.8, 0, 1.15],   bto: [0.4, 0, 1.2],   bdr: [0.2, 0, 1.3],
  bln: [0.5, 0.1, 1],    bml: [0.2, 0, 1.2],     boc: [0, 0, 1],         bgl: [0.1, 0, 1],      bwb: [0, 0, 1.3],     pmp: [0.5, 0, 1.2],
  md: [-1, -3.4, 3.2],   ext: [1, 0, 4],         hr: [4, 0, 9],          chd: [0.4, 0, 1.2],    chl: [0.35, 0.05, 1.1], pad: [0.5, 0, 1.2],
  padb: [0.45, 0, 1.2],  arp: [0.3, 0, 1.25],    arr: [1, 0.35, 2],      led: [0.5, 0, 1.2],    acd: [0, 0, 1.3],     acq: [0.5, 0, 1.4],
  vox: [0, 0, 1.2],      vrb: [0.35, 0, 1.3],    siz: [0.4, 0, 1.3],     dly: [0.3, 0, 1.3],    dfb: [0.4, 0, 0.88],  nse: [0.3, 0, 1.3],
  tex: [0.15, 0, 1.2],   tap: [0, 0, 1.4],       crm: [0, 0, 1.3],       stu: [0, 0, 1.3],      wid: [0.7, 0, 1.2],   drp: [0.5, 0, 1.4],
  blk: [16, 6, 44],      lay: [0.6, 0.15, 1.2],  hrd: [0.2, 0, 1.35],    lou: [0.7, 0.3, 1.08], brt: [0.5, 0, 1.25],  bpm: [120, 40, 290],
  joy: [0, 0, 1.1],      // how much of a party it is: riffs, shouts, a drop inside the first minute, and no patience for clever ideas
};
const LANES = ['K', 'S', 'H', 'O', 'P', 'B', 'C'], CASTS = ['lead', 'soft', 'chord', 'pads', 'arps', 'bass', 'tex', 'form'];

const STYLES = {};
function def(id, name, x, y, bpm, desc, pats, genes, casts) {
  const s = { id, name, x, y, desc, g: {}, p: {}, c: {} };
  for (const k in GENES) s.g[k] = GENES[k][0];
  s.g.bpm = bpm;
  const w = genes.trim().split(/\s+/); for (let i = 0; i < w.length; i += 2) { if (!(w[i] in GENES)) throw new Error(id + ': no gene ' + w[i]); s.g[w[i]] = parseFloat(w[i + 1]); }
  for (const k of LANES) {                         // presence and strength are kept apart, so that mixing can ask "is it there?" before "how loud?"
    const t = pats[k] || '................', on = new Float32Array(32), vel = new Float32Array(32);
    if (t.length !== 16 && t.length !== 32) throw new Error(id + ' ' + k + ': ' + t.length + ' steps');
    for (let i = 0; i < 32; i++) { const d = parseInt(t[i % t.length], 10) || 0; on[i] = d >= 3 ? 1 : d * 0.17; vel[i] = d >= 3 ? d / 9 : d ? 0.28 : 0; }
    s.p[k] = { on, vel };
  }
  for (const k of CASTS) s.c[k] = {};
  for (const part of casts.split('|')) { const t = part.trim().split(/\s+/); if (!s.c[t[0]]) throw new Error(id + ': no cast ' + t[0]); for (let i = 1; i < t.length; i += 2) s.c[t[0]][t[i]] = parseFloat(t[i + 1]); }
  STYLES[id] = s;
}
const FOUR = '9...9...9...9...', BACK = '....9.......9...', OFF = '..9...9...9...9.';

// ---------- still
def('drone', 'Drone', 3, 50, 56, 'One low note, slowly turning over.',
  { B: '9...............' },
  'kick 0 snl 0 hat 0 shk 0 prc 0 fil 0 bas .75 bto .12 bln 1 pmp 0 md -1 ext 1 hr 1 chd 0 pad 1 padb .3 arp 0 led .2 vrb .95 siz 1 dly .3 dfb .6 nse .12 tex .5 tap .25 drp 0 blk 32 lay .35 hrd .12 lou .42 brt .3 wid 1',
  'lead voices 2 glassharp 1|soft voices 2 churchbell 2 glassharp 1|chord wide 1|pads padD 3 padO 2 padS 1|arps glassharp 1|bass sub 2 moog 1|tex hum 3 wind 2 underwater 1|form swell 3');
def('ambient', 'Ambient', 7, 30, 70, 'Open chords, no hurry, plenty of air.',
  { B: '9...............', C: '9.......5.......' },
  'kick 0 snl 0 hat 0 shk 0 prc 0 fil 0 bas .5 bto .12 bln 1 pmp 0 md 1.5 ext 3 hr 3 chd .15 chl .9 pad .95 padb .5 arp .35 arr .5 led .35 vrb .85 siz .85 dly .5 dfb .55 nse .1 tex .42 tap .15 drp 0 blk 24 lay .45 hrd 0 lou .44 brt .5 wid 1',
  'lead piano 2 bell 1 glassharp 1|soft piano 2 glassharp 2 kalimba 1 voices 1|chord ep 2 wide 1|pads padS 3 padG 2 padC 2 padX 2|arps kalimba 1 bell 1 harp 1|bass sub 1|tex rain 2 sea 2 birds 2 wind 1|form swell 3');
def('darkamb', 'Dark ambient', 9, 74, 54, 'Something large, breathing in another room.',
  { K: '9...............................', B: '9...............', P: '...........2........3...........' },
  'kick .35 kdec .95 kdrv .2 snl 0 hat 0 shk 0 prc .25 prk .85 fil .1 bas .85 bto .15 bdr .3 bln 1 pmp .15 md -2.4 ext .8 hr 1 chd 0 pad .9 padb .18 arp .05 led .22 vrb .95 siz 1.1 dly .45 dfb .65 nse .4 tex .75 tap .35 crm .1 drp 0 blk 24 lay .45 hrd .35 lou .47 brt .15 wid 1',
  'lead voices 2 theremin 2|soft voices 2 churchbell 2 theremin 1|chord stringstab 1|pads padD 3 padN 2 padC 2 padX 1|arps glassharp 1|bass sub 2 moog 1|tex hum 3 underwater 2 static 2 wind 2|form swell 3');
def('nocturne', 'Nocturne', 14, 12, 74, 'A piano, a room, very little else.',
  { K: '9.......2.......', P: '..2...3..2....3.', B: '9.......4.......', C: '9.....6.....5...' },
  'kick .2 kdec .3 snl 0 hat 0 shk 0 prc .16 prk .62 fil .1 lag .4 bas .5 bto .15 bln .9 pmp 0 md -.6 ext 2.4 hr 6 chd .4 chl .9 pad .55 padb .35 arp .3 arr .5 led .85 vrb .6 siz .6 dly .25 nse .05 tex .3 tap .25 drp .05 blk 16 lay .4 hrd 0 lou .46 brt .4 wid .8',
  'lead piano 5 strings 1|soft piano 3 strings 2 musicbox 1|chord pianochd 4 ep 1|pads padS 3 padC 1|arps piano 2 harp 2|bass sub 2 moog 1|tex rain 2 room 4|form swell 1 song 2');
def('shoegaze', 'Shoegaze', 25, 41, 102, 'Guitars as weather, voices underneath.',
  { K: '9.....9.9.......', S: BACK, H: '7.5.7.5.7.5.7.5.', B: '9.7.9.7.9.7.9.7.', C: '9...............' },
  'kick .62 kdrv .35 snr .85 snt .6 hat .4 drm .75 crs .35 bas .7 bto .5 bdr .4 bln .8 pmp .15 md .8 ext 1.8 hr 4 chd .55 chl 1 pad 1 padb .75 arp .15 led .5 vrb .9 siz .85 dly .4 nse .35 tap .4 tex .1 drp .2 blk 16 lay .7 hrd .32 lou .72 brt .6 wid 1.1',
  'lead voices 3 strings 1 supersaw 1|soft voices 3 whistle 1|chord wide 3 stringstab 1|pads padW 3 padC 2 padS 1|arps harp 1|bass saw 2 moog 1|tex wind 1 static 1|form asc 3 song 2');
def('berlin', 'Berlin school', 22, 18, 112, 'Sequencers running under the stars.',
  { K: FOUR, H: '..3...3...3...3.', B: '9.7.7.7.9.7.7.7.' },
  'kick .16 kdec .3 snl 0 hat .2 shk .1 prc .1 fil .1 bas .75 bto .45 bln .4 bml .3 pmp .1 md -1 ext 1.4 hr 1.6 chd .05 pad .8 padb .4 arp 1.05 led .55 vrb .6 siz .75 dly .65 dfb .52 nse .3 tex .2 tap .2 drp .05 blk 32 lay .55 hrd .05 lou .58 brt .5 wid .95',
  'lead theremin 2 flute 2 whistle 1 voices 1|soft theremin 1 flute 2 voices 1|chord wide 1|pads padS 3 padC 3 padX 1|arps square 3 pluck 2 blip 1|bass moog 3 square8 1|tex wind 2 hum 1|form asc 2 hyp 2');

// ---------- slow
def('downtempo', 'Downtempo', 27, 59, 92, 'Head nodding, eyes half shut.',
  { K: '9.....5...9.....9..5....9.......', S: BACK, H: '5.7.5.7.5.7.5.75', P: '...3......3..3..', B: '9.....7..5......9..7....5.......', C: '9.......6.......' },
  'swing .2 lag .4 kick .75 kdec .4 snr .7 snl .65 hat .42 shk .25 prc .3 prk .2 bas .85 bto .25 bln .6 bml .55 pmp .25 md .1 ext 2.7 hr 4 chd .5 chl .8 pad .55 arp .25 led .5 vox .15 vrb .42 dly .4 nse .15 tex .3 tap .3 drp .12 lay .6 hrd .05 lou .62 brt .45',
  'lead flute 2 ep 2 whistle 1 harp 1|soft ep 2 flute 1 voices 1 kalimba 1|chord ep 4 organ 1|pads padS 2 padC 1 padG 1|arps kalimba 2 harp 2|bass moog 2 sub 1|tex room 2 birds 2 sea 1|form song 2 hyp 1');
def('triphop', 'Trip hop', 28, 78, 83, 'Dusty drums, a sad film, smoke.',
  { K: '9......59.5.....9..5....9.5.....', S: '....9.......9..2', H: '7.5.7.5575.57.55', B: '9......7..5.....9....5..7.......', C: '9.......................5.......' },
  'swing .18 lag .55 kick .85 kdec .4 kdrv .35 snr .9 snl .9 snt .45 hat .45 brk .55 crs .38 drm .4 prc .15 gho .5 bas .95 bto .2 bln .7 bml .45 pmp .2 md -1.1 ext 1.8 hr 2 chd .45 chl .9 pad .55 padb .3 arp .12 led .5 vrb .45 dly .4 nse .15 tex .5 tap .55 drp .12 hrd .2 lou .66 brt .35',
  'lead theremin 2 piano 2 voices 2|soft piano 2 voices 2 theremin 1|chord stringstab 3 ep 2|pads padS 3 padC 2|arps harp 1 musicbox 1|bass sub 2 moog 2|tex room 4 rain 1|form song 2 hyp 1');
def('lofi', 'Lo-fi beats', 18, 86, 76, 'A tape left on the windowsill.',
  { K: '9......6.39.....9......6..9.....', S: '....8.......8...', H: '7.5.7.5.7.5.7.55', B: '9.....5...7.....', C: '9.....5...7.....' },
  'swing .3 lag .8 kick .65 kdec .3 snr .75 snl .55 hat .35 met .3 prc .1 gho .4 bas .75 bto .15 bln .7 bml .4 pmp .35 md .3 ext 3 hr 8 chd .75 chl .8 pad .3 arp .08 led .5 vrb .25 dly .2 nse .03 tex .6 tap .95 crm .12 drp 0 blk 8 lay .5 hrd .05 lou .56 brt .25 wid .55',
  'lead piano 2 kalimba 2 harp 1 ep 1|soft kalimba 2 piano 2|chord ep 3 pianochd 3|pads padS 1 padG 1|arps kalimba 1|bass sub 2 moog 1|tex rain 8 room 1|form song 3');
def('vapor', 'Vaporwave', 12, 92, 66, 'A shopping mall, years after closing.',
  { K: '9.......9.......', S: BACK, H: '5...5...5...5...', B: '9.....7...5.....', C: '9.........5.....' },
  'lag .3 kick .6 kdec .5 snr .85 snl .6 snt .95 hat .3 drm .75 prc .05 bas .7 bto .3 bln .8 bml .4 pmp .25 md 1.1 ext 3 hr 4 chd .7 chl 1 pad .7 padb .4 arp .15 arr .5 led .5 vrb .8 siz .75 dly .4 nse .08 tex .35 tap 1.15 crm .1 drp 0 blk 8 lay .55 hrd .05 lou .54 brt .3 wid .95',
  'lead brass 2 bell 2 ep 1|soft bell 2 ep 1 voices 1|chord ep 3 wide 2|pads padG 2 padW 2 padC 1|arps bell 1|bass moog 2 square8 1|tex room 2 train 2 static 1|form song 1 swell 2');
def('witch', 'Witch house', 21, 97, 66, 'Slow, drowned and lit from below.',
  { K: '9.........9.....9......9........', S: '........9.......', H: '9.9.9.9.9.999.9.', B: '9...............9......9........' },
  'kick .9 kdec .95 kdrv .45 snr .3 snl .8 snt .8 hat .45 met .6 crs .45 drm .55 prc .12 prk .8 bas .9 bto .3 bdr .5 bln .95 pmp .35 md -2 ext 1 hr 2 chd .2 chl 1 pad .9 padb .25 arp .18 led .55 vox .25 vrb .9 siz .8 dly .5 dfb .55 nse .3 tex .35 tap .7 crm .25 stu .15 drp .1 lay .55 hrd .42 lou .62 brt .25 wid .95',
  'lead voices 3 square 2 theremin 1|soft voices 3 churchbell 1|chord wide 2 stringstab 1|pads padC 4 padN 1 padD 1|arps square 1 bell 1|bass eight 3 reese 1|tex static 2 rain 1 hum 1|form hyp 1 swell 1 song 1');
def('dub', 'Dub', 32, 66, 71, 'The bass talks, the echo answers.',
  { K: '........9.......', S: '........7.......', H: '5.7.5.7.5.7.5.7.', P: '...3..3......3..', B: '9..6..9.....6.5.9..6..5.9.......', C: '..8...8...8...8.' },
  'swing .15 lag .35 kick .8 kdec .45 snr .5 snl .6 snt .4 hat .4 prc .38 prk .25 fil .5 bas 1.05 bto .1 bln .6 bml .6 pmp .1 md -.8 ext 1.5 hr 2 chd .7 chl .12 pad .25 arp .05 led .4 vrb .55 dly 1 dfb .74 nse .25 tex .2 tap .45 drp .04 lay .5 hrd .08 lou .66 brt .4',
  'lead flute 3 whistle 1 brass 1|soft flute 2 voices 1|chord organ 3 dubstab 2|pads padO 1 padS 1|arps organ 1|bass sub 4 moog 1|tex sea 2 cicada 1|form hyp 2 song 1');

// ---------- the house side
def('dubtechno', 'Dub techno', 37, 30, 121, 'One chord dissolving in its own echo.',
  { K: FOUR, S: '....3.......3...', H: '..5...5...5...5.', O: '..3...3...3...3.', P: '.......2......3.', B: '..5...7...5...7.', C: '..9..5....7..3..' },
  'kick .82 kdec .5 kdrv .15 kpt .15 snl .3 hat .35 prc .15 bas .9 bto .06 bln .8 pmp .55 md -1 ext 2 hr 1 chd .95 chl .15 pad .35 padb .25 arp .03 led .1 vrb .75 siz .8 dly 1.05 dfb .7 nse .25 tex .5 tap .3 drp .04 blk 32 lay .45 hrd .08 lou .66 brt .3 wid .95',
  'lead voices 1 glassharp 1|soft voices 1 glassharp 1|chord dubstab 5|pads padN 2 padS 1 padD 1|arps blip 1|bass sub 3 rumble 1|tex rain 5 static 2|form hyp 4');
def('microhouse', 'Microhouse', 41, 47, 125, 'House music made from crumbs.',
  { K: FOUR, S: '....5.......5...', H: '..6...6...6...62', P: '..4..3.4..3..4.5', B: '..7..5....7...5.', C: '.......6......5.' },
  'swing .16 kick .75 kdec .18 kpt .65 snl .42 snt .1 hat .64 hdec .12 prc .6 prk .75 gho .4 bas .75 bto .35 bln .22 bml .35 pmp .3 md -.3 ext 2.2 hr 2 chd .35 chl .12 pad .25 arp .2 led .2 vox .55 vrb .22 dly .35 nse .1 tex .2 crm .15 stu .35 drp .15 lay .5 hrd .08 lou .66 brt .55',
  'lead ep 1 blip 2|soft ep 2 kalimba 1|chord ep 2 organ 1 dubstab 1|pads padG 1 padN 1|arps blip 3 kalimba 1|bass fmbass 3 donk 1|tex room 3|form hyp 3');
def('minimal', 'Minimal techno', 48, 35, 126, 'Very few things, exactly placed.',
  { K: FOUR, S: '....4.......4...', H: '..5...5...5...5.', P: '...4..4.....4.3.', B: '..7....5..7...3.' },
  'kick .88 kdec .25 kpt .5 snl .35 snt .08 hat .68 shk .24 hdec .12 prc .6 prk .55 bas .85 bto .25 bln .25 pmp .3 md -1.2 ext 1 hr .6 chd .12 chl .1 pad .2 padb .2 arp .35 led .1 vrb .25 dly .4 nse .15 tex .15 drp .12 blk 32 lay .38 hrd .12 lou .7 brt .45',
  'lead blip 2|soft glassharp 1 voices 1|chord dubstab 1|pads padD 1 padN 1|arps blip 3 square 1|bass donk 2 fmbass 2 sub 1|tex hum 2 static 1|form hyp 4');
def('deephouse', 'Deep house', 38, 9, 121, 'Warm chords after midnight.',
  { K: FOUR, S: BACK, H: '3.5.3.5.3.5.3.53', O: '..8...8...8...8.', P: '...3..3......3.3', B: '9..7..5...7..5..', C: '...7..7.....7...' },
  'joy .3 swing .17 lag .12 kick .8 kdec .3 snl .55 hat .5 shk .3 prc .35 prk .15 bas .9 bto .25 bln .5 bml .5 pmp .45 md .1 ext 2.9 hr 4 chd .75 chl .35 pad .55 padb .4 arp .15 led .35 vox .35 vrb .38 dly .32 nse .15 tex .2 drp .25 lay .65 hrd .04 lou .7 brt .48',
  'lead ep 2 flute 2 organ 1|soft ep 2 voices 1 flute 1|chord ep 4 organ 2 pianochd 1|pads padS 3 padG 1|arps ep 1 bell 1|bass moog 2 fmbass 1 sub 1|tex room 2 rain 1|form song 2 hyp 2');
def('jackin', 'Chicago house', 46, 14, 124, 'Piano, claps, hands in the air.',
  { K: FOUR, S: BACK, H: '5.5.5.5.5.5.5.55', O: OFF, P: '...5..5....5..5.', B: '9.....7..7..7...', C: '9..9..9...9..9..' },
  'joy .85 swing .14 kick .9 kdec .32 kpt .55 snl .8 hat .65 shk .25 prc .45 prk .2 bas .85 bto .45 bln .4 bml .45 pmp .4 md -.4 ext 1.9 hr 5 chd .95 chl .3 pad .25 arp .12 led .4 vox .65 vrb .28 dly .2 nse .25 tex .03 drp .45 lay .7 hrd .1 lou .8 brt .65',
  'lead organ 2 piano 2 brass 1|soft voices 2 piano 2|chord pianochd 5 organ 2|pads padS 3|arps organ 1 pluck 1|bass donk 2 fmbass 2 moog 1|tex room 1|form go 3 song 1 club 1');
def('french', 'French house', 53, 7, 124, 'A disco loop seen through a filter.',
  { K: FOUR, S: BACK, H: '7.5.7.5.7.5.7.55', O: OFF, P: '......3.......3.', B: '9.9..99.9.9..9.7', C: '9...9..9..9.9...' },
  'joy .8 kick .95 kdec .3 kdrv .35 snl .75 hat .7 ride .15 prc .25 crs .2 bas .9 bto .5 bln .5 bml .6 boc .35 pmp 1 md -.2 ext 2 hr 6 chd .95 chl .5 pad .35 arp .15 led .55 vox .45 vrb .22 dly .15 nse .5 tap .2 drp .6 blk 16 lay .7 hrd .18 lou .86 brt .72 wid .85',
  'lead talk 4 brass 1 square 1|soft talk 2 voices 1|chord wide 2 stringstab 2 brassstab 2|pads padS 2 padW 1|arps pluck 1|bass moog 2 fmbass 3|tex room 1|form go 3 hyp 2');
def('italo', 'Italo disco', 43, 3, 117, 'Neon, heartbreak, an arpeggiator.',
  { K: FOUR, S: BACK, H: '5.5.5.5.5.5.5.5.', O: OFF, P: '..........4.4.44', B: '9.9.9.9.9.9.9.9.', C: '..7...7...7...7.' },
  'joy .7 kick .85 kdec .3 snr .8 snl .75 snt .45 hat .55 prc .3 prk 0 drm .4 bas .95 bto .55 bln .45 boc 1 bml .1 pmp .2 md -.9 ext 1.2 hr 6 chd .45 chl .3 pad .7 padb .6 arp .7 led .85 vrb .4 dly .35 nse .15 drp .25 lay .8 hrd .06 lou .74 brt .65',
  'lead brass 2 square 2 bell 1 whistle 1|soft voices 2 bell 2 strings 1|chord stringstab 2 brassstab 2|pads padS 4 padC 1|arps square 3 pluck 2|bass moog 3 square8 2|tex sea 1|form song 2 go 2');
def('synthwave', 'Synthwave', 34, 3, 98, 'Driving at night with the top down.',
  { K: '9...9...9...9...', S: BACK, H: '5.5.5.5.5.5.5.5.', P: '............4.44', B: '9797979797979797', C: '9...............' },
  'joy .25 kick .85 kdec .4 snr 1 snl .85 snt 1 hat .4 drm .8 prc .15 prk 0 bas .95 bto .5 bln .45 pmp .4 md -.8 ext 1.4 hr 4 chd .4 chl 1 pad .8 padb .6 arp .65 led .85 vrb .5 dly .4 nse .2 tap .25 drp .35 lay .75 hrd .1 lou .74 brt .6 wid .9',
  'lead brass 3 square 2 supersaw 1|soft bell 2 voices 1 square 1|chord wide 3 brassstab 1|pads padW 3 padS 2|arps square 2 pluck 2 bell 1|bass moog 3 saw 2|tex train 1 static 1|form song 3 asc 1');
def('prog', 'Progressive house', 55, 2, 126, 'Eight minutes to open one door.',
  { K: FOUR, S: BACK, H: '..5...5...5...5.', O: OFF, P: '...3..3...3..3..', B: '..9..9.9..9..9.9', C: '9..9..9..9..9.9.' },
  'joy .55 kick .92 kdec .3 snl .6 hat .6 shk .4 prc .3 bas .88 bto .45 bln .5 bml .2 pmp .85 md -.7 ext 1.6 hr 4 chd .6 chl .5 pad .7 padb .6 arp .75 led .7 vox .15 vrb .5 siz .55 dly .42 nse .7 drp .85 blk 16 lay .8 hrd .15 lou .84 brt .7 wid .95',
  'lead pluck 4 supersaw 2|soft piano 2 voices 1 pluck 1|chord sawstab 3 wide 2|pads padW 3 padS 2|arps pluck 4 bell 1|bass saw 2 reese 2|tex wind 1|form club 4 go 1 asc 1');
def('melodic', 'Melodic techno', 57, 22, 123, 'Melancholy with a very good kick.',
  { K: FOUR, S: '....6.......6...', H: '..6...6...6...6.', O: '..5...5...5...5.', P: '...4..4....4..4.', B: '..9..7.9..9..7.9', C: '9.....7.....5...' },
  'joy .15 kick .92 kdec .38 kdrv .25 snl .5 hat .5 shk .4 prc .4 prk .3 bas .92 bto .45 bdr .25 bln .6 bml .25 pmp .7 md -1.2 ext 1.7 hr 3 chd .4 chl .4 pad .7 padb .45 arp .8 led .8 vrb .55 siz .6 dly .5 nse .55 tex .1 drp .7 lay .75 hrd .2 lou .82 brt .55 wid .95',
  'lead pluck 3 bell 2 strings 1 reesel 1|soft voices 2 piano 1 harp 1 glassharp 1|chord sawstab 2 dubstab 2|pads padS 2 padG 2 padX 2|arps pluck 3 bell 1 harp 1|bass reese 3 saw 1|tex wind 1 hum 1|form club 3 asc 1 hyp 1');
def('trance', 'Trance', 66, 5, 138, 'Straight up, eyes closed.',
  { K: FOUR, S: BACK, H: '5.5.5.5.5.5.5.5.', O: OFF, P: '...3..3......3..', B: '..9...9...9...9.', C: '9.99.99.9.99.99.' },
  'joy .6 kick .95 kdec .28 kpt .5 snl .7 hat .7 ride .35 shk .4 prc .2 bas .9 bto .5 bln .45 boc .15 pmp .85 md -.9 ext 1.1 hr 8 chd .65 chl .5 pad .8 padb .7 arp .85 led 1.05 vrb .6 siz .65 dly .45 nse .85 drp 1.05 lay .9 hrd .2 lou .92 brt .8 wid 1',
  'lead supersaw 5 pluck 2|soft strings 2 piano 2 voices 1 harp 1|chord wide 3 sawstab 2|pads padS 3 padW 2|arps pluck 4 harp 1|bass saw 4|tex wind 1|form club 4 go 2');
def('goa', 'Goa trance', 71, 13, 145, 'Coiled lines, incense, sunrise.',
  { K: FOUR, S: '....5.......5...', H: '5.5.5.5.5.5.5.5.', O: OFF, P: '..3..3..3..3..3.', B: '..99..99..99..99' },
  'joy .15 kick .92 kdec .2 kpt .55 snl .5 hat .6 prc .35 prk .4 bas .9 bto .4 bln .3 pmp .5 md -2.5 ext 1 hr 1.5 chd .1 pad .5 padb .5 arp 1.1 led .75 acd .75 acq .5 vrb .45 dly .5 nse .55 tex .15 drp .5 blk 16 lay .95 hrd .25 lou .88 brt .7 wid 1',
  'lead scream 2 square 2 metal 1|soft theremin 2 flute 2 voices 1|chord sawstab 1|pads padC 2 padS 2|arps square 3 metal 1 pluck 1|bass donk 2 saw 2|tex cicada 2 wind 1|form hyp 2 club 2');
def('psy', 'Psytrance', 78, 21, 146, 'A liquid machine, eyes everywhere.',
  { K: FOUR, S: '....5.......5...', H: '..7...7...7...7.', O: '..5...5...5...5.', P: '.....4....3....4', B: '.999.999.999.999' },
  'kick .95 kdec .12 kpt .75 kdrv .3 snl .5 hat .84 prc .3 prk .7 bas 1 bto .35 bln .22 pmp .25 md -2.2 ext .8 hr .6 chd .05 pad .3 padb .3 arp .6 led .6 acd .35 acq .6 vrb .3 dly .4 nse .7 tex .15 crm .1 stu .45 drp .75 lay .75 hrd .4 lou .92 brt .7 wid .95',
  'lead metal 2 drill 1 scream 2 blip 1|soft theremin 2 voices 1|chord dubstab 1|pads padD 2 padN 1 padC 1|arps blip 3 metal 2|bass donk 3 saw 1|tex cicada 2 hum 1|form club 3 hyp 2');
def('eurodance', 'Eurodance', 64, 0, 134, 'Piano, a rap nobody remembers, joy.',
  { K: FOUR, S: BACK, H: '5.5.5.5.5.5.5.5.', O: OFF, P: '......3..3......', B: '..9...9...9..99.', C: '9..9..9...9.9...' },
  'joy 1 kick 1 kdec .28 kdrv .3 kpt .6 snl .8 hat .7 prc .2 bas .9 bto .55 bln .4 boc .3 pmp .6 md -.6 ext 1 hr 8 chd .95 chl .28 pad .45 arp .35 led 1 vox .65 vrb .35 dly .25 nse .4 drp .7 blk 8 lay .8 hrd .25 lou .9 brt .85',
  'lead hoover 2 supersaw 2 square 2|soft piano 3 voices 2|chord pianochd 4 ravestab 3|pads padS 3 padC 1|arps square 1 pluck 1|bass donk 3 saw 1|tex wind 1|form go 5 song 1');

// ---------- acid, Detroit and the machines
def('acidhouse', 'Acid house', 52, 28, 121, 'One silver box, one smiley, one knob.',
  { K: FOUR, S: BACK, H: '5.5.5.5.5.5.5.5.', O: OFF, P: '......4..4....4.', B: '9.....5.........' },
  'joy .25 swing .1 kick .85 kdec .4 snr .3 snl .7 hat .6 prc .4 prk .2 bas .5 bto .15 bln .4 pmp .25 md -1.2 ext .8 hr .3 chd .12 pad .15 arp .02 led .08 acd 1.05 acq .5 vox .25 vrb .22 dly .35 nse .15 drp .3 blk 16 lay .5 hrd .22 lou .78 brt .6 wid .6',
  'lead square 1 whistle 1|soft voices 2 whistle 1|chord organ 1 ravestab 1|pads padC 1 padS 1|arps square 1|bass sub 2 eight 1|tex room 1|form hyp 4 club 1');
def('bleep', 'Bleep techno', 50, 54, 122, 'A hearing test with a sub under it.',
  { K: '9...9...9...9.5.', S: '....7.......7..3', H: '5.75.57.5.75.57.', P: '..5..5....5..5..', B: '9..7..5.....7...', C: '.......5........' },
  'swing .06 kick .85 kdec .45 snr .6 snl .55 hat .45 prc .55 prk .6 bas 1.1 bto .02 bln .8 bml .45 pmp .1 md -1 ext .6 hr 1 chd .12 pad .3 arp .75 led .45 vrb .3 dly .45 nse .1 tex .15 drp .2 lay .5 hrd .12 lou .76 brt .5',
  'lead blip 3 square 1|soft glassharp 1 bell 1 voices 1|chord organ 1|pads padG 2 padD 1|arps blip 5|bass sub 5|tex static 2 hum 1|form hyp 3 club 1');
def('detroit', 'Detroit techno', 60, 28, 129, 'Machines with a memory of jazz.',
  { K: FOUR, S: '....6.......6..2', H: '7575757575757575', O: OFF, P: '...5..5...5..5..', B: '9..7..7...9..5..', C: '9..9..9.........9..9..9....9....' },
  'joy .15 swing .05 kick .92 kdec .3 kdrv .25 snl .55 hat .65 ride .5 prc .45 prk .25 bas .85 bto .4 bln .35 bml .45 pmp .3 md -.2 ext 3 hr 2 chd .9 chl .25 pad .65 padb .55 arp .45 led .5 acd .1 vrb .45 siz .55 dly .4 nse .2 tex .05 drp .3 blk 16 lay .8 hrd .18 lou .82 brt .65 wid .9',
  'lead strings 2 bell 2 square 1|soft strings 3 bell 1 flute 1|chord sawstab 3 dubstab 2 stringstab 1|pads padS 4 padX 1|arps bell 2 pluck 1 blip 1|bass fmbass 2 moog 2 saw 1|tex wind 1 train 1|form hyp 3 club 1');
def('electro', 'Electro', 54, 68, 128, 'Robots learning to dance.',
  { K: '9.....9...9.....', S: BACK, H: '9.9.9.9.9.9.9.99', O: '..............7.', P: '...3......3..5..', B: '9..9..9...99....9..9..9......9..', C: '........7.......' },
  'joy .3 kick .95 kdec .7 kpt .5 snr .7 snl .8 snt .25 hat .55 met .7 prc .35 prk .55 bas .9 bto .5 bln .35 bml .4 boc .3 pmp .1 md -1.2 ext .9 hr 1.5 chd .2 pad .45 padb .4 arp .55 led .7 vox .15 vrb .3 dly .35 nse .15 crm .1 stu .15 drp .3 lay .65 hrd .22 lou .82 brt .65',
  'lead talk 4 square 2 blip 1|soft voices 1 strings 1 talk 1|chord stringstab 2 sawstab 1|pads padS 2 padC 2|arps blip 2 square 2|bass square8 2 moog 2 fmbass 1|tex static 2 radio 2|form hyp 2 song 2');
def('newbeat', 'New beat', 42, 58, 109, 'A record at the wrong speed, on purpose.',
  { K: FOUR, S: BACK, H: '..5...5...5...5.', P: '........4..4..4.', B: '9.99..9.9.99..9.', C: '9.........5.....' },
  'kick .9 kdec .45 kdrv .35 snr .8 snl .8 snt .6 hat .4 prc .35 prk .3 drm .5 bas .95 bto .45 bdr .35 bln .35 pmp .1 md -2 ext .7 hr .8 chd .45 chl .2 pad .5 padb .3 arp .15 led .55 acd .25 acq .5 vox .35 vrb .45 nse .1 tex .15 drp .25 lay .6 hrd .35 lou .8 brt .45',
  'lead brass 2 voices 2 square 1|soft voices 3 churchbell 1|chord ravestab 2 stringstab 2|pads padC 4|arps square 1|bass square8 3 moog 1 grind 1|tex train 2 hum 1|form hyp 2 song 1');
def('ebm', 'EBM', 65, 42, 122, 'Boots, sweat, a sixteenth-note bass.',
  { K: FOUR, S: BACK, H: '..7...7...7...7.', P: '......4.....4..4', B: '9.99.99.9.99.99.' },
  'joy .15 kick 1 kdec .28 kdrv .5 kpt .6 snr 1 snl .95 snt .4 hat .5 prc .3 prk .7 drm .35 crs .35 bas 1 bto .65 bdr .5 bln .4 boc .3 bml .2 pmp .05 md -2 ext .4 hr .6 chd .2 chl .2 pad .3 padb .3 arp .12 led .6 vox .3 vrb .22 dly .15 nse .15 tex .1 drp .3 lay .55 hrd .52 lou .88 brt .6',
  'lead square 2 brass 2 hoover 1|soft voices 2 brass 1|chord brassstab 1 ravestab 1|pads padC 2 padD 1|arps square 2|bass square8 3 moog 1 grind 2|tex train 1 hum 2|form song 2 hyp 2');
def('hypnotic', 'Hypnotic techno', 58, 36, 132, 'The same bar until it changes you.',
  { K: FOUR, S: '....2.......2...', H: '..5...5...5...5.', P: '...5..5..5..5..5', B: '.579.579.579.579' },
  'kick .95 kdec .42 kdrv .3 snl .25 hat .6 shk .42 ride .34 prc .65 prk .55 bas .95 bto .05 bln .7 pmp .6 md -2 ext .7 hr .2 chd .05 pad .4 padb .2 arp .85 led .08 vrb .55 siz .7 dly .55 dfb .55 nse .25 tex .3 drp .08 blk 32 lay .5 hrd .25 lou .82 brt .4 wid .95',
  'lead blip 2|soft voices 1 theremin 1|chord dubstab 1|pads padD 3 padN 2|arps blip 4 metal 2 glassharp 1|bass rumble 4 sub 1|tex hum 3 wind 1|form hyp 5');
def('tribal', 'Tribal techno', 62, 50, 130, 'Skins, wood and a kick drum.',
  { K: FOUR, S: '....3.......3...', H: '5.5.5.5.5.5.5.5.', O: '..5...5...5...5.', P: '6.45.65.4.65.45.', B: '..5..7....5..7..' },
  'joy .1 swing .16 kick .95 kdec .32 snl .35 hat .5 shk .7 prc 1.1 prk .02 gho .5 drm .35 fil .7 bas .75 bto .1 bln .4 pmp .35 md -1.6 ext .7 hr .4 chd .08 pad .2 arp .2 led .12 vox .4 vrb .3 dly .3 nse .15 tex .25 drp .25 lay .65 hrd .15 lou .82 brt .5',
  'lead flute 1 voices 1|soft flute 2 voices 2|chord dubstab 1|pads padD 1 padN 1|arps marimba 3 kalimba 1|bass rumble 2 sub 1|tex cicada 3 birds 1 rain 1|form hyp 4');
def('peak', 'Warehouse techno', 69, 30, 137, 'Concrete, strobe, four in the morning.',
  { K: FOUR, S: BACK, H: '..7...7...7...75', O: OFF, P: '...4..4...4..4..', B: '.579.579.579.579', C: '...7......7.....' },
  'joy .1 kick 1.05 kdec .42 kdrv .55 kpt .45 snl .7 hat .7 ride .4 shk .3 prc .4 prk .5 crs .25 drm .35 bas .95 bto .1 bdr .35 bln .7 pmp .65 md -2 ext .8 hr .8 chd .5 chl .2 pad .35 padb .3 arp .35 led .45 acd .25 acq .6 vrb .4 dly .35 nse .55 tex .15 drp .7 lay .7 hrd .45 lou .94 brt .6',
  'lead hoover 2 metal 2 scream 1|soft voices 2 bell 1 strings 1|chord dubstab 3 ravestab 2|pads padC 2 padD 2 padG 1|arps metal 1 blip 2 square 1|bass rumble 4 grind 1|tex hum 2 train 1|form club 3 hyp 3');
def('acidtechno', 'Acid techno', 72, 37, 139, 'Two silver boxes arguing.',
  { K: FOUR, S: BACK, H: '5.7.5.7.5.7.5.75', O: OFF, P: '......3..3....3.', B: '..9...9...9...9.', C: '..........5.....' },
  'joy .1 kick 1 kdec .32 kdrv .5 kpt .5 snl .75 hat .7 ride .2 prc .3 prk .45 crs .25 bas .75 bto .3 bln .35 pmp .45 md -1.9 ext .7 hr .7 chd .3 chl .2 pad .3 arp .05 led .3 acd 1.15 acq .75 vrb .28 dly .35 nse .5 drp .75 lay .65 hrd .48 lou .93 brt .65',
  'lead scream 2 hoover 1 square 1|soft whistle 1 voices 2|chord ravestab 2 dubstab 1|pads padC 2 padD 1|arps square 1|bass saw 2 rumble 1 donk 1|tex hum 1 static 1|form club 4 hyp 2');

// ---------- furious
def('hardacid', 'Hard acid', 83, 26, 151, 'The boxes have stopped arguing and attack.',
  { K: FOUR, S: BACK, H: '5.7.5.7.5.7.5.77', O: OFF, P: '...4..4......4.4', B: '..9...9...9...9.', C: '...7..7.......7.' },
  'joy .2 kick 1.05 kdec .3 kdrv .74 kpt .6 snl .8 hat .75 ride .2 prc .35 prk .8 crs .5 fil .7 bas .85 bto .5 bdr .6 bln .4 pmp .5 md -2 ext .4 hr .5 chd .35 chl .15 pad .2 arp .05 led .5 acd 1.2 acq 1 vrb .22 dly .3 nse .6 crm .15 stu .25 drp .95 lay .65 hrd .72 lou 1 brt .7',
  'lead scream 2 screech 2 square 1|soft whistle 1 voices 2|chord ravestab 2 dubstab 1|pads padC 1 padD 2|arps metal 1|bass grind 2 crush 1 saw 1|tex hum 1 static 1|form club 5 strobe 1');
def('schranz', 'Hard techno', 85, 38, 152, 'A train that has lost its brakes.',
  { K: '9...9...9...9.5.', S: '....7.......7...', H: '7575757575757575', O: '..9...9...9...9.', P: '3.535.353.535.35', B: '.799.799.799.799' },
  'kick 1.08 kdec .34 kdrv .8 kpt .5 snl .6 hat .8 hdec .35 ride .6 shk .5 prc .8 prk .85 crs .85 drm .3 fil .6 bas .9 bto .2 bdr .7 bln .7 pmp .8 md -2.2 ext .3 hr .2 chd .25 chl .15 pad .12 arp .12 led .22 acd .15 acq .9 vrb .22 dly .2 nse .6 crm .15 stu .15 drp .7 blk 16 lay .7 hrd .82 lou 1.02 brt .65 wid .8',
  'lead screech 2 drill 1|soft voices 2 theremin 1|chord dubstab 2 ravestab 1|pads padD 2|arps metal 2|bass rumble 3 crush 2|tex train 2 hum 2|form hyp 3 club 2');
def('industrial', 'Industrial', 81, 55, 141, 'A factory that knows it is a drum.',
  { K: '9...9...9...9.5.', S: '....8.......8...', H: '..5...5...5...5.', P: '5..5..7...5.7..5', B: '.799.799.799.799', C: '...7....7.......' },
  'kick 1.08 kdec .45 kdrv .85 kpt .35 snr .7 snl .8 snt .6 hat .5 prc 1 prk 1 crs .75 drm .55 fil .7 bas .9 bto .3 bdr .9 bln .7 pmp .5 md -2.8 ext .3 hr .4 chd .4 chl .15 pad .3 padb .15 arp .15 led .4 vrb .45 siz .6 dly .25 nse .7 tex .35 crm .3 stu .25 drp .7 lay .7 hrd .92 lou 1 brt .5',
  'lead screech 2 drill 2 metal 1|soft voices 2 churchbell 2|chord clank 4 dubstab 1|pads padD 3 padN 2|arps metal 2 drill 1|bass rumble 2 crush 3|tex train 3 hum 2 static 2|form club 3 hyp 2');
def('powernoise', 'Power noise', 90, 49, 128, 'Rhythm as a form of static.',
  { K: '9...9..59...9...', S: '....9..5....9..5', H: '9.9.9.9.9.9.9.9.', P: '..75..75..75..75', B: '9.9.9.9.9.9.9.9.' },
  'kick 1.1 kdec .5 kdrv 1.1 kpt .3 snr .9 snl .95 snt .7 hat .5 prc .9 prk 1 crs 1.1 drm .4 fil .6 bas .95 bto .6 bdr 1.2 bln .8 pmp .2 md -3 ext 0 hr .2 chd .05 pad .12 padb .1 arp .02 led .35 vrb .3 dly .12 nse 1 tex .55 crm .8 stu .35 drp .45 lay .55 hrd 1.15 lou 1.04 brt .45',
  'lead drill 3 screech 2|soft theremin 1 voices 1|chord sawstab 1|pads padN 3 padD 2|arps drill 1|bass crush 5|tex static 5 train 1|form hyp 2 strobe 2');
def('hardstyle', 'Hardstyle', 86, 11, 153, 'An anthem played by the kick drum.',
  { K: FOUR, S: BACK, H: '..7...7...7...7.', O: '..5...5...5...5.', P: '......3.........', B: '.999.999.999.999', C: '9..9..9..9..9.9.' },
  'joy .45 kick 1.12 kdec .62 kdrv .92 kpt .7 snl .7 hat .6 prc .1 prk .7 crs .3 bas .85 bto .55 bdr .7 bln .6 pmp .9 md -.8 ext 1 hr 8 chd .55 chl .6 pad .6 padb .7 arp .3 led 1.1 vox .3 vrb .5 dly .3 nse .9 stu .15 drp 1.2 lay .75 hrd .7 lou 1.02 brt .8 wid 1',
  'lead supersaw 4 hoover 2 screech 1|soft piano 2 strings 2 voices 2|chord wide 3 ravestab 1|pads padS 2 padW 2 padC 1|arps pluck 1|bass donk 2 grind 1|tex wind 1|form club 4 go 1');
def('happyhc', 'Happy hardcore', 89, 1, 170, 'Sugar at a hundred and seventy.',
  { K: FOUR, S: BACK, H: '..7...7...7...7.', O: OFF, P: '......3..3......', B: '..9...9...9...9.', C: '9..9..9...9..9..' },
  'joy 1 kick 1.05 kdec .24 kdrv .5 kpt .7 snl .8 hat .65 brk .35 prc .1 bas .85 bto .5 bln .4 boc .3 pmp .6 md 1.9 ext 1 hr 8 chd .95 chl .3 pad .5 padb .8 arp .4 led 1.1 vox .7 vrb .35 dly .25 nse .6 drp 1 blk 8 lay .85 hrd .4 lou .98 brt 1 wid .9',
  'lead supersaw 4 hoover 1 piano 1|soft piano 4 voices 2|chord pianochd 5 ravestab 1|pads padS 3 padW 1|arps pluck 2|bass donk 3 saw 1|tex birds 1|form go 4 song 1');
def('gabber', 'Gabber', 95, 14, 184, 'The kick drum is the melody now.',
  { K: FOUR, S: '....7.......7...', H: '..7...7...7...7.', O: OFF, P: '..............4.', B: '..9...9...9...9.', C: '9..9..9.........' },
  'kick 1.15 kdec .6 kdrv 1.08 kpt .6 snl .55 hat .6 prc .15 prk .95 crs .5 fil .9 bas .6 bto .6 bdr .9 bln .4 pmp .6 md -1.6 ext .4 hr 3 chd .55 chl .2 pad .22 arp .05 led .9 vox .25 vrb .25 dly .15 nse .7 crm .2 stu .25 drp 1.1 lay .6 hrd .95 lou 1.05 brt .75 wid .8',
  'lead hoover 4 screech 2|soft voices 2 strings 1 piano 1|chord ravestab 4|pads padC 2 padS 1|arps square 1|bass grind 1 donk 1 crush 1|tex static 1|form club 4 strobe 2');
def('speedcore', 'Speedcore', 99, 27, 238, 'Past dancing.',
  { K: '9.9.9.9.9.9.9.9.', S: '....7.......7...', H: '..5...5...5...5.', P: '........4...4.4.', B: '9...............' },
  'kick 1.12 kdec .22 kdrv 1.2 kpt .8 snl .6 hat .45 prc .35 prk 1 crs 1 fil 1.2 gho .5 bas .45 bto .7 bdr 1.2 bln .5 pmp .3 md -2.8 ext 0 hr .6 chd .25 chl .15 pad .1 arp .1 led .7 vrb .15 dly .1 nse 1 tex .15 crm .55 stu .8 drp .9 lay .6 hrd 1.2 lou 1.06 brt .7 wid .8',
  'lead screech 3 drill 2 siren 1|soft voices 1 strings 1|chord ravestab 2 sawstab 1|pads padD 1 padC 1|arps drill 1|bass crush 2 grind 1|tex static 3|form strobe 4 club 1');
def('singeli', 'Singeli', 97, 62, 206, 'A wedding in Dar es Salaam, fast forward.',
  { K: '9...9..59...9.5.', S: '....7..7....7.7.', H: '7575757575757575', P: '5.75.75.5.75.757', B: '9.......9.......', C: '9.7.9.7.9.7.9.7.' },
  'joy .3 kick .8 kdec .18 kdrv .35 kpt .7 snr .6 snl .65 hat .6 shk .7 prc .9 prk .25 fil 1 gho .7 bas .5 bto .3 bln .35 pmp .1 md .8 ext .8 hr 1 chd .45 chl .1 pad .15 arp 1.1 led .8 vox .85 vrb .15 dly .15 nse .15 crm .2 stu .6 drp .35 blk 8 lay .8 hrd .35 lou .94 brt .95',
  'lead square 2 marimba 3 blip 1|soft marimba 2 flute 1|chord chipstab 1 organ 1|pads padS 1|arps marimba 4 square 1 blip 1|bass donk 1 fmbass 1|tex crowd 1|form hyp 2 thru 1 strobe 1');

// ---------- the broken side
def('motorik', 'Motorik', 35, 22, 146, 'An empty motorway, a perfect surface.',
  { K: '9...9.9.9...9.9.', S: BACK, H: '9.7.9.7.9.7.9.7.', B: '9.9.9.9.9.9.9.9.', C: '9...............' },
  'joy .1 kick .7 kdec .3 snr .9 snl .65 snt .35 hat .5 met .35 brk .3 drm .45 prc .08 bas .85 bto .4 bln .6 bml .25 pmp .05 md .9 ext 1.2 hr 1 chd .45 chl 1 pad .55 padb .5 arp .6 arr .5 led .6 vrb .4 dly .45 nse .15 tex .15 tap .4 drp .08 blk 32 lay .6 hrd .12 lou .72 brt .55',
  'lead flute 2 square 2 theremin 1 whistle 1|soft flute 2 organ 1 voices 1|chord organ 3 wide 1|pads padO 3 padS 2|arps square 2 organ 1 harp 1|bass moog 3 saw 1|tex train 2 radio 1|form hyp 3 asc 2');
def('bigbeat', 'Big beat', 61, 61, 118, 'A rock band falling down the stairs in time.',
  { K: '9..9......9.....9..9..9...9.....', S: '....9.......9..5', H: '7.7.7.7.7.7.7.7.', P: '......3.......3.', B: '9..9..7...9.....9..9..7...5.7...', C: '9.........7.....' },
  'joy .35 swing .08 kick 1 kdec .4 kdrv .55 snr .95 snl 1 snt .5 hat .55 brk 1 drm .55 crs .65 gho .5 fil .8 prc .15 bas .95 bto .5 bdr .6 bln .5 bml .4 pmp .2 md -1.2 ext .7 hr 1.5 chd .55 chl .3 pad .2 arp .1 led .7 acd .35 acq .8 vox .45 vrb .25 dly .2 nse .4 tap .2 crm .15 stu .35 drp .75 lay .7 hrd .5 lou .92 brt .65',
  'lead hoover 1 scream 2 square 1 drill 1|soft theremin 1 organ 1 voices 1|chord organ 2 ravestab 2 brassstab 1|pads padS 1 padC 1|arps square 1|bass grind 2 saw 1 fmbass 1|tex room 2 radio 1|form club 3 song 1');
def('rave', 'Breakbeat rave', 73, 59, 146, 'Whistles, white gloves, a chopped piano.',
  { K: '9..9......9.....9..9..9...9.....', S: '....9..3.3..9..5', H: '7.7.7.7.7.7.7.7.', O: '..5...5...5...5.', B: '9.......7..7....9.....7...7.....', C: '9..9..9...9.9...' },
  'joy .55 kick .95 kdec .4 kdrv .4 snr .9 snl .85 hat .55 brk 1.1 drm .4 crs .45 gho .5 fil .8 bas 1 bto .08 bln .8 bml .45 pmp .3 md -1 ext 1 hr 4 chd 1 chl .25 pad .35 arp .25 led .8 acd .1 vox .75 vrb .35 dly .3 nse .4 tap .15 stu .45 drp .75 blk 8 lay .8 hrd .38 lou .92 brt .8',
  'lead hoover 4 square 1 siren 1|soft piano 3 strings 1 voices 2|chord ravestab 3 pianochd 3|pads padS 3 padC 1|arps blip 1 square 1|bass sub 4 reese 1|tex crowd 2|form go 2 club 2 song 1 thru 1');
def('garage', 'UK garage', 47, 74, 132, 'Everything a little late and very well dressed.',
  { K: '9.........9..5..', S: BACK, H: '..77...7..7..77.', O: '......5.......5.', P: '.....4....4....4', B: '9..5......7..7..9.....5...7.....', C: '...7..7...7.....' },
  'joy .3 swing .3 lag .2 kick .85 kdec .28 kpt .55 snr .45 snl .8 snt .2 hat .55 hdec .15 shk .3 prc .4 prk .35 gho .5 bas 1 bto .2 bln .45 bml .55 bgl .3 pmp .3 md 0 ext 2.5 hr 4 chd .7 chl .2 pad .4 arp .1 led .35 vox .9 vrb .3 dly .3 nse .1 tex .08 stu .25 drp .45 lay .7 hrd .1 lou .78 brt .6',
  'lead organ 2 ep 1 pluck 1|soft voices 2 ep 2|chord organ 4 ep 2 pianochd 1|pads padS 2 padG 1|arps bell 1|bass sub 3 fmbass 2 reese 1|tex rain 2|form song 2 club 2');
def('amapiano', 'Amapiano', 40, 66, 112, 'A log drum with opinions, and all evening.',
  { K: '9...9...9...9...', S: '......3.....3...', H: '5.5.5.5.5.5.5.5.', P: '..5..5....5..5..', B: '......9..9....9.9...9...9..9..9.', C: '...6..6.........' },
  'joy .25 swing .16 lag .15 kick .65 kdec .25 snl .35 hat .35 shk 1 prc .55 prk .35 gho .4 bas 1.1 bto .3 bln .35 bml .5 bgl .45 pmp .2 md .2 ext 3 hr 4 chd .6 chl .4 pad .5 arp .12 led .45 vox .45 vrb .38 dly .35 nse .2 tex .12 drp .3 lay .65 hrd .05 lou .72 brt .5',
  'lead flute 2 ep 1 piano 2|soft piano 3 flute 1 voices 1|chord pianochd 2 ep 3 organ 1|pads padS 3 padG 1|arps kalimba 1|bass log 6|tex crowd 1 cicada 1|form hyp 2 song 1');
def('gqom', 'Gqom', 68, 70, 126, 'Dark, bare, tilted forward.',
  { K: '9..9..9...9..9..', S: '..........5...5.', H: '....5.......5...', P: '...6..6...6..6..', B: '9...............', C: '9..........7....' },
  'kick 1 kdec .4 kdrv .5 kpt .35 snl .4 snt .3 hat .48 shk .3 prc .8 prk .45 drm .5 gho .3 fil .6 bas .7 bto .12 bln 1 pmp .15 md -2.4 ext .5 hr .6 chd .4 chl .5 pad .55 padb .2 arp .2 led .3 vox .75 vrb .45 siz .6 dly .3 nse .35 tex .2 drp .3 lay .55 hrd .42 lou .86 brt .4',
  'lead whistle 1 voices 2 siren 1|soft voices 3 theremin 1|chord stringstab 3 brassstab 1|pads padD 3 padC 2|arps marimba 1 blip 1|bass eight 2 sub 2|tex hum 2 crowd 1|form hyp 4');
def('dembow', 'Dembow', 45, 87, 95, 'Three, three, two, forever.',
  { K: '9...9...9...9...', S: '...9..9....9..9.', H: '..5...5...5...5.', P: '......3...3...3.', B: '9.....7...9.....', C: '......7.......7.' },
  'joy .3 kick .95 kdec .45 kpt .45 snr .6 snl .85 snt .15 hat .4 prc .4 prk .3 bas .95 bto .15 bln .6 bml .35 bgl .3 pmp .25 md -1.1 ext 1.2 hr 4 chd .45 chl .2 pad .4 arp .25 led .6 vox .7 vrb .32 dly .35 nse .2 drp .4 blk 8 lay .65 hrd .15 lou .8 brt .6',
  'lead pluck 2 flute 2 marimba 1|soft flute 1 voices 2 harp 1|chord pluckch 2 organ 1|pads padS 2 padC 1|arps pluck 1 marimba 1|bass eight 3 sub 1|tex sea 1 crowd 1|form song 3 club 1');
def('dubstep', 'Dubstep', 63, 86, 140, 'Half the speed, twice the weight.',
  { K: '9.........5.....9.....5...9.....', S: '........9.......', H: '5...5...5...5.5.', P: '...3...........4', B: '9..9..9.9.......9..9..9.....9.9.', C: '..........5.....' },
  'swing .08 kick 1 kdec .4 kdrv .5 snr .8 snl 1 snt .5 hat .4 drm .4 crs .3 prc .3 prk .7 bas 1.05 bto .6 bdr .65 bln .8 bml .15 bwb 1 pmp .2 md -2.1 ext .8 hr .8 chd .25 chl .2 pad .5 padb .25 arp .1 led .45 vox .3 vrb .5 siz .6 dly .45 nse .5 tex .2 crm .2 stu .35 drp .95 lay .6 hrd .58 lou .94 brt .5',
  'lead talk 2 screech 1 metal 1|soft voices 3 piano 1 harp 1|chord dubstab 3|pads padD 2 padC 2 padX 1|arps bell 1|bass wob 5 reese 1|tex rain 2 hum 2|form club 5');
def('grime', 'Grime', 66, 79, 140, 'Cold strings, square bass, no patience.',
  { K: '9.....9.....9...9..9......9.....', S: '....9..5....9...', H: '7..7..7.7..7..7.', P: '..........4..4..', B: '9..9....9..9..9.9..9....7.7.....', C: '9..9..9.........' },
  'kick .95 kdec .4 kdrv .35 snr .5 snl .85 snt .2 hat .45 prc .25 prk .6 bas 1 bto .5 bdr .45 bln .5 bml .35 bgl .35 pmp .05 md -1.8 ext .7 hr 1 chd .75 chl .25 pad .2 arp .25 led .75 vox .3 vrb .22 dly .25 nse .1 crm .2 stu .3 drp .45 blk 8 lay .6 hrd .4 lou .88 brt .6',
  'lead square 3 brass 1 flute 1|soft bell 1 harp 1 strings 1|chord stringstab 4 brassstab 2|pads padC 1 padS 1|arps square 1 bell 1|bass square8 4 eight 1|tex rain 1|form song 2 thru 1 club 1');
def('trap', 'Trap', 52, 91, 142, 'Hats like rain on a car roof.',
  { K: '9.....9...9.....9..9....9.......', S: '........9.......', H: '9.9.9.9.9.9.9999', O: '..............5.', P: '............3...', B: '9.....7...9.....9..9....7.......', C: '9...............' },
  'kick .95 kdec .5 kdrv .45 snr .5 snl .9 snt .35 hat .65 hdec .1 prc .2 prk .6 fil .8 bas 1.1 bto .2 bdr .45 bln .95 bml .35 bgl .65 pmp .1 md -1.7 ext 1 hr 4 chd .3 chl .8 pad .5 padb .35 arp .5 arr .5 led .7 vox .4 vrb .45 dly .4 nse .2 tex .15 tap .2 stu .4 drp .55 blk 8 lay .6 hrd .28 lou .86 brt .55',
  'lead bell 3 flute 2 harp 1|soft bell 2 piano 2 flute 1|chord stringstab 1 ep 1|pads padC 2 padG 1|arps bell 3 harp 2 musicbox 1|bass eight 6|tex rain 3|form song 3 club 1');
def('liquid', 'Liquid drum & bass', 59, 96, 174, 'Fast feet, slow heart.',
  { K: '9.........9.....', S: BACK, H: '7.5.7.5.7.5.7.5.', P: '.......3......3.', B: '9.....7...5.....9..7......7.....', C: '9.....7.........' },
  'joy .2 kick .88 kdec .25 kpt .55 snr .9 snl .85 snt .3 hat .5 shk .35 ride .3 brk .5 gho .5 drm .25 prc .12 bas 1 bto .2 bln .8 bml .5 bgl .25 pmp .3 md .1 ext 2.9 hr 4 chd .55 chl .6 pad .8 padb .5 arp .3 led .6 vox .4 vrb .48 siz .5 dly .35 nse .3 tex .1 drp .65 lay .75 hrd .12 lou .86 brt .6 wid .95',
  'lead ep 1 piano 2 flute 1 strings 1|soft piano 3 voices 2 strings 1|chord ep 3 pianochd 2 wide 1|pads padS 4 padG 1|arps harp 1 bell 1 kalimba 1|bass reese 2 sub 3|tex rain 1 birds 1|form club 4 song 1');
def('jungle', 'Jungle', 77, 91, 164, 'A drum solo cut up and glued back wrong.',
  { K: '9.9.......99....9.9.....9.9.....', S: '....9..5.5..9..5....9..5.5....9.', H: '7.7.7.7.7.7.7.7.', P: '......3......3..', B: '9.........7.....9.....5.7.......', C: '..........7.....' },
  'joy .15 swing .06 kick .85 kdec .35 kdrv .35 snr 1 snl .85 snt .35 hat .5 ride .3 brk 1.2 gho .8 drm .35 crs .4 fil 1 prc .15 bas 1.12 bto .06 bln .85 bml .6 bgl .3 pmp .1 md -.9 ext 2 hr 2 chd .5 chl .3 pad .7 padb .4 arp .12 led .4 vox .65 vrb .45 siz .55 dly .55 nse .3 tex .25 tap .35 stu .7 drp .6 lay .75 hrd .32 lou .92 brt .6',
  'lead flute 2 theremin 1 whistle 1 strings 1|soft voices 2 strings 1 piano 1|chord stringstab 2 organ 1 dubstab 1|pads padS 3 padC 1 padG 1|arps blip 1|bass sub 5 eight 1|tex room 2 cicada 1 rain 1|form club 3 thru 1');
def('neuro', 'Neurofunk', 82, 76, 174, 'The bass has grown teeth.',
  { K: '9.........9.....', S: BACK, H: '7.5.7.5.7.5.7.55', P: '...3...3......3.', B: '9..7..9.7..9..7.9.....7.9.7..9.7', C: '..............5.' },
  'kick 1 kdec .22 kdrv .6 kpt .7 snr .9 snl .95 snt .3 hat .6 ride .35 brk .35 gho .4 crs .5 prc .25 prk .8 bas 1.05 bto .8 bdr .8 bln .6 bml .35 bgl .3 bwb .65 pmp .3 md -2.1 ext .6 hr .8 chd .3 chl .15 pad .4 padb .3 arp .15 led .5 vrb .3 dly .25 nse .55 tex .15 crm .2 stu .5 drp .95 lay .65 hrd .72 lou 1 brt .65',
  'lead talk 2 screech 2 drill 1|soft voices 2 bell 1 piano 1|chord dubstab 3 ravestab 1|pads padG 1 padC 1 padD 2|arps metal 2 bell 1|bass neuro 5 grind 1|tex hum 2 static 1|form club 5');
def('breakcore', 'Breakcore', 94, 83, 192, 'A harpsichord thrown into a drum machine.',
  { K: '9.9..9....99....9..9..9...9.9.9.', S: '....9..9.9..9.79...9.9..9..99.99', H: '7.7.7.7.7.7.7.7.', P: '...5......5..5..', B: '9.......7.......9....7....7.....', C: '9.......5.......' },
  'kick .95 kdec .3 kdrv .7 snr 1 snl 1 snt .3 hat .6 ride .2 brk 1.25 gho .9 crs .95 drm .3 fil 1.4 prc .35 prk .8 bas .85 bto .4 bdr .8 bln .6 bml .5 pmp .1 md -1.2 ext 1.4 hr 8 chd .35 chl .4 pad .4 arp .8 led .8 vox .35 vrb .28 dly .25 nse .5 tex .15 crm .5 stu 1.25 drp .7 blk 8 lay .8 hrd .88 lou 1.02 brt .75',
  'lead harp 2 strings 2 square 1 musicbox 1|soft harp 2 piano 2 strings 1 musicbox 1|chord harpch 2 stringstab 1 ravestab 1|pads padS 2 padC 2|arps harp 4 musicbox 1|bass grind 1 crush 1 eight 1|tex static 2|form thru 3 strobe 3');
def('footwork', 'Footwork', 74, 98, 160, 'Feet only. The rest of you is watching.',
  { K: '9..9..9.9..9..9.9..9..9...9.9.9.', S: '............9...', H: '..7...7...7...7.', P: '...5..5....5....', B: '9..7..9.........9..7..5...9.....', C: '......7.........' },
  'swing .05 kick .95 kdec .5 kpt .4 snr .35 snl .8 snt .1 hat .45 hdec .1 prc .45 prk .3 gho .3 fil 1 bas 1.1 bto .1 bln .7 bml .5 bgl .3 pmp .1 md -.2 ext 2.7 hr 4 chd .55 chl .4 pad .5 arp .15 led .25 vox 1.15 vrb .25 dly .2 nse .08 tex .1 stu .95 drp .15 blk 8 lay .55 hrd .22 lou .84 brt .55',
  'lead ep 1 voices 1 bell 1|soft ep 2 voices 2 flute 1|chord ep 4 stringstab 1|pads padS 2 padG 1|arps bell 1|bass eight 3 sub 3|tex room 2|form hyp 2 thru 1');
def('idm', 'IDM', 38, 97, 118, 'A music box doing long division.',
  { K: '9..5..7...5.7..59.....5..7..5...', S: '....9..5....7.5....5..9.....7..5', H: '7.55.7.5575.7.55', P: '..4..5..4..3.5.4', B: '9.....5..7......9...7.......5...', C: '9.........5.....' },
  'swing .08 lag .15 kick .75 kdec .25 kpt .6 snr .75 snl .65 snt .2 hat .5 hdec .15 prc .7 prk .8 gho .7 fil 1 crs .2 bas .75 bto .3 bln .6 bml .55 pmp .15 md .2 ext 2.4 hr 4 chd .35 chl .6 pad .75 padb .5 arp .5 led .75 vrb .45 siz .5 dly .4 nse .1 tex .25 tap .35 crm .3 stu .85 drp .15 blk 8 lay .7 hrd .2 lou .7 brt .55 wid .95',
  'lead bell 2 musicbox 2 strings 1 whistle 1 kalimba 1|soft strings 1 musicbox 2 glassharp 1 voices 1|chord ep 1 stringstab 1|pads padS 2 padG 2 padC 1 padX 3|arps musicbox 2 kalimba 2 blip 2|bass moog 2 sub 1 fmbass 1|tex radio 2 birds 1 static 1|form thru 4 song 1');
def('glitch', 'Glitch', 29, 98, 104, 'Beautiful errors, politely arranged.',
  { K: '9.....5...7.....9..5....7.......', S: '....7.......7.3.', H: '5.33.5.3.35.3.53', P: '.5.35.4.53.5.4.5', B: '9.........5.....' },
  'swing .1 kick .6 kdec .15 kpt .8 snl .4 snt .05 hat .4 hdec .05 prc 1 prk .95 gho .8 fil .8 bas .65 bto .1 bln .7 bml .3 pmp .2 md .8 ext 2.5 hr 2 chd .25 chl .5 pad .75 padb .5 arp .35 led .4 vox .3 vrb .45 siz .55 dly .35 nse .15 tex .45 tap .2 crm .75 stu 1.15 drp .05 lay .5 hrd .14 lou .58 brt .6 wid 1.05',
  'lead glassharp 1 piano 2 blip 1|soft piano 2 glassharp 2|chord ep 1|pads padG 3 padX 3 padS 1|arps blip 3 kalimba 1|bass sub 4|tex static 4 radio 3|form thru 2 swell 1 hyp 1');
def('chip', 'Chiptune', 57, 79, 150, 'Four voices, eight bits, no regrets.',
  { K: '9...9...9...9...', S: BACK, H: '7.7.7.7.7.7.7.7.', P: '..............44', B: '9.79.97.9.79.97.', C: '9.9.9.9.9.9.9.9.' },
  'joy .35 kick .75 kdec .15 kpt .9 snr 1 snl .65 snt .15 hat .4 hdec .1 met 0 prc .1 drm .03 bas .85 bto .7 bln .5 bml .45 boc .5 pmp 0 md .4 ext 1 hr 8 chd .35 chl .15 pad .1 arp 1.1 arr 1.3 led 1 vrb .08 siz .2 dly .3 nse .1 crm .55 stu .3 drp .3 blk 8 lay .6 hrd .15 lou .8 brt .85 wid .6',
  'lead chip 5 square 1|soft chip 3 bell 1|chord chipstab 4|pads padG 1|arps chip 5|bass square8 4|tex static 1|form song 4 thru 1');
def('hyperpop', 'Hyperpop', 80, 100, 156, 'Everything at once and glittering.',
  { K: '9...9.9.9..99...', S: BACK, H: '7.7.7.7.7.7.7777', O: '......5.......5.', P: '...5......5...5.', B: '9.....9...9..9..', C: '9..9..9..9..9.9.' },
  'joy .6 kick 1.05 kdec .5 kdrv .8 kpt .8 snr .5 snl .95 snt .35 hat .6 prc .4 prk .85 crs .6 fil 1.2 bas 1 bto .6 bdr .85 bln .7 bml .3 bgl .5 bwb .2 pmp .7 md 1.7 ext 1.3 hr 8 chd .75 chl .35 pad .4 padb .9 arp .75 arr 1.3 led 1.1 vox 1.05 vrb .35 dly .25 nse .6 crm .65 stu 1 drp 1 blk 8 lay .95 hrd .6 lou 1 brt 1.05 wid 1.1',
  'lead supersaw 2 chip 2 pluck 2 screech 1|soft bell 2 voices 2 musicbox 1|chord sawstab 3 wide 1|pads padW 2 padG 1|arps chip 2 pluck 2 bell 1|bass eight 3 grind 2|tex static 1 birds 1|form go 2 song 2 club 1 strobe 1');
def('halftime', 'Halftime', 69, 94, 170, 'Drum & bass holding its breath.',
  { K: '9.....5...9.....9..5......9.....', S: '........9.......', H: '9.5.7.5.9.5.7.55', P: '...5..5....5....', B: '9.....9....9....9..9........9...', C: '..........5.....' },
  'swing .05 kick 1 kdec .5 kdrv .5 kpt .5 snr .75 snl 1 snt .4 hat .5 hdec .15 prc .5 prk .75 gho .5 drm .35 crs .35 bas 1.1 bto .45 bdr .55 bln .8 bml .3 bgl .5 bwb .5 pmp .15 md -2 ext .9 hr .8 chd .2 pad .5 padb .25 arp .3 led .4 vox .35 vrb .45 siz .6 dly .4 nse .35 tex .25 crm .2 stu .6 drp .6 lay .6 hrd .45 lou .9 brt .5',
  'lead bell 1 talk 1 metal 1|soft bell 1 voices 2 harp 1|chord dubstab 2 stringstab 1|pads padD 2 padX 2 padC 1|arps bell 1 blip 2|bass eight 2 wob 2 reese 1|tex rain 1 hum 2|form club 2 hyp 2 thru 1');

// ---------- the party. Everything here is made to be shouted along to
def('disco', 'Disco house', 50, 4, 126, 'Strings, a slapped bass, a mirror ball at noon.',
  { K: FOUR, S: BACK, H: '7.5.7.5.7.5.7.55', O: OFF, P: '..5..5....5..5.5', B: '9..9..99.9.9..9.9..9..99.9.97.9.', C: '..7..7....7..7..' },
  'joy 1 swing .08 kick 1 kdec .3 kdrv .3 kpt .55 snl .85 hat .75 shk .4 ride .15 prc .45 prk .1 crs .12 gho .3 fil .7 bas .98 bto .45 bln .4 bml .6 boc .45 pmp .8 md -.1 ext 2 hr 8 chd .9 chl .35 pad .35 padb .6 arp .3 led .9 vox .65 vrb .3 dly .18 nse .6 drp .85 blk 8 lay .9 hrd .12 lou .92 brt .85 wid .95',
  'lead brass 2 strings 2 talk 1|soft voices 2 strings 1 ep 1|chord pianochd 2 brassstab 2 stringstab 1|pads padS 3|arps pluck 2|bass fmbass 2 moog 2|tex crowd 1|form go 5');
def('pianohouse', 'Piano house', 57, 10, 125, 'Four chords on an old piano, and everybody knows them.',
  { K: FOUR, S: BACK, H: '..5...5...5...55', O: OFF, P: '...4..4......4.4', B: '..9..9.9..9..9.9', C: '9..9..9...9.9...' },
  'joy 1 swing .06 kick 1 kdec .32 kdrv .3 kpt .55 snl .8 hat .7 shk .35 prc .35 prk .2 fil .7 bas .92 bto .4 bln .4 bml .35 pmp .7 md -.5 ext 1.3 hr 8 chd 1.05 chl .4 pad .4 padb .6 arp .1 led .9 vox .85 vrb .38 dly .22 nse .55 drp .95 blk 8 lay .8 hrd .12 lou .9 brt .8 wid .9',
  'lead piano 3 voices 1 organ 1|soft piano 3 voices 2|chord pianochd 6 organ 1|pads padS 3|arps pluck 1|bass donk 2 fmbass 2 organ 1|tex crowd 1|form go 5');
def('electrohouse', 'Electro house', 62, 14, 128, 'One enormous riff, sawn in half.',
  { K: FOUR, S: BACK, H: '..6...6...6...6.', O: OFF, P: '......3..3......', B: '9..9..9..9..9.9.', C: '9..9..9..9..9.9.' },
  'joy 1 kick 1.08 kdec .3 kdrv .45 kpt .65 snl .9 hat .7 shk .3 prc .2 crs .35 fil .9 bas 1 bto .7 bdr .5 bln .55 bml .15 boc .15 bgl .25 pmp 1 md -1.1 ext .8 hr 5 chd .85 chl .45 pad .25 padb .6 arp .15 led 1.05 vox .7 vrb .28 dly .2 nse .85 stu .25 drp 1.15 blk 8 lay .8 hrd .3 lou .98 brt .9 wid .95',
  'lead supersaw 3 hoover 2 talk 2|soft voices 2 piano 1|chord sawstab 4 ravestab 1|pads padW 2 padS 1|arps square 1|bass saw 3 grind 1 reese 1|tex crowd 1|form go 5');
def('handsup', 'Hands up', 73, 2, 142, 'A little too fast and far too happy.',
  { K: FOUR, S: BACK, H: '5.5.5.5.5.5.5.5.', O: OFF, P: '......3..3......', B: '..9...9...9...9.', C: '9..9..9..9..9.9.' },
  'joy 1.05 kick 1.05 kdec .26 kdrv .4 kpt .65 snl .85 hat .75 ride .2 prc .15 fil .8 bas .95 bto .6 bln .45 boc .25 pmp .95 md -.8 ext .8 hr 8 chd .9 chl .5 pad .5 padb .8 arp .4 led 1.15 vox .6 vrb .42 dly .3 nse .85 drp 1.15 blk 8 lay .9 hrd .28 lou .98 brt .95 wid 1',
  'lead supersaw 5 pluck 1 hoover 1|soft piano 3 voices 2|chord wide 2 sawstab 2 pianochd 1|pads padS 2 padW 2|arps pluck 3|bass donk 3 saw 2|tex crowd 1|form go 5');
def('latin', 'Latin house', 49, 19, 126, 'A montuno, three trumpets, a heatwave.',
  { K: FOUR, S: '....7.......7...', H: '5.5.5.5.5.5.5.55', O: OFF, P: '6..6..65..6.6..5', B: '...9..9....9..9.', C: '9.9..9.99.9..9.9' },
  'joy .9 swing .1 kick .92 kdec .3 kpt .5 snl .6 hat .55 shk .8 prc 1 prk .06 gho .5 fil .9 bas .95 bto .25 bln .45 bml .45 pmp .4 md -.2 ext 1.6 hr 6 chd .95 chl .3 pad .2 arp .1 led .9 vox .6 vrb .3 dly .2 nse .35 drp .65 blk 8 lay .85 hrd .08 lou .86 brt .75',
  'lead brass 3 flute 2 marimba 1|soft flute 2 piano 1 voices 1|chord pianochd 6|pads padS 1|arps marimba 2|bass fmbass 2 sub 1 moog 1|tex crowd 2 cicada 1|form go 4 song 1');
def('hinrg', 'Hi-NRG', 60, 5, 131, 'Sweat, sequins, a bass line in octaves.',
  { K: FOUR, S: BACK, H: '7.5.7.5.7.5.7.5.', O: OFF, P: '............5.55', B: '9999999999999999', C: '9.....9...9.....' },
  'joy .95 kick .98 kdec .28 kdrv .25 kpt .55 snr .5 snl .85 snt .35 hat .65 prc .3 prk 0 fil .9 bas 1 bto .6 bln .4 bml .1 boc 1 pmp .5 md -.8 ext 1 hr 8 chd .7 chl .5 pad .6 padb .7 arp .45 led 1 vox .5 vrb .4 dly .28 nse .5 drp .75 blk 8 lay .85 hrd .18 lou .9 brt .85 wid .95',
  'lead brass 3 square 1 strings 1|soft voices 2 bell 1 strings 1|chord brassstab 3 stringstab 2|pads padS 3|arps square 2 pluck 2|bass moog 3 square8 2|tex crowd 1|form go 4 song 1');
def('afro', 'Afro house', 53, 43, 122, 'Hands on wood, voices across a field.',
  { K: FOUR, S: '......3......3..', H: '5.5.5.5.5.5.5.5.', O: '..4...5...4...5.', P: '6.45.6.465.4.6.5', B: '9..7..5...7..5..', C: '......6.....5...' },
  'joy .45 swing .12 kick .9 kdec .35 snl .35 hat .45 shk .75 prc 1.05 prk .1 gho .5 fil .7 bas .95 bto .15 bln .5 bml .4 pmp .45 md -.6 ext 1.6 hr 3 chd .4 chl .4 pad .45 padb .4 arp .55 led .6 vox .75 vrb .42 dly .4 nse .25 tex .25 drp .45 blk 16 lay .7 hrd .08 lou .8 brt .55 wid .95',
  'lead voices 2 marimba 2 flute 1|soft voices 3 kalimba 2|chord ep 2 organ 1|pads padS 2 padG 1|arps marimba 3 kalimba 3|bass sub 2 log 2 fmbass 1|tex cicada 2 birds 2 crowd 1|form hyp 2 club 2 go 1');

// ---------- mixing. Weights sum to one but may be negative, or above one: that is how a track goes past a style
const IDS = Object.keys(STYLES), clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const MEAN = {}; for (const k in GENES) MEAN[k] = IDS.reduce((a, id) => a + (k === 'bpm' ? Math.log(STYLES[id].g[k]) : STYLES[id].g[k]), 0) / IDS.length;

function blend(parts, exag = 1) {                  // parts: [[styleId, weight], ...]. exag stretches the result away from the average style (or towards it, below 1)
  const out = { g: {}, p: {}, c: {} }, ps = parts.map(([id, w]) => [STYLES[id], w]);
  for (const k in GENES) {
    const log = k === 'bpm'; let v = 0; for (const [s, w] of ps) v += w * (log ? Math.log(s.g[k]) : s.g[k]);
    v = MEAN[k] + (v - MEAN[k]) * (log ? 1 + (exag - 1) * 0.35 : exag);
    out.g[k] = clamp(log ? Math.exp(v) : v, GENES[k][1], GENES[k][2]);
  }
  for (const k of LANES) {
    const on = new Float32Array(32), vel = new Float32Array(32);
    for (let i = 0; i < 32; i++) {
      let q = 0, v = 0, vw = 0; for (const [s, w] of ps) { const p = s.p[k]; q += w * p.on[i]; if (p.on[i]) { const a = Math.max(0.02, w); v += a * p.vel[i]; vw += a; } }
      on[i] = q; vel[i] = vw ? clamp(v / vw, 0, 1.1) : 0;
    }
    out.p[k] = { on, vel };
  }
  for (const k of CASTS) { const m = out.c[k] = {}; for (const [s, w] of ps) for (const n in s.c[k]) m[n] = (m[n] || 0) + w * s.c[k][n] / Object.values(s.c[k]).reduce((a, b) => a + b, 0); for (const n in m) if (!(m[n] > 0.02)) delete m[n]; }
  return out;
}

Object.assign(ALBUM, { GENES, LANES, CASTS, STYLES, STYLE_IDS: IDS, blend });
})(typeof window === 'undefined' ? globalThis : window);
