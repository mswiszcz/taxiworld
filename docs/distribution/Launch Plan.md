---
tags:
  - distribution
  - plan
  - todo
aliases:
  - Portal launch plan
  - Launch todo
---

# Launch plan: Poki and the rest

Where Taxiworld ships, in what order, and what is left to do. Engineering details: [[Poki build]] (architecture), [[Distribution Platforms]] (portal ranking), [[Retention and Revenue Plan]] (full revenue roadmap), research notes in `docs/distribution/research/`. State as of 2026-12-10. Poki is the only portal build; the CrazyGames build was dropped on 2026-12-07.

> [!info] Master Launch & Architecture View
> See [[Launch Roadmap]] for the unified single-page launch checklist, Chromebook/GPU architecture upgrades, and post-launch roadmap. This note tracks the granular Poki upload schedule.

## Strategy

```mermaid
flowchart TD
  A[Poki tests<br/>Player Fit + Web Fit] -->|exclusive revenue-share offer| B{Decide}
  A -->|rejected or weak numbers| C[Other portals]
  B -->|Poki| D[Poki only on the open web<br/>negotiate keeping our own site]
  B -->|decline| C
  C --> F[GameDistribution, Y8, Discord,<br/>Newgrounds, itch.io, Playgama, Kongregate]
```

1. **Poki first.** Nothing goes public anywhere else until Poki's tests are done.
   - A game already live on another portal only gets Poki's flat-fee deal.
2. **Then decide.**
   - **Poki** means 5 years exclusive on the open web: Discord, other portals and probably our own site are off.
   - **No Poki deal** means every other portal, in the [[Distribution Platforms#Recommended order|portal order]]. Each needs its own adapter.
3. **Revenue expectation.** 50% of ads on Poki traffic. Comparable portals earn about €1–5 per 1,000 plays (benchmarks in `docs/distribution/research/Poki.md`), so €24k/year takes about 1–1.5M plays a month. Poki's tests are what tell us whether that is reachable.

## Status

| Build | Command              | State                                                                                                                             |
| ----- | -------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Web   | `npm run build`      | unchanged                                                                                                                         |
| Poki  | `npm run build:poki` | merged and smoke-tested: SDK, ads at next shift, parody billboards, guests, share-link invites, privacy notice, no outbound links |

The Poki build needs `VITE_SERVER_URL` set to the public game server.

## Priority release schedule (target: Monday Dec 14 Poki upload)

### Tier 0 — Start immediately (Thu Dec 10 – Fri Dec 11 · External & hosting critical path)

- [ ] **Create Poki developer account & request external domain allowlist:** submit our public API + WebSocket hostnames for Poki iframe approval.
- [ ] **Host the game server publicly** over HTTPS/WSS with:
  - Root `Dockerfile` (defaults `STORAGE_MODE=lean`, `PAID_ADS_ENABLED=false`, `OWN_ACCOUNTS_ENABLED=false`)
  - `STORAGE_MODE=lean` (only Postgres is required for batched `shift_metrics`, `client_metrics`, and Top-100 `leaderboard_scores`; Redis is optional on a single node)
  - `CORS_ORIGINS=https://*.poki-gdn.com,https://*.gdn.poki.com`
  - `TRUST_PROXY` if it runs behind a proxy
  - `PAID_ADS_ENABLED=false`, `OWN_ACCOUNTS_ENABLED=false`
  - Postgres configured (and optional Redis if multi-node)
  - Note: `npm run build:poki` now bundles `london.json`, `school.json`, `manifest.json`, and compact `london-westminster`/`school` `.twcity` packs into `data/` inside `dist/taxiworld-poki.zip` so Poki's CDN serves city map loads.
  - Run `npm run bench:workers -w server` on the server and set `WORLD_WORKERS` if the container has a CPU limit. See [[Server#Benchmark on the server]].
- [ ] Add `CORS_ORIGINS=`, `TRUST_PROXY=`, `AD_ADMIN_IDS=`, `PUBLIC_URL=`, `WORLD_WORKERS=`, `STRIPE_SECRET_KEY=` and `STRIPE_WEBHOOK_SECRET=` to `.env.example`, and set them in `.env`. The agent sandbox cannot edit either file.
- [ ] **Privacy policy:**
  - Legal review of the in-game notice (`client/src/ui/privacy.ts`), add a real data-controller contact and clear data-retention period.
  - Host the same text at a public URL, which Poki asks for on submission.

### Tier 1 — Must-ship code blockers before Monday upload (Thu Dec 10 – Sat Dec 12)

- [x] **Chromebook & low-end device detection + runtime FPS guardrail (`R0-01`):** detect ChromeOS (`CrOS`), software/integrated GPUs, and low-RAM/low-core laptops cleanly, plus step down post-processing and shadows when rolling `p95 > 28 ms` for 5 s.
- [x] **Compact `london-westminster` baked pack & cold-load trim (`R0-09`):** stopped aliasing `london-westminster` to the full `13–19 MB` `london` `.twcity.br` pack; baked a dedicated cropped `4.15–5.91 MB` `.twcity.br` starter pack and skipped off-district landmark props plus traffic GLBs on `SoloRun`/`SchoolRun`.
- [x] **Client render/chatter test stabilization & public room density (`R0-10`):** all 11 listed `client` render/chatter test files pass (`501/501` tests), and `WORLD_BOT_FILL = 30` / `MAX_PLAYERS_PER_WORLD = 60` are live in `shared/src/constants.ts` (`39ae8697`).
- [ ] **Pack & obfuscate Poly Pro Universe `.glb` models (License Blocker):** bundle/obfuscate loose `.glb` models in `client/public/models/` loaded by `client/src/render/assets.ts` into a binary container before public release per `docs/superpowers/ledger/pack-swap.md`.

### Tier 2 — Weekend polish & telemetry (Sat Dec 12 – Sun Dec 13)

- [ ] **Cover art & short gameplay video:** bold high-contrast thumbnail + 15–30 s action clip (drives Web Fit CTR).
- [x] **Funnel & monetization telemetry (`R3-03`):** `npm run metrics` tracks session duration (`avg`, `median`, `% > 3 min`, `% > 10 min`), `firstDrive` by quality (`desktop` / `phone` / `low`), Rookie → Live conversion, Shift 1→2 rate, D1/D7 cohorts, and rewarded ads per session (`podiumBoost`, `doubleCoins`, `testDrive`, `coinBoost`, `wheel`).
- [ ] **Sunday Poki build smoke test:** run `VITE_SERVER_URL=https://<server> npm run build:poki`, upload `dist/taxiworld-poki.zip` to Poki Inspector, verify Rookie Intro → Live London → Podium Boost → Round 2 on throttled desktop and mobile viewports.

### Tier 3 — Deferred until after Monday upload

- `R2-01` (7-Day Login Streak), `R2-02` (London Rush Pass), `R2-03` (Daily Hot Shift), `R3-01` (deterministic client traffic), `R3-02` (Cloudflare R2 CDN before Soft Release), `R2-04`/`R2-05` (New York / Rio), `R4-02`/`R4-03` (fallback portals / Steam), and advertiser portal (`portal/`).

### Poki timeline expectation (uploading Mon Dec 14)

- **Mon Dec 14:** Playtest videos return within minutes; **Player Fit** (~500 players, ~5 hours) checks `> 3 min` average playtime & `>= 25%` of plays `> 3 min`.
- **Mon Dec 14 – Fri Dec 18:** **Web Fit** (~3–5 days) measures thumbnail CTR, conversion to play, and time on page across category placements. Retests are free if needed.
- **Late Dec – Early Jan:** Human **Final Review** response (1–2 weeks normally; likely early January due to the Dec 24 – Jan 2 holiday break).
- **Mid Jan – March 2027:** Agreement + QA + **Soft Release** (1–2 weeks to slot + live category test), followed ~2–3 months post-review by full global release.

### Decision

- [ ] **Poki offers exclusive:** negotiate keeping our own website version, then compare it with the other-portals path.
- [ ] **No Poki deal:** build adapters in the [[Distribution Platforms#Recommended order|portal order]].

### In-house ads (advertiser portal)

Open since the ads projects 2–4 were merged. See [[Advertising]] and [[Portal]].

> [!warning] Paid billboards are switched off
> Since December 2026 every build, web included, draws parody billboards ([[Parody Ads]]), so no client shows paid creatives. Switch `billboards` in `client/src/platform/web.ts` back to `"paid"` before selling any campaign.

- [ ] Sign up on the advertiser portal, then put your advertiser id in `AD_ADMIN_IDS`.
- [ ] Check the advertiser portal in a browser at `http://localhost:5174/advertise/` (`npm run dev`). It has not been looked at yet.

### Business

- [ ] Kongregate: send the five questions in [[Kongregate]] before building for it.
- [ ] Armor Games: pitch only if a paid deal is on the table.

## Engineering backlog (post-Monday / remaining)

- [ ] A phone performance pass on a mid-range device.
- [ ] Poki login on the server, once a Poki deal provides the API key.
- [ ] More adapters after the decision: GameDistribution, Y8, Discord Activities, Newgrounds, Playgama, Kongregate.
