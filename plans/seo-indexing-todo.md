# SEO / indexing leftovers (25 Dec 2026)

Fixed in this pass: real 404, about/.html redirects, missing piano OG image, piano language 404s, privacy microphone copy, thin find-my-octave FAQ, stale sitemap lastmod, GSC/IndexNow URL lists.

Items below are **not** done. Recheck after Google recrawls.

## Needs a human in Search Console UI

1. **Request indexing** for `/tools/pitch-trainer`, `/tools/pitch-detector`, `/app/`, `/ru/app/`, `/de/app/`. URL Inspection API is read-only. Indexing API is not allowed for these pages.
2. After recrawl, confirm `/tools/shadow-phrase` leaves the index (live already 301 → pitch detector; GSC still said “Submitted and indexed” on 25 Dec, last crawl 1 Dec).
3. After recrawl, confirm `/de/chords/patterns/` is no longer “Page with redirect” to the English URL. Live page is 200 with canonical `https://musnote.com/de/chords/patterns/`. Last Google crawl in the inspect result: 27 Nov 2026.

## Google has not indexed yet (site looks crawlable)

4. `/tools/pitch-trainer` and `/tools/pitch-detector` — Inspection: URL unknown to Google. In sitemap, linked from `/tools/`. Homepage nav only links `/tools/`, not these two pages (homepage SEO freeze: do not change home title/H1 without a yes).
5. `/app/`, `/ru/app/`, `/de/app/` — URL unknown to Google. In sitemap. Homepage does not link `/app/`. Tools hub and app pages do.
6. `/tools/find-my-octave` — “Crawled, currently not indexed”. Last crawl 23 Oct 2026. FAQ was one mismatched item; expanded 25 Dec. Recheck after recrawl. If still out, the page may still look thin next to stronger pitch URLs.

## Suspicious / wait for recrawl

7. GSC Page indexing (report dated 21 Dec): 43 indexed / 21 not indexed. Many of the 21 are expected: www, `.html`, old `/about`, `/chord-tutorial`. Recheck the 21 after the 404 + redirect deploy.
8. Search analytics still showed impressions for www `/ru/about`, `/de/about`, `/de/chord-tutorial`, `/tools/shadow-phrase`, `/ru/chord-tutorial`. Those URLs now redirect. Impressions can lag.
9. `/about` inspect after the 301 still said “Alternate page with proper canonical” to `/` (crawl 9 Dec). Should become “Page with redirect” after recrawl.

## Cache / CDN (not fully fixable in HTML)

10. Live JS/CSS/robots often `Cache-Control: public, max-age=14400` even though `web/_headers` asks for 60s (assets) or 300s (robots). Looks like a Cloudflare zone Browser Cache TTL. Cache-bust query strings stay required until the zone TTL matches `_headers`.
11. `https://musnote.com/assets/images/og-piano.jpg` was a missing file. Before `404.html`, Pages cached the home HTML as 200 for that URL (`cf-cache-status: HIT`, max-age 86400). Query-string fetch is 404. Piano OG tags now point at `/apple-touch-icon.png`. Purge the old image URL in Cloudflare if a scraper still sees HTML. Cache should expire within a day.

## Product / copy, not shipped here

12. Homepage SEO freeze: home still does not link `/app/` or `/tools/pitch-trainer`. Adding those links needs a yes.
13. Voice tools stay English-only. `/ru/tools/` and `/de/tools/` are 404. Intentional until localized tool pages exist.
14. Pitch detector still shows Target / Hit / On pitch plaques. Trainer moved scoring onto the graph. Detector leftovers are a product choice, not an indexing bug.
15. Uncommitted local trainer UI (score next to “Whole song”, plaques removed) is separate from this SEO pass. Do not mix it into an indexing commit unless that UI is ready to ship.
16. Shared MIDI/audio drop code is still duplicated on detector and trainer. Extract only after a yes.
17. Privacy policy is English-only. `/ru/privacy/` is 404. Policy says English is authoritative.
18. No JSON-LD on the site. Optional, not a crawl error.
19. `scripts/gsc-resubmit-sitemap.sh` still cannot click Request indexing. After the next Pages deploy, run the script to resubmit the sitemap and reinspect the new URL list.
20. Cloudflare email-obfuscation link `/cdn-cgi/l/email-protection` returns 404 to a plain crawler. Expected Cloudflare behaviour, not a site page.
