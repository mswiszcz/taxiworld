# C1 — cartoon showroom room with Codex-painted textures

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sh-c1`, branch `feat/sh-c1`. Work only there, with absolute paths, even if a system note names another directory. `git commit` needs the sandbox off. Do not push. Do not read or print any env file.

The user said: "update the garage to fit the cartoon style, no need for high gloss, and use codex to generate the textures". Today the showroom room (`client/src/render/showroomRoom.ts`) is a dark night garage with flat-colour boxes, a mirror copy of the cab under a glossy floor and a reflection environment that makes the cab paint shine. It should look like the rest of Taxiworld: a bright, hand-painted cartoon world.

Read first: `docs/superpowers/ledger/briefs/cs-common.md` (rules and report template), the Pitfalls in `docs/superpowers/ledger/showroom-home.md`, `docs/art/Art Direction.md`, `docs/art/Textures.md` (the Codex texture pipeline: `tools/art/textures/` `generate.sh`, `textures.tsv`, tiling, KTX2 encoding, how tiles are loaded at run time), `docs/art/UI and VFX.md` ("Garage showroom"), the style boards under `docs/gdd/reference/boards/`, then all of `client/src/render/showroomRoom.ts`, `client/src/render/garagePreview.ts`, `client/src/render/showroomShots.ts`, and how an existing surface texture is loaded and budgeted (`rg -n "ktx2" client/src tools/art/budgets.json`).

## What to build

1. **Textures by Codex** through the existing pipeline, not a new one: add rows for the room (painted concrete floor with a parking-bay marking look, painted brick or block wall, roller shutter slats, and at most two more if the room needs them, for example a tool-board or a poster wall; no text, logos or brands in any image). Attach the same style boards the pipeline already attaches. Codex runs outside the sandbox (`/opt/homebrew/bin/codex`). The usage limit is shared with other sessions: at most 2 requests in parallel, at most 3 rolls per texture; if the limit is hit, stop, keep what you have and report it. LOOK at each image at full size before accepting it: it must tile, read as hand-painted cartoon, and match the game's palette. Encode and ship them as the pipeline does for other tiles, within the budgets (`npm run art:check` must pass; say in the report if a budget number has to move and by how much, and move it).
2. **Room restyle** in `showroomRoom.ts`: use the textures on floor, walls and shutter. Matte materials: no mirror copy of the cab (delete `reflect` and its three calls in `garagePreview.ts`), a soft blob or real shadow under the cab instead, no shiny floor. Lighter and warmer than today: a friendly workshop the cab stands out in, any paint colour including black. Keep a few cartoon props built in code if they help (tyre stack, tool chest, cones), chunky shapes, the game's colours. Neon lines may stay as flat coloured strips if they fit; they must not make the room read as a night club.
3. **Cab look**: the cab must look as it does in the game, not chrome. Lower or remove the reflection environment so paint is not glossy; keep enough light that the black cab reads against the wall.
4. Shots, safe-area framing, the orbit camera and their tests keep working unchanged. The room keeps its footprint so no shot clips a wall.
5. Loading: the room must not pop from untextured to textured in view; frame time stays at 60 fps on the box at 1440x900 and 390x844.

## Fence

`client/src/render/showroomRoom.ts`, `client/src/render/garagePreview.ts` (only the `reflect` calls, the environment strength and texture loading for the room), new texture files where the pipeline puts them, `tools/art/textures/**` rows and outputs, `tools/art/budgets.json`. Another worker is rebuilding `client/src/ui/**`, `client/src/game/garageMenu.ts` and parts of `garagePreview.ts` at the same time: keep your `garagePreview.ts` edits minimal. No new dependencies. No docs edits: list what changed in the report.

## Verify by eye

On the homelab box per `docs/superpowers/ledger/briefs/remote-browser.md`; scratch folder `$TMPDIR/sh-c1/` (not committed). Open the garage (the "Garage" button on the landing screen in this base) at 1440x900 and 390x844 with: the yellow Hackney cab, the London black cab, the limo, the tuk-tuk; whole-cab, wheel, rear and roof shots. LOOK at every screenshot next to an in-game street screenshot: same world? No gloss, no mirror, no visible tile seams or stretching, cab grounded by its shadow, menus still readable over the room. Fix and reshoot, at most three rounds, then report what is still off. Take your stacks down.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run art:check
npm_config_cache=$TMPDIR/npm-cache timeout 900 npx vitest run --project client client/src/render
```

All green, at most 3 attempts. Commit as "Restyle the showroom room as a cartoon workshop". Report in the cs-common template, plus: each texture, its rolls and why accepted; shot paths; frame times; Codex requests used; anything still off.
