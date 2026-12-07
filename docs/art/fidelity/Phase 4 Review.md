---
title: Phase 4 Review
tags:
  - art
  - fidelity
  - review
date: 2026-12-07
status: awaiting sign-off
---

# Phase 4 Review

Review of Phase 4 (motion and arcade effects) of the [[Low-Poly Fidelity Plan]]. The effects are described in [[Game Feel]], [[UI and VFX]] and [[Client]].

The pack was captured on the homelab box's GPU from `03eaa0aa`, which is the Phase 4 integration plus the capture-tool options. Only `tools/art/` differs from the integrated code. Local path: `tools/art/captures/p4-pack/` (untracked). Contact sheets (reference | before | after): `tools/art/captures/p4-pack/sheets/`.

## Decisions for the user

1. **One budget number or two.** The plan's single number (14 / 10 / 8 calls, 12k / 6k / 3k triangles) is held by cosmetic effects alone. It is exceeded on all three profiles if gameplay objects and skid marks are added to it. See [[#Budget]]. Decide which reading the plan meant.
2. **Nitro camera kick.** Boost onset kicks the field of view by 9° at once, decaying at 3.5 per second. Near top speed that peaks at about 65°. It reads as speed in the clips, but it is the largest single camera move in the game.
3. **Dash speed lines at full strength.** The CSS speed lines are at full strength at top speed. They cover the screen edges on phone. Keep, or cap them.
4. **icecream's AO bake is not deterministic.** Two bakes of the same model differ. This is a pipeline follow-up outside Phase 4 and affects any comparison that includes that cab.

## Method

- Shots: `corner` times every `fx` stage on desktop, phone and low (including `topdrift` and `all`); `air` times boost and landing; `fare` times `scrape`; `water` times `splash`; `traffic` times `boost`; far drop-off from 175 m and from inside the zone; `&blur=1` on desktop; one drift and one boost shot per cab on desktop (ten cabs); a 390×844 portrait frame for the pickup and drop-off plates.
- Portrait frame: the dev camera in a 390×844 viewport with `profile=phone` (`capture.ts --size 390x844`).
- Before frames come from the Phase 4 base `a63418c8`. `topdrift`, `cheer`, `all`, `fare × scrape`, `water × splash` and the `blur` and per-cab shots did not exist there. For those the sheets use the same shot at `fx=none` from the final SHA as "before", so the diff measures only the effect.
- Contact sheets use `tools/art/diff.ts`, once per reference frame (`sf-dropoff`, `ny-downtown-rush`, `london-pickup`, `sf-big-air`) and once for the shots with no reference.
- Not every image was inspected at full size. Inspected: all desktop corner stages, topdrift on phone and low, boost on phone and low, the landing ring, drop-off and `all` on desktop and low, the 175 m views on desktop and low, the portrait frames, all ten cabs, `blur=1`, scrape on desktop and low, water splash, `air` boost, traffic boost on desktop. Judged from numbers only: phone drop-off, coins, pickup and landing, most low frames, traffic boost on phone and low, `air` on phone and low, the before frames, the 175 m phone view.

## Findings

### Reads well

- Drift: faceted smoke and sparks at the rear tyres, on all ten cabs.
- Topdrift: separate puffs with a gap after the wheel on desktop. On phone the puffs are three large lumps.
- Boost: blue flame cones and ribbons at the tail, with edge blur and tint. On phone the tint is measured (edge pixel 131,115,125 to 86,131,188).
- Landing ring: a hard-edged white painted circle on desktop and low.
- Pickup plate, cut to "Downing Str…", and the 390×844 plates, both at about 70 % width.
- 175 m column: a pale translucent green column with the roof label and plate, Big Ben behind it, on desktop and low.
- Cheer: stars sit above the taller crowd heads with a small gap and no overlap. At the pack's SHA `HEAD` was 2.15 m and the crowd is scaled by `FIGURE_SCALE` 1.15; the fix wave since then sets it to `FIGURE_HEIGHT` + 0.4 m (2.41 m), which clears the heads from the start. Only the four figures within 25 m have stars.
- Water splash: ring and puffs on the river surface. The staging still shows the splash on water after main was merged.
- Scrape: desktop sparks are clear streaks at the nose.
- `blur=1`: edges blurred, centre sharp.

### Does not read, or reads badly

- Drop-off from inside the zone: the 9 m flag pole fills the left of the frame and the flag is not visible. The gold glow is not discernible. On low the gold band is pale on bright pavement.
- `all` on low: busy and washed. The key rises to 0.70 and 27 % of pixels are over 0.85.
- Scrape on low: faint cream streaks. No wall is in the staging, so the cause of the sparks is not visible on any profile.
- Route: turn-sign boards are not in the frame. Only ribbon chevrons show.
- Topdrift on phone: lumps, not balls (a size or count question for the hand check).
- Hoop bulbs on desktop bloom hard.
- Traffic boost: a remote cab's boost ribbons could not be framed. The rival stands out of view in the stage, and three dev-camera attempts from the side showed water. Remote boost is covered by tests only.
- The double-decker anchor scaling is not covered by a capture.

## Scorecard

Rows 1 to 6 and 10 are measured from `metrics.json` (look metrics of the central crop), rows 7 to 9 are by eye on the full frame. Pass is 24 of 30 with no row at 0. Row 4 uses the asphalt probe only; on low the shade probe is scored as lit ground, and air has no road probe so it is scored by eye at 2.

Row 6 scores 1 on every frame: the dev camera frames the cab at 23 % of the height, below the 28 % fail line. This row does not change with an effect and has not passed since [[Phase 1 Review]]. Row 5 scores 1 on all corner frames (about 10 % saturated pixels against a 22 % fail line). Row 9 scores 1 on corner: the street is one repeated facade.

Sums, desktop / phone / low:

| Preset  | Stage    | Desktop | Phone | Low |
| ------- | -------- | ------- | ----- | --- |
| corner  | none     | 21      | 22    | 21  |
| corner  | drift    | 20      | 20    | 20  |
| corner  | topdrift | 20      | 20    | 21  |
| corner  | boost    | 20      | 21    | 21  |
| corner  | landing  | 21      | 20    | 21  |
| corner  | pickup   | 21      | 22    | 22  |
| corner  | dropoff  | 19      | 19    | 19  |
| corner  | coins    | 20      | 22    | 20  |
| corner  | route    | 22      | 22    | 22  |
| corner  | cheer    | 21      | 22    | 21  |
| corner  | all      | 19      | 19    | 19  |
| air     | none     | 21      | 21    | 20  |
| air     | boost    | 21      | 21    | 20  |
| air     | landing  | 21      | 21    | 20  |
| traffic | none     | 24      | 25    | 24  |
| traffic | boost    | 25      | 24    | 24  |

Per profile:

- **Desktop**: traffic passes (24, 25 with boost). Corner and air do not (19 to 22 and 21). No row is at 0.
- **Phone**: traffic passes (25, 24). Corner 19 to 22 and air 21 do not pass.
- **Low**: traffic passes (24, 24). Corner 19 to 22 and air 20 do not pass.

What loses points:

- Hero cab (row 6) on every frame, saturation spread (row 5) on corner, rhythm (row 9) on corner, and silhouettes (row 7) at 2 everywhere. These are the same rows that failed in Phase 1 and are not effect issues.
- Effects change the sum by at most 2 against the same preset without an effect. Drift, topdrift and boost lose 1 on highlights: smoke and sparks push the share of pixels over 0.85 to 9 to 12 % against a 3 to 9 % target (boost desktop p95 falls to 0.80 from the blue tint).
- Drop-off and `all` lose 2 on every profile. Key rises to 0.65 to 0.70 and highlights to 25 to 30 % over 0.85, from the pale column and gold band. The road probe also leaves the target range there.
- Air frames lose on darks (0.7 to 1.4 % below 0.15) and key (0.58 to 0.65). No effect causes that.

### Hand-check list

These need a person with a device or a live session. Nothing here was verified by capture.

- [ ] Reduced motion: no shake, no FOV kick, no colour pulse.
- [ ] No stuck boost tint after respawn, match end and lesson restart.
- [ ] Boost onset on every profile.
- [ ] Nitro camera kick near top speed (FOV about 65°).
- [ ] Dash speed lines at full strength.
- [ ] Phone at top speed: smoke reads as separate balls after the wheel.
- [ ] Low: a landing straight out of a drift.
- [ ] The double-decker power-up: the anchors scale with the body (tests only so far).
- [ ] Drop-off from inside the zone: the flag pole can fill the foreground and hide the flag (recommendation: hide the pole near the camera the way the column fades; follow-up, not done in Phase 4).
- [ ] A rival's boost ribbons: tests only, no capture.
- [ ] Landing ring reads as a painted circle.
- [ ] Gold drop-off band is pale on bright pavement on low.
- [ ] Scrape sparks are faint on low.
- [ ] Coin hoop bulbs bloom hard on desktop.

## Budget

Delta over the same shot at `fx=none`, from `window.__camera.stats` in `metrics.json`. Calls / triangles. **Cosmetic** is the effect pools the director arbitrates, held against 14 / 10 / 8 calls and 12k / 6k / 3k triangles. **Measured** is gameplay objects (plates, markers, coins, route ribbons, crowd stars) plus skid marks, which are measured and not arbitrated.

| Stage         | Line     | Desktop (14 / 12,000) | Phone (10 / 6,000) | Low (8 / 3,000) |
| ------------- | -------- | --------------------- | ------------------ | --------------- |
| drift         | cosmetic | 2 / 7,088             | 2 / 4,660          | 2 / 2,032       |
|               | measured | 1 / 140               | 1 / 140            | 1 / 140         |
| topdrift      | cosmetic | 3 / 9,012             | 3 / 4,544          | 3 / 2,208       |
|               | measured | 1 / 284               | 1 / 284            | 1 / 200         |
| boost         | cosmetic | 3 / 464               | 3 / 464            | 3 / 464         |
|               | measured | 0 / 0                 | 0 / 0              | 0 / 0           |
| landing       | cosmetic | 4 / 3,176             | 4 / 2,508          | 4 / 1,320       |
|               | measured | 0 / 0                 | 0 / 0              | 0 / 0           |
| pickup        | cosmetic | 2 / 800               | 2 / 480            | 2 / 192         |
|               | measured | 2 / 222               | 2 / 202            | 2 / 192         |
| dropoff       | cosmetic | 3 / 0                 | 3 / 0              | 3 / 0           |
|               | measured | 4 / 614               | 4 / 570            | 4 / 542         |
| coins         | cosmetic | 2 / 0                 | 2 / 0              | 2 / 0           |
|               | measured | 5 / 3,648             | 5 / 3,648          | 3 / 2,112       |
| route         | cosmetic | 0 / 0                 | 0 / 0              | 0 / 0           |
|               | measured | 2 / 656               | 2 / 478            | 2 / 394         |
| cheer         | cosmetic | 1 / 0                 | 1 / 0              | 1 / 0           |
|               | measured | 0 / 0                 | 0 / 0              | 0 / 0           |
| all           | cosmetic | 8 / 9,132             | 8 / 4,668          | 8 / 2,444       |
|               | measured | 12 / 5,250            | 12 / 5,028         | 10 / 3,248      |
| air boost     | cosmetic | 3 / 464               | 3 / 464            | 3 / 464         |
|               | measured | 0 / 0                 | 0 / 0              | 0 / 0           |
| air landing   | cosmetic | 4 / 3,176             | 4 / 2,508          | 4 / 1,320       |
|               | measured | 0 / 0                 | 0 / 0              | 0 / 0           |
| traffic boost | cosmetic | 3 / 464               | 3 / 464            | 3 / 464         |
|               | measured | 0 / 0                 | 0 / 0              | 0 / 0           |
| scrape        | cosmetic | 1 / 336               | 1 / 204            | 1 / 204         |
|               | measured | 0 / 0                 | 0 / 0              | 0 / 0           |
| splash        | cosmetic | 2 / 1,000             | 2 / 680            | 2 / 296         |
|               | measured | 0 / 0                 | 0 / 0              | 0 / 0           |

The pack was captured with debris caps of 52 / 23 / 17. The fix wave lowered them to 49 / 20 / 14 so a boosted landing fits whole: flame, trails, dust, rings and debris are 5 calls and 11,988 / 5,984 / 2,984 triangles at fixed cost, inside every profile's limits. The deltas above are live cost, and the staged landing peak (8 / 5 / 4 chunks) is below both sets of caps, so the table does not change; the boosted landing was not captured. A billboard smash (48 chunks) now shows all 48 on desktop, 20 of 29 on phone and 14 of 17 on low.

Every cosmetic line is inside its budget, including `all` (low is exactly 8 calls). The plan's single number is exceeded only if you add the two lines: `all` is 20 calls and 14,382 triangles on desktop, 20 and 9,696 on phone, 18 and 5,692 on low. Which reading the plan means is a decision for the user.
