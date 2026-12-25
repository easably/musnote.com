# Web folder map (MusNote static site)

## CSS

| File | Purpose |
|------|---------|
| `assets/css/design-tokens.css` | Colors, type, space — design system tokens |
| `assets/css/site-chrome.css` | Shared shell: reset, header, buttons, footer |
| `assets/css/home-landing.css` | Home-only sections (hero, pathway, tools strip) |
| `assets/css/home.css` | Barrel: tokens + chrome + home + responsive |
| `assets/css/main.css` | Barrel for non-home pages: tokens + chrome |
| `assets/css/tools.css` | Tool page panels / forms / status |
| `assets/css/pitch-graph.css` | Reusable pitch graph look (`--pg-*` from site tokens) |
| `assets/css/app-landing.css` | `/app/` hero + tools hub iOS promo |
| `assets/css/responsive.css` | Breakpoints for chrome + home |
| `assets/css/chords.css` | Chord hub and the four chord pages |
| `assets/css/piano.css` | Ear-helper piano page |

## JS

| File | Purpose |
|------|---------|
| `assets/js/site-chrome.js` | Mobile nav + smooth anchors |
| `assets/js/musnote-voice-api.js` | STT/TTS client → FreeDubbing (`MusnoteVoiceCloud`) |
| `assets/js/musnote-app-install.js` | TestFlight / Play URLs (`MUSNOTE_APP`) for `/app/` CTAs |
| `assets/js/live-pitch-helpers.js` | Mic pitch + buffer range + pitched playback |
| `assets/js/midi-read.js` | Read a `.mid` file into timed notes |
| `assets/js/midi-shift.js` | Shift timed notes to Bass / Baritone / Tenor / Alto / Mezzo / Soprano |
| `assets/js/note-player.js` | Play timed notes as piano samples or plain tones |
| `assets/audio/piano/` | Salamander Grand Piano MP3s (CC BY 3.0, Alexander Holm) |
| `assets/js/pitch-graph.js` | Reusable pitch graph (`MusnotePitchGraph.mount`) |
| `assets/js/pitch-trainer-core.js` | Phrase split, hit scoring, and warmup demos for the singing pitch trainer. No UI |
| `assets/js/page-*.js` | One script per tool page |
| `assets/js/language.js` | EN/RU/DE path switcher + `data-translate` |
| `assets/js/chords-shared.js` plus `chords-patterns.js`, `chords-hops.js`, `chords-clock.js`, `chords-chart.js` | Chord pages |
| `assets/js/piano.js` | Ear-helper piano |

## Pages

| Path | Job |
|------|-----|
| `/` | Audio → notes on the keys. Below: singing/piano links, then chord practice. |
| `/chords/patterns/` | Two tabs: CFG / iDEA theory, then the pattern trainer (`#trainer`) |
| `/chords/hops/` | Build a chord as hops 4+3 and 3+4 |
| `/chords/clock/` | One triangle, twelve chords |
| `/chords/chart/` | Chord chart: name, keys, play. Old `/chord-tutorial` opens this. |
| `/tools/` | Voice tool hub (+ promo to iOS app) |
| `/tools/audio-to-text` | Song/speech → transcript |
| `/tools/slow-pronunciation` | Text → slow TTS |
| `/tools/find-my-octave` | Range + transpose preview |
| `/tools/pitch-detector` | Live pitch graph: see the note you are singing |
| `/tools/pitch-trainer` | Singing pitch trainer: listen, then hit the notes of a melody |
| `/tools/shadow-phrase` | Redirects to `/tools/pitch-detector` |
| `/app/` | Mobile app landing + public TestFlight CTA (EN). RU/DE: `/ru/app/`, `/de/app/` |
| `/piano` | Ear helper, linked from voice tools, not from the chord menu. Language switch keeps EN/RU/DE on the piano page; other languages go to that locale home |
| `/404.html` | Real not-found page. Stops Pages from serving the home page on unknown URLs |

## Intentional leftovers / ask product

1. **Locale homes** are the same notes panel as English. Voice tool pages are still English-only.
2. **First screen** is audio → notes. Chord pages stay linked below. `/piano` stays the ear helper.
3. **No HTML includes** — nav duplicated in each HTML; next step could be a tiny build/partials step if duplication hurts.
