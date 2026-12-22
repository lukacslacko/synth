# synth

- `index.html` — Acid Drift, fractal edition: a generative dance music synth whose UI is a full-screen HDR fractal (Möbius / rational / flame IFS, Kali, Julia) driven by the music. Sliders mix how much the slowly drifting synth parameters, the riff and the spectrum bend each map's shape and colour.
- `synth.html` — the original Acid Drift page with the oscilloscope UI and the original audio engine.

## The music in `index.html`

Everything is synthesised in the page. It plays an endless set of tracks, each with a style (Anthem, Acid, Melodic, Warehouse, Breakbeat), key, chord progression, 8-bar theme, drum kit and cast of sounds drawn fresh, and beat-matches from one into the next. A track runs groove → breakdown → build → drop → second drop → outro, sometimes with a short lift and a smaller drop first.

The theme is hinted at in the groove, sung softly in the breakdown, chopped into shorter and shorter loops in the build, and played whole at the drop. The build sits on the tension chord while the bass, stereo width and dryness are taken away; after a moment of near silence they all return on the downbeat with the home chord.

To change the taste of it, edit `STYLES` (who plays what), `PATCH` (the instruments), `PROGS` and `TENSION` (harmony) and `makeForm` (structure).
