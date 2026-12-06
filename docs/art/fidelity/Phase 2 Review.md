---
title: Phase 2 Review
tags:
  - art
  - fidelity
  - review
date: 2026-12-06
status: awaiting sign-off
---

# Phase 2 Review

The sign-off pack for [[Low-Poly Fidelity Plan#Phase 2 · Hero cab, driver and fare (about 5–6 weeks; start the character spike on day 1 of phase 1)]]. Phase 1 is commit `82e5e27`; Phase 2 is the integration head `f0140b8`: the render, cab, intake and cab AO tracks. The review fixes (reverse lights on the roadster and hatch, remote-cab batching, the plate form moving to the Extras tab) land after this pack and are not in these images.

Every image and number here comes from **real-GPU captures**: headed Chrome for Testing, ANGLE Metal, Apple M3 Pro, 1600 × 900, device pixel ratio 1. Phase 1 was recaptured on the same machine in the same session, so the two columns compare like for like.

Most of what the phase plans for the driver and the fare waits on your Tripo models (see [[#Waiting on your Tripo models]]). This phase built everything that does not need them.

## What changed

- **Softer, cheaper shading.** Cars, props, trees, animals, pedestrians, the cab and the driver now carry their own baked shading in the creases: wheel arches, under bumpers and spoilers, tree crowns. It looks the same on desktop, phone and low.
  - The desktop-only GTAO shading pass is gone.
  - Desktop frames take about 9 ms less GPU time (about 20 → 10.5 ms summed passes, see [[#Cost]]).
  - The one thing GTAO did that the bake cannot: a faint dark patch on the road under cars.
- **Traffic lamps really light up.** Head and tail lamps on traffic glow instead of being painted half-bright.
  - Traffic tail lamps flare when a car slows down hard (from about 1 m/s² of braking), and their halos grow with them.
  - The bus destination blind now glows too.
- **Your cab's brake lights** are wraparound clusters with a bright core, and their halo stays on the lamp. In Phase 1 it smeared pink over the body and the kerb.
- **Brighter cab yellow.** The sunlit body is lemon-gold instead of mustard: the boot panel at the corner shot goes from L 0.63 to 0.75.
- **Cab finish pass**, the first half of plan 2.1:
  - chamfered edges, so the paint shows bands of light;
  - proud wheels with a dark hub;
  - wraparound tail clusters with a white reverse cell;
  - twin headlamps;
  - a two-row checker band along the belt and across the boot.
- **Modular customisation**, the NFS: Most Wanted idea (spec: [[Cab Customisation]]):
  - Visual parts swap per slot: front bumper (splitter), rear bumper (diffuser), side skirts, bonnet (scoop), spoiler (wing, lip or none), rims (five-spoke, dish, split six-spoke), tyre profile (low, balloon) and exhaust tips (twin round, single oval).
  - Paint comes with finishes (gloss, metallic, pearl, matte), plus window and headlamp tints.
  - Decals come in three layers: band (none, racing chequers), stripes (twin white, twin black, side speed stripe) and graphics (flames, race number 07, lightning bolt).
  - A number plate with your own text.
  - Parts are cosmetics: you buy them in the shop, they never change handling, and other players see your build.
  - Every part is a placeholder made in Blender until your Tripo cab is cut into the same slots.
- **Garage try-on.** The garage has a tab per slot. Clicking an item shows it on the spinning cab before you buy. Locked tabs say why.
- **London black cab.** A body option for the Hackney Classic, with the same handling. It is always black, with no checker band and the stock kit, and takes no paint, decals or body parts. A roof sign, a trail and a horn still work.
- **Model intake pipeline.** One command (`npm run art:intake`) takes a Tripo GLB, then:
  - scales and places it;
  - cuts its triangles to the budget;
  - bakes its colours into the shared atlas;
  - rigs bodies with an 18-bone skeleton, plus 7 face and 6 hand shape keys;
  - renames parts to the game's contract;
  - checks the budgets.

  A delivery that breaks a rule stops with a message saying which rule. It is proven on a script-built stand-in, not yet on a real Tripo file.

- **Delivery guide:** [[Model Delivery]] says exactly how to export, name and drop each Tripo model.

## Images

### Pickup and traffic, Phase 1 | Phase 2 (desktop)

![[pickup-phase1-phase2.jpg]]

![[traffic-phase1-phase2.jpg]]

The street views barely move, as intended: dropping GTAO changes the frame by an RMSE of 1.5–1.8 % (render track's A/B). The visible differences are the cab (yellow, checker, tail clusters, wheels) and the lamps.

The corner preset, for completeness:

![[corner-phase1-phase2.jpg]]

### Traffic lamps, Phase 1 | Phase 2

The taxi's head lamps are crisp white cores, and the bus blind glows. The dev traffic preset holds cars still, so no traffic car brakes in it; braking traffic is on the [[#Checklist for you|checklist]].

![[traffic-lamps-phase1-phase2.jpg]]

### Brake lights, Phase 1 | Phase 2

The pickup preset's cab is braking. Phase 1's pink smear over the boot and kerb is gone. The cluster wraps the corner, and the halo stays on the lamp.

![[brake-lights-phase1-phase2.jpg]]

### Cab shading, Phase 1 (GTAO) | Phase 2 (vertex AO)

The darker areas are under the wing, inside the rear wheel arch and under the rear bumper. The effect is deliberately subtle: it only darkens the sky and fill light, never direct sun.

![[cab-ao-phase1-phase2.jpg]]

From bumper height. Phase 1's GTAO also put a soft dark patch on the road under the cab; Phase 2 has only the real sun shadow there.

![[cab-ao-rear-low-phase1-phase2.jpg]]

### Garage

Rendered by the garage's own preview (`GaragePreview`) at 1600 × 900, with reduced motion on so the cab holds still.

- **Stock:** the Hackney Classic as everyone starts. Wing, five-spoke rims, two-row checker, gloss yellow.
- **Kit A:** Racing Green, metallic, twin white stripes, no checker, lip spoiler, sport splitter, sport skirts, dish rims, low-profile tyres.
- **Kit B:** Midnight Purple, pearl, flames, scoop bonnet, diffuser, single oval tip, split six-spoke rims, smoke glass, ice headlamps, neon pink sign.
- **Kit C:** Pillar-Box Red, matte, race number 07, racing chequers, twin black stripes, spoiler delete, balloon tyres, bronze glass, amber headlamps, lime sign.
- **London black cab:** it was given red paint, flames and a lip spoiler. The game threw those away and kept only the gold sign, as the rule says.

![[garage-gallery-side.jpg]]

Front three-quarter (top row) and rear three-quarter (bottom row): stock, A, B, C, London.

![[garage-gallery-3q.jpg]]

## Scorecard

Rows of the [[Fidelity Gap - Art Direction#Look scorecard]], scored as in [[Improvement Loop#Phase 0 baseline scorecard]] and [[Phase 1 Review#Scorecard]], with the same rules: metrics rounded to two decimals, and row 10 scored by eye. Row 7 (silhouettes: driver, fare and bystander told apart) waits on the characters and is not scored.

| Preset  | Profile | 1 Key     | 2 Highlights | 3 Darks   | 4 Road | 5 Saturation | 6 Hero cab | 10 Depth | Sum              |
| ------- | ------- | --------- | ------------ | --------- | ------ | ------------ | ---------- | -------- | ---------------- |
| corner  | desktop | 3         | 3            | 3         | 3      | 1            | 1          | 3        | 17 → **17** / 21 |
| corner  | phone   | 3         | 3            | 3         | 3      | 1            | 1          | 3        | 17 → **17** / 21 |
| pickup  | desktop | 3         | 3            | 3 → **2** | 3      | 2            | 1          | 3        | 18 → **17** / 21 |
| pickup  | phone   | 3         | 3            | 3 → **2** | 3      | 2            | 1          | 3        | 18 → **17** / 21 |
| traffic | desktop | 3 → **2** | 3            | 3         | 3      | 3            | 1          | 3        | 19 → **18** / 21 |
| traffic | phone   | 2 → **3** | 3            | 3         | 3      | 3            | 1          | 3        | 18 → **19** / 21 |

The three changed cells sit on the threshold; nothing moved by much.

- **Pickup darks:** 10.0 → 10.3 % on desktop and 9.8 → 10.5 % on phone, against the ≤ 10 % target. The new dark pixels are on the road around the cab's wheels and its shadow, and along the far kerb line. They are not on walls. This tips the [[Low-Poly Fidelity Plan#Phase 1 · Light, value and framing (about 1.5 weeks; biggest win per hour)|Phase 1 gate]] (rows 1–4 at 3 on pickup), which [[Phase 1 Review#Known gaps|passed at the edge]].
- **Traffic key:** the median luma is 0.553 → 0.556 on desktop and 0.559 → 0.554 on phone, against the ≤ 0.55 target.

### Cost

GPU ms is the sum of the timed passes (`scene`, `gtao`, `bloom`, `output`) from `EXT_disjoint_timer_query_webgl2`, averaged over 240 frames. Each build was measured in three interleaved rounds (order P2, P1, P2, P1, P2, P1), as [[Phase 1 Review#Frame rate and passes]] asks. The range is in brackets. Calls and triangles are identical in every round.

| Preset  | Profile | Calls     | Triangles             | GPU ms                                  | of which                                                         |
| ------- | ------- | --------- | --------------------- | --------------------------------------- | ---------------------------------------------------------------- |
| corner  | desktop | 230 → 222 | 952,219 → 952,207     | 21.1 (19.1–24.6) → **10.5** (10.4–10.7) | gtao 5.0 → 0; bloom 6.6 → 3.3; output 5.5 → 3.0; scene 4.0 → 4.2 |
| corner  | phone   | 209 → 205 | 769,710 → 769,702     | 3.8 (3.1–4.8) → 4.7 (4.5–5.2)           | scene only                                                       |
| pickup  | desktop | 219 → 211 | 902,152 → 902,140     | 19.9 (19.8–20.0) → **10.8** (10.6–11.1) | gtao 4.8 → 0; bloom 6.2 → 3.5; output 5.3 → 3.1; scene 3.6 → 4.2 |
| pickup  | phone   | 200 → 196 | 757,746 → 757,738     | 4.9 (4.5–5.3) → 4.6 (4.5–4.7)           | scene only                                                       |
| traffic | desktop | 219 → 211 | 1,180,799 → 1,180,779 | 18.0 (18.0–18.1) → **10.1** (10.0–10.3) | gtao 4.0 → 0; bloom 5.5 → 3.0; output 4.6 → 2.8; scene 4.0 → 4.3 |
| traffic | phone   | 193 → 189 | 869,497 → 869,481     | 5.0 (4.9–5.0) → 4.4 (3.7–4.9)           | scene only                                                       |

- **Desktop** is about 45–50 % cheaper. GTAO itself was 4–5 ms. Bloom and output each got about 2–3 ms cheaper as well, most likely because the depth texture GTAO needed is no longer resolved; that was not isolated. `scene` rose 0.2–0.6 ms, possibly from the `ao` and `glow` vertex attributes.
- **Phone** shows no clear change: the run-to-run spread (up to 1.7 ms on corner) is larger than any difference.
- **Draw calls** dropped by 4 on phone: the own cab's parts merge into its body and wheels. Desktop drops 4 more, most likely the GTAO pass's own draws.
- **Triangles** are flat: the cab's stock kit is 5,402 triangles, against 5,406 before.
- **Download:** all models together went from 1.90 to 2.52 MB (1,902,264 → 2,521,204 bytes, budget 3 MiB = 3.15 MB). `cabbie.glb` grew from 85 to 461 KB with its part variants and AO; the fix track is to trim UV1 from its non-paint meshes.

### Probes (Phase 2, desktop)

The road, pavement, wall and sky probes are within 0.02 of Phase 1 on every preset. The cab probes are not comparable: the finish pass moved the panels, so the fixed `cabSide` probe now lands on the proud wheel-arch flare (pickup `#93771B` 0.46 → `#5B4D16` 0.30). Hand-picked lit body patches show the yellow change instead:

| Spot                        | Phase 1                 | Phase 2                 |
| --------------------------- | ----------------------- | ----------------------- |
| corner, sunlit boot         | `#C3A21E` 0.63, hue 48° | `#DCC62E` 0.75, hue 52° |
| pickup, boot                | `#D7AC10` 0.67, hue 47° | `#E0C31C` 0.74, hue 51° |
| corner, side panel in shade | `#C9AD3C` / `#B69D3C`   | `#726A13` / `#7C7110`   |

## Known gaps

- **The shaded cab side reads olive.** The brighter, greener yellow (hue 47° → 51°) drifts to olive-khaki when it falls into shade (`#726A13`, see the corner image). Phase 1's shade was mustard-ochre. Pushing the hue a few degrees back toward orange while keeping the higher value would hold in both. Your call after looking at it in the street.
- **Contact shadow under cars is gone with GTAO.** Cars no longer darken the road right under their sills beyond the sun shadow. A cheap fix is a soft blob decal under each car. That is a texture, so it would need a Codex image; not done.
- **Remote cabs lose matte and metallic.** Other players' cabs are baked to vertex colour, so their finish shows as gloss (pearl shows a little brighter). The fix track is changing the batching so finishes at least don't cost extra draw calls.
- **Braking traffic was not seen in a live drive.** The dev preset holds traffic still. The flag was forced and checked during development, but no one has watched it on a real street with a server running.
- **The finish pass is half done (plan 2.1).** Still to do: the door frame, glass and inner door card; bumpers that wrap the body instead of sitting on it as add-ons; real tyre-profile meshes (today the rim is scaled inside the tyre); and the `fx_*` anchor nodes.
- **The London black cab is the Hackney mesh in black.** It is not the traffic `blackcab` model, which has no seat, door or steering wheel. A real London-cab shape waits on your Tripo cab.
- **Body choice is stored in the browser** and sent when you join, not saved on your account, so a new device starts on the Hackney body.
- **Bright glint on the rear rim.** On the pickup preset, the hub of the rear wheel catches a small bloom spark (see the brake-light crop).
- **Row 6, hero cab, still fails everywhere** (23–25 % of frame height against 45–55 %), by decision as in Phase 1.

## Waiting on your Tripo models

- **The Tripo cab (2.1, customisation).** The slot system, shop, garage and remote builds are real; only the mesh source changes. [[Cab Customisation#Cutting the Tripo cab]] recommends one whole-cab generation cut by a Blender script into the slots, with variants generated against each cut part. That cutting script is specified but not built yet, because there is no mesh to tune it on.
- **Characters (2.2).** Bodies (1.75 m male, 1.68 m female, A-pose, bald, face parts separate) and kit pieces go through `npm run art:intake` per [[Model Delivery]]. The skeleton and shape-key contract are ready.
- **Faces (2.4).** These are 3D faces with expression shape keys for the driver and the current fare. The crowd gets baked expression variants. Nothing to do until the bodies arrive with their face parts.
- **Animation (2.5).** The approved clip set needs the rigged hero body first.
- **Crowd technique on phones (2.3).** This is your after-Phase-2 test of instanced morph targets on a real iPhone and Android. **The test page is not built yet.** It needs at least one rigged body with shape keys, so it comes right after the first character delivery.

## Checklist for you

In the garage (any browser, logged in):

- [ ] **Try-on.** Open each slot tab and click through the items. The spinning cab should change at once, before you buy anything.
- [ ] **Locked tabs.** Switch to the London black cab. Paint, decals and body parts should be locked, with a line saying why. Roof sign, trail and horn should still work.
- [ ] **Build three kits** you like, roughly like A, B and C above. Do any part combinations clip, float or leave a gap? Note the slot and items.
- [ ] **Finishes.** Compare gloss, metallic, pearl and matte on one colour. Can you tell them apart in the garage light?
- [ ] **Cab yellow.** Is the new yellow right in sun? Does the shaded side read olive to you (see [[#Known gaps]])?
- [ ] **Plate.** Set a plate text. After the fix track lands, the form is in the Extras tab.

On the phones (Poco M7 and OnePlus 15R), in a normal London shift:

- [ ] **Brake lights.** Follow a car to a junction. Its tail lamps should flare as it slows, without a coloured smear over the body. Your own cab's lamps should do the same when you brake.
- [ ] **Shading.** Under bumpers, in wheel arches and under trees there should be a soft darkening, never black patches or black cars.
- [ ] **Frame rate.** Drive for a minute. It should feel the same as after Phase 1; note the profile the game picked.
- [ ] **Your build seen by others.** With a second device in the same room, check that the other cab shows your parts, paint and decals.
- [ ] **Garage on the phone.** The tabs and buttons should be easy to hit, and the preview should not stutter.

## Related

- [[Phase 1 Review]]
- [[Cab Customisation]]
- [[Model Delivery]]
- [[Low-Poly Fidelity Plan]]
- [[Fidelity Gap - Vehicles and Characters]]

## How to run the phone test

The crowd test page measures the three crowd rendering paths on your phones ([[Client#Crowd test page]], plan 2.3). It takes about 10 minutes per phone.

1. On the laptop, in the repo root: `npm run dev -w client -- --host`. Vite prints a `Network:` URL.
2. Put the phone on the same Wi-Fi and open `http://<laptop-ip>:5173/dev/crowd.html` (`ipconfig getifaddr en0` gives the IP). Landscape is easiest.
3. Let it settle for 15 s. Note the **Device** block: GPU, `WEBGL_multi_draw`, float and half-float linear, quality profile.
4. For each variant (**A morph**, **B VAT**, **C static**) and each count (**60**, **100**, **160**), with **Shadows** on and then off: tap the buttons, wait 15 s, then tap **Copy results**.
5. Paste each line into one message to me. If the paste fails, long-press the selected line in the box above the buttons and copy it.
6. Repeat on the other phone. Also note whether A shows any popping, wrong shapes or a blank crowd (that is a failure on its own).

What decides it: a variant is fine when `fps_10s` stays near the screen's refresh rate and `p95_ms` stays under about 25 ms at 160 figures with shadows on. If A fails and B passes, the crowd uses vertex animation textures; if both fail, it uses C2 frozen poses. The stand-in figure is about 1,300 triangles, more than a crowd figure will be, so a pass here is conservative.
