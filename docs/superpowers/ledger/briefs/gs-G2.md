# G2 — garage screen: menu model, rail, strip, info card, input, sound

Read first: `docs/superpowers/ledger/briefs/cs-common.md` (its rules apply; the spec is `docs/superpowers/specs/2026-12-07-garage-showroom-design.md`, all of "Contract" except "Stage"; the pitfalls are in `docs/superpowers/ledger/garage-showroom.md`). Then `client/src/ui/garage.ts` and `client/src/ui/garage.css` (all of both: every behaviour there must survive), `client/src/game/garage.ts` (+ test), `client/src/game/garageFocus.ts`, `client/src/ui/landingScreen.ts` (how the garage is created and how the preview canvas is moved), `client/src/ui/personaEditor.ts` + `.css` (a full-screen editor in this codebase, for conventions), `client/src/ui/dom.ts`, `client/src/audio/sound.ts` (the cues and how UI code can play one; `client/src/play/gameAudio.ts` shows a caller), `client/src/game/carStats.ts`, `client/src/styles.css` (tokens at the top), `docs/art/UI and VFX.md`.

Another worker (G1) builds the 3D room and camera in `client/src/render/**` at the same time. You do not touch `client/src/render/**`. You meet at two callbacks; the lead wires them to the stage.

## What to build

1. **Menu model**, new pure module `client/src/game/garageMenu.ts`: the state and reducer the spec's "Menu model" section describes. From `(shop, car, body)` and the state it answers: the rail entries; the chips of the current category for this cab (body-kit slots only where an item fits the cab); the strip tiles of the current chip, first the Stock/None tile, each with its `ItemView`, whether it is equipped, its swatch colour if it is a paint, tint, roof sign or trail; the focused tile; the try-on loadout for the focused tile (via `tryOn`; the Stock tile tries the slot empty); the `GarageFocus` for the stage (the spec's Focus table); what Enter would do; what Escape does; and for each transition the sound cue to play. Locked categories (`styleLock`) give an empty strip and the lock text. Keyboard intents are inputs to the reducer (`up`, `down`, `left`, `right`, `nextChip`, `prevChip`, `act`, `back`), so the DOM layer only maps keys and clicks to intents.
2. **Screen**: rebuild `client/src/ui/garage.ts` + `garage.css` as the spec's Screen section lays out: full-viewport `<dialog>` (still `showModal`, Escape handled by the reducer's `back`, focus returns to the entry button on close), the stage element filling it (the landing screen moves the canvas into it as today, through the same `preview` option), top bar, rail, slot chips, strip, info card, Challenges and Passport as a panel with today's content, the plate form under Extras → Plate, the guest register line, the status line for action results, the key-hint line. Every action, message and state the old dialog had still exists: buy, equip, unequip, short of coins, busy state while a request runs, errors, the register CTA closing with `returnValue "register"`, `receive(state)`.
3. **Stat bars for tuning** in the info card: the cab's bars (`carStats` of the tuned spec) with the focused part's change drawn on them, gain in `--go`, loss in `--stop`, from `partDeltas`/`tunedSpec`.
4. **Callbacks**: `GarageOptions` gains `onShowroom: (open: boolean) => void`, `onFocus: (focus: GarageFocus) => void` and `onSafeArea: (insets: { left: number; right: number; top: number; bottom: number }) => void` (fractions of the viewport covered by the rail, the card, the top bar and the strip; call it on open and on resize, measured from the real elements). Call `onShowroom(true)` after the canvas is in the stage and `onShowroom(false)` before it moves back; call `onFocus` whenever the model's focus changes. In `landingScreen.ts` pass three no-op functions for now and change nothing else there: the lead wires them.
5. **Sound**: play the model's cue on each transition through the existing sound module, obeying the mute setting. If the landing screen has no audio context yet, find how other pre-game UI could start one on a user gesture; if it cannot be done inside your fence, report it and leave the cue calls behind a single function.
6. **Phone** layouts for portrait and landscape as the spec says; nothing scrolls the page; the action button is always visible. Tap targets at least 44 px.
7. **Motion** as the spec says, all of it off under `prefers-reduced-motion`.
8. Accessibility: the roles in the spec; every tile has an accessible name with its state and price; focus is always visible; the balance change and action results are announced.

## Style

Taxiworld's own: `--display` slanted for the rail and titles, the purple panels at high transparency so the cab shows through, `--taxi` yellow for the focused tile and the action, `--cyan` accents. Big type, hard edges, a slight skew on rail entries and tiles. Nothing copied from an existing game. Panels are translucent strips and cards over the scene, not an opaque frame around it. Until G1 merges, your stage shows today's small landing scene stretched to full screen: that is expected; judge layout, not the backdrop.

## Tests (`client/src/game/garageMenu.test.ts`, behaviour only)

- Chips for a cab list only slots with an item that fits it (Hackney Classic vs the tuk-tuk).
- The strip starts with the Stock tile; the equipped item is marked; focusing a tile yields the try-on loadout with that slot replaced; focusing Stock yields the slot empty.
- Each intent from each level: rail up/down wraps or stops (pick one and test it), right enters the strip, back leaves it, back on the rail closes.
- `act` on an unowned affordable item asks to buy; on an owned one asks to equip; on the equipped one asks to unequip; when short it asks nothing and the cue is `fail`.
- The focus follows the chip (rims → wheel, spoiler → rear, roof sign → roof, plate → plate, tuning → whole).
- A locked category gives an empty strip and the lock text.
- The cue per transition.
  No tests for labels, colours or the order of constants.

## Verify by eye

On the homelab box per `docs/superpowers/ledger/briefs/remote-browser.md`, at 1440x900, 1280x720, 390x844 and 844x390, as a guest with coins set through the stack's database (enough for some items, short for others): open the garage; each category; a buy, an equip, an unequip, a short-of-coins try; the plate form; Challenges; Passport; keyboard only from open to buy to close; the London black cab livery (locked categories). LOOK at every screenshot: nothing overlaps or clips, the cab area in the middle is free, the action button is visible at every size, focus is visible. Fix and reshoot. Take the stacks down. Do not commit images.

## Fence

`client/src/ui/garage.ts`, `client/src/ui/garage.css`, new `client/src/game/garageMenu.ts` (+ test), `client/src/game/garage.ts` (+ test) where the model needs a helper, `client/src/ui/landingScreen.ts` (only the three no-op options), `client/src/styles.css` only to remove rules that styled the old garage dialog and are now dead. Read-only: `client/src/game/garageFocus.ts`, `client/src/render/**`, `shared/**`, `server/**`.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client client/src/game client/src/ui
```

All green, at most 3 attempts. Commit as "Rebuild the garage as a full-screen showroom menu". Report in the cs-common template, plus: the image paths per size, the list of old-dialog behaviours and where each lives now, and anything in the spec you could not meet.
