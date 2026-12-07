---
title: Garage showroom — design
tags:
  - spec
status: approved
updated: 2026-12-07
---

# Garage showroom — design

## Intent

The user asked to rework the garage so it has the feeling and the flow of the garages in early-2000s street-racing games: inspired, not copied. Today the garage is a dialog with tabs and cards and a small preview box. It becomes a full-screen showroom: the cab is the screen, the menus sit around it, and every choice shows on the cab at once.

## Goals

- The cab fills the screen in a lit night garage. Menus overlay the scene; they never box it in.
- Two-level menu: a category rail, then a strip of items. Moving along the strip fits the item on the cab at once (try-on). One clear action: buy, fit, or remove.
- The camera moves to the part being changed (rims: a wheel; spoiler: the rear; paint: the whole cab) and the player can drag to look around.
- It plays with keyboard alone, mouse alone, or touch alone.
- Sound on every step, from the cues that exist.
- Taxiworld's own look: its fonts, its purple, yellow and cyan, its low-poly models.

## Non-goals

- No new shop items, prices, or server changes. The shop API and `ShopState` are untouched.
- No cab buying or cab switching inside the garage. It works on the driving cab, as today. The landing screen keeps the cab picker.
- No names, logos, layouts, fonts, music or art taken from any existing game.
- No new model files. The garage room is built in code from simple shapes.

## Anti-goals

- A menu that hides the cab, or a scene so dark the paint cannot be judged.
- Motion that makes a choice slower: camera moves end within 0.6 s and never block input.

## Approaches

1. **Full-screen screen over the existing preview renderer (chosen).** One WebGL canvas as today, moved into the garage; `GaragePreview` gains a showroom mode (room, lights, camera shots). The garage UI is rebuilt around a pure menu model.
2. A second renderer just for the garage. Rejected: two WebGL contexts on phones, two copies of the cab-building code path.
3. Restyle the dialog. Rejected: it cannot give the "cab is the screen" feeling.

## Contract

### Focus (`client/src/game/garageFocus.ts`, exists)

`GarageFocus = "whole" | "front" | "rear" | "side" | "wheel" | "roof" | "plate"`.

The UI decides the focus; the stage only knows how to show one. Mapping (pure, in the menu model):

| what is being browsed                                             | focus |
| ----------------------------------------------------------------- | ----- |
| tuning, paint, finish, trail, horn, challenges, passport          | whole |
| frontBumper, hood, lightTint                                      | front |
| rearBumper, spoiler, exhaust                                      | rear  |
| skirts, mirrors, windowTint, decalBand, decalStripe, decalGraphic | side  |
| rims, tyres                                                       | wheel |
| roofSign                                                          | roof  |
| the plate form                                                    | plate |

### Stage (`client/src/render/garagePreview.ts`)

Three new public methods:

- `showroom(on: boolean): void` — `true` swaps the landing look (sky, grey disc) for the garage room and its lights and frees the camera from the turntable shot; `false` restores the landing look exactly as it is today.
- `focus(focus: GarageFocus): void` — moves the camera to that shot over at most 0.6 s. Ignored when the showroom is off.
- `safeArea(insets: SafeArea): void` — takes the fractions of the screen the menus cover (`showroomShots.ts`). The camera reframes the cab in the free middle unless the player has dragged it. The lens eases to the new values; reduced motion snaps.

In the showroom:

- **Room**, built from boxes and planes in code: a polished concrete floor that picks up the lights, a back wall with a roller shutter, side walls, a ceiling with strip lights, a few props that say "cab garage" (tyre stack, tool chest, a jack, a row of roof signs or plates on the wall). Colours from the game's palette: deep purple shadows, a warm key light on the cab, cyan and magenta rim lights. The cab must read in its true paint colour: a neutral key, coloured light only from behind and the sides.
- **Shots**: one per focus, computed from the cab's measured bounds and the wheel and part node positions, so they hold for all ten cabs (2.8 m tuk-tuk to 6 m limo) and for any stage aspect. The shot is then framed inside the safe area: `showroomLens` sets a view offset that centres the cab in the free space, and the field of view widens (never below 40°) to fit it. `whole` is a front three-quarter view with the whole cab in frame. `wheel` frames the front-left wheel. `rear` is a rear three-quarter. `roof` looks down at the sign. `plate` frames the rear plate.
- **Look around**: drag (mouse or one finger) orbits the camera around the cab, clamped above the floor and inside the room; releasing leaves it there until `focus` gets a different focus, a new cab is shown, or the garage reopens. A drag also hides the persona figure in `whole`. In `whole`, after 4 s without input the camera drifts slowly around the cab. With `prefers-reduced-motion` there is no drift and shots cut instead of gliding.
- The cab stands still on the floor (no turntable spin in the showroom). A mirrored copy of the cab sits under the translucent floor. The persona figure stands beside it in `whole` and is hidden in the close shots so it never blocks the part.
- The canvas fills the garage screen; pixel ratio stays capped at 2. Shadows and light count must hold 60 fps on the box's integrated-class preset and stay usable on a phone: at most one shadow-casting light.

### Screen (`client/src/ui/garage.ts`, `garage.css`)

The dialog becomes a full-viewport layer (still a `<dialog>` opened with `showModal`, so focus is trapped and Escape closes). Regions:

```
+--------------------------------------------------------------+
| GARAGE · Hackney Classic                  1,250 Cab Coins  X |
|                                                              |
| TUNING                                                       |
| PAINT            (the cab, full screen)        +-----------+ |
| DECALS                                         | item name | |
| BODY KIT >                                     | stats /   | |
| EXTRAS                                         | note      | |
| ---------                                      | 240 coins | |
| CHALLENGES                                     | [ BUY ]   | |
| PASSPORT                                       +-----------+ |
|                                                              |
|  < [slot chips: Spoiler | Rims | Tyres | Exhaust ...]        |
|  < [ item ] [ item ] [*item*] [ item ] [ item ] >            |
+--------------------------------------------------------------+
```

- **Rail** (left): the seven categories of today, in today's order, as large slanted labels. Challenges and Passport sit below a divider; they open as a panel over the right half and keep today's content.
- **Slot chips** (above the strip): the kinds inside the category (Paint: Paint, Finish, Window tint, Light tint; Decals: Band, Stripes, Graphic; Body kit: the part slots that fit this cab; Extras: Roof sign, Trail, Horn, Plate; Tuning: Engine, Suspension, Tyres, Body).
- **Strip** (bottom): the items of the chosen kind as tiles, the first tile is always "Stock" ("None" for chequer band, stripes, graphics and trail), the equipped one is marked. The focused tile is tried on the cab at once. A tile with a colour shows a swatch; any other tile shows a glyph and the name (the glyph is per kind: horn, finish, chequer band, or a plain mark), and a lock with the price when not owned.
- **Info card** (right): name, a one-line note, for tuning parts the stat bars of the cab with the change drawn on them (gain in green, loss in red), the price or "Owned" / "Fitted", and one action button with today's verbs and messages ("Buy", "Equip", "Unequip", "Need N more Cab Coins"). A finished buy, fit or removal stamps the tile with `Bought`, `Fitted` or `Off`, flashes the card gold, and counts the balance to its new value.
- **Top bar**: title with the cab's name, the Cab Coins balance (counts down when something is bought), close.
- The guest register invitation of today stays, as one line under the top bar.
- A locked category (today's `styleLock` text for the London black cab, decals on other cabs) shows its message in the info card and an empty strip.

Input:

- Keyboard: Up/Down moves along the rail; Left/Right along the strip; Q/E between slot chips; Tab moves between regions in browser focus order (no code handles it); Enter on the rail moves into the strip, and on the strip does the action; Escape goes back one level (strip → rail → close).
- Mouse and touch: click or tap anything; the strip scrolls sideways; drag on the cab orbits.
- A visible key hint line at the bottom on devices with a keyboard.
- Roles: the rail is a tablist as today; the strip is a listbox with `aria-activedescendant` or roving tabindex; the action result is announced through a status line.

Sound (existing cues in `client/src/audio/sound.ts`): `tick` on moving along the strip, `click` on changing category or chip, `whoosh` when the camera changes shot, `kaching` on a purchase, `slam` on fitting or removing, `fail` when coins are short, and `horn` when a horn tile or chip is reached on the strip (the horn voice follows the focused horn). Sounds follow the game's mute setting.

Phone:

- Portrait: the cab takes the free middle of the screen, the space the menus leave (measured, not a fixed 45%); the rail becomes a horizontally scrolling row under it; then slot chips, strip, and the info card as a bar with the action button pinned at the bottom.
- Landscape: the rail becomes two columns of icon and short label; the info card is 190 to 230 px wide.

Motion: panels slide in on open (rail from the left, card from the right, strip from below, 200 ms); the strip's focused tile scales up slightly. `prefers-reduced-motion` removes all of it.

### Wiring (`client/src/ui/landingScreen.ts`)

`GarageOptions` gains `onShowroom(open: boolean)`, `onFocus(focus: GarageFocus)` and `onSafeArea(insets)` (the fractions of the viewport the menus cover, so the stage frames the cab in the free middle). The landing screen passes them to the preview. Opening the garage moves the canvas into the garage's stage (as today) and calls `onShowroom(true)`; closing calls `onShowroom(false)` and moves it back.

### Menu model (`client/src/game/garageMenu.ts`, new, pure)

All navigation state and rules live in a pure reducer so they are tested without a DOM: categories, chips for the cab, strip items for a chip (with the Stock tile), the focused item, what Enter does, what Escape does, the focus for the stage, the sound cue for a transition, the try-on loadout for the focused item. `client/src/game/garage.ts` keeps `itemView`, `tryOn`, `partDeltas`, `styleLock` and is reused.

## Left to the builder

Tile art (swatches, icons drawn in CSS or inline SVG), exact sizes, the room's props and proportions, easing curves.

## Lead's calls

- The whole reading above: the user gave the reference and the feeling, not a layout.
- No cab picker in the garage in this round.
- The room is built in code, no model files.
