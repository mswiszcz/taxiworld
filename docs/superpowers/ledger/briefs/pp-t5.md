# T5 — passport: drop-off callout line, results line, how to play

Read `docs/superpowers/ledger/briefs/pp-common.md` first: its rules, pitfalls, contract summary and report template all apply.

## Read first

- `docs/superpowers/specs/2026-12-06-passport-design.md` — Client: "Drop-off", "Results card", "How to play".
- `client/src/game/passport.ts` (`Passport`: `total`, `stamped`, `gold`, `apply`).
- `client/src/game/passengerCopy.ts` + `passengerCopy.test.ts` — style for a pure copy module.
- `client/src/play/match.ts`: `onEvent` — the `mine` flag and the `case "dropoff"` block; `showResults`; `startShift`; `landmarkName(index)`; `this.city`.
- `client/src/play/presentation.ts` `dropoff(time, result)`; `client/src/ui/callouts.ts` (`Callout` union, `dropoffCallout`, the pickup branch's `passengerLine` — the pattern for an optional extra line — and the drop-off branch of `render`, including `this.announce`).
- `client/src/ui/resultsCard.ts` (`ResultsCard`, the `wallet` block, the `sr-only` summary).
- `client/src/ui/howToPlay.ts` (`section(...)`, the "Passengers" section).
- `client/src/styles.css`: `.callout-passenger`, `.results-wallet-line`. Note: a `@keyframes stamp` already exists; never name a class `stamp`.

## What to build

### 1. Copy — `client/src/game/passportCopy.ts` (new, pure)

```ts
export interface PassportCount {
  stamped: number;
  gold: number;
}

/** The line shown on the drop-off callout for a stamp. `coins` is the event's `stampCoins`. */
export function stampLine(
  kind: StampKind,
  landmark: string,
  coins: number,
  before: PassportCount,
  after: PassportCount,
  total: number,
): string;

export interface ShiftPassport {
  stamped: number; // passport.stamped at shift end
  total: number;
  fresh: number; // landmarks newly stamped this shift
  gold: number; // landmarks that became gold this shift
}

/** undefined when the shift earned no stamp and no gold. */
export function resultsPassportLine(shift: ShiftPassport): string | undefined;
```

`stampLine` rules, first match wins (`{c}` is `coins` as a whole number, `{n}` = `after.stamped`, `{t}` = `total`):

1. `after.gold === total && after.gold > before.gold` → `ALL GOLD · +{c} coins · {t}/{t}`
2. `after.stamped === total && after.stamped > before.stamped` → `PASSPORT COMPLETE · +{c} coins · {t}/{t}`
3. `kind === "gold"` → `GOLD STAMP · {landmark} · +{c} coins · {n}/{t}`
4. otherwise → `NEW STAMP · {landmark} · +{c} coins · {n}/{t}`

Examples: `stampLine("stamp", "Big Ben", 10, {stamped: 11, gold: 4}, {stamped: 12, gold: 4}, 50)` → `NEW STAMP · Big Ben · +10 coins · 12/50`. `stampLine("gold", "Big Ben", 20, {stamped: 11, gold: 4}, {stamped: 12, gold: 5}, 50)` → `GOLD STAMP · Big Ben · +20 coins · 12/50`. `stampLine("stamp", "X", 160, {stamped: 49, gold: 3}, {stamped: 50, gold: 3}, 50)` → `PASSPORT COMPLETE · +160 coins · 50/50`. `stampLine("gold", "X", 310, {stamped: 50, gold: 49}, {stamped: 50, gold: 50}, 50)` → `ALL GOLD · +310 coins · 50/50`. A gold upgrade on an already complete page (`{50, 10}` → `{50, 11}`) → rule 3.

`resultsPassportLine` rules:

- `fresh === 0 && gold === 0` → `undefined`
- `fresh > 0 && gold > 0` → `Passport {stamped}/{total} · +{fresh} new · {gold} gold`
- `fresh > 0` → `Passport {stamped}/{total} · +{fresh} new`
- `gold > 0` → `Passport {stamped}/{total} · {gold} gold`

### 2. Drop-off (`client/src/play/match.ts`, `client/src/play/presentation.ts`, `client/src/ui/callouts.ts`)

The `case "dropoff"` block runs for every cab's drop-off the client hears about. Act on stamps ONLY for the player's own cab (the `mine` flag). When `mine && event.stamp && this.passport`:

- landmark id and name come from `this.city.landmarks[event.landmark]`; if that landmark is missing, skip the whole stamp handling.
- read `before = { stamped, gold }` from `this.passport`, call `this.passport.apply(id, event.stamp)`, read `after`, build the line with `stampLine(...)`.
- count for the results card on the match: `fresh += 1` when `after.stamped > before.stamped`; `gold += 1` when `after.gold > before.gold`.
- pass the line to the drop-off show: `this.show?.dropoff(this.time, event, line)` (third parameter `stampLine?: string`). `Presentation.dropoff` passes it to `dropoffCallout(breakdown, stampLine)`; the `dropoff` member of `Callout` gains `stampLine: string | undefined`; `render` adds, after the panel, `el("div", { class: "callout-passport ink" }, callout.stampLine)` only when it is set, and appends `. ${callout.stampLine}` to the text given to `this.announce` for the drop-off.

With no stamp the call and the callout are exactly as today (line `undefined`). Keep the rest of the block (follow-up toast, effects, buzz) unchanged.

CSS (`client/src/styles.css`, next to `.callout-passenger`): `.callout-passport { color: #ffe066; font: 400 16px var(--display); margin-top: 6px; text-align: center; }` plus `--stroke: 0.2em;` if `.results-wallet-line` gets its outline that way (copy how `.ink` text is outlined there). It must wrap, not overflow, at a 360 px wide screen: no `white-space: nowrap`.

### 3. Results card (`client/src/ui/resultsCard.ts`, `client/src/play/match.ts`)

- `ResultsCard` gains `passport: ShiftPassport | undefined`.
- `showResults` in `match.ts` passes `this.passport ? { stamped: this.passport.stamped, total: this.passport.total, fresh, gold } : undefined` using the per-shift counters.
- The per-shift counters reset to 0 when a new shift starts (`startShift`, and wherever the match resets per-shift client state for a first shift; a `welcome` also resets them).
- In `resultsView`: `const passportLine = results.passport && resultsPassportLine(results.passport)`. When set, render `el("p", { class: "results-passport ink", "aria-hidden": "true" }, passportLine)` directly after the `wallet` element, and append ` ${passportLine}.` to the `sr-only` summary text. When not set, the card is exactly as today.
- CSS next to `.results-wallet-line`: `.results-passport { --stroke: 0.2em; color: #ffffff; font: 400 16px var(--display); margin: 4px 0 0; }`.
- Every other place that builds a `ResultsCard` literal (find with `rg -n "walletEarned" client/src`): pass `passport: undefined` and name the file in the report.

### 4. How to play (`client/src/ui/howToPlay.ts`)

Add a section directly after "Passengers":

```ts
section(
  "Passport",
  "Deliver to a landmark to stamp it in your passport. A Speedy drop-off makes the stamp gold.",
  "A white postmark badge above a customer means they are going somewhere you have not stamped yet.",
  "Stamps pay Cab Coins once. See your passport in the Garage.",
),
```

## Edge cases

- `event.stamp` set but `this.passport` null (should not happen; party worlds never stamp) → no line, no counting, no crash.
- Another cab's `dropoff` event with a `stamp` (nearby players receive it) → ignored entirely.
- Two stamps in one shift, one of them later made gold in the same shift → `fresh: 2, gold: 1`.
- A group fare's intermediate drop-off can carry a stamp: the line is shown for that leg too.

## Tests

- `client/src/game/passportCopy.test.ts`: every `stampLine` rule including the precedence cases and the examples above; every `resultsPassportLine` branch.
- Do not test DOM rendering (no DOM in tests) or CSS.
- After the tests pass, break each rule once and list which test went red.

## Fence

Create: `client/src/game/passportCopy.ts`, `client/src/game/passportCopy.test.ts`.
Edit: `client/src/play/presentation.ts`, `client/src/ui/callouts.ts`, `client/src/ui/resultsCard.ts`, `client/src/ui/howToPlay.ts`, `client/src/styles.css` (the two new rules only), and `client/src/play/match.ts` ONLY in: imports, the new per-shift counter fields, the `case "dropoff"` block of `onEvent`, `showResults`, and the reset in `startShift` / `onWelcome` (one line each). Another worker edits `onWelcome`, the city-load block, the world-view frame literal and the `minimap.draw` call in `match.ts` at the same time: add your single reset line in `onWelcome` at the END of the method, and do not touch or reformat the other regions.
Do NOT touch `client/src/game/passport.ts`, `client/src/render/*`, `client/src/ui/minimap.ts`, `client/src/ui/garage*`, `client/src/game/garage.ts`, `shared/`, `server/` or docs.

## Done check

```sh
timeout 600 npx tsc -p shared --noEmit && timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client
timeout 600 npx prettier --check client
timeout 600 npx vitest run --project client
```

(If `--project client` is not a valid project name, run `npx vitest run client/src`.)
