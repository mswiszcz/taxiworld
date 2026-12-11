---
title: Taxiworld Launch Roadmap
tags:
  - project
  - taxiworld
  - launch
  - roadmap
  - architecture
aliases:
  - Taxiworld Launch Roadmap
  - Launch Master Plan
status: active
date_created: 2026-12-10
date_updated: 2026-12-10
target_upload: 2026-12-14
---

# Taxiworld — Master Launch & Architecture Roadmap

> [!important] TL;DR — Where We Stand (`main` @ `5250af27`, 2026-12-10)
>
> - **Code blockers for Monday Dec 14 Poki upload are mostly done:** Chromebook/low-end quality detection + runtime FPS guardrail (`R0-01`), compact `london-westminster` baked packs (`R0-09`), binary WebSocket snapshots, and client render/chatter test stabilization + `WORLD_BOT_FILL = 30` (`R0-10`) are all on `main`.
> - **One real code/license blocker fell through the cracks:** `336` loose `.glb` files in `client/public/models/` must be packed/obfuscated into a binary container before release to comply with the Poly Pro Universe WebGL license.
> - **Everything else before Monday is hosting, Poki ops, legal privacy, creative assets, and Inspector QA** (Tier 0 + Tier 2).
> - **Deep Chromebook/GPU engine upgrades** (spatial `BatchedMesh`, indexed polygon queries, ground overdraw removal, static shadow caching) and **retention/multi-city expansion** live below in one browseable map.

## Quick Jump

- [[#1. Executive Status & Launch Timeline]]
- [[#2. Pre-Launch Checklist (Before Monday Dec 14 Poki Upload)]]
- [[#3. Architecture & Performance Upgrades (Complete Engineering Map)]]
- [[#4. Gameplay, Art & Retention Backlog (Post-Upload Roadmap)]]
- [[#5. Distribution Decision Fork & Guardrails]]
- [[#6. Deep-Dive Repo Document Index]]

---

## 1. Executive Status & Launch Timeline

### Status Dashboard

| Workstream                                      | Status      | Current Reality on `main` (`5250af27`)                                                                                                                                                                                                                    | Next Gate                    |
| ----------------------------------------------- | ----------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| Core Gameplay & Economy                         | ✅ Done     | 3:00 3-act `.io` waves with rotating London Moods (`sunny`, `dusk`, `sunset`, `wet` + Act 3 Rush Hour warmth), 5 Chaos Orbs, 2-tier drift mini-turbo, 7 cab perks, 7 rank-gated passenger types, Rookie Intro, Westminster 3D podium, 4 Poki rewarded ads | Live Player Fit telemetry    |
| Pre-Launch Chromebook Detection & Compact Packs | ✅ Done     | `CrOS`/GPU/RAM detection (`R0-01`), runtime `FpsGuardrail` (`p95 > 28 ms` for 5 s), `4.15–5.91 MB` `.twcity.br` Westminster pack (`R0-09`), binary snapshots, gzipped Poki packs                                                                          | Verify on Poki Inspector     |
| Model License Bundling                          | 🔴 Blocker  | `336` loose `.glb` files still served from `client/public/models/` via `assets.ts` and zipped raw into `dist/taxiworld-poki.zip`                                                                                                                          | Pack/obfuscate before upload |
| Hosting, Ops, Env & Privacy                     | 🔴 Blocker  | Server Dockerfile + `STORAGE_MODE=lean` ready, but public HTTPS/WSS host, Poki CSP allowlist, `.env.example`/`.env` vars, and hosted Privacy Policy URL remain open                                                                                       | Required before Player Fit   |
| Creative & Poki Inspector QA                    | 🟡 Open     | Funnel telemetry (`R3-03`) shipped; high-CTR cover art, 15–30 s gameplay clip, and full Inspector smoke test still open                                                                                                                                   | Weekend Dec 12–13            |
| Deeper Chromebook / GPU Architecture Upgrades   | 🟡 Ongoing  | `low` still renders `507k–552k` tris (`117–128` calls) vs `<= 400k` / `<= 110` target; 6× CPU proxy still has `4.3–6.8 s` entry tasks & `9.8–32.8` callbacks/s on desktop profile                                                                         | Next perf pass + phone QA    |
| Retention & Multi-City Scaling                  | ⚪ Deferred | 7-day streak, 30-tier Rush Pass, Daily Hot Shift, deterministic traffic (`R3-01`), R2 CDN (`R3-02`), New York (`R2-04`), Rio (`R2-05`)                                                                                                                    | Post-Monday upload           |

### Poki-First Launch Flow

```mermaid
flowchart TD
  A["Pre-Upload Blockers (GLB Pack + Server + CSP + Privacy + Thumbnail)"] --> B["Mon Dec 14: Poki Upload (Playtests + Player Fit ~500 players)"]
  B --> C["Mon Dec 14 - Fri Dec 18: Web Fit (~3-5 days)"]
  C --> D["Late Dec - Early Jan: Poki Human Final Review"]
  D -->|"Exclusive Offer"| E["Branch A: Poki Exclusive + 100% Self-Traffic Funnel"]
  D -->|"Declined / Flat Fee"| F["Branch B: GameDistribution, Y8, Discord IAP, Playgama, itch/NG"]
  E --> G["Stage 2: Pro-Art Rework -> Steam PC Release ($9.99-$12.99)"]
  F --> G
```

### Target KPI Gates

| Metric                     | Danger Zone                                                                 | Solid                    | Target Trajectory                           | Where Measured                               |
| -------------------------- | --------------------------------------------------------------------------- | ------------------------ | ------------------------------------------- | -------------------------------------------- |
| **Click-to-Play (C2P)**    | `< 65%` (`> 10 s` load)                                                     | `75%–82%` (`5–7 s` load) | **`> 85%` (`< 4 s` cold load to movement)** | Poki Web Fit + `client_metrics` `firstDrive` |
| **Avg Session Playtime**   | `< 8 min` (Poki Player Fit floor: `> 3 min` avg & `>= 25%` plays `> 3 min`) | `11–15 min`              | **`16–22+ min`**                            | Poki Player Fit + `shift_metrics`            |
| **Day-1 Retention**        | `< 12%`                                                                     | `16%–22%`                | **`25%+`**                                  | `npm run metrics` D1/D7 cohorts              |
| **Rewarded Ads / Session** | `< 0.4`                                                                     | `0.8–1.2`                | **`1.5–2.2+`**                              | Wallet ledger + `npm run metrics`            |

---

## 2. Pre-Launch Checklist (Before Monday Dec 14 Poki Upload)

### 2A. Code & License Blockers

- [ ] **Pack & obfuscate Poly Pro Universe `.glb` models (License Blocker + C2P Speedup):** `docs/superpowers/ledger/pack-swap.md` requires that purchased Poly Pro Universe models never ship as plain extractable files. Currently `client/public/models/` holds `336` loose `.glb` files fetched individually via `${BASE_URL}models/${name}.glb` in `client/src/render/assets.ts` and zipped raw by `tools/poki/package.ts`. Bundle and obfuscate them into binary container(s) unpacked in memory before `GLTFLoader.parse()` to satisfy the WebGL license and reduce HTTP request waterfalls.
- [x] **Chromebook & low-end device detection + runtime FPS guardrail (`R0-01`, `7ea790d2`):** `client/src/render/quality.ts` inspects `CrOS` user agents, `WEBGL_debug_renderer_info` (software renderers & low-end Intel/ARM GPUs), `<= 4 GB` RAM, and `<= 2` CPU cores to route trackpad laptops cleanly to `low` or `phone`; `client/src/render/fpsGuardrail.ts` automatically disables post-processing and shadows when rolling `p95 > 28 ms` for 5 consecutive seconds.
- [x] **Compact `london-westminster` baked pack & cold-load trim (`R0-09`, `31546d47` + `09463df5`):** Dedicated cropped `london-westminster` `.twcity.br` packs (`4.15–5.91 MB`), gzipped `.twcity.gz` packs bundled directly into `dist/taxiworld-poki.zip` under `data/`, off-district landmark GLBs and solo traffic GLBs deferred, and binary WebSocket snapshots shipped (`shared/src/binarySnapshot.ts`).
- [x] **Client render/chatter tests & public bot density (`R0-10`):** `WORLD_BOT_FILL = 30` and `MAX_PLAYERS_PER_WORLD = 60` are live in `shared/src/constants.ts` (`39ae8697`), and all 11 previously failing client test files pass (`501/501` tests). **Remaining pre-upload action:** run the full `npm run remote:gate` before tagging the upload build.

### 2B. Hosting, Ops, Environment & Privacy (Tier 0 Critical Path)

> [!warning] Critical Path for Player Fit
> Poki External-Request CSP approval **must** be active before launching Player Fit, or the 500 testers hit blocked API/WebSocket connections. After CSP approval, re-upload the Poki build so Poki's CDN cache resets.

- [ ] **Poki Developer Account & CSP Allowlist:** Create the Poki for Developers (P4D) account, open `Game → Settings → CSP`, and request external-domain approval for the exact public `https://<host>` API origin and `wss://<host>` WebSocket origin (explanation: multiplayer game server for WebSocket game state, sessions, leaderboards, city data, and billboard images over HTTPS). Re-upload after approval.
- [ ] **Deploy Public HTTPS/WSS Game Server:**
  - Build from root `Dockerfile` (`STORAGE_MODE=lean`, `PAID_ADS_ENABLED=false`, `OWN_ACCOUNTS_ENABLED=false`, `/ws` on the same HTTPS host).
  - Configure Postgres for batched `shift_metrics`, `client_metrics`, and Top-100 `leaderboard_scores` (Redis is optional on a single node).
  - Set `CORS_ORIGINS=https://*.poki-gdn.com,https://*.gdn.poki.com,https://inspector-uploads.poki-user-content.com` (confirm real `Origin` headers in server logs on first Inspector/Preview run).
  - Set `TRUST_PROXY` (if behind a reverse proxy) and `PUBLIC_URL` (the server's own public origin for WebSocket origin checks).
  - Run `npm run bench:workers -w server` on the target host and set `WORLD_WORKERS` if the container has a CPU cap.
  - Verify `GET /health` returns `200` and `GET /api/cities/london` returns city data.
- [ ] **Update `.env.example` and `.env`:** `.env.example` currently contains only 5 variables (`CITY_EVENTS_DAY`, `DATABASE_URL`, `REDIS_URL`, `PORT`, `NODE_ENV`). Add `CORS_ORIGINS=`, `TRUST_PROXY=`, `AD_ADMIN_IDS=`, `PUBLIC_URL=`, `WORLD_WORKERS=`, `STRIPE_SECRET_KEY=`, and `STRIPE_WEBHOOK_SECRET=`.
- [ ] **Privacy Policy (Legal Review + Hosted URL):** Update `client/src/ui/privacy.ts`:
  - Add a real data-controller name and contact email.
  - Replace `"This data has no automatic deletion yet."` with an explicit retention period.
  - Align stored-data wording with `STORAGE_MODE=lean` + Poki Cloud Save (`taxiworld.profile.v1`).
  - Host the exact same privacy policy text at a public URL (required by Poki on submission).

### 2C. Creative Assets & Poki Inspector Smoke Test (Tier 2 Weekend)

- [ ] **Pro Poki Thumbnail (Static + Animated) & 15–30 s Gameplay Clip:** High-contrast arcade London thumbnail (consider investing ~$200–$400 in a human-crafted static + animated thumbnail — CTR drives ~1/3 of Web Fit and lifts Poki's Stage 4 craft review) plus a 15–30 s high-energy action clip.
- [x] **Funnel & Monetization Telemetry (`R3-03`, `7ea790d2`):** `npm run metrics` reports session duration (`avg`, `median`, `% > 3 min`, `% > 10 min`), `firstDrive` `p50`/`p95` by quality profile (`desktop`/`phone`/`low`), Rookie → Live conversion, Shift 1→2 rate, D1/D7 cohorts, and rewarded ads per placement.
- [ ] **Sunday Poki Build & Inspector Smoke Test:**
  1. Run `VITE_SERVER_URL=https://<server> npm run build:poki`.
  2. Verify `index.html` is at the root of `dist/taxiworld-poki.zip` and all asset paths are relative (`./`).
  3. Upload unpacked folder to `https://inspector.poki.dev`: confirm zero unexpected External Resources warnings and clean SDK Event Log (`gameLoadingFinished` → `gameplayStart` on first movement → results card with no ad → `commercialBreak` → `gameplayStart` on Next Round, with zero duplicate events).
  4. Play through Rookie Intro → Live London → Podium Boost → Round 2 on throttled desktop and mobile viewports, test with an ad blocker enabled (`"No ad available right now"`), and verify `?gdparty=` share-link invites in Preview.

---

## 3. Architecture & Performance Upgrades (Complete Engineering Map)

### 3A. Architecture Already Shipped (Current Baseline)

| Subsystem                          | What Already Shipped                                                                                                                                                                                                  | Key Files / Commits                                                                                                       |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- |
| **Instant Load & `.twcity` Packs** | Versioned v6 binary packs (`Uint16`/`Int8`/`Uint8` quantized chunks), IndexedDB pack cache, speculative Garage preloading, gzipped `london-westminster` & `school` packs inside Poki zip                              | `shared/src/cityPack.ts`, `tools/citybake/index.ts`, `client/src/play/packCache.ts`, `tools/poki/package.ts` (`31546d47`) |
| **Binary Netcode & Lean Server**   | Binary WebSocket snapshot encoder/decoder, `STORAGE_MODE=lean` stateless Poki profile sync (`localProfile.ts` + Poki Cloud Save), batched telemetry, multi-threaded `WORLD_WORKERS`                                   | `shared/src/binarySnapshot.ts`, `client/src/app/localProfile.ts`, `server/src/game/host/` (`09463df5`, `11b1dff9`)        |
| **Render Waves 1–7**               | Adaptive DPR, tiered facade shader, quarter-res desktop bloom, rolling `StaticSunShadow`, 64×32 `OcclusionCuller`, `BatchedMesh` buildings/outskirts, `AdView` canvas atlas, lazy car GLBs, `152 KB` initial entry JS | `client/src/render/stage.ts`, `occlusionCuller.ts`, `staticShadow.ts`, `adView.ts` (`d67f9026`, `5b652066`)               |
| **Startup & Podium Fixes**         | Water-height memoization per polygon (`15.0 s → 0.65 s` entry stall fix), eliminated round-end podium shader recompiles & shadow rebakes                                                                              | `client/src/render/cityView.ts`, `client/src/render/podiumStage.ts` (`b9ef18fc`)                                          |
| **GFX Overhaul 4A & 4B**           | Lower/closer hero chase camera + `56°–64°` dynamic FOV, stylized crowd wrap/AO/static-shadow lighting (`4A`), sculpted 16-part modular blocky toy-hero pedestrians (`4B`)                                             | `client/src/game/framings.ts`, `crowdMaterial.ts`, `tools/art/toy_crowd.py` (`d227427e`, `cb3dee43`)                      |

### 3B. Client, GPU & Chromebook Performance Upgrades (Next Perf Pass)

> [!info] Measured Gaps Requiring the Next Perf Pass
>
> - **Triangle & draw-call budget (`gfx-p4b-r2` AMD Vulkan captures):** `low` currently submits **`507k–552k` tris / `117–128` calls** (`phone` `571k–624k` tris / `159–166` calls), above the Poki budget in `Performance Report.md` (`low <= 400k` tris / `<= 110` calls) and the `< 200k` target for 4 GB N4020 Chromebooks and mid-range phones.
> - **6× CPU Chromebook proxy (`Chromebook Performance.md`):** Production London on desktop profile measured **4.3–6.8 s** main-thread entry tasks and **9.8–32.8** animation callbacks/s (`p95` `50–150 ms`). `R0-01` protects Chromebooks via `low`/`phone` auto-selection and the runtime `FpsGuardrail`; the upgrades below improve raw speed across _all_ profiles without lowering visual quality.

| Priority & Workstream                                 | Specific Upgrades to Implement                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Measured Evidence / Expected Impact                                                                                                                                   | Target Files                                                                                                                           |
| ----------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Entry / Startup CPU**                            | Bake exact water heights into `.twcity` packs; add 24 m horizontal-band edge index to `pointInPolygon` (prototyped `14–21×` faster with `0` differing decisions across 1M+ pairs); skip redundant IndexedDB writes on cache hits; share immutable unpack/graph prep between `preloader` and `levelScene`                                                                                                                                                                                                                                   | Removes `~2.58 s` of `pointInPolygon` work (`waterLevel` `0.92 s`, road clearance `0.54 s`, squirrels `0.36 s`) and redundant `112 MB` IDB writes on returning visits | `client/src/render/cityPack.ts`, `client/src/play/packCache.ts`, `preloader.ts`, `levelScene.ts`                                       |
| **2. Steady-Frame CPU (`BatchedMesh` & Main Thread)** | Partition the heaviest city-wide opaque `BatchedMesh` (`StreetLife` / `CityView`) into tight spatial groups with conservative bounds for camera + shadow passes; freeze static transforms; replace `Minimap.drawGround` 128–384 Canvas2D strip loop with a single GPU quad; dirty-check `Hud` DOM/CSS & animate `Speedometer` arc via `stroke-dashoffset`                                                                                                                                                                                  | `BatchedMesh._updateDrawParameters` took `1.05–1.25 s` self-time on 4×/6× drives; HUD/minimap took `2.05–2.46%`                                                       | `client/src/render/streetLife.ts`, `cityView.ts`, `client/src/ui/minimap.ts`, `hud.ts`, `speedometer.ts`                               |
| **3. GPU Overdraw & `low`/`phone` Triangle Cut**      | Clip river-interior triangles from terrain in `citybake` (eliminates `discard` / `riverMask` to restore hardware Early-Z); render opaque buildings first, then ground top-down with `depthWrite: true`; split `facadeMaterial` (`near`/`far`/`outskirts`) + KTX2 `TEXTURE_2D_ARRAY`; replace 13-pass `UnrealBloomPass` with 4–5 pass half-res Dual-Kawase bloom; adaptive road tessellation (`460k → ~90k` tris); offline 2.5D street-corridor PVS; cache static shadow map tile; merge own-cab static meshes + per-landmark `BatchedMesh` | Eliminates `4×–6×` ground overdraw, heavy shader ALU/registers, and brings `low` well under `<= 400k` (`< 200k` stretch) and `<= 60–110` draw calls                   | `tools/citybake/index.ts`, `client/src/render/groundDetail.ts`, `facadeAtlas.ts`, `bloomPass.ts`, `cityGeometry.ts`, `landmarkView.ts` |
| **4. First-Use Hitch Elimination**                    | Use `DevBridge` (`__taxiworld.hitches()` + WebGL2 `GpuFence`) to trace shader compiles and texture uploads on first pickup, boost, crash, and camera switch; warm exact variants in bounded slices                                                                                                                                                                                                                                                                                                                                         | Removes `~300–467 ms` mid-drive hitch spikes without shifting freezes into the menu                                                                                   | `client/src/dev/hitchLog.ts`, `client/src/play/levelScene.ts`, `client/src/render/stage.ts`                                            |
| **5. Physical Mobile QA**                             | Run a full performance & touch-control pass on a real mid-range Android/iOS device                                                                                                                                                                                                                                                                                                                                                                                                                                                         | Validates real TBDR GPU bandwidth, thermal throttling, and memory pressure outside desktop/Vulkan proxies                                                             | `docs/distribution/Launch Plan.md`                                                                                                     |

### 3C. Server, Network & Infrastructure Scaling Upgrades (Before 5,000+ CCU / Soft Release)

- [ ] **Deterministic client traffic + delta-only knocked snapshots (`R3-01`):** Make un-knocked AI traffic deterministic from `(city, worldStartTick, tick)` on both server and client, transmitting only knocked/perturbed cars in `Snapshot.traffic`. Cuts WebSocket snapshot payload & egress by **50%–65%** (prevents runaway bandwidth costs at 5,000+ CCU).
- [ ] **Zero-egress CDN + low-egress bare-metal VPS (`R3-02`):** Move `.twcity.{br,gz}` packs, bundled models, KTX2 textures, and audio off Fastify (`server/src/http/public.ts`) onto **Cloudflare R2 / CDN** (`$0` egress, immutable `?v=<hash>` caching); host Node/WS + Postgres + Redis on low-egress bare metal (Hetzner/OVH), targeting `< 5%` infra cost vs gross revenue.
- [ ] **Poki Server Login:** Wire Poki team API key for server-verified Poki login once an account manager provides it after a deal.

---

## 4. Gameplay, Art & Retention Backlog (Post-Upload Roadmap)

### 4A. Near-Term Polish (Before or Right After Player Fit)

- [ ] **GFX Phase 4C (Hero `cabbie` & Driver Polish):** Replace dark interior slab on the swinging rear door with an extruded inner door card + clear window aperture, widen recessed optical taillights, strengthen rear bumper/tyre stance, and add visible seated driver arm-wave / fist-pump reactions on pickups and big air (`tools/art/cabs/`, `client/src/render/models/cabin.ts`).
- [ ] **Expressive Playstyle Tuning Kits (`R1-05`):** Rebalance `TUNING_PARTS` (`shared/src/tuning.ts`) from punitive sidegrades into themed playstyle builds (_Drift King_, _Battering Ram_, _Nitro Sprinter_, _Apex Grip_) with matching audio/VFX cues while keeping `performanceIndex <= stock`.
- [x] **London Speed Cameras & Landmark Drop-Off Postcards (`R1-07`):** Client-local yellow GATSO speed traps (non-destructible elevated wall & outboard parapet `speed_camera.glb`) + Speedy drop-off Polaroid shots captured via offscreen 2D canvas blit inside `stage.afterRender` (never `canvas.toDataURL()` mid-drive; max 2 in RAM; disabled on `low`).
- [ ] **5th Rewarded Ad Placement — Bonus Daily Challenge / Reroll:** Completes the 5-placement rewarded suite (alongside Podium Boost, Test Drive, 2× Coin Booster, and Daily Mystery Wheel).

### 4B. Retention Meta, Viral Loops & Multi-City Expansion (Tier 3)

- [ ] **7-Day Login Streak Calendar (`R2-01`):** Escalating UTC daily coin/cosmetic/booster rewards surfaced once per UTC day on Garage entry (never blocking Shift 1 cold drop).
- [ ] **30-Tier Seasonal Track — "London Rush Pass" (`R2-02`):** 60-day track fed by Shift Rep + Challenges; free single track on Poki (`supportsIap: false`), Free + `$4.99–$7.99` Premium IAP on Discord/Steam (`supportsIap: true`).
- [ ] **Daily Seeded "Hot Shift" Mode (`R2-03`):** `YYYY-MM-DD` deterministic spawn, customer sequence, and traffic with Bronze/Silver/Gold/Ace daily payouts and leaderboard.
- [ ] **Party Chaos Presets & 1-Click Shareable Results Card:** Add host mutator presets (_All Tuk-Tuks_, _2× Speed_, _Chaos Orbs Overdrive_, _All-VIP_) in `shared/src/party.ts` for streamers, TikTok/Shorts clips, and Discord Voice parties.
- [ ] **Self-Sent Traffic Engine (100% Poki Rev-Share):** Post 15 s stunt/poach/Chaos-Orb Shorts & TikToks linking directly to the Poki game page (earns **100% rev-share** on self-referred traffic vs 50% organic and boosts Poki homepage ranking).
- [ ] **Month +1 City #2 — New York (`R2-04`):** Compact Midtown grid (`~1.2–1.4 km²`, `<= 6 MB .twcity.br`), reusable multi-city plumbing + on-demand per-city atlas + weekly live-city rotation (`London ↔ New York`) → Poki Re-Feature #1.
- [ ] **Month +2 City #3 — Rio de Janeiro (`R2-05`):** Copacabana + Leme (`~1.3–1.5 km²`), new `"beach"` `AreaKind` with sand-drift grip & coastal ramps → Poki Re-Feature #2.

---

## 5. Distribution Decision Fork & Guardrails

### Branch A — Poki Exclusive (`R4-01`)

- Poki asks for **5-year open-web exclusivity** (covering other web portals & Discord web embeds, while **leaving Steam, PC/Mac/Linux standalone, iOS, Android, and Consoles free**).
- **Negotiation Guardrails:**
  1. Explicitly exclude Steam, standalone desktop, mobile apps, and consoles.
  2. Carve out keeping `taxiworld.com` (at minimum as a landing page funneling 100%-share traffic to Poki) and, if possible, **Discord Activities**.
  3. Push for a **12–24 month** or **featuring-contingent** exclusivity clause instead of an unconditional 5-year lock.
  4. Request a Poki team API key for server-verified accounts.

### Branch B — Non-Poki Web Fallback (`R4-02` & `R4-04`)

- Triggered immediately if Poki declines, offers only a flat fee, or Web Fit underperforms:
  1. Ship thin `Platform` adapters in priority order: **GameDistribution** → **Y8** → **Discord Activities** (zero ads, native IAP + Party Chaos Packs via `instanceId`) → **Playgama** → **Newgrounds / itch.io** → **Kongregate** (send the 5 data-sharing questions before building). _(CrazyGames was dropped on 2026-12-07; YouTube Playables is blocked by no-external-calls policy.)_
  2. Optional direct flat indie/brand billboard sponsorships (`$500–$2,000/mo`) on your own domain; keep self-serve advertiser portal (`portal/`) frozen until 50k+ DAU (`R4-04`).

### Stage 2 — Steam PC Premium (`R4-03`, `$9.99–$12.99`)

> [!caution] Steam AI-Disclosure Guardrail
> Do **not** launch a paid Steam build until **(1)** Poki / web portals validate core retention and revenue (`>= 8–10 min` avg sessions), and **(2)** any remaining AI/Tripo assets (e.g., `animals.glb` or AI textures) are replaced with clean non-AI human/procedural art so Steam's mandatory AI disclosure does not trigger review-bombing.

- Package `client/` in Electron/Tauri with bundled `.twcity` packs (0 s load, 120 FPS), strip ad SDKs, ship **London + New York + Rio**, offline Solo Career/bots, Daily Hot Shift, cross-play multiplayer, Steamworks Achievements/Cloud Saves, and a **Steam Next Fest** demo.

---

## 6. Deep-Dive Repo Document Index

| Topic                       | Repo Document                                                                                                                                                                                      | What Lives Inside                                                                       |
| --------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------- |
| Master Docs Index           | [docs/index.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/index.md)                                                                                                                               | Top-level navigation across all GDD, Architecture, and Art notes                        |
| Current Poki Schedule       | [docs/distribution/Launch Plan.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/distribution/Launch%20Plan.md)                                                                                       | Granular Dec 10–14 Poki upload tiers & business backlog                                 |
| Full `$100k–$150k` Backlog  | [docs/gdd/Retention and Revenue Plan.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/gdd/Retention%20and%20Revenue%20Plan.md)                                                                       | Spec-level `R0-*` through `R4-*` tasks, verification steps, and completion log          |
| Poki Build & SDK Rules      | [docs/architecture/Poki.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/architecture/Poki.md)                                                                                                       | `build:poki`, `tools/poki/package.ts`, SDK events, ad timing, Inspector checklist       |
| Platform Strategy & Ranking | [docs/distribution/Distribution Platforms.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/distribution/Distribution%20Platforms.md)                                                                 | Portal rankings, exclusivity tradeoffs, adapter checklist                               |
| Chromebook Testing          | [docs/architecture/Chromebook Performance.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/architecture/Chromebook%20Performance.md)                                                                 | N4020-class 6× CPU-throttled London timings & engineering priorities                    |
| Chromebook 4× FPS Plan      | [docs/architecture/Chromebook 4x FPS Plan.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/architecture/Chromebook%204x%20FPS%20Plan.md)                                                             | Sampled CPU shares, sensitivity estimates, and ordered full-quality experiments         |
| Startup & Water-Bird Fix    | [docs/architecture/London Startup and Frame Rate.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/architecture/London%20Startup%20and%20Frame%20Rate.md)                                             | `15.0 s → 0.65 s` entry stall validation and cold bandwidth floors                      |
| GPU/CPU Architecture Plan   | [docs/architecture/Performance Report.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/architecture/Performance%20Report.md)                                                                         | Measured Waves 6–7 gains, Phased GPU/CPU optimization architecture, `DevBridge` hitches |
| Instant Load Architecture   | [docs/architecture/Instant Load.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/architecture/Instant%20Load.md)                                                                                     | `.twcity` binary packs, HTTP/IDB caching, preloading, waterfall removal                 |
| Visual Overhaul Status      | [docs/art/GFX Phase 4 Plan.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/art/GFX%20Phase%204%20Plan.md)                                                                                           | Phase 4A/4B GPU capture metrics & open Phase 4C `cabbie` milestone                      |
| Poly Pro Pack Ledger        | [docs/superpowers/ledger/pack-swap.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/superpowers/ledger/pack-swap.md)                                                                                 | Poly Pro Universe decisions & encrypted-model-pack licensing requirement                |
| Server & Client Deep Refs   | [docs/architecture/Server.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/architecture/Server.md), [docs/architecture/Client.md](file:///Users/mswiszcz/Labs/Taxiworld/docs/architecture/Client.md) | Full module maps, Postgres schema, worker hosts, render pipeline, netcode               |
