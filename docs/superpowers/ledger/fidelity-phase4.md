# Ledger: Low-Poly Fidelity Plan, Phase 4 (motion and arcade effects)

Spec: [[Low-Poly Fidelity Plan#Phase 4 · Motion and arcade effects (about 3 weeks; can overlap phase 3)]], with detail in [[Fidelity Gap - VFX and Tech Art]] T4–T12 and [[Fidelity Gap - Rendering]] T11. Integration branch `feat/fidelity-phase4` (worktree `.claude/worktrees/p4-int`), base `0f37ed81`. Phase 3 runs at the same time on `feat/fidelity-phase3`; it owns the building, roof and crowd-density code.

## Decisions (user, 2026-12-07)

- **D12 nitro colour:** reference blue. The HUD nitro meter is already cyan (`--cyan #2fd0ff`), so only the in-world boost effects and the CSS boost states (speedo, speed lines) change from orange.
- **Drop-off column (4.7):** kept, with the checkered post fence and the gold ground glow added.
- **4.2 effect anchors:** last, after `feat/cab-swap` is on `main`. If it is not merged when the other tasks are done, 4.2 stays open.
- **4.10 secondary beats:** all four: landing shockwave and chunks, water splash, cheer pops, and world-anchored PICK UP / DROP-OFF plates.

## Rulings (lead)

- Ruling: the global effect budget (≤ 14 / 10 / 8 draw calls, ≤ 12k / 6k / 3k live tris) is enforced by task B (4.9), not per task. Today a staged drop-off alone adds 12 calls on every profile, so the low and phone limits cannot hold until markers are merged into fewer meshes and the director caps effects. Each task reports its extra calls and tris per `fx` stage; no task may raise the calls of its own stage. — why: no single task can meet a global cap. — cost if wrong: phone and low stay over budget until B.
- Ruling: the gate's `fx=air` is read as `shot=air&fx=…`: `air` is a camera shot, not an effect stage. — why: the code has it that way since 0.3. — cost if wrong: none.
- Ruling: scrape sparks (VFX T6) use the existing `WallWatch` event; no new scrape detection. — why: no other scrape signal exists. — cost if wrong: sparks only on wall contact.
- Ruling: `ChunkPool` puffs use `MeshLambertMaterial` as VFX T4 says; rock chunks keep their material. No effect casts shadows, including rock chunks (plan rule), so `castShadow` goes from `streetSmash.ts`. — cost if wrong: smashed props lose a small shadow.
- Ruling: every new effect takes the seeded RNG and a reduced-motion flag, because `CabEffects` has neither today and captures must be reproducible.
- Ruling: workers are sonnet, task reviews sonnet, halfway and final reviews opus. Effects carry no data, auth or concurrency risk.
- No `.claude/rules/pitfalls-*.md` exists. Pitfalls found in review go in the Pitfalls section below, and every brief points here.

## Inventory (main at `0f37ed81`)

- `render/vfx/cabEffects.ts` is touched by 4.1, 4.2, 4.3, 4.4, 4.6, 4.9 and 4.10, and `render/worldView.ts` by 4.2, 4.3, 4.4, 4.7, 4.9 and 4.10. Tasks that edit `cabEffects.ts` therefore run one after another: S → F → R → Q.
- Smoke: one `SoftPoints` (`cabEffects.ts:57`) fed by tyre smoke, the pickup puff ring, `debrisPuff` and landing `dust()`. `ChunkPool` (`render/chunks.ts:43`) has fixed gravity, no buoyancy, and calls `Math.random`.
- Boost: additive dots (`cabEffects.ts:118-132`). No spark code. Orange lives in `cabEffects.ts:16,18`, `worldView.ts:183`, `styles.css:1809,1858-1863,2205`.
- Trails: `render/vfx/speedTrails.ts` (16 points, 0.12 m wide, 7 m). Remote cabs emit dots (`worldView.ts:618-660`).
- Post: `render/post/postChain.ts` (`OutputPass`), desktop only.
- Coins and hoops: `render/coinView.ts`. `sparkleTexture` is gone.
- Markers: cone `render/models/people.ts:350-354`; `DestinationBeacon` `render/markers.ts:259-416`; `PickupRing` `:417-468`.
- Route: `game/navigation.ts` `planRoute`; no code computes turn angles.
- No `FxBudget`. `QualityProfile.vfx` (1 / 0.6 / 0.35) only scales particle counts.
- Labels: `ui/callouts.ts:132-145,180`, driven by `play/presentation.ts:84-97`.
- Cost today, desktop, extra over the plain corner shot (222 calls, 952k tris): drift +5 / 1.2k, boost +7 / 1.3k, landing +5 / 1.2k, pickup +9 / 1.5k, dropoff +12 / 1.8k, coins +12 / 2.8k, route +8 / 1.9k. No phone or low effect captures exist.
- No tests for `cabEffects.ts`, `speedTrails.ts`, `coinView.ts`, `sprites.ts`, `postChain.ts`, `callouts.ts`.

## Tasks

| ID  | Model  | Task                                                                                                                                                | Fence                                                                                                                                    | Depends             | Branch       | Status  | SHA     | Next |
| --- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | ------------------- | ------------ | ------- | ------- | ---- |
| S   | sonnet | 4.1 faceted smoke                                                                                                                                   | `render/chunks*`, `render/vfx/cabEffects.ts`, `render/vfx/sprites.ts`, `render/vfx/softPoints*`, `play/streetSmash*`, `play/propBreaks*` | —                   | `p4-smoke`   | running |         |      |
| U   | sonnet | 4.5 desktop radial speed blur                                                                                                                       | `render/post/*`, `render/stage*`, `render/passTimer*`                                                                                    | —                   | `p4-blur`    | merged  | 8813a79 |      |
| M   | sonnet | 4.7 objective markers                                                                                                                               | `render/markers*`, `render/lessonMarkers*`, the cone in `render/models/people*`, the marker layer in `render/worldView.ts`               | —                   | `p4-markers` | running |         |      |
| C   | sonnet | 4.6 collectibles                                                                                                                                    | `render/coinView*`, `play/coinRun*`, new `render/vfx/glint*`                                                                             | —                   | `p4-coins`   | merged  | 90ba9e2 |      |
| T   | sonnet | 4.8 chevron turn signs                                                                                                                              | `game/navigation*`, new `render/turnSigns*`, the `showRoute` call in `play/match.ts`                                                     | —                   | `p4-turns`   | running |         |      |
| F   | sonnet | 4.3 boost flame cone, drift sparks, nitro blue                                                                                                      | `render/vfx/cabEffects.ts`, `render/vfx/cabFx*`, `render/particles*`, boost colours in `worldView.ts` and `styles.css`                   | S                   | `p4-flame`   | pending |         |      |
| R   | sonnet | 4.4 trails and speed lines                                                                                                                          | `render/vfx/speedTrails*`, `cabEffects.ts`, `emitTrail` in `worldView.ts`, speed lines in `styles.css` and `ui/hud.ts`                   | F                   | `p4-trails`  | pending |         |      |
| P   | sonnet | 4.10 world-anchored PICK UP / DROP-OFF plates                                                                                                       | `ui/callouts*`, `play/presentation*`, `game/objective*`, `render/markers*`, callout CSS                                                  | M                   | `p4-plates`  | pending |         |      |
| Q   | sonnet | 4.10 landing shockwave and chunks, water splash, cheer pops                                                                                         | `cabEffects.ts`, `render/chunks*`, `cabFx*`, `cheer()` in `worldView.ts`, splash handling in `play/match.ts`                             | R                   | `p4-beats`   | pending |         |      |
| B   | sonnet | 4.9 effect director `FxBudget`, per-profile budget measured on desktop, phone and low                                                               | new `render/vfx/fxBudget*`, `render/quality*`, call sites in every effect                                                                | all above           | `p4-budget`  | pending |         |      |
| A   | sonnet | 4.2 model-driven effect anchors                                                                                                                     | `tools/art/{cabbie,vehicles,contract}.py`, `check.ts`, `render/cabMounts*`, `cabEffects.ts`, `worldView.ts:635`                          | cab-swap on main, B | `p4-anchors` | blocked |         |      |
| RV  | opus   | Halfway review after wave 1 and F are merged, then final review                                                                                     | read-only                                                                                                                                |                     |              | pending |         |      |
| V   | sonnet | Review pack: `shot=corner\|air` × `fx=drift\|boost\|landing\|pickup\|dropoff\|coins\|route` on three profiles, contact sheets, plan and doc updates | `docs/art/fidelity/phase4/`, `docs/art/Low-Poly Fidelity Plan.md`                                                                        | all                 |              | pending |         |      |

Wave 1 is S, U, M, C and T in parallel. Then F and P; then R; then Q; then B; then A if unblocked.

## Pitfalls

- (none yet)

## Worker runs

| #   | Task | Model                                 | Outcome | Notes                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| --- | ---- | ------------------------------------- | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | U    | sonnet → sonnet review → 1 fix round  | clean   | 4.5: six-tap radial blur folded into the `OutputPass` shader (`render/post/speedBlur.ts`), 0 → full between 70 and 100 % of top speed, centre 40 % untouched, off under reduced motion and where there is no post chain. 0 extra calls, tris or passes; blur 0 is byte-identical to the base. Review: 0 critical, 1 important (Driving School never fed the blur, fixed), minors fixed (both shader anchors guarded). Lead: six taps ghosted the window rows at full strength; per-pixel tap jitter and reach 0.12 → 0.06 fixed it. New dev camera parameter `&blur=<0..1>`; `tools/art/capture.ts` cannot pass it yet (task V adds it).                                                                                                                                                                                                                                               |
| 2   | C    | sonnet → sonnet review → 2 fix rounds | clean   | 4.6: 16-segment bevelled lathe coin with a £ face (192 tris, 2 calls, was 3), hoop tube 0.16 m with 12 bulbs merged into one geometry, procedural four-point star glints (`render/vfx/glint.ts`, opaque cut-out, not additive: no sorting, reads without bloom). Coins stage 252 → 251 calls, +2.6k tris. Review: 0 critical, 2 important (zero-size glint points, long spec names), fixed with the minors (zero-area face triangles, one `WARM_HIDDEN` flag, one `hasHoop`). Lead round 2: coins covered the bulbs, so the hoop is a visual-only radius of 2.42 m framing the coin ring (`COINS.ringRadius` untouched: it places coins in `shared`). Ruling: the larger hoop sinks about 0.9 m into the ramp lip or deck and stays that way — lifting it would push coins through the tube, and coin height is gameplay. Open: bulbs bloom hard on desktop; judge in the review pack. |

## Status

Wave 1 (S, U, M, C, T) dispatched from `a63418c8`, each in `.claude/worktrees/p4-<name>`. Next action: on each report, review the diff (sonnet), merge into `feat/fidelity-phase4`, gate the merge result with current `main`; when S is merged dispatch F, when M is merged dispatch P.
