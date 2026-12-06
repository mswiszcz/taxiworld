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

> [!success] Merged 2026-12-06
> The user approved Phase 2 for `main`. Items that depend on the user's Tripo models (2.2–2.5, the Tripo cab) and the crowd phone test remain open.

The sign-off pack for [[Low-Poly Fidelity Plan#Phase 2 · Hero cab, driver and fare (about 5–6 weeks; start the character spike on day 1 of phase 1)]]. Phase 1 is commit `82e5e27`; Phase 2 is the integration head `98b9243` (the render, cab, intake and cab AO tracks, the review fixes and the crowd test page) plus the ground track: car contact shadows and the cab hue. The street sheets, the metrics, the cost table and the cab hue numbers below were all re-measured on that build. The close-up crops further down (lamps, brake lights, cab shading, garage) come from the earlier `f0140b8` pack, so their cab is still the greener yellow.

Every image and number here comes from **real-GPU captures**: Chrome for Testing 147 started by hand with a remote-debugging port (`agent-browser --headed --executable-path` falls back to the headless shell on SwiftShader), ANGLE Metal, Apple M3 Pro, 1600 × 900, device pixel ratio 1. Phase 1 was recaptured on the same machine in the same session, so the two columns compare like for like.

Most of what the phase plans for the driver and the fare waits on your Tripo models (see [[#Waiting on your Tripo models]]). This phase built everything that does not need them.

## What changed

- **Softer, cheaper shading.** Cars, props, trees, animals, pedestrians, the cab and the driver now carry their own baked shading in the creases: wheel arches, under bumpers and spoilers, tree crowns. It looks the same on desktop, phone and low.
  - The desktop-only GTAO shading pass is gone.
  - Desktop frames take about 9 ms less GPU time (about 20 → 10.5 ms summed passes, see [[#Cost]]).
  - The one thing GTAO did that the bake cannot was a faint dark patch on the road under cars. The contact shadow below replaces it.
- **Traffic lamps really light up.** Head and tail lamps on traffic glow instead of being painted half-bright.
  - Traffic tail lamps flare when a car slows down hard (from about 1 m/s² of braking), and their halos grow with them.
  - The bus destination blind now glows too.
- **Your cab's brake lights** are wraparound clusters with a bright core, and their halo stays on the lamp. In Phase 1 it smeared pink over the body and the kerb.
- **Brighter, warmer cab yellow.** The sunlit body is lemon-gold instead of mustard, and the shaded side is amber instead of olive. The paint is `#FFC42E` (hue 43°); the first brightening, `#FFD22E` (47°), read olive in shade. See [[#Cab hue]].
- **Contact shadows under cars.** Every cab, traffic car and bus within 80 m gets one soft blob on the road under it, drawn in a single call. It follows the slope, shrinks and fades in the air, and replaces the dark patch GTAO used to give. See [[#Contact shadows]].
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

The street views barely move, as intended: dropping GTAO changes the frame by an RMSE of 1.5–1.8 % (render track's A/B). The visible differences are the cab (yellow, checker, tail clusters, wheels, and now a soft shadow under it) and the lamps.

The corner preset, for completeness:

![[corner-phase1-phase2.jpg]]

### Contact shadows

Each row is the cab's lower half, before (left, the build without the shadow) and after (right): pickup, corner, traffic. The shadow shows as a soft dark rim just outside the sills, strongest beside the wheels and under the bumpers. On sunlit road (traffic, bottom) it reads clearly; on shaded road (pickup, top) it deepens a shade that is already dark, so it is quieter.

![[contact-shadows-before-after.jpg]]

### Traffic lamps, Phase 1 | Phase 2

The taxi's head lamps are crisp white cores, and the bus blind glows. The dev traffic preset holds cars still, so no traffic car brakes in it; braking traffic is on the [[#Checklist for you|checklist]].

![[traffic-lamps-phase1-phase2.jpg]]

### Brake lights, Phase 1 | Phase 2

The pickup preset's cab is braking. Phase 1's pink smear over the boot and kerb is gone. The cluster wraps the corner, and the halo stays on the lamp.

![[brake-lights-phase1-phase2.jpg]]

### Cab shading, Phase 1 (GTAO) | Phase 2 (vertex AO)

The darker areas are under the wing, inside the rear wheel arch and under the rear bumper. The effect is deliberately subtle: it only darkens the sky and fill light, never direct sun.

![[cab-ao-phase1-phase2.jpg]]

From bumper height. Phase 1's GTAO also put a soft dark patch on the road under the cab; this crop is from before the contact shadow, so Phase 2 has only the real sun shadow there (see [[#Contact shadows]]).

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

### Cab hue

The shaded side no longer reads olive, and the sunlit side stays bright. Hue is the median over the cab's yellow pixels (hue 25–75°, saturation over 0.55) in the cab probe box, split into lit (luma over 0.55) and shaded (luma 0.22–0.42), desktop, real GPU.

| Preset  | Phase 1 lit / shade | Phase 2 before lit / shade | Now lit / shade | Lit luma P1 → before → now |
| ------- | ------------------- | -------------------------- | --------------- | -------------------------- |
| corner  | 47.2° / 43.0°       | 50.1° / 51.7°              | 45.5° / 47.8°   | 0.74 → 0.79 → 0.75         |
| pickup  | 48.1° / 45.2°       | 52.5° / 54.4°              | 47.3° / 49.3°   | 0.71 → 0.77 → 0.73         |
| traffic | 43.8° / 48.5°       | 47.5° / 52.7°              | 43.0° / 47.0°   | 0.74 → 0.76 → 0.73         |

- The paint went from `#FFD22E` (47°) to `#FFC42E` (43°), one constant (`CARS.cabbie.color` in `shared/src/roster.ts`). Remote cabs, the garage and the London-livery path all read it, so there is no second place to change. Players' own paint choices are untouched.
- Targets met: lit 45–48° on corner and pickup and shaded no greener than 50° on all three. Traffic's lit side reads 43° because that preset's body panels face a different light; Phase 1 was 43.8° there too.
- Orange costs some luma: the lit body is about 0.04 darker than before, still at or above Phase 1 (corner 0.75 against 0.74).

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

- **Pickup darks:** 10.0 → 10.6 % on desktop and 9.8 → 10.8 % on phone, against the ≤ 10 % target. The first pack had 10.3 / 10.5 %; the contact shadow adds 0.3 on desktop and phone. This tips the [[Low-Poly Fidelity Plan#Phase 1 · Light, value and framing (about 1.5 weeks; biggest win per hour)|Phase 1 gate]] (rows 1–4 at 3 on pickup), which [[Phase 1 Review#Known gaps|passed at the edge]]. Where the extra dark pixels come from is in [[#Pickup darks]].
- **Traffic key:** the median luma is 0.553 → 0.556 (0.5555) on desktop and 0.559 → 0.554 (0.5535) on phone, against the ≤ 0.55 target.

### Pickup darks

Pixel-level maps of the pickup desktop frame (luma under 0.15) between the three builds, real GPU:

- **Phase 1 → Phase 2 head** (10.04 → 10.28 %): 7,560 pixels turn dark and 5,759 stop being dark. The new ones are all on geometry that gained baked vertex AO in Phase 2: the cab's wheel wells, underbody and tyres (about 3,400 px, in clusters 120 × 26 px under the cab and 40–65 px around the wheels), the pedestrian next to the cab (about 1,300) and tree trunks (about 1,600). The ones that went are GTAO's grainy halo on the road under the cab and at the kerb foot. Nothing new is on the far kerb line or on walls.
- **Head → now** (10.28 → 10.58 %): 2,995 pixels turn dark and 9 turn light, all on the road in the cab's own sun shadow: the contact shadow multiplies a road that is already L 0.30, and the part under the sills drops below 0.15.
- **No trivial constant fixes it.** Weakening the shadow (`STRENGTH` in `contactShadows.ts`) removes only part of the 0.3 and the shadow is the point of the change. The rest (0.54 above Phase 1 on desktop, 0.99 on phone) is baked AO on the cab, the figure and the trees; lowering it means re-baking with a smaller `AO_STRENGTH` (0.8 in `tools/art/common.py`) or a lighter tyre and hub colour in `cabbie.py`. Neither was tried here: they belong to the render and cab tracks and change the look you are about to sign off. Row 3 on pickup stays at 2.

### Cost

GPU ms is the sum of the timed passes (`scene`, `gtao`, `bloom`, `output`) from `EXT_disjoint_timer_query_webgl2`, averaged over 240 frames at a fixed 1600 × 900 viewport. Each build was measured in two interleaved rounds (order P2, P1, P2, P1; the first pack used three), as [[Phase 1 Review#Frame rate and passes]] asks. The range is in brackets. Calls and triangles are identical in every round. Absolute times run 1–2 ms above the first pack's (session drift); only the P1 → P2 ratio is meaningful.

| Preset  | Profile | Calls     | Triangles             | GPU ms                                  | of which                                                         |
| ------- | ------- | --------- | --------------------- | --------------------------------------- | ---------------------------------------------------------------- |
| corner  | desktop | 230 → 222 | 952,219 → 952,207     | 23.5 (23.3–23.6) → **11.8** (11.5–12.0) | gtao 5.5 → 0; bloom 7.4 → 3.9; output 6.3 → 3.5; scene 4.3 → 4.3 |
| corner  | phone   | 209 → 205 | 769,710 → 769,702     | 4.9 (4.8–4.9) → 4.6 (4.6–4.7)           | scene only                                                       |
| pickup  | desktop | 219 → 211 | 902,152 → 902,140     | 24.3 (24.2–24.4) → **11.9** (11.8–12.0) | gtao 5.8 → 0; bloom 7.7 → 4.0; output 6.5 → 3.7; scene 4.3 → 4.3 |
| pickup  | phone   | 200 → 196 | 757,746 → 757,738     | 4.9 (4.7–5.1) → 4.6 (4.5–4.8)           | scene only                                                       |
| traffic | desktop | 219 → 211 | 1,180,799 → 1,180,779 | 24.0 (23.6–24.5) → **11.4** (11.2–11.6) | gtao 5.1 → 0; bloom 7.1 → 3.6; output 6.2 → 3.2; scene 5.6 → 4.6 |
| traffic | phone   | 193 → 189 | 869,497 → 869,481     | 4.5 (4.5–4.6) → 4.8 (4.7–4.9)           | scene only                                                       |

- **The contact shadow is free in draw calls.** It reuses the one instanced layer that already drew the blobs under cars and people, so calls and triangles are the same as before this track (211 / 902,140 on pickup desktop).
- **Desktop** is about 50 % cheaper (24 → 12 ms). GTAO itself was 5–6 ms. Bloom and output each got about 3–4 ms cheaper as well, most likely because the depth texture GTAO needed is no longer resolved; that was not isolated. `scene` is flat on corner and pickup and 1 ms lower on traffic.
- **Phone** is within the run-to-run spread (about 0.3 ms): 0.3 ms faster on corner and pickup, 0.3 ms slower on traffic.
- **Draw calls** dropped by 4 on phone: the own cab's parts merge into its body and wheels. Desktop drops 4 more, most likely the GTAO pass's own draws.
- **Triangles** are flat: the cab's stock kit is 5,402 triangles, against 5,406 before.
- **Download:** all models together went from 1.90 to 2.52 MB (1,902,264 → 2,521,204 bytes, budget 3 MiB = 3.15 MB). `cabbie.glb` grew from 85 to 461 KB with its part variants and AO; the fix track is to trim UV1 from its non-paint meshes.

### Probes (Phase 2, desktop)

The road, pavement, wall and sky probes are within 0.02 of Phase 1 on every preset. The cab probes are not comparable: the finish pass moved the panels, so the fixed `cabSide` probe now lands on the proud wheel-arch flare (pickup `#93771B` 0.46 in Phase 1, `#5B4817` 0.28 now). The yellow itself is measured over the whole body in [[#Cab hue]].

## Known gaps

- **Pickup row 3 (darks) fails on both profiles** (10.6 % desktop, 10.8 % phone against ≤ 10 %). The cause is baked AO on the cab, the figure and the trees plus the new contact shadow; see [[#Pickup darks]]. No trivial constant fixes it.
- **The contact shadow is a plain ellipse.** It is a soft rim around the sills, not a shape that follows the car's outline, so the corners of the body get a little less than the sides. It is also one strength for every car and every surface: on a road already in the cab's shadow it reads quietly.
- **The cab's source material is still named `paint_#FFD22E`** in `tools/art/cabbie.py`. The client replaces every `paint*` material by prefix, so the name is only a label; rename it on the next cab export.
- **Traffic's sunlit cab side reads 43°**, just under the 45° target, because that preset lights the panels differently (Phase 1: 43.8°).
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
- [ ] **Cab yellow.** Is the new, slightly more orange yellow right in sun? The shaded side should read amber, not olive (see [[#Cab hue]]).
- [ ] **Contact shadows.** Parked and moving, cars should sit on the road with a soft dark rim under the sills. Check one jump: the blob should shrink and fade as the cab leaves the ground, and be gone above about 6 m.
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
