# gm-menu — Esc game menu with How to play, and a hideable guide arrow

Read `docs/superpowers/ledger/briefs/gm-common.md` first and follow it. Your worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-menu` (branch `gm-menu`, base SHA given in your prompt). Ports: server 3132, client 5232, browser session `gm-menu`.

## Problem (player view)

1. "Remove that arrow from above (or allow to hide/show)": the yellow 3D `GuideArrow` floating over the cab (`client/src/render/markers.ts:103`, owned by `client/src/play/match.ts`). The ground chevrons (route ribbon) and the minimap also show the way and stay as they are.
2. "Add how to play and game menu in Esc": Esc today opens a bare "Paused" card (`Hud.showMenu`, `client/src/ui/hud.ts:370`): a controls table, Resume, Back to garage and the credits. There are no rules and no settings.

## Decisions (lead, final)

- **Guide arrow setting**: `on | off`, **default off**, stored in localStorage key `taxiworld.guideArrow` (follow the storage pattern of `loadView`/`saveView` in `client/src/game/cameraView.ts` and `loadMuted`/`saveMuted` in `client/src/app/storage.ts`, including their failure handling). Toggled by key `G` (new action `guideArrow` in `client/src/input/mapping.ts`; no gamepad button) and in the menu's Settings. A toggle flashes a notice like the camera label ("Guide arrow: on/off", `hud.flashNotice`). When off, the 3D arrow is never visible in any camera view; everything else (ribbon, minimap, HUD hint "follow the arrow" → reword so it is true in both states, e.g. "follow the arrows" stays true only if the ribbon is always shown; check the ribbon and pick wording true in both states).
- **Esc game menu**: one modal panel, keyboard and screen-reader usable, with tabs (ARIA tablist) **How to play · Controls · Settings**, and the buttons **Resume** (primary, focused on open) and **Back to garage**, then the credits line as today. Esc toggles it as today; touch keeps its pause button. Title stays "Paused" with the existing "The meter keeps running for everyone else." line (online play never pauses). The last-opened tab is remembered for the session (in memory, not storage).
  - **How to play**: short, scannable, written for a first-time player: the goal (earn the most fare money in a shift), finding a fare (hailing passengers, the ground chevrons/minimap, the guide arrow if on), pick-up (stop near them), delivery (destination beacon, fare timer, speed bonus and time bonus), poaching, items/parcels, Cab Coins and missions, crashes and stunts (hop, dash, drifts) as they exist. Every rule and number must come from the code or `docs/architecture/Game Rules.md` / `docs/gdd/Game Design Document.md`; read them, invent nothing, and read numbers from `shared/src/constants.ts` at render time where a number is shown (e.g. time bonus seconds) so the text cannot drift. Party mode differences only if the code shows them in a menu-accessible place; keep it short.
  - **Controls**: the existing `controlsTable()` (touch variant on touch), plus the new `G` row.
  - **Settings**: Camera view (choice of the 5 views, same effect as `C`, uses `saveView`), Guide arrow (on/off), Sound (on/off, same effect as `M`). Changes apply immediately and persist.
- Style it with the existing HUD design language (`client/src/styles.css`, `.panel`, `.modal-card`, `.btn`, `docs/art/UI and VFX.md`). It must fit 1280×720 and a 400 px wide phone without the page scrolling sideways; long tab content scrolls inside the panel.

## Read first

`client/src/ui/hud.ts` (`showMenu`, `openModal`, `closeModal`, `controlsTable`, `flashNotice`), `client/src/play/match.ts` (`runCommand`, `cycleCamera`, arrow update calls), `client/src/render/markers.ts` (`GuideArrow`), `client/src/input/mapping.ts`, `client/src/input/controls.ts`, `client/src/game/cameraView.ts`, `client/src/app/storage.ts`, `client/src/game/navigation.ts`, `client/src/render/routeRibbon.ts`, `client/src/ui/notice.ts`, `client/src/styles.css`, docs listed in gm-common.

## Tests (behaviour)

- arrow setting: default off; load/save round-trip; unreadable storage falls back to off.
- `G` maps to `guideArrow`; when off the arrow stays hidden even with a target (test at the level that owns the rule, e.g. a small function or the arrow's update with an `enabled` flag).
- menu: opens on How to play by default and on the last tab after reopening; arrow keys move between tabs (ARIA tabs pattern); Settings controls call through to the same actions as `C`/`M`/`G` (jsdom tests against `Hud`, see existing hud tests for style).
- No tests that pin copy text or constants.

## See it

Screenshots at 1280×720 and 400×800 of each tab, the game with the arrow off (default) and on after pressing `G`, to `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/menu/`. Look at each one for clipping, overflow and contrast.

## Docs (in fence)

`docs/architecture/Client.md` (setting, action, menu), `docs/art/UI and VFX.md` (menu layout, arrow default), `docs/gdd/Game Design Document.md` only where it describes the pause menu or the guide arrow.

## Fence

`client/**`, `docs/architecture/Client.md`, `docs/art/UI and VFX.md`, `docs/gdd/Game Design Document.md`. Do not touch `shared/data/**` or `tools/**` (a parallel worker regenerates the maps).

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-menu
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/vitest run --project client
timeout 600 ./node_modules/.bin/eslint client
timeout 600 ./node_modules/.bin/prettier --check client docs
```

Report per gm-common.
