# synth

- `index.html` — Acid Drift, fractal edition: a generative dance music synth whose UI is a full-screen HDR fractal (Möbius / rational / flame IFS, Kali, Julia) driven by the music. Sliders mix how much the slowly drifting synth parameters, the riff and the spectrum bend each map's shape and colour.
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
