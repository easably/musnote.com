# MusNote

Musical notes for singing, piano, and other music practice. Website plus a Flutter pitch app.

## Repository layout

| Path | Purpose |
|------|---------|
| `web/` | Static site at [musnote.com](https://musnote.com) |
| `vocal_note_monitor/` | Flutter app: live vocal pitch graph |
| `api/` | Notes service used by the website |
| `plans/` | Product and architecture notes |

Site pages and local preview: [`web/README.md`](./web/README.md).

## Website deploy (Cloudflare Pages)

Static files from `web/` deploy via GitHub Actions → Cloudflare Pages.

**Secret (only one):** `CLOUDFLARE_API_TOKEN`  
**Variables:** `CLOUDFLARE_ACCOUNT_ID`, optional `CLOUDFLARE_PAGES_PROJECT` (default `musnote`)

See [DEPLOYMENT.md](./DEPLOYMENT.md). The notes API runs on server7 (`192.168.1.130`). server8 forwards ports 8095 and 8096 to that address over the local network.

Local preview:

```bash
python3 -m http.server -d web 8080
```

## Flutter app

```bash
cd vocal_note_monitor
flutter pub get
flutter run
```

See [vocal_note_monitor/README.md](./vocal_note_monitor/README.md).
