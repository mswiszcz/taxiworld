# Visual fixes after the GPU-box pass

Read `docs/superpowers/ledger/briefs/hmg-common.md` first and follow it. Workspace: the integration worktree, branch `feat/hud-map-gps`, base `6abc7b0d`. You found these yourself in the visual pass; now you fix them. You own the design; look at every change on the GPU box before you report.

Already fixed since your pass (do not redo): with GPS off the minimap draws no line, only the flag (`routed` in the minimap state); the guide arrow row is disabled with "Needs GPS" when the player's own GPS is off.

## Fixes

1. **DROP-OFF label stays readable up close.** Near the destination the label climbs to the top of the screen and goes behind the objective chip (your shot `30-m-9.png`). The label carries the distance now, so it must stay fully visible from far away down to the moment of drop-off, on desktop and on the phone, in the chase view and the seated view. It must not sit behind the objective chip or any other HUD part, and it should not cover the cab. `client/src/render/markers.ts` `DestinationBeacon` (the sprite sits at a fixed height of 20 above the beacon) and its call in `client/src/play/match.ts`. Put the height rule in a pure function with tests (far, mid, near, at the beacon).

2. **Readable distance on the phone.** At 844×390 the kicker "DROP-OFF · 1350 M" is about 6 CSS px tall. Make the distance readable at that size without making the label huge on desktop. You may change the plate layout in `drawArcadeLabel` (kicker size, plate height) and the sprite scale. Check a four-digit distance and the longest landmark name still fit.

3. **Perspective the player can see.** The user asked for the map to be "put into perspective" and the pass could not clearly see the tilt, mainly on the small disc. Make the sat-nav perspective unmistakable on the small, medium and touch discs: the road ahead clearly recedes, the area near the cab is clearly larger. Change the tilt and camera values in `client/src/game/minimapMode.ts` / `client/src/ui/minimap.ts`, and the disc presentation itself if that reads better. The disc must stay inside its HUD box, and the cab must stay easy to find. Keep the frame cost rules from the T3 brief (`docs/superpowers/ledger/briefs/hmg-map.md` rule 8).

4. **Rim flag fully visible.** When the destination is far, the flag pinned to the rim is mostly hidden under it (your crop `20-maps.png`, frames 1–3). The pinned flag must be fully inside the visible disc at every bearing, with and without `routed`.

5. **Pause menu height.** In a party with GPS off, the "Off for this party" notes push Sound below the fold at 1280×720, and on the phone the GPS row sits on the fold. The notes must not add a line of height per row (for example, show the note beside the legend), and every settings row must be reachable; if the panel scrolls, it must be obvious that it does. `client/src/ui/modalLayer.ts`, `client/src/styles.css` (menu rules only).

Not in scope: the Tab focus trap of the pause dialog, dark gate posts, road contrast on the see-through map, the "FIND A FARE" frame, final standings over the pause menu. Do not touch them.

## Tests

Pure functions for anything with a rule (label height, any new projection maths, flag inset). Update the minimap tests that pin the old tilt values only where the value is the point of the test. Do not test CSS.

## Fence

`client/src/render/markers.ts`, `client/src/game/objective.ts`, `client/src/play/match.ts` (the beacon lines only), `client/src/game/minimapMode.ts`, `client/src/game/minimapRoute.ts`, `client/src/ui/minimap.ts`, `client/src/ui/modalLayer.ts`, `client/src/ui/hud.ts` (minimap wrapper only), `client/src/styles.css` (minimap and menu rules only), their tests. Under `docs/architecture` and `docs/art`: only sentences that state a value or rule you changed (`rg` the old tilt angle and the label height).

## Done check

- `npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client client/src/ui/minimap.test.ts client/src/game/minimapMode.test.ts client/src/game/minimapRoute.test.ts client/src/game/objective.test.ts client/src/game/menuContext.test.ts` plus any test file you add
- `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck`
- `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint`
- Captures on the GPU box per `docs/superpowers/ledger/briefs/remote-browser.md`, kept in `/private/tmp/claude-501/s/313592133978/scratchpad/hmg-visual/fix/`, never committed: for each fix, a before/after pair at 1280×720 and at 844×390. For fix 1: far, about 60 m, about 15 m. For fix 3: small, medium and touch disc with a route. Shut the stack down when done.

One commit, not pushed, never amended. Report: open questions first, SHA, one line per fix with the values you chose and the capture path, then anything you could not check.
