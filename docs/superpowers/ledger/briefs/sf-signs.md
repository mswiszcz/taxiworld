# T2 · Remove the turn signs

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-signs`, branch `sf/signs`. Task id for scratch: `sf-signs`.

Read first: `docs/superpowers/ledger/briefs/sf-common.md`.

## Goal

The yellow boards with black chevrons that stand at route turns are deleted from the game. Nothing replaces them. The route ribbon on the road, the guide arrow, the destination beacon and the minimap route line stay exactly as they are.

## Exact changes

1. Delete `client/src/render/turnSigns.ts` and `client/src/render/turnSigns.test.ts` (use `git rm`).
2. `client/src/game/navigation.ts`: remove the sign constants (`SIGN_RANGE`, `SIGN_MIN_RANGE`, `SIGN_COUNT`, `SIGN_OFFSETS`, `SIGN_CLEARANCE`), `TurnSignSpot`, `turnSignSpot`, `turnSignSpots`, `signsAhead`. Then remove `routeTurns`, its `Turn` interface and the `TURN_*` constants **only if** nothing else uses them after steps 3 and 4: run `rg -n "routeTurns|TURN_|\bTurn\b" client shared server` and decide per symbol. A symbol with a remaining non-test user stays, with its tests.
3. `client/src/game/navigationTurns.test.ts`: delete tests of removed symbols. Delete the file if nothing is left.
4. `client/src/play/match.ts`: remove the import, the field, the construction and measuring (around lines 103, 220, 372–379), the scene add (388), the dispose (453), and in `showRoute` (around 1343–1361) the `signs.setRoute` and `signs.update` calls. Keep everything else `showRoute` does. If a parameter or local becomes unused, remove it and fix its callers.
5. `client/src/dev/cameraFx.ts`: remove the turn-sign use (imports near 13 and 24, the bearing picker's use of `routeTurns` and `SIGN_MIN_RANGE` near 199–200, the sign part of the route stage near 334–345). If the `route` stage then shows nothing but the ribbon, keep the stage with the ribbon. If the bearing picker needs a turn to aim at and `routeTurns` is gone, aim it along the route's first segment.
6. Run `rg -n -i "turnSign|turn sign|signsAhead|SIGN_RANGE|SIGN_MIN_RANGE|SIGN_COUNT|SIGN_OFFSETS|SIGN_CLEARANCE" client shared server tools --glob '!**/node_modules/**'` and clear every remaining hit. `client/src/render/routeRibbon.ts` exports `DECK_REACH` and `walkDeck`: keep them if anything else imports them; if turnSigns.ts was the only importer of one, remove that export only when it is also unused inside routeRibbon.ts.

Do not touch: `client/src/render/markers.ts`, `client/src/render/plates.ts`, `client/src/ui/howToPlay.ts` ("Chevrons on the road" there means the ribbon), `tools/art/tripo/assets.tsv` (`chevron_sign` is an unrelated prop), anything under `docs/`.

## Fence

`client/src/render/turnSigns.ts`, `client/src/render/turnSigns.test.ts`, `client/src/game/navigation.ts`, `client/src/game/navigationTurns.test.ts`, `client/src/play/match.ts`, `client/src/dev/cameraFx.ts`, `client/src/render/routeRibbon.ts` (export removal only), plus any other file the step 6 search shows a hit in (name it in the report).

## Tests

No new tests. Removal only.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/sf-signs
timeout 600 npx vitest run --project client
timeout 600 npm run typecheck
timeout 600 npm run lint
```

All three pass with zero warnings. Fix until they do, at most 3 attempts, then report what is left.

## Report

The template in sf-common.md. Under "Measured", list every symbol you removed and every symbol you kept with the reason, as `path:line`.
