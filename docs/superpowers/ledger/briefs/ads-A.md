# Task A — house-ad art (9 PNGs)

Workspace: /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-a (branch ads/a). Read `ads-common.md` next to this file first. Load the `chromium-testing` skill before the first agent-browser command (it is installed at /opt/homebrew/bin/agent-browser).

Read: `docs/art/Art Direction.md`, `docs/art/UI and VFX.md`, `client/src/styles.css` (:root palette, Lilita One @font-face), `client/public/fonts/`, the GDD Legal section (`docs/gdd/Game Design Document.md` ~:298-308), the reference images under `docs/gdd/reference` (mood only).

## Deliver

Nine creatives, each at the exact pixel size of its kind (`AD_FACES[kind].pixels`, `shared/src/ads.ts`):

- billboard 2048×512: `house-parties-wide`, `house-shop-wide`, `house-advertise-wide`
- post 512×768: `house-parties-tall`, `house-drivers-tall`, `house-advertise-tall`
- wall 768×1024: `house-shop-mural`, `house-drivers-mural`, `house-advertise-mural`

Sources: one self-contained HTML per creative in `tools/adart/<id>.html` (inline CSS, font via relative path to `client/public/fonts/lilita-one-latin.woff2`, no network). A render script `tools/adart/render.sh` that screenshots each HTML at its exact viewport size with agent-browser into `server/ads/<id>.png`. Commit-ready outputs in `server/ads/`.

Content (our own promos only — no real brands, no Sega/Crazy Taxi terms, no reference-image text):

- parties: private party rides with friends (share a link, race your mates).
- shop: spend Cab Coins on paint and parts.
- drivers: meet the drivers / pick your driver.
- advertise: "Your brand here" — advertising is coming to Taxiworld. No URL, no email.
  Short copy: read at 60 km/h from 50 m. At most ~6 words of headline + 1 small line. Big shapes, comic style, thick outlines, the game palette. Billboards are 4:1, murals look painted on brick (allowed to feel hand-painted).

Each PNG ≤ 400 KB. Check by reading every PNG back (Read tool) and judging legibility at a thumbnail size.

## Fence

`tools/adart/**`, `server/ads/*.png`.

## Done check

- `file server/ads/*.png` shows nine PNGs at the exact sizes.
- `ls -l` sizes ≤ 400 KB.
- `./node_modules/.bin/prettier --check tools/adart` (if prettier handles html there).
  Report: list, sizes, and one line per creative describing it.
