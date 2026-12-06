---
title: Phase 1 Review
tags:
  - art
  - fidelity
  - review
date: 2026-12-06
status: awaiting sign-off
---

# Phase 1 Review

The sign-off pack for [[Low-Poly Fidelity Plan#Phase 1 · Light, value and framing (about 1.5 weeks; biggest win per hour)]]. Phase 0 is commit `bbbfd1d`; Phase 1 is branch `p1-visual` at the integration head (light, ground, surfaces and camera tracks, the review fixes and this visual pass). Every image and number here comes from **real-GPU captures** (headed Chrome for Testing, ANGLE Metal, Apple M3 Pro, 1600 × 900, device pixel ratio 1). The headless SwiftShader renderer draws the storefronts as dithered noise that a real GPU does not show (see [[#Known gaps]]).

## What changed

- **Brighter, sunnier streets.** The sun now stands at about 53° in the south-west, a midday sun, so most of the street is in sunlight instead of building shadow. Shadows are shorter and cooler.
- **Roads are lilac mid-grey**, not navy: about L 0.47 in sun and 0.30 in shade, with a blue-violet tint in shade.
- **Pavements are pale warm stone** and catch the light; they are the brightest surfaces in a street view.
- **Clean walls.** No soot, drips or grime; buildings vary by colour instead of dirt. Sunlit stucco reads cream-sandstone (hue 37°, L 0.72), no longer olive.
- **One colour grade on every device**: about +18 % saturation, cool shadows, warm highlights. The low profile finally gets it too.
- **Real sky reflections** on paint, chrome, glass and water. Windows are dark tinted glass with a sheen.
- **Distance haze** shifts far buildings towards lavender-cyan, so the skyline separates from the street.
- **Lamp glow without bloom.** Every cab and traffic lamp has a halo, on phone and low too.
- **Traffic head lamps glow softly**: only the lamp cores bloom on desktop, with no glare blob.
- **Lamp halos look the same on phone and desktop.**
- **Route chevrons** are solid yellow with a dark outline, readable on the lilac road.
- **Camera:** a small roll (≤ 3°, off with reduced motion) in turns; the start countdown ends behind the cab instead of on the overhead shot. The chase distance and height did not change.
- **Cheaper to draw.** Ground is culled per 256 m chunk, so triangles roughly halve. The phone profile lost its full-screen post pass.

## Images

Each sheet is reference | Phase 0 | Phase 1, desktop profile. The reference is `london-pickup.png` for corner and pickup, `ny-downtown-rush.png` for traffic and `sf-big-air.png` for air.

![[corner-reference-phase0-phase1.jpg]]

![[pickup-reference-phase0-phase1.jpg]]

![[traffic-reference-phase0-phase1.jpg]]

![[air-reference-phase0-phase1.jpg]]

Phase 1 on desktop | phone | low:

![[corner-desktop-phone-low.jpg]]

![[pickup-desktop-phone-low.jpg]]

Route chevrons (`fx=route` on the pickup preset), Phase 0 | Phase 1:

![[route-ribbon-phase0-phase1.jpg]]

## Scorecard

Rows of the [[Fidelity Gap - Art Direction#Look scorecard]], scored as in [[Improvement Loop#Phase 0 baseline scorecard]] on real-GPU captures of both builds, with metrics rounded to two decimals as in the tables. Two rule details: row 4 calls a road probe navy only when its hue is under 235° (the palette's own shade `#5A5470` is blue-violet), and on low, which has no shadow map, the "shaded" probes are scored as lit ground. Row 10 is by eye. **Gate:** rows 1–4 and 10 are 3 on corner and pickup on all three profiles, and phone renders one pass.

| Preset  | Profile | 1 Key     | 2 Highlights | 3 Darks   | 4 Road    | 5 Saturation | 6 Hero cab | 10 Depth  | Sum              |
| ------- | ------- | --------- | ------------ | --------- | --------- | ------------ | ---------- | --------- | ---------------- |
| corner  | desktop | 1 → **3** | 1 → **3**    | 2 → **3** | 1 → **3** | 1            | 1          | 2 → **3** | 9 → **17** / 21  |
| corner  | phone   | 1 → **3** | 1 → **3**    | 2 → **3** | 1 → **3** | 1            | 1          | 2 → **3** | 9 → **17** / 21  |
| corner  | low     | 2 → **3** | 2 → **3**    | 3         | 2 → **3** | 1            | 1          | 2 → **3** | 13 → **17** / 21 |
| pickup  | desktop | 2 → **3** | 1 → **3**    | 2 → **3** | 1 → **3** | 2            | 1          | 2 → **3** | 11 → **18** / 21 |
| pickup  | phone   | 2 → **3** | 1 → **3**    | 2 → **3** | 1 → **3** | 2            | 1          | 2 → **3** | 11 → **18** / 21 |
| pickup  | low     | 3         | 2 → **3**    | 2 → **3** | 3         | 2            | 1          | 2 → **3** | 15 → **18** / 21 |
| traffic | desktop | 3         | 3            | 2 → **3** | 2 → **3** | 3            | 1          | 3         | 17 → **19** / 21 |
| traffic | phone   | 3 → **2** | 3            | 2 → **3** | 2 → **3** | 3            | 1          | 3         | 17 → **18** / 21 |
| traffic | low     | 3 → **2** | 3 → **2**    | 2         | 2 → **3** | 2 → **3**    | 1          | 3         | 16 → **16** / 21 |
| air     | desktop | 3 → **2** | 3 → **2**    | 2         | —         | 2            | 1          | 2         | 13 → **11** / 18 |
| air     | phone   | 2         | 3 → **2**    | 2         | —         | 2            | 1          | 2         | 12 → **11** / 18 |
| air     | low     | 2         | 3 → **2**    | 2         | —         | 1 → **2**    | 1          | 2         | 11 → **11** / 18 |

### Metrics and cost (Phase 0 → Phase 1)

GPU ms is the sum of the timed passes (`scene`, `gtao`, `bloom`, `output`/`grade`) from `EXT_disjoint_timer_query_webgl2`, averaged over 240 frames. Treat it as relative: on ANGLE Metal the sum (about 20 ms on desktop) is larger than the 13.3 ms frame time the page actually holds. Air was not timed.

| Preset  | Profile | Median L    | p95 L       | L > 0.85       | L < 0.15        | Sat > 0.5       | Calls     | Triangles       | GPU ms      |
| ------- | ------- | ----------- | ----------- | -------------- | --------------- | --------------- | --------- | --------------- | ----------- |
| corner  | desktop | 0.26 → 0.50 | 0.63 → 0.83 | 0.0 % → 3.2 %  | 4.6 % → 3.4 %   | 14.2 % → 10.6 % | 239 → 230 | 1.82 M → 0.95 M | 28.1 → 19.2 |
| corner  | phone   | 0.26 → 0.50 | 0.64 → 0.83 | 0.0 % → 3.1 %  | 3.9 % → 3.3 %   | 14.7 % → 11.0 % | 219 → 209 | 1.61 M → 0.77 M | 7.6 → 4.5   |
| corner  | low     | 0.40 → 0.49 | 0.73 → 0.84 | 0.8 % → 3.2 %  | 3.1 % → 3.3 %   | 10.3 % → 10.7 % | 140 → 134 | 1.27 M → 0.51 M | 3.9 → 4.0   |
| pickup  | desktop | 0.39 → 0.55 | 0.63 → 0.85 | 0.1 % → 6.2 %  | 12.4 % → 10.0 % | 24.8 % → 24.7 % | 228 → 219 | 1.83 M → 0.90 M | 29.6 → 19.7 |
| pickup  | phone   | 0.40 → 0.54 | 0.63 → 0.85 | 0.0 % → 5.8 %  | 11.7 % → 9.8 %  | 23.5 % → 24.4 % | 209 → 200 | 1.65 M → 0.76 M | 7.7 → 4.8   |
| pickup  | low     | 0.44 → 0.52 | 0.75 → 0.85 | 0.1 % → 6.3 %  | 10.2 % → 9.4 %  | 22.6 % → 24.4 % | 137 → 133 | 1.33 M → 0.54 M | 3.8 → 3.7   |
| traffic | desktop | 0.49 → 0.55 | 0.84 → 0.88 | 4.0 % → 8.5 %  | 4.6 % → 3.3 %   | 31.3 % → 34.4 % | 223 → 219 | 1.84 M → 1.18 M | 20.4 → 18.4 |
| traffic | phone   | 0.50 → 0.56 | 0.84 → 0.88 | 3.9 % → 8.6 %  | 4.1 % → 3.0 %   | 30.6 % → 33.7 % | 199 → 193 | 1.58 M → 0.87 M | 6.9 → 4.6   |
| traffic | low     | 0.52 → 0.56 | 0.85 → 0.88 | 4.5 % → 9.2 %  | 3.6 % → 2.9 %   | 27.8 % → 33.5 % | 135 → 132 | 1.30 M → 0.60 M | 3.4 → 4.0   |
| air     | desktop | 0.53 → 0.58 | 0.86 → 0.89 | 6.2 % → 12.2 % | 0.9 % → 0.8 %   | 49.6 % → 58.9 % | 248 → 242 | 1.94 M → 1.32 M | —           |
| air     | phone   | 0.59 → 0.64 | 0.86 → 0.89 | 6.5 % → 13.9 % | 0.7 % → 0.7 %   | 42.3 % → 52.8 % | 222 → 217 | 1.62 M → 0.95 M | —           |
| air     | low     | 0.61 → 0.65 | 0.86 → 0.89 | 6.6 % → 14.2 % | 0.5 % → 0.6 %   | 20.1 % → 52.2 % | 146 → 143 | 1.26 M → 0.57 M | —           |

### Probes (Phase 1)

| Preset  | Profile | Asphalt lit    | Asphalt shade  | Pavement lit   | Pavement shade | Wall sun       | Wall shade     | Sky zenith     | Cab roof       | Cab side       |
| ------- | ------- | -------------- | -------------- | -------------- | -------------- | -------------- | -------------- | -------------- | -------------- | -------------- |
| corner  | desktop | `#85747E` 0.47 | `#4D4969` 0.30 | `#ECCDB9` 0.82 | `#9E939E` 0.59 | `#CFB17E` 0.70 | —              | `#8DB3FF` 0.69 | `#A48428` 0.52 | `#CAAE3D` 0.67 |
| corner  | phone   | `#83727C` 0.46 | `#4C4969` 0.30 | `#ECCDB9` 0.82 | `#9E939E` 0.59 | `#CFB17E` 0.70 | —              | `#8DB3FF` 0.69 | `#97832C` 0.51 | `#C6AB3D` 0.66 |
| corner  | low     | `#81707A` 0.46 | `#8A7883` 0.49 | `#EDCDB9` 0.82 | `#EFCFBA` 0.83 | `#CFB07E` 0.70 | —              | `#8DB3FF` 0.69 | `#97832C` 0.51 | `#C6AB3D` 0.66 |
| pickup  | desktop | —              | `#504B69` 0.31 | `#F5D4BE` 0.85 | —              | `#9BACC7` 0.67 | —              | `#D1E1F9` 0.88 | `#9C7C40` 0.50 | `#93771B` 0.46 |
| pickup  | phone   | —              | `#504B69` 0.31 | `#F5D4BE` 0.85 | —              | `#9BACC7` 0.67 | —              | `#D1E1F9` 0.88 | `#92763E` 0.47 | `#95791B` 0.47 |
| pickup  | low     | —              | `#89767E` 0.48 | `#F5D4BE` 0.85 | —              | `#9BACC7` 0.67 | —              | `#D1E1F9` 0.88 | `#92763E` 0.47 | `#95791B` 0.47 |
| traffic | desktop | `#81707A` 0.46 | —              | `#D6B592` 0.73 | —              | `#AA7E47` 0.52 | `#6E5336` 0.34 | `#1B83FF` 0.46 | `#AE893B` 0.55 | `#F6C140` 0.76 |
| traffic | phone   | `#81707A` 0.46 | —              | `#DAB995` 0.74 | —              | `#AD8049` 0.52 | `#6F5438` 0.34 | `#1B83FF` 0.46 | `#A6843C` 0.53 | `#F4C140` 0.76 |
| traffic | low     | `#81707B` 0.46 | —              | `#E0BE98` 0.76 | —              | `#AD8049` 0.52 | `#6E5337` 0.34 | `#1B83FF` 0.46 | `#A6843C` 0.53 | `#F4C140` 0.76 |
| air     | desktop | —              | —              | `#F5D5B8` 0.85 | —              | `#FFD78F` 0.86 | —              | `#1A92FF` 0.50 | —              | `#FEC315` 0.76 |
| air     | phone   | —              | —              | `#F5D5B8` 0.85 | —              | `#FFD78F` 0.86 | —              | `#1A92FF` 0.50 | —              | `#FEC315` 0.76 |
| air     | low     | —              | —              | `#F5D5B8` 0.85 | —              | `#FFD78F` 0.86 | —              | `#1A92FF` 0.50 | —              | `#FEC315` 0.76 |

### Frame rate and passes

- Every profile holds the display's 75 Hz (13.3 ms per frame, p99 13.4 ms) on the M3 Pro, standing still and during a 20 s, 480 m dev-camera flight on desktop. A real 30 s drive was not possible: the only game server on this machine belongs to another session.
- Phone renders one pass (`scene` only); desktop renders four (`scene`, `gtao`, `bloom`, `output`).
- Phone GPU time is about 40 % lower (corner 7.6 → 4.5 ms): the `light` composer is gone. Desktop is about 32 % cheaper on corner and pickup, mostly from ground culling. An apparent 0.8–1.2 ms rise of phone and low `scene` time between `519bc6c` and the review-fix head was a measurement artefact, not a code regression: every commit from `1fc7c15` (before the review fixes) through each review-fix commit to the head measures the same, phone 4.3–5.1 ms and low 3.5–4.3 ms on corner and pickup, with 0.3 ms run-to-run noise (`519bc6c` and the head interleaved three times: phone 4.3–5.0 against 4.7–5.0, low 3.5–4.0 against 3.6–4.3). Compare builds only in interleaved runs with the display awake (see [[#Known gaps]]).

### Storefront shimmer

Mean absolute luma change (0–255) between two frames 2 cm apart, real GPU. "Masked" ignores pixels within 2 px of a strong edge, so it measures texture flicker, not geometry moving.

| Preset  | Profile | Whole frame | Masked      | Storefronts | Storefronts masked |
| ------- | ------- | ----------- | ----------- | ----------- | ------------------ |
| corner  | desktop | 3.70 → 3.98 | 2.09 → 1.99 | —           | —                  |
| corner  | phone   | 3.60 → 3.93 | 1.98 → 1.91 | —           | —                  |
| corner  | low     | 3.52 → 3.50 | 1.94 → 1.52 | —           | —                  |
| pickup  | desktop | 4.56 → 5.17 | 2.41 → 2.30 | 7.61 → 8.77 | 4.85 → 4.96        |
| pickup  | phone   | 4.51 → 5.15 | 2.36 → 2.23 | 7.58 → 8.72 | 4.81 → 4.92        |
| pickup  | low     | 3.93 → 4.15 | 2.24 → 2.04 | 5.46 → 6.33 | 4.42 → 4.77        |
| traffic | desktop | 2.37 → 2.28 | 0.91 → 0.77 | —           | —                  |
| traffic | phone   | 2.25 → 2.17 | 0.81 → 0.70 | —           | —                  |
| traffic | low     | 2.09 → 2.00 | 0.62 → 0.52 | —           | —                  |

Texture flicker away from edges is 4–22 % lower. The storefronts flicker slightly more (+2–8 % masked): they are now in full sun, so the same aliasing has more contrast. The whole-frame numbers rise for the same reason: brighter, higher-contrast edges.

## Your call: open-sky presets

> [!success] Decided 2026-12-06
> User signed off Phase 1 and chose **A**: accept air and traffic slightly overbright now. **B** is scheduled as plan task 3.11.

**Choose one:** (A) accept air and traffic slightly overbright (air median 0.59–0.65, traffic 0.55–0.56), or (B) let the next pass lower sunlit roofs and far pavements only beyond about 60 m, which keeps corner and pickup on target. **Recommendation: A for this sign-off, B in Phase 3 with the roof work.** Corner and pickup are the street views players spend most time in. Air is a jump moment, and it still reads clearly.

## What to test on the phones

Test on the Poco M7 (phone and low class) and the OnePlus 15R. Use a normal shift in London.

- [ ] **Frame rate.** Drive for a minute through the centre. The game should feel smooth, with no regular hitches when new streets appear. Note the profile the game picked (phone or low).
- [ ] **Start countdown.** It should end with the camera behind your cab on GO!, not on the high overhead shot.
- [ ] **Camera roll in turns.** A gentle tilt of the horizon in hard turns, never more than a few degrees. With reduced motion on in the OS, there should be no tilt.
- [ ] **Glass.** Cab windows are dark tinted, but you can still see the driver inside. Shop windows should not look like black holes.
- [ ] **Road colour in sun and shade.** The road is a lilac-grey in sun and a darker blue-violet in shade, never navy or brown.
- [ ] **Storefront shimmer while driving.** Shop signs and windows should not sparkle or crawl as you pass them. Note the street if they do.
- [ ] **Overall brightness.** Pavements are now very light in sun. Say if they glare on the phone screen outdoors.

## Known gaps

- **Headless captures lie about storefronts.** SwiftShader draws the shop atlas as pixel noise; the real GPU draws it clean. The shop packs have no alpha at all (lossy WebP, no alpha chunk), so the "dithered alpha" seen in the surfaces track is a SwiftShader sampling artefact, not an upload, premultiply, mipmap or atlas fault. Judge storefronts only on real-GPU or phone captures.
- **A sleeping display stops `requestAnimationFrame` in headed Chrome**, so awaited evals hang and the readiness poll never ends. `caffeinate -d` only prevents sleep; wake the display first with `caffeinate -u -t 3`. GPU times drift by about 1 ms between sessions, so only interleaved A/B runs count.
- **Row 6, hero cab, still fails everywhere** (the cab is 23–25 % of frame height against 45–55 %). That is by decision: no closer chase framing in Phase 1.
- **Row 5, saturation, fails on corner** (10–11 % of pixels against 30–40 %). The corner street is mostly cream stone, lilac road and pale pavement. More colour needs saturated props, signs and shopfronts, not a stronger grade.
- **Open-sky presets are overbright.** Air's median luma is 0.59–0.65 and 13–15 % of its pixels are above 0.85 (target ≤ 9 %); traffic's median is 0.55–0.56 (target ≤ 0.55). Sunlit pavements and roofs sit right at L 0.85 under the higher sun. Corner and pickup need those pavements to reach their highlight target, so lowering them trades one preset against the other. Air scores 11/18 against 11–13 in Phase 0.
- **Far parks keep their colour under the haze (review M7).** The grass tufts use an unlit basic material, so the aerial perspective skips them. Checked from 70 m above St James's Park: past about 100 m the tufts are smaller than a pixel and the park reads as its lit, hazed ground, so no change was made. The air and traffic presets show no far park.
- **The gate passes at the edges.** Pickup desktop median is 0.548 and its darks 10.0 %, corner phone highlights 3.1 % and corner shaded road 0.299 (0.30 rounded). Small changes in content can tip them to 2.
- **A terracotta stripe runs along the pickup pavement** (`#BB7F67` in sun, about 0.3 m wide, parallel to the kerb about 1 m inside it). It existed in Phase 0 too (dark brown in shade). It takes its colour from the façade brick palette (`BRICKS` or `SIGN_COLORS[0]` in `render/facades.ts`; recolouring those turns it green), so it is building geometry lying along the pavement. The low profile does not draw it (see the 3-up above), which points to a detail that low skips, most likely a thin or low OpenStreetMap footprint such as a wall. It is not the route ribbon and not a constant to tune; the fix belongs in the building pass or mapgen.
- **Storefront shimmer** did not improve on the real GPU (see the table above).
- **Pavement reads slightly peach** (`#ECCDB9`, hue 22°) against the palette's `#D2CBBE`; the warm sun and the warm highlight split-tone both push it.
- **The cab reads mustard in shade** (cab roof `#A78528`); the Phase 2 cab pass owns this.
