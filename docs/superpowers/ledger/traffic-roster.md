# Ledger: Low-Poly Fidelity Plan 5.5, traffic roster rebuild

Spec: [[Low-Poly Fidelity Plan#Phase 5 · Scale it: performance and production kits (about 6–8 weeks)]] item 5.5, and [[Fidelity Gap - Vehicles and Characters]] VC-23, VC-24, VC-25 and task T8. Integration branch `feat/traffic-roster` (worktree `.claude/worktrees/tr-int`), base `0f37ed81`.

## Decisions

User (2026-12-07):

- Low-end devices are the target. Every choice below is judged on the low and phone profiles first.
- Tripo may be used only for smaller elements. Vehicle bodies are not small elements.

Lead calls (2026-12-07):

- **Bodies stay Blender.** The seven traffic shapes are rebuilt in `tools/art/vehicles.py` with the cab's chamfer, lamp and wheel functions. No Tripo call is planned; a worker asks the lead before making one.
- **Triangles.** Cars 2,000–2,400 per root, the double-decker ≤ 2,900, wheels included. The `traffic` family in `tools/art/budgets.json` drops from 3,000 to 2,900 per root.
- **Detail where seen.** No geometry or atlas area on undersides or inner faces the chase camera never sees. Atlas detail carries what would otherwise cost triangles (pane dividers, door lines, grille slats, plates).
- **One draw call for wheels.** Near wheels are one instanced layer shared by all seven variants. The body's baked wheels are hidden in the vertex shader for near cars, so no second body geometry and no second layer per variant exist. Total cost: one draw call.
- **Wheel range.** 40 m on desktop and phone, 25 m on low.
- **No wire change.** The client derives wheel spin and steer from the traffic track it already keeps (position and heading deltas). The server and protocol are untouched.
- **Atlas.** One vehicle atlas, 512² on desktop and phone, 256² on low, KTX2 through `tools/art/ktx2.sh`. It multiplies the vertex colour, and white means unchanged. Paint tint, `glow`, brake and vertex AO keep working as they do today.
- **Triangle growth gate.** The busy-scene triangle count grows by ≤ 40k (T8).

## Contract: `traffic.glb`

- Roots, unchanged: `sedan`, `hatchback`, `van`, `estate`, `compact`, `blackcab`, `bus`.
- Wheel nodes, unchanged: `{root}_wheel_fl`, `_fr`, `_rl`, `_rr`; front wheels under `{root}_steer_fl` and `{root}_steer_fr` empties. Exactly four wheel nodes per root (a bus twin rear axle is one node per side).
- Materials, unchanged names: `paint_*`, `interior`, `light_head`, `light_brake`, plus whatever `budgets.json` already lists.
- New: `TEXCOORD_0` on every mesh, addressing the vehicle atlas. Texels are an albedo multiplier in sRGB. A mesh with no atlas detail maps to a white texel.
- New files: `client/public/textures/vehicles-512.ktx2` and `vehicles-256.ktx2`.
- Vertex AO (`_ao`) stays on every mesh.

## Pitfalls (every brief)

- Before changing a signature, `rg` the whole repo for its callers, tests included. Every hit is in the fence or the done check.
- `traffic.glb` is the only model file task A may change. Every other GLB must come out byte-identical; restore it otherwise.
- Generated art is judged from a rendered contact sheet at full size (front, back, side, three-quarter), not from tri counts.
- No per-frame allocation in draw paths. No new draw call beyond the one wheel layer.
- No new dependencies. No comments in code. No tests for constants.
- Browser and capture work runs on the homelab box: `docs/superpowers/ledger/briefs/remote-browser.md`.

## Tasks

| ID  | Model | Task                                                                                             | Fence                                                                                                                                               | Branch      | Status | SHA      | Next       |
| --- | ----- | ------------------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------ | -------- | ---------- |
| A   | opus  | Rebuild the six car shapes, atlas generator, UV export, KTX2 files, budget, contact sheet        | `tools/art/vehicles.py`, new `tools/art/vehicle_atlas.py`, `tools/art/common.py` (export flags), `budgets.json`, art tests, `traffic.glb`, new KTX2 | `tr-art`    | merged | a34a7c23 |            |
| B   | opus  | Double-decker ≤ 2,900: pane rows, rounded roof, cream band, emissive blind, arches               | same as A                                                                                                                                           | `tr-art`    | merged |          | after A    |
| W   | opus  | Instanced wheel layer: spin, steer, baked-wheel hide, `trafficWheelRange` quality field          | `client/src/render/**` traffic and tint files, `quality.ts`, their tests                                                                            | `tr-wheels` | merged |          | dispatch   |
| M   | haiku | Tint path takes the atlas map; load `vehicles-{size}.ktx2`; wheel layer uses it too              | `tint.ts`, `models/traffic.ts`, loader, tests                                                                                                       | `tr-map`    | merged |          | after A, W |
| V   | opus  | Visual pass on the box: traffic preset before and after, greyscale 64 px test, stats per profile | —                                                                                                                                                   | —           | merged |          | after M, B |
| R   | opus  | Review of the merged range                                                                       | —                                                                                                                                                   | —           | merged |          | after M, B |
| D   | haiku | Docs: plan tick, gap rows, `Vehicles and Characters`, `Client`, budgets table                    | `docs/**`                                                                                                                                           | `tr-docs`   | merged |          | after R    |

## Worker runs

| #   | Tier  | Kind   | Task                                        | Wall time    | Outcome  | Notes                                                                                                                                                                                                                                                    |
| --- | ----- | ------ | ------------------------------------------- | ------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku | recon  | spec text                                   | 1 min        | accurate |                                                                                                                                                                                                                                                          |
| 2   | haiku | recon  | code touch-points                           | 3 min        | accurate |                                                                                                                                                                                                                                                          |
| 3   | opus  | impl   | A, six cars + atlas                         | about 50 min | clean    | 2,212–2,320 tris per car; `traffic.glb` 250 → 260 KB after sharing one wheel mesh; total models 15.7 KB under the cap. Found `icecream.glb` is not deterministic on base (pre-existing). Merged as `d02c7531`.                                           |
| 4   | opus  | impl   | W, wheel layer                              | about 35 min | clean    | +1 draw call on every preset and profile; hide flag packed into `brake`; cap 24 cars. Brief gap: named a `traffic-zoom` preset that does not exist; the dev camera cannot show motion. Merged as `fa1ff7d6`.                                             |
| 5   | opus  | impl   | B, double-decker                            | about 25 min | clean    | 2,680 tris; `traffic.glb` 270 KB; total models 5.1 KB under the cap; open rear platform left out for bytes. Merged as `8557b02e`.                                                                                                                        |
| 6   | haiku | impl   | M, atlas hookup                             | about 8 min  | clean    | One owned material for the seven layers and the wheel layer; rivals keep the map-free material. Merged as `ada1054b`.                                                                                                                                    |
| 7   | opus  | review | R, merged range                             | about 12 min | accurate | S1/S2/S3 0/2/6, all confirmed. S2: vehicle atlas never disposed (one texture leaked per match); rim discs on the inner wheel face (about 43k hidden triangles with 300 cars). Lead declined one S3 (degrade on a failed atlas load).                     |
| 8   | haiku | impl   | M fix round (3 items)                       | about 4 min  | clean    | Lead removed its `levelScene.test.ts` at merge: nine mocked modules to assert one dispose call (brief gap: the brief asked for a test where no headless seam exists).                                                                                    |
| 9   | opus  | impl   | A/B fix round (rims, dead code, `well`)     | about 12 min | clean    | Cars 2,004–2,152 tris, bus 2,424; rims one-sided, right wheels turned by a node rotation.                                                                                                                                                                |
| 10  | opus  | visual | V, GPU box                                  | about 30 min | accurate | S1/S2/S3 0/0/3. +1 draw call, +8.8k tris in the busy scene. Found the grey bus blind and the smeared 256 sheet. Could not show steer clearly, or near wheels on the van and compact. Lead miss: the first heartbeat counted other sessions' screenshots. |
| 11  | opus  | impl   | A/B visual fixes                            | about 4 min  | clean    | Blind base colour amber (the client glows the base colour, not the emission colour); 256 sheet drawn natively with 2-texel lines (cause: Lanczos downscale, not the encoder).                                                                            |
| 12  | opus  | merge  | main (23 commits, cab swap) into the branch | about 3 min  | clean    | One conflict in `vehicles.py`; restored the `grille` field main's limo needs, which git had auto-deleted. Every cab GLB byte-identical to main.                                                                                                          |
| 13  | haiku | docs   | D                                           | about 6 min  | clean    | Lead corrected one line (the greyscale check had passed) and replaced the cost table with final numbers. Its looks-wrong list had four items, all by design.                                                                                             |
| 14  | opus  | visual | V second look, final commit                 | about 30 min | accurate | S1/S2/S3 0/0/1 (bus blind has no halo, glyphs not letters). All seven variants checked from both sides; steer seen at its limit. Stalled about 17 min while the gate loaded the box; one nudge woke it.                                                  |
| —   | lead  | gate   | `7c4dc351` on the homelab box               | 3 min        | green    | 318 files, typecheck, lint. A first run on `e2b46a87` had 3 timeouts (one seen: `scatter.test.ts`, 5 s) while a visual stack and other sessions' stacks loaded the box; the rerun with the stack down passed.                                            |

## Status

Built, reviewed, checked on the homelab GPU and gated on `7c4dc351`. Not merged to `main`: it waits for the user's look at `docs/art/fidelity/phase5/traffic-roster-ingame.jpg` and `traffic-roster-cars.jpg`, as the earlier fidelity phases did.

Open, for the user:

- Nothing has run on a real phone.
- The bus blind is amber but has no halo, and its lettering is block glyphs.
- Traffic tyres are cut off slightly at the road line. `main` does the same; the detailed rims make it easier to see.
- `icecream.glb` changes bytes on every `art:vehicles` run (it predates this work).
- The bus's open rear platform is not modelled.
