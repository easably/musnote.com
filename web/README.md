# MusNote website

MusNote is a static site for **musical notes**: singing, piano, and other music practice. A person uploads audio or MIDI, sees notes, plays them, or sings against a target.

Live site: [https://musnote.com](https://musnote.com)

This folder (`web/`) is what Cloudflare Pages publishes. Pretty URLs have no `.html` (`/piano`, `/tools/pitch-trainer`).

## What a visitor can do

| Path | Job |
|------|-----|
| `/` | Upload a song clip, see notes on the keys, download MIDI or a letter-note sheet |
| `/song-to-notes/` | Same notes panel, song-focused landing |
| `/chords/patterns/` | Chord key patterns (CFG / iDEA) and a practice trainer |
| `/chords/hops/` | Build a chord as hops |
| `/chords/clock/` | Twelve chords on a clock |
| `/chords/chart/` | Pick a chord name, see the keys, play it |
| `/piano` | Click keys and hear notes (ear helper) |
| `/tools/` | Voice tools hub |
| `/tools/pitch-detector` | Sing and see the live note |
| `/tools/pitch-trainer` | Listen to a melody, sing it, see which notes you hit |
| `/tools/find-my-octave` | Measure vocal range and preview a shifted clip |
| `/tools/audio-to-text` | Speech or song → transcript |
| `/tools/slow-pronunciation` | Phrase → slow clear speech |
| `/app/` | iOS app landing and TestFlight link |
| `/privacy/` | Privacy policy |

Old `/chord-tutorial` and `/tools/shadow-phrase` redirect. Unknown URLs get `404.html`.

## Languages

Home and song-to-notes exist in: EN, RU, DE, PL, ES, PT, JA, KO, ZH-TW, ZH-CN, VI.

Chord pages and `/piano` stay on EN / RU / DE. Other languages on those paths go to that locale home.

Voice tools (`/tools/…`) are English-only.

`locale-by-country.js` may send a first visit on an English path to a locale home. A URL that already has `/ru/`, `/de/`, … is never redirected. Search bots are skipped.

## Layout

```
web/
├── index.html                 Home: audio → notes
├── song-to-notes/             Song → notes
├── chords/                    Patterns, hops, clock, chart
├── tools/                     Voice tools (English)
├── piano.html                 Ear-helper piano
├── app/                       iOS landing
├── privacy/
├── ru/ de/ pl/ …              Locale copies of home / song / some app pages
├── assets/css/                Tokens, chrome, page styles
├── assets/js/                 One script per page, plus shared helpers
├── sitemap.xml
├── robots.txt
├── _redirects                 Cloudflare Pages redirects
├── _headers                   Cache and security headers
└── 404.html
```

Shared JS worth knowing:

| File | Purpose |
|------|---------|
| `assets/js/page-audio-to-piano-notes.js` | Home / song notes panel |
| `assets/js/notes-export.js` | MIDI and letter-note sheet |
| `assets/js/falling-notes.js` | Notes on the keys |
| `assets/js/midi-read.js` | Read a `.mid` file |
| `assets/js/midi-shift.js` | Shift timed notes to a singing voice |
| `assets/js/note-player.js` | Play timed notes as piano samples or tones |
| `assets/audio/piano/` | Salamander Grand Piano MP3s for Listen |
| `assets/js/pitch-graph.js` | Live pitch graph |
| `assets/js/pitch-trainer-core.js` | Phrase split, hit scoring, and warmup demos |
| `assets/js/live-pitch-helpers.js` | Mic pitch |
| `assets/js/musnote-voice-api.js` | Speech-to-text / text-to-speech client |
| `assets/js/site-chrome.js` | Mobile nav |
| `assets/js/locale-by-country.js` | Locale paths and first-visit language |

Page map with more file notes: [`plans/web-folder-map.md`](../plans/web-folder-map.md).

## Local preview

From the repo root:

```bash
python3 -m http.server -d web 8080
```

Open `http://127.0.0.1:8080/`. The Python server does not apply Cloudflare pretty URLs or `_redirects`, so use file paths such as `/piano.html` and `/tools/pitch-trainer.html`. Production uses `/piano` and `/tools/pitch-trainer`.

JS checks:

```bash
node web/assets/js/pitch-trainer-core.test.js
node web/assets/js/midi-read.test.js
node web/assets/js/midi-shift.test.js
node web/assets/js/note-player.test.js
node web/assets/js/pitch-graph.test.js
```

## Deploy

Push to `main`. GitHub Actions runs `.github/workflows/deploy-cloudflare-pages.yml` and publishes `web/` to the Pages project `musnote`.

Details: [`DEPLOYMENT.md`](../DEPLOYMENT.md).

After a JS or CSS change, bump the `?v=` query on the HTML tags that load that file. Live `/assets/` responses are often cached longer than `_headers` asks.

## Notes service

Audio → notes on the home and song pages calls the MusNote note API (`api.musnote.com`). The browser pitch tools (detector, trainer, octave) measure pitch locally.

## Leftover files

`content/articles/` and `assets/data/articles.json` are unused by live pages. They belong to an earlier piano-lesson draft.
