# ps-docs: make the docs true for the persona

Read `ps-common.md` in this directory first. You change documentation only. You do not commit.

## Rule

Every sentence you write needs a line of code behind it: open the file and check before you state anything. Where a doc and the code disagree, the code wins. List anything in the code that looks wrong while you read (path:line, one line each): that list is as valuable as the docs.

Docs are Obsidian-flavoured Markdown (`[[wikilinks]]`, callouts). Plain English, short sentences. No history ("previously", "was changed"): describe what is.

## What changed (read these first)

- The spec: `docs/superpowers/specs/2026-12-06-persona-design.md`, and the ledger `docs/superpowers/ledger/persona.md`.
- `shared/src/persona.ts` (the contract), `shared/src/protocol.ts`, `shared/src/cosmetics.ts`, `shared/src/shopApi.ts`.
- Server: `server/migrations/009_persona.sql`, `server/src/http/gameSocket.ts`, `server/src/http/shop.ts`, `server/src/db/loadouts.ts`.
- Client: `client/src/render/persona/`, `client/src/game/personaEditor.ts`, `client/src/game/personaSync.ts`, `client/src/ui/personaEditor.ts`, `client/src/play/ownCab.ts`, `client/src/render/worldView.ts`.
- Art: `tools/art/intake.py`, `intake_core.py`, `intake_kit.py`, `intake_standin.py`, `budgets.json`, `package.json` scripts `art:intake`, `art:kit:standin`.

The three fixed drivers (Ruby, Dex, Pearl), `driver.glb`, the `outfit` cosmetic kind and the `driver` field on shifts, rosters, party views and leaderboards no longer exist. A player has a persona.

A parallel task is changing these client rules right now; document them as stated here: after a persona is saved in a session, a later shop response never replaces it; signing in to an existing account replaces a guest's persona and shows a notice; without an account the stored persona holds free pieces only; a failed model load is retried on the next request.

## Work

1. Write a new page `docs/architecture/Persona.md`: what a persona is, the wire string, sanitising and ownership, storage and sync, the shop, how the client draws it (figure, detail levels with the pixel thresholds, rival layer, badge, editor stage), the kit files and how a delivery reaches the game, known limits. Link it from the docs index or the nearest hub page.
2. Fix every statement these places make that is now false (line numbers are approximate; search for driver, Ruby, Dex, Pearl, outfit, portrait, driver.glb):
   - `docs/art/Model Delivery.md` (around 32, 44, 55–67, 95–98, 107, 162, 174): the female refit written beside each male piece, the `fit` marker (`auto`/`hand`) and how a hand-fitted file is kept and replaced, that a male piece needs `body_base_female` through intake first, hat and hair region rules, the top width rule (1.6× hand reach), nearest-surface weights per piece kind, the 60,000-point area-weighted sampling, the collapse of raw meshes over 60,000 triangles before the bake, the dry run's keep check, shape keys shipped at 0, face parts weighted to `head`.
   - `docs/art/Vehicles and Characters.md` (57, 73, 93, 121), `docs/art/Art Direction.md` (53, 70), the Fidelity Gap page for vehicles and characters (58, 163, 165, 201), `docs/art/Asset Backlog.md` (27), `docs/art/Tripo Queue.md` (54 and the kit table: the four carried-over tops `top_blazer`, `top_tweed_jacket`, `top_hivis`, `top_oxford` need boards and models), `docs/art/Tripo Reference Boards.md`, the Low-Poly Fidelity Plan.
   - `docs/architecture/Protocol.md` (49), `Client.md` (568), `Server.md`, `Cab Customisation.md` (91), `Improvement Loop.md` (45), `docs/gdd/Game Rules.md` (430, 433), the GDD section "Cars and drivers" and around line 236.
   - Root `CLAUDE.md`, Layout: "car/driver roster" → "car roster, persona".
     Find the real paths with `rg --files docs | rg -i '<name>'`.
3. `rg -n -i "ruby|\bdex\b|pearl|driver\.glb|outfit|driverPortrait" docs CLAUDE.md --glob '!docs/superpowers/**'` afterwards: every remaining hit is either unrelated (say why) or fixed.

## Fence

`docs/**` except `docs/superpowers/**`, and the root `CLAUDE.md`. No code.

## Done check

```
timeout 300 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check docs CLAUDE.md
```

If prettier does not cover Markdown in this repo (it reports no files), say so.

## Report

Under 2,500 characters: files changed, the leftover `rg` hits with reasons, and the list of code that looked wrong.
