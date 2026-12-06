# Ledger: Low-Poly Fidelity Plan, Phase 2 (hero cab, driver and fare)

Spec: [[Low-Poly Fidelity Plan#Phase 2 · Hero cab, driver and fare (about 5–6 weeks; start the character spike on day 1 of phase 1)]]. Integration branch `feat/fidelity-phase2` (worktree `.claude/worktrees/p2-int`), base `82e5e27`.

## Decisions (user, 2026-12-06)

- **3D models come from the user (Tripo).** Everything that needs final Tripo meshes (character bodies, kit pieces, the Tripo cab) is deferred until he delivers them. This phase builds what doesn't depend on them, plus the intake pipeline and a delivery spec so his models drop straight in.
- **Cab from Tripo, but modular.** The target is NFS: Most Wanted (2005)-level visual customisation. The Tripo cab must be cut into parts (chunks) that can be swapped.
- **Hero cab (Hackney Classic) fully customisable.** The London black cab is a player option with no colour choice. Full customisation of the other cars (spoilers, hoods, decals, wheels, …) comes later.
- **Cab yellow brightened** toward the board (it reads mustard in shade).
- **Characters:** faceted toy with a skeleton; 1.75 m male, 1.68 m female. **Visual size only**: gameplay ranges, dodge radius and collisions are unchanged.
- **Faces are 3D.** User: "aren't those in 3d so those can change?".
- **Animation set approved** (plan 2.5).
- **Crowd morph phone spike (2.3):** the user tests after Phase 2.
- **Vertex AO bake;** delete GTAO if the bake matches it.
- **Same process as Phase 1:** user sign-off from a review pack, then merge to `main`.

## Lead calls (2026-12-06; user delegated)

- **Faces:** hero figures (H0: driver, current fare) get expression shape keys (morph targets) on 3D face geometry from the user's models. Crowd tiers get baked expression variants. No Codex face sheet.
- **Visual parts are cosmetics, not tuning:**
  - They extend `shared/src/cosmetics.ts`, server loadouts and the shop.
  - Tuning parts stay the handling sidegrades they are today.
  - A visual part never changes handling.
- **London black cab:** a selectable body for the Hackney Classic's handling. It reuses the existing `blackcab` look, has a fixed black livery, and takes no paint or decals. It may take roof sign, trail and horn.
- **Placeholder parts:** until the Tripo cab arrives, `cabbie.py` (Blender) exports the cab split into the slot contract with 2–3 variants per slot, so the system is real and testable. The Tripo cab later replaces the mesh source, not the system.
- **No Codex texture work** this phase unless a track asks for it through the lead.

## Tasks

| ID  | Model  | Task                                                                                                                                                                                                      | Fence                                                                                                                                                                                                                                    | Branch      | Status  | SHA     | Next          |
| --- | ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------- | ------- | ------- | ------------- |
| R   | sonnet | 2.6 vertex AO bake + shader + GTAO A/B; 2.7 traffic lamp glow attribute + brake flag                                                                                                                      | `tools/art/{common,vehicles,city_props,citykit,animals,characters,prop_atlas}.py`, all GLBs EXCEPT `cabbie.glb`, new `render/vertexAo.ts`, `post/*`, `stage.ts`, `models/traffic.ts`, `traffic*` client code                             | `p2-render` | running |         |               |
| K   | opus   | modular cab customisation: spec, shared data model, Blender slot split + placeholder variants, client assembly, garage UI, server loadouts/protocol, London black cab option, cab yellow                  | `cabbie.py`, `cabbie.glb`, `models/car.ts`, `ui/garage.ts`, `landingScreen.ts`, `shared/src/{cosmetics,roster,shopApi,protocol}.ts`, `server/src/{db/loadouts,http/shop,game/progress,game/cab}.ts`, new `docs/art/Cab Customisation.md` | `p2-cab`    | running |         |               |
| I   | sonnet | model intake pipeline + delivery spec: `tools/art/intake.py` (normalise, decimate to budget, atlas bake, contract rename, art:check), character skeleton/shape-key contract, `docs/art/Model Delivery.md` | new files under `tools/art/intake*`, new docs; read-only elsewhere                                                                                                                                                                       | `p2-intake` | merged  | 93c076c |               |
| V   | opus   | review pack + scorecard                                                                                                                                                                                   | —                                                                                                                                                                                                                                        | —           | todo    |         | after R, K, I |

## Worker runs

| #   | Task | Model  | Outcome | Notes                                                                                                                                                                                                                                                                                                                                                                                                                      |
| --- | ---- | ------ | ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | I    | sonnet | clean   | `intake.py` + `intake_core.py`: normalise, decimate to `budgets.json` family, atlas cell bake, 18-bone auto-fit rig, 7 expression + 6 hand shape keys, contract rename, budget check; proven on a script-built stand-in. `docs/art/Model Delivery.md`. Lead calls: kit pieces arrive fitted on the base body (no auto-fit yet); kit bytes count against the 3 MB total only; relief bake and animal part cutting deferred. |
