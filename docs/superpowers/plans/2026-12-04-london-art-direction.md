# London Graphics and UI Implementation Plan

> Use the Superpowers executing-plans or subagent-driven-development guidance to work through the checkboxes. Compare the same in-engine shots after each visual change.

**Goal:** Raise the graphics and UI quality of the existing London game, integrate verified programming work into main, and brief the 3D artists on what remains.

**Architecture:** Extend the internal dev camera to stage repeatable scenes through the production renderer. Make visual improvements at the shared owners for materials, lights, surfaces, actors and UI. Preserve the authoritative game, geography and normal camera entry points.

**Tech stack:** Existing TypeScript, Vite, three.js, WebGL, CSS and Blender asset pipeline.

**Design:** [[Production Quality Backlog#Art direction for London]] and [[Production Quality Backlog#First graphics deliverable]].

## Constraints and finish checks

- The reference boards set the art bar for composed, HUD-free in-engine shots. Normal gameplay views and UI must work in motion independently.
- Use current game meshes, effects and shaders in capture scenes. Author placements and poses for internal reviews. Keep production builds and multiplayer rules independent of the capture tool.
- Measure the same compositions on desktop, phone and low. Include in-game driving, keyboard and touch layouts, reduced motion, colour-independent cues and congested event states.
- Preserve London geography, imports, cosmetic and pose contracts, score and wallet meaning, server authority, and portal-specific behavior.
- As each pass lands, update the relevant Obsidian note and record build, URL or route, view/profile and visual evidence. Verify current main combined with the topic before integrating.
- Artist work must state what to author, its in-game purpose, technical contract and shot that signs it off. Keep programmable substitutes labelled as interim where the handoff still calls for artwork.

## 1. Capture the real renderer

- [x] Baseline the current street, vehicle, people and HUD through the existing dev camera and a normal London drive.
- [x] Add named capture scenes to `client/src/dev/cameraParams.ts` with shareable position, profile and framing overrides. Cover unknown shot names, parsing and round trips at the URL boundary.
- [x] Extend the internal camera stage with the production cab, traffic materials, pedestrians and pose APIs. Add grounded layouts for the corner, pickup and traffic shots, fixed tableau/ambience time, and actor-aware shadow focus. Record shareable presets and preserve free flying and static-city startup.
- [ ] Review the three views, fix actor/road contact, then capture their baselines without HUD. Verify existing static URLs and portable builds.

## 2. Establish London daylight

- [ ] Compare asphalt, stone, brick, grass, glass, rubber and taxi paint in a lit and shaded view. Tune `render/stage.ts`, fog/grade and world ground materials for separation, contact and stable brightness on each profile.
- [ ] Improve car paint/glass/trim, tyres and lighting through `render/models/car.ts` and existing material and bake paths. Keep cosmetics, cabin visibility, mirrors/wheels, remote traffic and player lights intact. Review nearby and distant photos.
- [ ] Fix the most visible lighting, texture and aliasing defects in the three scenes, including texture scale, façade shimmer, seams and saturated surfaces. Use existing GPU-compressed pipeline for any revised textures and budget against current load costs.
- [ ] Drive the same London block and compare lighting and materials in motion. Keep changes that improve both the fixed frame and actual game.

## 3. Compose street and characters

- [ ] Retune street dressing placement, dominant material rhythm, traffic colour mixtures and crowd presence in the benchmark area. Keep gameplay clearances and use data-driven placements and existing assets.
- [ ] Improve curb/ground contact, mouth of junctions, material transitions and architectural repetition where the baseline exposes it. Verify the supported districts and specific Thames regressions.
- [ ] Improve the appearance possible with current assets through pose timing, foot and door contact, glass/cabin readability, and differentiated car/body and pedestrian material tint. Validate pickups and drop-offs against confirmed game events.
- [ ] Tune smoke, dust, glow, impact words and speed trails for local origins, colour, short readable silhouettes and LOD. Capture simultaneous movement and effects on desktop/phone/low.
- [ ] Record model, rig, animation, landmark, storefront and prop results that need 3D artist intervention, with existing contract and acceptance references.

## 4. Rework the UI

- [ ] Inspect existing styling, responsive conditions and HUD state owner in `client/src/ui/hud.ts`, `client/src/styles.css`, callouts, results, input widgets and landing. Use the project's existing gameplay information and screen flow as the source.
- [ ] Establish an arcade UI system with clear typography, limited persistent information, stronger objective and clock hierarchy, and an unobstructed view of the road. Make search, carrying, deadline, drop-off and results visually distinct.
- [ ] Reduce duplicate copy, idle item/display surfaces and popup overlap. Keep mission, wallet, live rank, nitro, item and minimap meanings accessible. Adjust controls and navigation for thumbs and safe areas.
- [ ] Rework results, landing and related menus for the same hierarchy. Exercise guest entry, first drive, retry, keyboard/gamepad focus, touch, settings, replay and private-party neighbors. Verify reduced motion and colour-independent cues.
- [ ] Document screen changes and live validation in [[UI and VFX]] and [[Improvement Loop]].

## 5. Acceptance, integration and handoff

- [ ] Re-capture the parked cab, boarding and junction views. Review them against the reference boards and the same route at normal speed. Iterate on any remaining programmable gaps the paired evidence reveals.
- [ ] Measure first-drive timing and frame pacing, including the phone/low profiles and weak hardware where available. Exercise pickup, delivery, replay and neighbouring input/session flows using the game rather than just the dev camera.
- [ ] Run scoped checks through each pass. Before integration run the full relevant suite, lint, typecheck and required hooks on the proposed merged tree. Request an independent review of the complete change.
- [ ] Merge to local `main` when the current integration tree is verified. Record the merge SHA and what was checked on main.
- [ ] Deliver the 3D artist task list with named assets, required surfaces, topology/rig budgets, mounts and maps, file delivery requirements, and scene acceptance checks.

## Iteration log

### First rendering and HUD pass

- Used `?shot=corner`, `?shot=pickup` and `?shot=traffic` to take desktop baselines. The bridge preset now references the upper driveable surface so the camera stays above the deck. Took phone and low profile comparisons in the browser. Physical phone capture and performance remain open.
- Raised shadowed asphalt separation with a lighter neutral base, more fill and a gentler grade. On the fixed desktop corner capture, mean greyscale code value in one 60 × 40 shadowed asphalt patch rose from 0.070 to 0.204. This is a local image comparison, not a city-wide target. Muted park green, adjusted paint and lamp halos, and turned the solid shop fascia labels into actual lettering. The repeated frontage geometry and bright paint reflection still need review.
- Grouped shift information, moved the fare clock into the objective, reduced permanent UI footprint and made the item indicator appear when held. Live touch-layout checks at 667 × 375 and 568 × 320 exposed and drove fixes for overlapping panels. The compact mobile speed display now uses text. Full carried-fare, urgent timer, results, gamepad and party acceptance remains open.
- Prepared [[London 3D Art Brief]] so the first asset batch can be fitted to these three scenes. The bridge architecture, cab atlas import, character kit rig and deeper variation of ordinary façades remain follow-up work.

### Westminster and Thames pass

- Replaced the visually generic Westminster superstructure with green under-deck arches, using the existing road name and shared bridge geometry. The top-of-deck and side-on in-engine photos show the opened skyline and arch profile. Live driving across the changed bridge geometry remains a separate check.
- Replaced the regularly repeating white water dashes with a tileable blue-green ripple field. The side-on capture shows a calmer surface without the visible tile grid. It also exposed angular retaining-wall transitions that still need a geometry pass.

### London storefront pass

- Replaced text-only retail bays with 36 illustrated shops across nine ImageGen packs. Added a city-level allocator that draws the retail identities without replacement per street side. Shops use three physical framing profiles with recessed painted fronts, projecting fascia boards and optional canvas awnings. See [[London Storefront Artwork]] for the source set and [[London 3D Art Brief]] for the authored corner kit.
- Verified a split shopping street with reversed map ways and multiple buildings on both sides, using named and unnamed roads. The geometry test confirms each identity occurs once on each side and the boards have varied depth. Reviewed the same London frontage in desktop, phone and low photo profiles and drove up to a row of shops in a live shift. Clearance checks removed existing canopy penetrations without adding storefront penetrations. The full suite passed 3,551 tests.
