# Ledger: Low-Poly Fidelity Plan, Phase 1 (light, value, framing)

Spec: [[Low-Poly Fidelity Plan#Phase 1 · Light, value and framing (about 1.5 weeks; biggest win per hour)]] plus task 5.2 (cullable ground), which the user pulled forward. Integration branch `feat/fidelity-phase1` (worktree `.claude/worktrees/p1-int`), base `bbbfd1d`. Measurement tools: [[Client#Dev camera]] (`__camera.look()`, `npm run art:capture`, `npm run art:diff`), baseline in [[Improvement Loop#Phase 0 baseline scorecard]].

## Decisions (user, 2026-12-05)

- **D1 walls:** clean it all up. Remove soot, drips and grime-darkening, but the walls must not become flat or boring. Lead interpretation:
  - Variation comes from colour, not dirt: per-building and per-plot hue/value variation within the palette family, large-scale soft tone shifts (sun-facing warmth, a gentle top-to-bottom gradient), and clean trim/sill/cornice contrast.
  - Brick and stone relief stays readable up close.
- **D4 road:** stylised mid-grey with a slight lilac tint (lit L 0.38–0.48, shade 0.26–0.34).
- **Grade:** saturation about +18 %, cool shadows and warm highlights, identical on every profile (low included).
- **Glass:** dark tinted with the driver still readable, as long as fps does not drop significantly. The draw cost must stay within the existing transparent glass path.
- **D3 camera:** NO closer framing for now. `CHASE_FRAMINGS` distance, height and FOV stay as they are.
- **Roll:** yes, small: ≤ 3°, off with reduced motion.
- **Countdown:** ends behind the cab, not on the 24 m overhead.
- **Dark-road bug first:** find why the post chain halves road luma (low L 0.37 vs desktop/phone L 0.19) before any light retune.
- **D8:** delete the phone `light` post level; the grade moves into the tone curve.
- **D10:** fixed midday sun forever, no night cities.
- **Approval:** the user signs off at the end of Phase 1 from a review pack (reference | before | after on corner, pickup and traffic × desktop, phone, low, plus scores and costs). Nothing merges to `main` before that.
- **Devices:** Poco M7 (phone/low class) and OnePlus 15R, tested by the user after Phase 1.
- **Perf:** 5.2 cullable ground is in Phase 1.
- **Workers on smaller models where possible.**

## Tasks

| ID  | Model  | Task                                                                    | Fence (primary files)                                                                                                     | Branch        | Status | SHA | Next action    |
| --- | ------ | ----------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------- | ------------- | ------ | --- | -------------- |
| L   | opus   | dark-road bug, 1.1 rig, 1.2 grade in tone curve, 1.3 reflections/glass, 1.4 aerial, 1.8 glow | `stage.ts`, `post/*`, `quality.ts`, `sky.ts`, `fogTint.ts`, `environment.ts`, `models/car.ts`, `models/parts.ts`, colour constants in `cityGeometry.ts`/`groundDetail.ts` | `p1-light`    | merged  | 2a6cca3 | —              |
| G   | sonnet | 5.2 cullable ground: roads, kerbs, markings, terrain into the 256 m chunk grid | `cityGeometry.ts` (mesh building, not colours), `cityView.ts`, `streetMarkings.ts`, `terrainGeometry.ts`, `chunks.ts` | `p1-ground`   | merged  | 82c4568 | —              |
| S   | sonnet | 1.5 clean walls (not flat), 1.6 shimmer, 1.9 ribbon contrast, awnings/roofs/ads | `facadeAtlas.ts`, `facades.ts`, `decor/*`, `buildings/wallAds.ts`, `routeRibbon.ts`, anisotropy in `groundDetail.ts`/`quality.ts` | `p1-surfaces` | merged  | 6e0c193 | V: shimmer     |
| C   | haiku  | camera roll ≤ 3°, countdown ends behind the cab                          | `chaseCamera.ts`, `game/ceremony.ts`, `cameraDirector.ts`                                                                 | `p1-camera`   | merged  | 203b081 | —              |
| V   | opus   | integrated visual pass: tune values against the scorecard on all profiles, review pack | constants only                                                                                                    | `p1-visual`   | running |     | await report   |
| R   | opus   | final review of the merged range                                        | read-only                                                                                                                 | —             | todo   |     | after V        |

## Worker runs

| # | Task | Model | Outcome | Notes |
| --- | --- | --- | --- | --- |
| 1 | C | haiku | clean | Roll from yaw rate × forward speed (new `forwardSpeedOf` in shared physics), ≤ 3°, leans with the body (horizon tilts against the turn). Swoop handover window 55–100 % → 55–80 % so GO! lands on the Close pose; end pose reads `CHASE_FRAMINGS.close`. Verified by unit tests only. |
| 2 | G | sonnet | clean | One BatchedMesh per ground layer (per-chunk Mesh cost +60–144 calls), tiered painter order via `RibbonBuilder.tier()`. Tris −46…−62 % on all presets/profiles, calls flat. Also chunked areas, occlusion, grass, bank paving, banks, bridges. Left whole: water, outskirt haze, ramps, landmarks. Its `pkill -f tools/art/capture.ts` may have killed other tracks' captures. |
| 3 | S | sonnet | partial | Grime/soot/drips removed; clean variation = per-building HSL jitter + low-amplitude mottle; relief fade; roofs +10 %, green roofs 0.35; awnings 0.75; ad emissive floor; phone ground aniso 8 (`GROUND_ANISOTROPY`); outlined chevrons. Wall patch luma std 0.046→0.024. **Shimmer target missed** (−1…−13 %): pickup storefront noise is pixel-level dithered alpha in the shop atlas at sample time, maybe SwiftShader-only → V checks on a real GPU (headed Chrome). Walls/walldetail A channels now unread (pack rebuild later). |
| 4 | L | opus | clean | Dark road = real building shadow (presets face the sun), not the post chain; navy came from blue fill + env + Neutral toe. Fill pale lilac `#DCD6E2` 2.8, env 0.12, sun 3.0, exposure 1.1; split-tone gives blue-violet shade. Grade in `toneCurve.ts` (CustomToneMapping) on every profile, phone composer deleted (1 pass), vignette CSS. `reflectSky` = explicit PMREM envMap, no new variant. Aerial shift 150–650 m. One instanced halo layer for all lamps. Open: highlight targets fail on sun-facing presets; olive walls; mustard cab in shade (Phase 2); footway warm-orange. |
