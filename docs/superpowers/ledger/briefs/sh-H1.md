# H1 — the showroom becomes the home screen

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/showroom-home`, branch `feat/showroom-home`. Work only there, with absolute paths, even if a system note names another directory. `git commit` needs the sandbox off. Do not push. Do not read or print any env file.

Read first: `docs/superpowers/ledger/briefs/cs-common.md` (its rules and report template apply), `docs/superpowers/specs/2026-12-07-showroom-home-design.md` (the contract; build all of it), the Pitfalls in `docs/superpowers/ledger/showroom-home.md`, `docs/superpowers/specs/2026-12-07-garage-showroom-design.md`. Then all of: `client/src/ui/landingScreen.ts`, `client/src/ui/garage.ts`, `client/src/ui/garage.css`, `client/src/game/garageMenu.ts` (+ test), `client/src/game/cabPicker.ts` (+ test), `client/src/game/landingChoice.ts`, `client/src/render/garagePreview.ts`, `client/src/ui/leaderboard.ts`, `client/src/ui/cityCard.ts`, `client/src/ui/bannerSlot.ts`, `client/src/ui/personaEditor.ts`, the landing rules in `client/src/styles.css`, `client/src/main.ts:180-260`.

## What to build

1. **Menu model** (`client/src/game/garageMenu.ts`): add the `home` level above `rail`, with the entries and order from the spec. The context gains what home needs (which entries exist: party invite, friends/school callbacks present; the cab shown; the picker view from `cabPickerView`). New intents are not needed: `up/down` move along home, `act`/`right` enter or fire, `back` goes up. `act` on Drive, Play with friends, Driving School, Persona yields a new action kind the screen carries out (`{ kind: "start", mode: "drive" | "friends" | "school" }`, `{ kind: "persona" }`). **Cabs** is a category whose strip is the ten cabs and whose chips are the two bodies when the black cab is shown; its action comes from the picker view (select, buy, or the short-of-coins text); buying a cab uses the same `ShopRequest` path as items. Leaderboard is a panel category like Challenges. Cue per transition as for the other levels. The model stays pure and DOM-free.
2. **Screen**: one module is the home screen. `renderLandingScreen(options, callbacks)` keeps its exported signature and types so `client/src/main.ts` keeps working; inside it the showroom is the page (`<main class="screen showroom-screen">`), not a `<dialog>`: no entry button, no `showModal`, no moving the canvas between two boxes (the canvas lives in the stage; `showroom(true)` once at start). Auth, persona editor and privacy stay dialogs on top. Split files by responsibility so no file grows past what the linter allows; logic stays out of the view.
3. Everything in the spec's "Always on screen", "Behaviour kept", "Sound" and "Phone" sections.
4. **Remove** what the spec lists under "Removed", including dead CSS in `client/src/styles.css` and `garage.css`, `GaragePreview` code that only served the old small landing preview (the sky/disc turntable and the canvas-home swap) if nothing else uses it, and their tests. Check `rg` for other users (persona editor stage, results screen) before deleting anything.
5. Safe-area insets: measured from the real panels at every level, so the cab is framed in the free area on home too. Do not wait for an entry animation to end before the first measurement.

## Rules

- Drive has focus when the screen mounts (`focus()`), and Enter starts the shift. Tab reaches the name field, account buttons, banner and privacy button in a sensible order.
- Guest with no session yet (first visit): the screen works; Customise and Cabs behave as the garage does today without a session.
- While a start action runs: all home actions are busy (`aria-disabled`, not `disabled`, so focus is kept), `aria-busy` on the menu; on failure the error text shows and the actions come back.
- A locked cab shown + Drive drives the owned cab; the label says so (existing picker text).
- Leaving Cabs with a locked cab shown puts the driven cab back in the room before Customise opens.
- `options.notice` shows in the alert line on mount.
- Party invite: Drive reads "Join party"; friends, school and leaderboard are absent; the party card replaces the city card.
- No WebGL: menus work, the stage shows "3D preview needs WebGL."
- Reduced motion: no slides or glides, as in the garage today.
- Accessible names and roles as the garage has today; the home list is a menu of buttons; the alert line is `role="alert"`.

## Tests (`client/src/game/garageMenu.test.ts`, behaviour only, descriptions ≤40 characters, contexts start with when/with/without)

- Home entries: full set; party invite set; without friends/school callbacks.
- `act` on each home entry gives the right action or level.
- `back` from rail returns to home on Customise; `back` at home does nothing.
- Cabs strip: ten tiles, locked ones carry the price; action is select / buy / short text by ownership and balance; body chips only for the black cab.
- Leaving Cabs with a locked cab shown: the context cab for Customise is the driven one.
  After the tests pass, break each new rule once and say which test went red. No tests for labels, colours or constants.

## Verify by eye (you are also the visual pass)

On the homelab box per `docs/superpowers/ledger/briefs/remote-browser.md`, at 1440x900, 1280x720, 390x844 and 844x390; scratch folder `$TMPDIR/sh-h1/` for scripts and shots (not committed). Cases: first visit with no session; guest with coins (some cabs affordable, some not); signed-in account; party invite; a notice on mount. Flows, each once by keyboard alone and once by mouse alone: mount → Drive; name error on Drive; Cabs → look at a locked cab → buy one → Drive this; body chips; Customise → buy and equip an item → back to home; Persona; Challenges, Passport, Leaderboard; Log in / Register dialog; privacy dialog. LOOK at every screenshot: the cab is in the free area and whole; nothing overlaps or clips; Drive is visible at every size; focus is visible; the banner area does not cover the menu at 844x390. Measure frame time on home at 1440x900 and 390x844. Fix and reshoot. Take your stacks down.

## Fence

`client/src/ui/landingScreen.ts`, `client/src/ui/garage.ts`, `client/src/ui/garage.css`, new files under `client/src/ui/` for the split, `client/src/game/garageMenu.ts` (+ test), `client/src/game/cabPicker.ts` (+ test) and `client/src/game/garage.ts` (+ test) where the model needs a helper, `client/src/render/garagePreview.ts`, `client/src/render/previewStage.ts` (+ tests) only for the removal in item 4, `client/src/styles.css` (remove dead landing rules; shared tokens stay), `client/src/main.ts` only if a type forces a one-line change, and any e2e or capture script under `client/` or `tools/remote/` that clicks the old landing selectors (find them with `rg`). Read-only: `shared/**`, `server/**`, `client/src/render/showroom*.ts`. No new dependencies. Docs are a later task: do not edit `docs/` except to note in your report what changed.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 900 npx vitest run --project client
```

All green, at most 3 attempts. Commit in logical steps (model; screen; removal), imperative subjects ≤72 characters. Report in the cs-common template, plus: shot paths per size and case, frame times, each landing behaviour and where it lives now, what you deleted, and anything in the spec you could not meet or think is wrong.
