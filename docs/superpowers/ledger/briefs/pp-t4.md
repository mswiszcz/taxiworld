# T4 — passport: client store wiring, street badge, minimap ring

Read `docs/superpowers/ledger/briefs/pp-common.md` first: its rules, pitfalls, contract summary and report template all apply.

## Read first

- `docs/superpowers/specs/2026-12-06-passport-design.md` — Client, "During a shift".
- `client/src/game/passport.ts` (`Passport` class, already built and tested).
- `client/src/play/match.ts`: the field `passport: Passport | null`, `onWelcome`, the city-load block that calls `dropoffPoints(city, world, graph)`, the world-view frame literal (`customers: snapshot?.customers ?? []`), and the `minimap.draw({...})` call with `customers: waiting`.
- `client/src/render/passengerEmblems.ts` (whole file) and `client/src/render/worldView.ts`: `WorldViewFrame`, the customer loop that calls `emblemFor` / `drawEmblem`, the `emblems` layers, the `drawnEmblems` test seam, and `client/src/render/worldView.test.ts` (the emblem tests).
- `client/src/ui/minimap.ts`: `MinimapState`, the customer loop, `dot()`.

## What to build

### 1. Store wiring (`client/src/play/match.ts`)

`Match.passport` must hold a `Passport` when, and only when, the server sent a non-null `welcome.passport` AND the city's page is known.

- Keep the raw result of `dropoffPoints(city, world, graph)` in a local before the existing `.map(...)` that replaces nulls, and compute `passportPage(city.landmarks, <raw points>)` from it. Store the page on the match (`private page: string[] | null = null`).
- In `onWelcome`, store `message.passport` (`private stamps: StampView[] | null = null`).
- One private method builds the store from both: `this.passport = this.page && this.stamps ? new Passport(this.page, this.stamps) : null`. Call it from both places, because either can arrive first. A later `welcome` (a resume, or the next party round) replaces the stamps and rebuilds: the server's list is the truth. A `welcome` with `passport: null` sets `this.passport` to null.
- Do not apply drop-off events to the store: task T5 does that in the `dropoff` case. Do not touch that case or `showResults`.

### 2. Which customers are marked — `client/src/game/passportMarks.ts` (new, pure)

```ts
/** Ids of the customers whose destination landmark is on the page and not stamped. Empty when `passport` is null. */
export function stampCustomers(
  customers: readonly { id: number; destination: number }[],
  landmarks: readonly { id: string }[],
  passport: Passport | null,
): Set<number>;
```

A `destination` index with no landmark is skipped. A group customer is judged by its `destination` only (its first stop).

### 3. Street badge (`client/src/render/passengerEmblems.ts`, `client/src/render/worldView.ts`)

- Widen the emblem set with one more kind, `"stamp"`: `export type EmblemKind = Exclude<PassengerKind, "regular"> | "stamp";`, add `"stamp"` at the end of `EMBLEM_KINDS`, `stamp: 0xffffff` in `EMBLEM_HEX`, and a glyph in `GLYPHS`. `emblemFor(passenger)` keeps returning passenger emblems only (never `"stamp"`). `emblemTexture`, `emblemGeometry` and the layer set-up then cover the new kind with no further change.
- The glyph is a postmark, drawn in red `#d81e2c` on the white disc (the disc keeps the existing dark rim): an outer ring of radius 0.78 and line width 0.12, an inner ring of radius 0.5 and line width 0.08, and three short horizontal wavy cancel lines through the middle (`y = -0.18, 0, 0.18`, from `x = -0.3` to `0.3`, line width 0.08, round caps; each a single shallow quadratic curve). No text, no emoji.
- `WorldViewFrame` gains `stampCustomers: ReadonlySet<number>` (after `customers`).
- In the customer loop, inside `if (cue.marker)`: when `frame.stampCustomers.has(waiting.id)`, draw the stamp emblem at scale `0.85`. Its height is `z + 4.6 + bob` when the customer has no passenger emblem, and `z + 6.3 + bob` (stacked above it) when it has one. The passenger emblem's own position does not change.
- `match.ts`: pass `stampCustomers` in the frame literal. Compute the set ONCE per frame with `stampCustomers(snapshot?.customers ?? [], city.landmarks, this.passport)` and reuse the same set for the minimap (below). When the player carries a fare the world view already hides the markers through `cue.marker`; pass the set regardless.

### 4. Minimap ring (`client/src/ui/minimap.ts`)

- `MinimapState` gains `stampCustomers: ReadonlySet<number>` (after `customers`).
- For a customer in the set, draw a white ring around its dot AFTER the dot: centre the same point, radius 8.5, line width 2, stroke `#ffffff`, no fill. The dot itself (radius 5, ink outline) is unchanged. The ring is a shape signal; do not change the dot's colour.
- `match.ts`: pass the same set in `minimap.draw({...})`.

## Edge cases

- `passport` null (party world, or before the city/welcome arrived) → empty set, no badge, no ring.
- A full passport → empty set.
- A customer with a passenger emblem and a missing stamp shows both, stacked, not overlapping (centres 1.7 apart, emblem plane is 1.5).
- `drawnEmblems` must report the `"stamp"` layer like the others.

## Tests

- `client/src/game/passportMarks.test.ts`: null passport → empty; missing landmark marked; stamped and gold not marked; destination index out of range skipped; landmark not on the page not marked; two customers to the same missing landmark both marked.
- `client/src/render/worldView.test.ts`: extend the emblem tests (follow the existing ones that read `drawnEmblems`): a waiting regular customer in `stampCustomers` draws 1 `stamp`; not in the set draws none; a non-regular customer in the set draws its passenger emblem and 1 `stamp`. Every existing frame literal in that file gains `stampCustomers: new Set()`.
- Do not test the canvas glyph drawing or the minimap canvas calls.
- After the tests pass, break each rule once and list which test went red.

## Fence

Create: `client/src/game/passportMarks.ts`, `client/src/game/passportMarks.test.ts`.
Edit: `client/src/render/passengerEmblems.ts`, `client/src/render/worldView.ts`, `client/src/render/worldView.test.ts`, `client/src/ui/minimap.ts`, and `client/src/play/match.ts` ONLY in: imports, the new private fields and build method, `onWelcome` (one or two lines), the city-load block around `dropoffPoints`, the world-view frame literal and the `minimap.draw` call. Another worker edits the `dropoff` case of `onEvent` and `showResults` in `match.ts` at the same time: do not touch or reformat those regions. Any other file that builds a `WorldViewFrame` or `MinimapState` literal (find with `rg -n "hiddenCustomers|minimap.draw|MinimapState" client/src`): add the empty set and name the file in the report.
Do NOT touch `client/src/ui/callouts.ts`, `client/src/ui/hud.ts`, `client/src/ui/resultsCard.ts`, `client/src/ui/garage*`, `client/src/game/passport.ts`, `shared/`, `server/` or docs.

## Done check

```sh
timeout 600 npx tsc -p shared --noEmit && timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client
timeout 600 npx prettier --check client
timeout 600 npx vitest run --project client
```

(If `--project client` is not a valid project name, run `npx vitest run client/src`.)
