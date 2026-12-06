---
tags:
  - ledger
status: open
---

# Player persona

Goal (user, 2026-12-06): replace the three fixed drivers with a customisable persona. Spec: [[2026-12-06-persona-design]]. Implemented without a written plan, at the user's request, with workers on the power-rangers routing. Advisor: off.

Integration branch `feat/persona`, base `d292307` (main).

## Decisions (lead)

- The contract is `shared/src/persona.ts`: piece catalogue, palettes, face presets, `Persona`, `sanitisePersona`, `encodePersona`, `personaSchema`. Piece ids are the [[Tripo Queue]] names, so a piece id is also its model file name.
- Hair colour is one trait (`Persona.hairColor`, shared with the brows). A hair piece's wear colour is always 0.
- Every piece fits both bodies, so the catalogue carries no per-body list. Intake writes `<name>.glb` (male fit) and `<name>_f.glb` (female fit).
- The hello message carries the encoded persona. The server sanitises it against the player's inventory on every join (guests: free pieces only). `PUT /api/persona` stores it for accounts so it follows them across devices; `ShopState.persona` returns it.
- Pieces are shop items: `ShopItemId` includes `PersonaPieceId`, bought through the existing buy route and held in `inventory`.
- The `outfit` cosmetic kind is deleted. Cab builds are never stored (encoded per join in `simulation.ts`), so the build version goes to `2`. Owned outfits become the matching tops in the migration; an equipped outfit is not carried into a persona.
- `shifts.driver` is dropped. Leaderboard and party results lose the driver.
- Workers do not commit; the lead commits (project convention, see `briefs/_common.md`).
- Part 5 (end-of-round drift shot) is out of scope.
- The kit ships as stand-ins for every piece until Tripo deliveries replace them.

## Pitfalls

- Builds and personas are positional base-36 strings: lists are append-only after this merges.
- `ShopState` gains a required field: every place that builds one must set it.
- The client vitest environment is `node` (no DOM, no WebGL): keep logic in pure modules and test those.
- Blender, `basisu` and ImageMagick run only outside the sandbox.
- `main` moves under us (another session works on the art pipeline). Gate the merge result.

## Tasks

| Task      | Tier  | Branch      | Depends on            | Status  | Last SHA | Next action      |
| --------- | ----- | ----------- | --------------------- | ------- | -------- | ---------------- |
| ps-tests  | haiku | `ps-tests`  | contract              | merged  | 856bb8e  | done             |
| ps-shared | haiku | `ps-shared` | contract              | merged  | 5a04535  | done             |
| ps-render | opus  | `ps-render` | contract              | merged  | c3c4f78  | done             |
| ps-editor | haiku | `ps-editor` | contract              | merged  | e0b7831  | done             |
| ps-kit    | opus  | `ps-kit`    | contract              | running |          | verify on report |
| ps-server | opus  | `ps-server` | ps-shared             | running |          | verify on report |
| ps-sweep  | haiku | `ps-sweep`  | ps-shared             | merged  | 52f78c8  | done             |
| ps-wire   | opus  | `ps-wire`   | render, editor, sweep | running |          | verify on report |
| ps-visual | opus  | —           | ps-wire, ps-kit       | pending |          | wait             |
| ps-docs   | haiku | `ps-docs`   | last code merge       | pending |          | wait             |
| review    | opus  | —           | all                   | pending |          | wait             |

## Worker runs

| #   | Tier  | Kind  | Task                        | Wall time | Outcome  | Notes                                                                            |
| --- | ----- | ----- | --------------------------- | --------- | -------- | -------------------------------------------------------------------------------- |
| 1   | haiku | recon | driver roster touch points  | 1 min     | accurate |                                                                                  |
| 2   | haiku | recon | cosmetics and shop path     | 1.5 min   | accurate | corrected the lead's line numbers                                                |
| 3   | haiku | recon | client character rendering  | 1 min     | accurate |                                                                                  |
| 4   | haiku | recon | landing and garage UI       | 1 min     | accurate |                                                                                  |
| 5   | haiku | recon | intake pipeline             | 1 min     | accurate |                                                                                  |
| 6   | haiku | impl  | ps-tests: contract tests    | 4 min     | clean    |                                                                                  |
| 7   | haiku | impl  | ps-shared: protocol switch  | 5 min     | clean    | found the equip crash for persona ids in server code                             |
| 8   | haiku | impl  | ps-editor: model and dialog | 6 + 1 min | fixed    | brief gap x3: focus after re-render, open(persona), unused unlockCost            |
| 9   | haiku | impl  | ps-sweep: client data sweep | 4 min     | clean    | brief gap: hello type was the parsed form; lead added HelloRequest/ClientRequest |
| 10  | opus  | impl  | ps-render: renderer modules | 18 min    | clean    | not yet run in a browser                                                         |
