# synth

- `index.html` — Acid Drift, fractal edition: a generative dance music synth whose UI is a full-screen HDR fractal (Möbius / rational / flame IFS, Kali, Julia) driven by the music. Sliders mix how much the slowly drifting synth parameters, the riff and the spectrum bend each map's shape and colour.
- `album/` — composes a whole album from one seed: one theme, bent through every track, 72 named styles bred with each other (and pushed past themselves), and a picture of all of it to look at, jump around in and tweak. Half of the songs are sung, with words that follow from their titles.
- `android/` — the album as an app for a phone: plays with the screen off, obeys the button on the headphones, and sleeps most of the time.
- `synth.html` — the original Acid Drift page with the oscilloscope UI and the original audio engine.

## The music in `index.html`

Everything is synthesised in the page. It plays an endless set of tracks, each with a style (Anthem, Acid, Melodic, Warehouse, Breakbeat, and the harsh ones: Hard acid, Neurofunk, Industrial, Hardcore), key, chord progression, 8-bar theme, drum kit and cast of sounds drawn fresh, and beat-matches from one into the next. A track runs groove → breakdown → build → drop → second drop → outro, sometimes with a short lift and a smaller drop first.

The theme is hinted at in the groove, sung softly in the breakdown, chopped into shorter and shorter loops in the build, and played whole at the drop. The build sits on the tension chord while the bass, stereo width and dryness are taken away; after a moment of near silence they all return on the downbeat with the home chord.

Three controls steer it (press D for the panel):

- **Style**: a mix of everything, or one style. Picking one starts a short build on the next bar and drops into it. `T` steps through them.
- **Speed**: ×0.5 to ×1.6 of the track's own tempo, live and without changing pitch. `[` and `]` nudge it, double-click resets it.
- **Balance**: from tune to noise. To the left there are more chords, pads and harmonies; to the right the melody gives way to a one-bar riff, and distortion, crushed noise and (in Industrial) struck metal take over. It works on whatever is playing, and leans the mix towards styles of that kind.

The panel also shows the frame rate and, in browsers that count them, how many times the audio has dropped out since you pressed play.

To change the taste of it, edit `STYLES` (who plays what), `PATCH` (the instruments), `PROGS` and `TENSION` (harmony) and `makeForm` (structure).

## The album in `album/`

Open `album/index.html`. The seed decides everything: length, story, theme, keys, styles, sounds, titles. Whatever you change by hand is kept with the seed in the address bar, so the link is the whole album. A change is only a proposal: it shows on the controls and on the map, but the music goes on as it is until you press Compose, and Discard drops it. On a touch screen the settings are locked as well, so that a swipe down the page cannot move them. Ten dice reroll one part each (the theme, the weather, the route through the styles, the drums, and so on) and leave the rest alone. The ringed dot on the map of styles is the album's home: the story moves the tracks around it in short steps, each style chosen to follow well from the one before, and what a step cannot say is said by playing the same style more quietly or with more force. Drag the dot to move the whole album, or a numbered track to move only that one. Tracks can also be changed one by one, and saved as WAV.

Half of the songs are sung. Singing, on the Album tab, makes it none, a few, half or all, and every track has a switch of its own. With "Nobody sings" an album is exactly what it was before there was a singer. The words come from the title: every kind of title has its own choruses, the verses are dealt out over the album like cards, and of the lines that could be sung, those are taken whose syllables and stresses fit the tune best. One singer sings the whole album. The words appear in the picture as they are sung, and can be read on the Track and Notes tabs.

- `styles.js`: the 72 styles as vectors, and how they blend and extrapolate
- `plan.js`: seed to story, home and route on the map of styles, keys, forms, titles and exact lengths
- `tune.js`: the theme. A few hundred tunes are drafted from one short figure, and the one that is easiest to sing is kept
- `cast.js`: the orchestra. Every album hires a few players of each kind, and its tracks choose among them
- `compose.js`: the score, worked out before anything sounds: who has the tune when, what it is made of, and when it rests
- `lyrics.js`: the choruses for every kind of title, and the verses
- `song.js`: which tracks are sung, where in them, and which syllable falls on which note
- `singer.js`: the singer, a workshop like the ones below. It sings any word of `voice.js` on any note, each take a little differently
- `voice.js`, `words.js`: what the mouth does in each of the 1,613 words the singer knows, and how they are stressed. Made by the tools in `voice/`. `voice.js` is large (2.8 MB on the way to the browser), so it is only loaded when something is sung
- `dsp.js`, `models.js`: the workshop, which runs in background threads. Drums and synthesizer waves, and models of real instruments (strings, bars, reeds, bows, throats, analogue circuits), rendered note by note into samples
- `weather.js`: the climate an album is set in and the place every track visits in it: rain on a tin roof, a lighthouse in fog, frogs, short wave, and calls from far away where the music leaves room
- `sound.js`, `player.js`: instruments that can be crossed, a mixer per track, loudness, playback, WAV
- `phone.js`: the page's half of the Android app. In a browser it does nothing
- `view.js`, `app.js`: the picture, drawn from the same score that is played, and the page

### New words

A word can only be sung if it is in `voice.js`. After changing the verses in `lyrics.js` or the words of the titles in `plan.js`, voice the new ones:

```
python3.11 -m venv venv && venv/bin/pip install -r voice/requirements.txt
venv/bin/python voice/pack.py
```

The first run downloads the open voice, [Kokoro-82M](https://huggingface.co/hexgrad/Kokoro-82M) (Apache 2.0). It says each word several times, `align.py` finds where every sound begins, [WORLD](https://github.com/mmorise/World) takes the recording apart into the shape of the mouth and the breath, and `pack.py` keeps the best take. No recording is stored.

## The app in `android/`

The app is the same page, copied from `album/` whenever the app is built (it has not been tried with the singer yet), with a different way of playing. In a browser the music is computed while you listen, so the processor never rests. In the app the page renders the album ahead of time, about a quarter of an hour in one go and much faster than it plays, onto a tape: a plain file of samples. The phone's own media player plays the tape, and until it runs low the page has nothing to do. On the charger it renders to the end of the album. What is on the tape is not rendered again when you jump around or come back to an album.

Because the phone plays it, everything that works with other music apps works here: the button on the headphones, the controls on the lock screen and in the notification, calls and other apps that need the sound for a moment, unplugged headphones that pause. The app needs no internet and does not ask for it. Albums, tracks and pictures are saved to the Music and Pictures folders, and a link to an album can be shared to the app.

To put it on a phone (Android 14 or newer) with USB debugging switched on:

```
cd android
./gradlew installRelease
```

That needs Java 17 or newer, such as the one inside Android Studio (`export JAVA_HOME="/Applications/Android Studio.app/Contents/jbr/Contents/Home"`), and the path of the Android SDK in `local.properties`. Opening the folder in Android Studio and pressing Run does the same.

- `Tape.kt`: the file of samples, which parts of it are there, and how the player reads it, waiting where it has to
- `Studio.kt`: what to render next and when to rest; talks to the page (the messages are listed at the top of `album/phone.js`)
- `Page.kt`: the page, in one web view that lives as long as the app does
- `PlaybackService.kt`: the player, the notification, the button on the headphones
- `MainActivity.kt`: the window; `Export.kt`: files to keep
