# T4a — client: minimap dashes and the tip title (Haiku)

Read `sc-common.md` and the spec (Rules 6, 7).

## Build

1. `client/src/ui/minimap.ts`: at the end of `paintCity` (the static road canvas painted once), draw one dashed polyline per `city.shortcuts` entry along `shortcut.path`, using the same world-to-canvas transform the roads use. Style: line width 3, dash `[6, 5]`, colour `#ffd23f`, round caps; reset the dash (`setLineDash([])`) afterwards. A city without `shortcuts` draws nothing and must not throw. Follow how the existing minimap test observes canvas calls and add: with two shortcuts, two dashed strokes with the right points; without shortcuts, no `setLineDash` call with a non-empty array.
2. `client/src/game/format.ts` `tipPanel`: add an optional last parameter `shortcutName?: string`. For `tip === "shortcut"` the title is `shortcutName.toUpperCase()` when given, else `SHORTCUT`. Other tips unchanged. Tests for both.
3. `client/src/play/match.ts`, the `tip` event handler only: when `event.shortcut` is set, look the name up in the loaded city's `shortcuts` by id and pass it to `tipPanel`; unknown id → no name. Keep the diff to that call site.

## Fence

Edit: `client/src/ui/minimap.ts` + its test, `client/src/game/format.ts` + its test, `client/src/play/match.ts` (the tip handler lines only).
Do NOT touch: `client/src/render/**`, `shared/**`, `server/**`, docs, styles.

## Done check

```sh
timeout 600 node_modules/.bin/tsc -p shared --noEmit && timeout 600 node_modules/.bin/tsc -p client --noEmit
timeout 600 node_modules/.bin/eslint client
timeout 600 node_modules/.bin/prettier --check client
timeout 600 node_modules/.bin/vitest run client/src/ui client/src/game --maxWorkers=4
```
