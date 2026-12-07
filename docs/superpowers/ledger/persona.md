---
tags:
  - ledger
status: merged
---

# Player persona

Goal (user, 2026-12-06): replace the three fixed drivers with a customisable persona. Spec: [[2026-12-06-persona-design]]. Implemented without a written plan, at the user's request, with workers on the power-rangers routing. Advisor: off.

Integration branch `feat/persona`, base `d292307` (main); main merged in at `b578083` and `85d06c4`.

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

## Catalogue change: beards in, bags out (2026-12-07)

Decided by the user. Branch `feat/persona-beards`, cut from `art/persona-kit-refit`.

- New optional slot `beard`, worn by the `male` body only (`bodyWears` in `shared/src/persona.ts`). Seven free pieces, one item per piece like hair: `beard_moustache`, `beard_goatee`, `beard_chin`, `beard_short`, `beard_full`, `beard_long`, `beard_braid`.
- New trait `beardColor`, an index into `HAIR_COLORS`. `itemTint` reads it for beard items.
- The `bag` slot, `bag_backpack`, `bag_shopping` and their six items are removed.
- `PERSONA_VERSION` is `3`; the string is 25 characters. No reader for version 2 exists. Migration `013_persona_beards.sql` deletes owned bag items (no refund) and every stored persona.
- A beard on a `female` persona is dropped at decode, in `sanitisePersona` (server and client) and by the editor's `setBody`.
- Choices where the brief was silent: the slot sits after `hair` in `PERSONA_SLOTS` and on the Hair tab; `randomPersona` gives a beard the hair colour; the beard is drawn at `cab` detail and not on rivals.
- Open: the seven `beard_<style>.glb` files (male only, mesh `piece`, material `beard`) come from the art branch. `tools/art` (`QUEUE`, `budgets.json`) and `docs/art` still list bags and no beards.

## Pitfalls

- Builds and personas are positional base-36 strings: bump the version when a slot, a trait or an item's place within its slot changes.
- `ShopState` gains a required field: every place that builds one must set it.
- The client vitest environment is `node` (no DOM, no WebGL): keep logic in pure modules and test those.
- Blender, `basisu` and ImageMagick run only outside the sandbox.
- `main` moves under us (another session works on the art pipeline). Gate the merge result.

## Tasks

| Task       | Tier  | Branch                  | Depends on            | Status | Last SHA | Next action                          |
| ---------- | ----- | ----------------------- | --------------------- | ------ | -------- | ------------------------------------ |
| ps-tests   | haiku | `ps-tests`              | contract              | merged | 856bb8e  | done                                 |
| ps-shared  | haiku | `ps-shared`             | contract              | merged | 5a04535  | done                                 |
| ps-render  | opus  | `ps-render`             | contract              | merged | c3c4f78  | done                                 |
| ps-editor  | haiku | `ps-editor`             | contract              | merged | e0b7831  | done                                 |
| ps-kit     | opus  | `ps-kit`                | contract              | merged | 4f5e3d9  | done                                 |
| ps-server  | opus  | `ps-server`             | ps-shared             | merged | ed85f42  | done                                 |
| ps-sweep   | haiku | `ps-sweep`              | ps-shared             | merged | 52f78c8  | done                                 |
| ps-wire    | opus  | `ps-wire`               | render, editor, sweep | merged | aab093a  | done                                 |
| ps-visual  | opus  | —                       | ps-wire, ps-kit       | merged | 3bafedc  | done                                 |
| ps-clean   | haiku | `ps-clean`              | ps-kit, ps-wire       | merged | 036b312  | done                                 |
| ps-kit 2–4 | opus  | `ps-kit2..4`            | ps-visual, review     | merged | 93be2cc  | done                                 |
| ps-visual2 | opus  | `ps-visual2`            | ps-kit3               | merged | 5da554a  | done                                 |
| review     | opus  | —                       | all                   | done   | 144a482  | done                                 |
| ps-fix 1–2 | opus  | `ps-fix`, `ps-fix2`     | review                | merged | 09b1228  | done                                 |
| ps-docs    | haiku | `ps-docs`               | last code merge       | merged | 194973e  | done                                 |
| merge main | opus  | `ps-merge`, `ps-merge2` | —                     | merged | dde7f70  | done                                 |
| gate       | lead  | —                       | all                   | green  | 09b1228  | ask the user about merging to `main` |

## Worker runs

| #   | Tier   | Kind   | Task                                   | Wall time        | Outcome       | Notes                                                                                                                                       |
| --- | ------ | ------ | -------------------------------------- | ---------------- | ------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku  | recon  | driver roster touch points             | 1 min            | accurate      |                                                                                                                                             |
| 2   | haiku  | recon  | cosmetics and shop path                | 1.5 min          | accurate      | corrected the lead's line numbers                                                                                                           |
| 3   | haiku  | recon  | client character rendering             | 1 min            | accurate      |                                                                                                                                             |
| 4   | haiku  | recon  | landing and garage UI                  | 1 min            | accurate      |                                                                                                                                             |
| 5   | haiku  | recon  | intake pipeline                        | 1 min            | accurate      |                                                                                                                                             |
| 6   | haiku  | impl   | ps-tests: contract tests               | 4 min            | clean         |                                                                                                                                             |
| 7   | haiku  | impl   | ps-shared: protocol switch             | 5 min            | clean         | found the equip crash for persona ids in server code                                                                                        |
| 8   | haiku  | impl   | ps-editor: model and dialog            | 6 + 1 min        | fixed         | brief gap x3: focus after re-render, open(persona), unused unlockCost                                                                       |
| 9   | haiku  | impl   | ps-sweep: client data sweep            | 4 min            | clean         | brief gap: hello type was the parsed form; lead added HelloRequest/ClientRequest                                                            |
| 10  | opus   | impl   | ps-render: renderer modules            | 18 min           | clean         | not yet run in a browser                                                                                                                    |
| 11  | opus   | impl   | ps-server: persona on the server       | 20 min           | clean         | open: party records in Redis from before the deploy lack a persona for up to 10 min (client falls back to the default)                      |
| 12  | opus   | impl   | ps-wire: client wiring                 | 22 min           | clean         | changed the editor preview to a factory (stage lives only while open); full client suite had 5 load timeouts in unrelated building tests    |
| 13  | opus   | impl   | ps-kit: intake and stand-in kit        | 50 min           | clean         | fixed an intake bug (eye/brow got one material each); found two tool bugs outside its fence (ktx2.sh temp name, art:intake exit code)       |
| 14  | haiku  | impl   | ps-clean: remove the old driver model  | 6 min            | clean         | worker miss: its flag edit dropped a space in six `art:*` scripts; lead miss: the scripts were not run at verify. Found at the main merge   |
| 15  | opus   | visual | ps-visual: first browser pass          | 60 min           | clean         | found shape keys shipped at 1, sleeves on wrong bones, female body behind its bones, hats over the eyes, editor CSS                         |
| 16  | opus   | impl   | ps-kit rounds 2–4                      | 40 + 60 + 25 min | clean         | limb weights, toy-proportion bodies, hat rule, fit marker (`auto`/`hand`), bounded sampling (1.9 GB → 0.95 GB on a 448k-tri piece)          |
| 17  | opus   | merge  | main into persona, twice               | 25 + 20 min      | clean         | migration renumbered 008 → 009 → 010; found the broken `art:*` scripts and two tests red against refreshed fixtures                         |
| 18  | opus   | visual | ps-visual2: recheck on the rebuilt kit | 65 min           | clean         | bind tolerance 0.1 mm made pieces miss the body skeleton (real bug); poses and badge refit; no frame time against main (software rendering) |
| 19  | opus   | review | final review of the merged range       | 12 min           | accurate      | S1 0, S2 2 (late shop state undoes a save; intake overwrote hand-fitted female files), S3 12; security, wire format and migration clean     |
| 20  | opus   | impl   | ps-fix: client review findings         | 9 + 3 min        | fixed         | round 2 from the Sonnet check: a stale sync wrote after an account change (worker miss at a seam the brief named)                           |
| 21  | sonnet | review | check of the fix round                 | 2 min            | accurate      | S2 1, S3 2                                                                                                                                  |
| 22  | haiku  | docs   | ps-docs                                | 6 min            | fixed by lead | three false sentences in Persona.md (unsaved mark, "not run in a browser", thresholds); listed five code oddities, one fixed (aria-label)   |

## Open at close

- Merged to `main`: the ledger was closed at a green gate in `a000d25f`, and the persona sync fix is in `09b12288`. The open items below are what remains.
- Stand-in art still replaces the three drivers until the Tripo deliveries land.
- `tools/art` is owned by the Tripo-bodies session (`art/tripo-bodies`) from 2026-12-06; it merges this branch. A real body needs every piece re-run through intake and a pose recheck.
- Kit art: tall hair and hats reach the headliner when seated; `glasses_heart` renders near-black; hair shows through hats; `bottom_pleated_skirt` splits when seated.
- From the chase camera the seat back hides most of the driver.
- Frame time against `main` not measured. Part 5 (drift shot) needs its own design.
- Pre-existing: a hello timeout (4408) arrives as `unauthorized` and logs the account out; `/favicon.ico` 404; the shared dev database holds a `008_persona` migration row from the first browser pass.
