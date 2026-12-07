---
title: Phase 6 Review
tags:
  - art
  - fidelity
  - review
date: 2026-12-07
status: awaiting sign-off
---

# Phase 6 Review

The sign-off pack for [[Low-Poly Fidelity Plan#Phase 6 · Distance, water and landmarks (about 3–4 weeks)]]. The code is on `feat/waterfront-landmarks`, range `0f37ed81..0c08d1f6`. Items 6.2 and 6.3 are both done, as marked in the plan. The plan's own design rules are in [[City and Landmarks]] and [[Terrain and Physics#Thames shore]].

## What was built

- **Water colour.** The water texture moves from the old blue-green to saturated blue: trough `#1D7FD8`, swell `#3FA9F5`, and a near-white crest. The terrain's water node colour is `#2A8CE0`.
- **Thames parapet.** A river-side wall 1.1 m above the top of the bank, with a coping and a band on desktop and phone. Low gets a plain form. The parapet opens where a bridge deck is low enough to drive onto, and each open run ends in a cap. Physics is unchanged for the parapet: the shore edges are the same.
- **Embankment lamps.** The existing street `lamp_post` on the pavement 1 m inland of the wall, every 18 m on desktop, 30 m on phone and 51 m on low. They collide and smash like any street lamp. A first version, a small lantern on the coping, was removed on request.
- **Piers and sailboats.** Viewing piers at promenade level on piles that reach 30.15 m below the coping top, three on desktop and two on phone and low. Each has a moored `boat_sail` on the water. Piers and boats are visual only.
- **Apron.** The ground at the river uses a 14 m apron that rises from land probes. The apron is also what physics reads, so it changes the drive surface near the Thames.
- **Elizabeth Tower.** A taller, chunkier belfry, panel-grid courses on the shaft, and a cream clock bezel.
- **Eye.** Rim, inner rim, braces, spokes and hub are 2 to 2.5 times thicker.
- **Parliament.** Pinnacles twice as thick, and palace turrets every 35 m along the river front, with 2.2 times the pinnacle scale.
- **Viewpoints.** Three London viewpoints (two on the tower, one on the Eye) feed fare routes. A fare from a stop on the approach runs past the viewpoint, and the customer is sent to that landmark.
- **Dev camera.** A `landmark` mask parameter and a `cab` placement parameter, with `look().landmark`.

## Images

### Traffic, desktop, after

![[t1-traffic-desktop-after.jpg]]

### Tower and palace from Westminster Bridge, desktop

![[t6-tower-palace-wbridge-desktop.jpg]]

### The Eye across the river, low

![[t6-eye-across-low.jpg]]

### Embankment, close, desktop

![[t6-embank-close-desktop.jpg]]

### Footbridge mouth, desktop

![[t6-footbridge-mouth-desktop.jpg]]

### Promenade, low

![[t9-promenade-low.jpg]]

### Opposite bank, desktop

![[t9-opposite-bank-desktop.jpg]]

### Embankment, wide, desktop

![[f3-embankment-wide-desktop.jpg]]

### Promenade at dip 3, desktop

![[f3-dip3-promenade-desktop.jpg]]

### Eye viewpoint

![[viewpoint-belvedere-road.jpg]]

### Lamp posts beside the wall, low

![[t10-promenade-low.jpg]]

## Cost

Chase shots and river views, from the visual pass at `d63b607d` (measured in the run). The ledger gives the triangle change for each profile in chase shots. It gives the draw calls for river views without a profile split.

| Profile | Chase-shot triangles | Draw calls, chase shots | Draw calls, river views | Lamp spacing |
| ------- | -------------------- | ----------------------- | ----------------------- | ------------ |
| desktop | +2,100 to +3,400     | +0                      | +1 to +2                | 18 m         |
| phone   | +1,850 to +2,900     | +0                      | +1 to +2                | 30 m         |
| low     | −1,300 to −2,700     | +0                      | +1 to +2                | 51 m         |

The river-view calls come from the existing prop batches, which now draw the lamps, so no new batch is added. The ledger's second-review section reads "all 8 targets reached on desktop, phone and low: 5 pass".

## Known gaps

- **The moored boat is hidden from the cab.** The parapet hides the `boat_sail` from the cab. It shows from bridges and the far bank (measured in the run).
- **The far bank is unreadable.** Its coping and lamps are only 2 to 4 px across the 21 m wall (measured in the run). Left for you.
- **Crest tiling at grazing angles.** Left as is in the visual pass.
- **Wavy wall top by the palace.** Left as is in the visual pass.

## For you to judge

- **The 21 m river wall.** The wall is about 21 m tall, and the far bank's parapet and lamps are only a few pixels in the captures.
- **Piers on tall piles.** The wall is about 21 m above the water, so the piers stand on piles that reach 30.15 m below the promenade. Judge whether that reads right.
- **Apron change is a physics change.** `groundAt` reads the apron before the terrain, so the drive surface next to the Thames moves for every cab on the server and the client.
- **Crest tiling at grazing angles.** The water crests repeat from the tile at low camera angles, and the visual pass left it.
- **Approach fares take 15 % of spawns from the hotspot share.** This holds only while an approach is open. When none is open, the same roll falls through to the hotspot rule.
- **Turrets on every profile.** Turrets are not gated by profile, so phone and low also get them. Lamps are spaced wider on phone and low (30 m and 51 m) than the plan's 18 m.
- **A cab on the water.** A cab placed mid-segment on Victoria Embankment near (365, 226) sits on the water under the wall. It was found in the visual pass and is outside this branch.

## Measurements

All measured in the run, on the GPU box at 1600 × 900.

| Viewpoint                                      | Landmark share of frame height (desktop and phone) | Approach stop |
| ---------------------------------------------- | -------------------------------------------------- | ------------- |
| Whitehall heading south → Elizabeth Tower      | 22 %                                               | 126 m before  |
| Westminster Bridge westbound → Elizabeth Tower | 42 %                                               | 141 m before  |
| Belvedere Road heading south-west → Eye        | 37 %                                               | 144 m before  |

The plan's floor is 8 %. Five other approaches measured 0 % because buildings hide the landmark: York Road both ways, Westminster Bridge eastbound, lower Parliament Street and two Belvedere Road spots.

| Model           | Triangles before | Triangles after | Budget |
| --------------- | ---------------- | --------------- | ------ |
| Elizabeth Tower | 3,698            | 4,130           | 15,000 |
| London Eye      | 3,352            | 3,352           | 15,000 |
| Palace pinnacle | 36               | 36              | 15,000 |
| Pier            | new              | 172             | 220    |
| Sailboat        | new              | 67              | 220    |

- **Turrets:** 11 in `london` and 11 in `london-westminster`, 36 triangles each.
- **Lamps in `london`:** 199 on desktop, 119 on phone, 67 on low, at 204 triangles each (the lantern they replace was 38). Across the whole map that is +32,806 triangles on desktop, +19,602 on phone and +10,932 on low; in the promenade shot, which draws only posts within the scatter radius, +6,820 on desktop and +672 on low. Draw calls are unchanged (measured in the run).
- **River wall (`banks`) in `london`:** 15,696 triangles before; 16,484 with the full parapet; 6,222 with the plain one on low.
- **Apron change:** 2,803 promenade nodes rose in `london`, 1,722 in `london-westminster` and 953 in `london-covent-garden`, by up to 21 m. No node got lower.
- **Pier and sailboat triangles:** measured in the run, because `npm run art:check` prints only `ok`.
- **Triangles added in `london` by piers and boats:** desktop 717, phone 478, low 440 (measured in the run). Draw calls are unchanged in the promenade and far-bank shots (measured in the run).

## Related

- [[Phase 2 Review]]
- [[Low-Poly Fidelity Plan]]
- [[City and Landmarks]]
- [[Terrain and Physics]]
- [[Game Rules]]
