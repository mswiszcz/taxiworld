---
title: Phase 3 Review Pack
tags:
  - art
  - fidelity
  - review
date: 2026-12-07
status: awaiting sign-off
---

# Phase 3 Review Pack

Sign-off pack for [[Low-Poly Fidelity Plan#Phase 3 · A street worth driving (about 5–7 weeks; London reference route first)]]. Before: baseline `d292307`. Now: `feat/fidelity-phase3` at `b0dff421`, which also carries `main`'s merged work (crowd figures, cabs, garage), so per-frame numbers are not Phase 3 alone. Ledger: `docs/superpowers/ledger/fidelity-phase3.md`.

**Method.** `npm run remote:capture` on the homelab GPU (AMD RADV, 1600 × 900), as in [[Improvement Loop#Phase 3 baseline]]: four presets × three profiles, plus nine views at cab height (h 3.2 m, pitch −4°, fov 75°). Before ran on scratch commit `82637c9` (`d292307` plus the corrected pickup camera and the view-capture tool); it reproduces the baseline on corner desktop (222 calls, 0.95 M, 10.0 %). Captures: `tools/art/captures/2026-12-07T01-49-20-82637c9c` and `…01-44-03-b0dff421`, gitignored. Images: before | now.

## Verdict

1. **Rows 5, 8 and 9 at 3: not met.** Row 8 is 3 everywhere. Row 5 fails on corner (13.0 % saturated, target 30–40 %) and air (63.2 %). Row 9 fails on traffic (one bay repeated about 14 times) and air (about 6–7).
2. **30 s Whitehall drive: not met as asked.** The drive (ledger run 25) never reached Whitehall. Stills at cab height there show a signal, guard rails, a blank name plate and dressed shops ([[#Whitehall]]).
3. **Frame-time trace within budget on the D14 devices: not met.** No P0-21 trace tool exists and no phone or low device was measured. Triangles exceed budget on traffic and air (desktop) and on every phone and low frame.
4. **The gate is not met.** Plan items: 5 done, 2 partial, 1 reduced and 1 dropped by user decision, 1 knowingly unmet, 1 not done.
5. **To meet it:** more saturation on corner's walls (a look call), plots on traffic's and air's large blocks, a trace tool and D14 devices, a recorded Whitehall drive.

## What changed for the player

| Item                        | Status                   | What you see                                                                                                                                                                                                          |
| --------------------------- | ------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1 Ledges, stepped cornice | done                     | String courses on storey lines, a shelf over shops, a two-step cornice. Corner's dashed line across the façade is gone.                                                                                               |
| 3.2 Plot subdivision        | partial                  | Long fronts split into plots with their own cornice step, roof break and bay or balcony feature, and pilasters at joints. One wall colour and window type per building. Glass, office and civic fronts are not split. |
| 3.3 Bold storefront signs   | dropped by user decision | Current shops kept.                                                                                                                                                                                                   |
| 3.4 Upper-floor depth       | partial                  | Bay windows and stucco balconies on 1st–2nd floors. No 3D window frames, canted corners or far row. Balconies are bare slabs.                                                                                         |
| 3.5 Markings, decal atlas   | done                     | Thicker lines, zebras with tactile pads and zig-zags, LOOK RIGHT, manholes. Box hatching on 8 junctions only; LOOK RIGHT blurs.                                                                                       |
| 3.6 Junction furniture      | done, partial            | Signals, guard rails, name plates, banner poles, bike racks. Plates are blank; no wall-mounted plates.                                                                                                                |
| 3.7 Vegetation              | done, partial            | New trees with far LOD, autumn and blossom, hedges, planters, 60 % of major roads lined. `window_box` dropped.                                                                                                        |
| 3.8 Block dressing          | done, two targets missed | Café sets, parasols, A-boards, crates, flower carts by trade. 45 % of London shops dressed.                                                                                                                           |
| 3.9 Roof clutter            | reduced by user decision | Dormers on street-facing mansards, chimneys on phone. Not pictured: no capture here shows a dormer row clearly.                                                                                                       |
| 3.10 Close-chase density    | unmet (knowingly)        | All four counts together in 24.8 % of desktop frames against 70 %.                                                                                                                                                    |
| 3.11 Open-sky value balance | not done                 | Air stays at 12.0 % of pixels above 0.85 (target ≤ 9 %). Sky and clouds are about 8.8 points of it (ledger run 23).                                                                                                   |

### Corner, pickup, traffic, air (desktop)

![[corner-before-after.jpg]]

Corner: plots replace one cream slab; string courses; the dashed artefact is gone.

![[pickup-before-after.jpg]]

Pickup, same camera: peach and yellow plots; a bare slab over the yellow plot's shops.

![[traffic-before-after.jpg]]

Traffic: more trees; the red and cream blocks unchanged (about 14 and 16 identical bays).

![[air-before-after.jpg]]

Air: far terrace in plots; a café set on the green.

### Street views at cab height

![[stamford-before-after.jpg]]

Stamford Street: zebra, tactile pads, zig-zags, rails, new trees, a blank plate. LOOK RIGHT past the zebra is a white smear.

![[st-martins-before-after.jpg]]

St Martin's Lane: café set and A-boards; ledges.

![[depth-kit-before-after.jpg]]

Cranbourn Street, crop: a bay window (mint); a balcony that is a plain slab (yellow).

![[shaftesbury-before-after.jpg]]

Shaftesbury Avenue: rails, a plate, ledges; the cream block still repeats one bay over 10 times.

### Whitehall

![[whitehall-junction-before-after.jpg]]

Whitehall north (crop, 2×, before above): a signal on the left kerb, rails, a parasol, a flower cart, A-boards.

![[whitehall-plate-before-after.jpg]]

A blank plate on the median (left-kerb rule on a dual carriageway, run 27).

![[whitehall-median-tree-before-after.jpg]]

A median tree fills half the frame.

## Scorecard rows 5, 8 and 9

Scored as in [[Improvement Loop#Phase 3 baseline]]: row 5 from `saturatedShare` (accent hues not measured), rows 8 and 9 by eye. Corner phone and low before are scored here from the before capture.

| Preset  | Profile | Sat > 0.5     | 5 Saturation | 8 Surface calm | 9 Rhythm  | Evidence                                                                                                  |
| ------- | ------- | ------------- | ------------ | -------------- | --------- | --------------------------------------------------------------------------------------------------------- |
| corner  | desktop | 10.0 → 13.0 % | 1 → 1        | 2 → **3**      | 1 → **3** | `corner-before-after`: dashed line gone; plots of 2–4 bays in 5 colours.                                  |
| corner  | phone   | 10.6 → 13.5 % | 1 → 1        | 2 → **3**      | 1 → **3** | `corner-phone.png` in both capture sets: same frame as desktop, fewer ledges; same reading.               |
| corner  | low     | 10.4 → 12.9 % | 1 → 1        | 2 → **3**      | 1 → **3** | `corner-low.png` in both capture sets: shelf only; same reading.                                          |
| pickup  | desktop | 32.9 → 32.6 % | 3 → 3        | 3 → 3          | 1 → **3** | `pickup-before-after`: blue block now 3–4 bays between peach, yellow and brick plots.                     |
| traffic | desktop | 33.9 → 34.1 % | 3 → 3        | 3 → 3          | 1 → 1     | `traffic-before-after`: red block about 14 identical bays, cream about 16, unchanged.                     |
| air     | desktop | 58.9 → 63.2 % | 2 → 2        | 3 → 3          | 1 → **2** | `air-before-after`: plots behind the ramp, but the left yellow front still runs about 6–7 identical bays. |

The baseline's pickup row 5 of 2 (24.0 %) came from the old camera inside building 293; at the corrected camera the baseline reads 32.9 %. Phase 3 did not move it.

## Cost

### Per frame against budget

Calls and triangles from `__camera.stats`. Budget from [[Fidelity Gap - Rendering#Proposed budgets (to confirm on devices in P0-21)]]: desktop ≤ 220 calls and ≤ 1.2 M triangles, phone ≤ 140 and ≤ 600 k, low ≤ 110 and ≤ 400 k. GPU ms not measured.

| Preset  | Profile | Calls     | Triangles     | Over budget             |
| ------- | ------- | --------- | ------------- | ----------------------- |
| corner  | desktop | 222 → 205 | 0.95 → 1.07 M | —                       |
| corner  | phone   | 205 → 188 | 0.77 → 0.87 M | calls, tris (both runs) |
| corner  | low     | 132 → 120 | 0.51 → 0.55 M | calls, tris (both runs) |
| pickup  | desktop | 211 → 194 | 0.90 → 0.98 M | —                       |
| pickup  | phone   | 196 → 181 | 0.76 → 0.82 M | calls, tris (both runs) |
| pickup  | low     | 131 → 120 | 0.54 → 0.56 M | calls, tris (both runs) |
| traffic | desktop | 211 → 213 | 1.18 → 1.36 M | **tris (now only)**     |
| traffic | phone   | 189 → 191 | 0.87 → 0.99 M | calls, tris (both runs) |
| traffic | low     | 130 → 131 | 0.60 → 0.66 M | calls, tris (both runs) |
| air     | desktop | 234 → 212 | 1.32 → 1.56 M | tris (both runs)        |
| air     | phone   | 213 → 191 | 0.95 → 1.08 M | calls, tris (both runs) |
| air     | low     | 141 → 124 | 0.57 → 0.61 M | calls, tris (both runs) |

- Triangles +3–18 % per preset. Calls fell by up to 22; Phase 3 adds none by rule, so this is merged `main` work (not isolated).
- Cab-height views (desktop, no cab): +15–23 %, 0.56–1.81 → 0.64–2.15 M; Whitehall 2.05–2.15 M.
- Live drive (run 25): calls 278–324, up to about 2.1 M triangles with shadows; 16.7 ms median and p95 on the box GPU. No phone measured.

### City and download

| Measure                                 | Before      | Now         | Source                                              |
| --------------------------------------- | ----------- | ----------- | --------------------------------------------------- |
| London building triangles, desktop      | 870,066     | 1,261,737   | measured (+45.0 %)                                  |
| London building triangles, phone        | 732,870     | 1,029,353   | measured (+40.5 %)                                  |
| London building triangles, low          | 678,840     | 874,905     | measured (+28.9 %)                                  |
| Building geometry build, desktop (Node) | 2.5 s       | 3.9 s       | measured, one run each                              |
| City build                              | 2.6 s       | 3.7 s       | final review, run 26                                |
| Scatter placement                       | 0.47 s      | 1.30 s      | final review, run 26                                |
| Chunk memory, desktop                   | 156 MB      | 227 MB      | final review, run 26                                |
| Load time in the browser                | —           | —           | not measured                                        |
| Models (cap)                            | 2,330,308 B | 3,712,468 B | measured; cap 3,932,160                             |
| Of which Phase 3 models                 | —           | +225,588 B  | trees +92,396, far LODs 34,412, 13 new props 98,780 |

Building triangles: every London building piece from `drawStreets` (`checkCity.ts`), outskirts excluded. Other model growth is `main`'s characters, cars and trike.

**Where the desktop +391,671 building triangles went:** ledges 223,523; cornice +96,873 (105,900 → 202,773); bay windows 26,220; pilasters 15,940; gable coping +9,796; walls +9,014; balconies 8,700; roofs and dormers +2,839. Phone adds 127,449 of ledges and 12,650 of chimneys; low 66,735 of ledges.

**Where the camera may not look** (run 26, not re-measured): about 76k triangles on walls the 12 m frontage rule reaches by distance only; 56k ledge and 164k cornice triangles at or above 12 m. Their visibility is not measured.

### Density and rhythm

`npm run density -- <profile>` and `npm run density:bays`. Before: `220b568` ([[Improvement Loop#Phase 3 density]]), which counted some accents twice.

| Profile | People ≥ 8    | Trees ≥ 2     | Vehicle ≥ 1   | Accent ≥ 1    | All four      |
| ------- | ------------- | ------------- | ------------- | ------------- | ------------- |
| desktop | 78.7 → 72.6 % | 60.6 → 58.0 % | 43.3 → 58.6 % | 86.3 → 83.4 % | 23.0 → 24.8 % |
| phone   | 78.7 → 74.8 % | 47.4 → 45.2 % | 43.3 → 58.6 % | 83.1 → 80.4 % | 17.8 → 19.4 % |
| low     | 78.7 → 76.4 % | 33.8 → 32.9 % | 43.3 → 58.6 % | 71.0 → 67.3 % | 10.4 → 11.4 % |

Rhythm (desktop, 962 frames with ≥ 4 bays): ≤ 5 identical bays 26.2 → 63.8 %, ≥ 3 colours 54.2 → 76.7 %; run median 7 → 5, p90 12 → 10, longest 22 (glass towers).

## Known problems

- **Drive, run 25:** the cab wedged against walls on pavements (cause not found); a pedestrian stood inside the cab's corner.
- **Bare balcony slabs** with no railing (Cranbourn crop, pickup).
- **Blank name plates:** no text path reaches the prop atlas.
- **Whitehall median:** a plate, and a tree filling half the frame.
- **LOOK RIGHT** past about 30 m is a white smear.
- **Tree far-LOD swap never seen in motion** after the hysteresis fix (run 19).
- **Bots and junction queues under the new traffic are untested** (runs 16 and 19).
- **Fewer people per frame** after `main`'s larger figures: 80.3 → 72.6 % (run 28), below the 78.7 % before Phase 3.

## Decisions for you

1. **Sign off now or fix first?** (a) Sign off as is and carry every miss to Phase 5. (b) First fix blank plates, the median plate and tree and bare balconies, then record a Whitehall drive and a bot shift. Cost of (b), estimated: one or two small tasks plus two runs. **Recommendation: (b).** Players see these on the reference street; rows 5 and 9 and the trace go to Phase 5.
2. **Blank name plates?** (a) Build a text path into the prop atlas for real street names. (b) Remove the plates until then. Cost, estimated: (a) a task of its own; (b) small, and the gate's "name plate" clause then fails outright. **Recommendation: (b) now, (a) in Phase 5.**
3. **Signals on one-way dual carriageways (Whitehall)?** (a) Leave the three-arm rule; 12 of 13 signalised junctions there have a signal. (b) Add signals where both carriageways meet a side street. Cost of (b): a rule change and a recount. **Recommendation: (a).**
4. **Sky and cloud brightness for 3.11?** (a) Darken sky and clouds to bring air to ≤ 9 % above 0.85; it changes every frame and may cost corner and pickup their highlight score. (b) Drop 3.11. **Recommendation: (b),** or an A/B capture first.
5. **Crowd after the larger figures?** (a) Accept 72.6 %. (b) Raise the pavement weight; you found streets too dense on 2026-12-06. **Recommendation: (a).**
6. **Ledge and cornice triangles: trim now or in Phase 5?** About 76k plus 220k triangles of unknown visibility. **Recommendation: Phase 5,** measured from the chase camera first.
7. **Draw calls over budget?** Desktop captures are within 220, the live drive 278–324; phone and low were over before Phase 3. **Recommendation: Phase 5** (static shadow, culling), with the trace tool.
8. **Model cap 3,932,160?** Total 3,712,468 (94 %); Phase 3's share is 225,588. (a) Keep the cap. (b) Trim tree models (143 KB plus 34 KB far LODs). **Recommendation: (a),** revisit in Phase 5.

## Not verified

- A Whitehall drive; a frame-time trace; any phone or low device; GPU ms; browser load time.
- In motion: the tree swap, signals cycling, smash and regrow of new props, bots and junction queues.
- Visibility of the new building triangles; row 5's accent hues.

## Related

- [[Low-Poly Fidelity Plan]]
- [[Improvement Loop#Phase 3 result]]
- [[Phase 2 Review]]
- [[Fidelity Gap - Environment]]
- [[City and Landmarks]]
