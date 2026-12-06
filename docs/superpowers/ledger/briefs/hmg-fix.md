# Fix round after the review

Read `docs/superpowers/ledger/briefs/hmg-common.md` first and follow it. Workspace: the integration worktree, branch `feat/hud-map-gps`, base `6392f19f`. The full review is at `/private/tmp/claude-501/s/313592133978/scratchpad/hmg-review.md`; read the entries for the items below.

Do the items in order. For each item with a test: write the test, see it fail, then fix.

1. **No line on the minimap with GPS off.** `client/src/ui/minimap.ts` near line 197 falls back to a straight cab-to-flag line when `state.route` is empty. Add `routed: boolean` to the minimap draw state (the interface near line 78). When `routed` is false, draw no line at all in any mode, but still draw the flag where `routeOnMap` puts it (on the destination, or pinned to the rim on a disc). When `routed` is true, behaviour is exactly as today, the straight-line fallback included (fog and "no route found" keep it). In `client/src/play/match.ts` pass `routed: gps` in the `minimap.draw({...})` call (the `gps` constant already exists in that method). `rg` every other caller and test that builds this state and add the field. Tests in `client/src/ui/minimap.test.ts`: with `routed: false` and a destination, no route stroke and the flag drawn, for a disc and for full; with `routed: true` and an empty route, the straight line still drawn.

2. **Route returns when GPS comes back.** `client/src/game/navigation.test.ts`: add a case that calls `Navigator.update` with `routed` true (route planned), then false (no route, same target, `aim` is the target), then true again, and asserts a route exists again and `navigator.revision` is higher than after the first plan. If it fails, fix `Navigator` in `client/src/game/navigation.ts`.

3. **Guide arrow row when the player's own GPS is off.** Today with personal GPS off the "Guide arrow" row and the G key stay active but show nothing. In `client/src/ui/modalLayer.ts`: the GPS row is held only when `settings.partyGpsOff` (note "Off for this party", unchanged). The guide arrow row is held when `partyGpsOff` (same note) or when `settings.gps` is false (note "Needs GPS"). Put the choice in one pure function exported from `client/src/game/menuContext.ts`:

```ts
export function arrowHold(settings: Pick<MenuSettings, "gps" | "partyGpsOff">): string | undefined;
```

returning `"Off for this party"`, `"Needs GPS"` or `undefined`, with the party note winning when both apply. Move the existing party note constant next to it and reuse it for the GPS row. Tests for the four combinations in `client/src/game/menuContext.test.ts`. In `client/src/play/match.ts` the G key handler (near line 834): when `this.gps()` is false, do not toggle; call `this.hud?.flashNotice("GPS is off")` instead. Replace the `partyGpsOff()` check there with this one. The saved arrow choice is never changed by any of this.

4. **Note only on rows that can be held.** In `client/src/ui/modalLayer.ts` `choiceGroup` gives every fieldset a hidden note and `aria-describedby`. Create the note element and set `aria-describedby` the first time `hold` is called with a text; rows that are never held (camera view, sound) get neither. `hold(undefined)` on a row with a note hides it and keeps the attribute.

5. **Dead `arcadeLabel`.** `client/src/render/markers.ts`: confirm with `rg -n "arcadeLabel" client` that only its definition and `drawArcadeLabel` remain, then delete the `arcadeLabel` function. Keep `drawArcadeLabel`, `canvasTexture` and the two size constants.

6. **Per-frame array in `drawGround`.** `client/src/ui/minimap.ts` near line 257: `side`, `ahead`, `behind`, `across` and `along` depend only on the strips. Compute them once where the strips are cached (`groundStrips`) and store them with the cache; `drawGround` reads them. No `map` or spread per frame. Behaviour and the existing tests unchanged.

7. **Post fallback test.** `client/src/render/shortcutMarkers.test.ts`: add one case for the rule at `shortcutMarkers.ts` line 24: when no sampled ground between a gate end and the gate middle reaches the floor, the post stands at the gate middle at the middle's height.

8. **Duplicate server test.** `server/src/game/party.test.ts` near line 489: the "cannot turn GPS off" case repeats the generic non-host rejection test above it. Read both; if the GPS one adds no path of its own, delete it. If it does, keep it and say why.

Not in this round (do not touch): the cost of the medium disc strips, `--minimap-north` being set on the parent element, canvas order in `minimap.test.ts`, the required `gps` in the zod schema, the per-frame label object in `match.ts`.

## Fence

`client/src/ui/minimap.ts`, `client/src/ui/minimap.test.ts`, `client/src/play/match.ts` (the `minimap.draw` call and the G key handler only), `client/src/game/navigation.ts` and its test, `client/src/ui/modalLayer.ts`, `client/src/game/menuContext.ts` and its test, `client/src/render/markers.ts`, `client/src/render/shortcutMarkers.test.ts`, `server/src/game/party.test.ts`, `client/src/styles.css` only if item 3 or 4 needs it, plus any test the new `routed` field breaks. Docs: in `docs/architecture/Navigation.md` GPS section only, correct the sentence that says the minimap still draws a straight line with GPS off, and add the "Needs GPS" rule; nothing else under `docs/`.

## Done check

- `npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client client/src/ui/minimap.test.ts client/src/game/navigation.test.ts client/src/game/menuContext.test.ts client/src/render/shortcutMarkers.test.ts client/src/game/minimapRoute.test.ts client/src/game/minimapMode.test.ts`
- `npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project server server/src/game/party.test.ts`
- `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck`
- `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint`

One commit, not pushed. Report per item: done / changed how / test that went red first.
