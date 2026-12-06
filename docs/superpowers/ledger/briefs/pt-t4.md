# Brief T4: passenger types — HUD and presentation (client)

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pt-t4`, branch `pt-t4`, base SHA given in your prompt.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1 --format=%H` shows the base SHA.

## Read first

- `docs/superpowers/specs/2026-12-06-passenger-types-design.md`: "Roster", "Protocol", and "Client → HUD and presentation (T4)". The strings in that section are the copy; use them exactly.
- `shared/src/passengers.ts` (`PASSENGERS`, `PassengerKind`, `baseFare`), `shared/src/protocol.ts` (`SelfState.fare`, the `pickup`, `dropoff`, `scare`, `sight` events).
- `client/src/play/match.ts`: the own-event `switch (event.kind)` (~668–700), `announcePickup` (~868), the `HudFrame` construction (~1512–1530).
- `client/src/play/presentation.ts`: `shift`, `pickup`, `dropoff` (~80–115) and the `fareTips` field.
- `client/src/game/presentation.ts`: `fareQuote`, `DropoffResult`, `dropoffBreakdown`, the callout builders; and `client/src/game/presentation.test.ts`.
- `client/src/ui/hud.ts`: the fare meter elements (~127–130), `HudFrame["fare"]`, `renderFare` (~560), `toast` (~344), `formatMoney` import.
- `client/src/ui/howToPlay.ts` (~55–90) and its test if one exists.
- `client/src/styles.css`: every rule matching `.hud-fare` (and the `html.touch` overrides for it).

## What to build

Everything acts only on the player's own cab (the existing `if (!mine) return;` guard in `match.ts` already ensures this for the second switch; put the new cases there).

### 1. Pure copy module `client/src/game/passengerCopy.ts` (new)

```ts
import type { PassengerKind } from "@taxiworld/shared";

/** "" for regular. Group: `${stops} drop-offs`. Others: PASSENGERS[kind].pitch. */
export function pickupPitch(passenger: PassengerKind, stops: number): string;

/** undefined for regular. See the readout table. `money` formats an amount (pass formatMoney). */
export function fareReadout(
  fare: { passenger: PassengerKind; bonus: number; stopsLeft: number },
  money: (amount: number) => string,
): string | undefined;

export function scareToast(bonus: number, money: (amount: number) => string): string;
export function sightToast(
  amount: number,
  landmark: string,
  money: (amount: number) => string,
): string;
/** undefined when the kind has no bonus row. */
export function bonusLabel(passenger: PassengerKind): string | undefined;
```

Strings:

| Function      | Input                     | Output                                        |
| ------------- | ------------------------- | --------------------------------------------- |
| `fareReadout` | impatient                 | `Short timer, big pay` (the pitch)            |
| `fareReadout` | thrill                    | `Tips doubled` (the pitch)                    |
| `fareReadout` | nervous                   | `Calm bonus {money(bonus)}`                   |
| `fareReadout` | group, stopsLeft ≥ 2      | `{stopsLeft} more stops`                      |
| `fareReadout` | group, stopsLeft 1        | `1 more stop`                                 |
| `fareReadout` | group, stopsLeft 0        | `Last stop`                                   |
| `fareReadout` | tourist                   | `Sightseeing {money(bonus)}`                  |
| `fareReadout` | vip                       | `Double fare. Easy to steal` (the pitch)      |
| `scareToast`  | bonus > 0                 | `Careful! Calm bonus down to {money(bonus)}.` |
| `scareToast`  | bonus 0                   | `Your passenger is rattled. Calm bonus gone.` |
| `sightToast`  |                           | `Sightseeing +{money(amount)}: {landmark}`    |
| `bonusLabel`  | nervous / tourist / group | `Smooth ride` / `Sightseeing` / `Group bonus` |
| `bonusLabel`  | any other kind            | undefined                                     |

Pitches come from `PASSENGERS[kind].pitch`, never retyped.

### 2. Pickup

- `match.ts` `pickup` case: pass `event.passenger` and `event.stops` on to the pickup presentation.
- `fareQuote` in `client/src/game/presentation.ts` currently repeats the server's fare formula. Replace its body with `baseFare(distance) * PASSENGERS[passenger].fareFactor` (new `passenger` parameter) and update its callers.
- The pickup callout gains the label and pitch for a non-regular passenger: read how `pickupCallout` builds its lines and add one line `{LABEL}: {pitch}` with the label upper-cased (for example `THRILL-SEEKER: Tips doubled`, `GROUP: 3 drop-offs`). For `regular` the callout is unchanged.

### 3. Fare meter

- `HudFrame["fare"]` gains `passenger: PassengerKind`, `label: string` (`PASSENGERS[passenger].label`, empty for regular) and `readout: string | undefined` (`fareReadout(fare, formatMoney)`). Build them in `match.ts` where the frame's `fare` object is built, from `self.fare`.
- `hud.ts`: add two elements inside the fare meter: a chip `span.hud-fare-kind` (the label) and a line `span.hud-fare-readout`. Both hidden for regular. Set `this.fareMeter.dataset.passenger = fare.passenger`. Use the existing `el`/`setText` helpers so text only touches the DOM when it changes.
- `styles.css`: style both under `.hud-fare` (scope every new rule as `.hud-fare .hud-fare-kind`, `.hud-fare[data-passenger="vip"] …` so nothing later in the cascade overrides it). Reuse the colours, font sizes, radii and spacing variables the neighbouring `.hud-fare-*` and `.hud-objective*` rules use; add no new custom properties and no glow or text-shadow effects beyond what the neighbours use. One background colour per kind for the chip:

| Kind      | Chip background | Chip text |
| --------- | --------------- | --------- |
| impatient | `#ff5a36`       | `#1b1b1b` |
| thrill    | `#b04cff`       | `#ffffff` |
| nervous   | `#3fb6ff`       | `#1b1b1b` |
| group     | `#ffb300`       | `#1b1b1b` |
| tourist   | `#19c37d`       | `#1b1b1b` |
| vip       | `#ffd700`       | `#1b1b1b` |

- Width budget: the longest readout is `Double fare. Easy to steal` (26 characters) and the longest label is `Thrill-Seeker`. Chip and readout sit on one line under the timer bar and must fit a 360 px wide phone viewport without wrapping or overflowing the fare meter (`white-space: nowrap`; check the `html.touch` rules and add an override there if the meter is narrower). Use `min-height`, never a fixed height, on the meter if it has one.

### 4. Events (`match.ts`, own cab only)

- `scare`: `hud.toast(scareToast(event.bonus, formatMoney), "bad")`.
- `sight`: `hud.toast(sightToast(event.amount, name, formatMoney), "good")` where `name` is `this.city?.landmarks[event.landmark]?.name ?? "a landmark"`. Check which tones `ToastTone` offers; if there is no `"good"`, use the tone the code uses for positive toasts and say which in the report.
- `dropoff`: unchanged show; additionally when `event.stopsLeft > 0 && event.next !== null`, `hud.toast("Next stop: {name}")` with the landmark name looked up the same way (fallback `the next stop`), and do NOT reset the HUD combo on that leg (the server keeps the combo across group legs). On the last drop-off the combo reset stays.

### 5. Drop-off breakdown (`client/src/game/presentation.ts`)

- `DropoffResult` already derives from the event type, so it now carries `passenger`, `tips`, `bonus`, `stopsLeft`, `next`.
- `dropoffBreakdown(result)` loses its second `tips` parameter and uses `result.tips` and `result.bonus`:
  - `gross = earned + overtimeCut`
  - `tipped = clamp(result.tips, 0, gross)`; `bonus = clamp(result.bonus, 0, gross - tipped)`
  - rows in order: `Fare` (`gross - tipped - bonus`), `Style tips` (if tipped > 0), the bonus row labelled `bonusLabel(result.passenger)` (if bonus > 0 and the label is defined; if the label is undefined the bonus stays inside `Fare`), `Overtime`, `Time bonus` as today.
- `client/src/play/presentation.ts`: the `fareTips` field and the `tips` parameter of `shift(...)` exist only to feed the old breakdown. Remove them and update their callers, unless `rg -n "fareTips" client/src` shows another use (then keep what is used and say so).

### 6. How to play (`client/src/ui/howToPlay.ts`)

Add a section titled `Passengers` after "Find a fare": first line `A badge above a customer shows what kind of passenger they are.`, then one line per non-regular kind, generated from `PASSENGERS`: `{label}: {pitch}.` (skip the trailing full stop if the pitch already ends with one).

## Edge cases

- `self.fare` null: chip and readout hidden; `dataset.passenger` removed.
- An unknown `passenger` string from a newer server: treat as regular (no chip, no readout, no bonus row); nothing throws.
- A fare that changes kind between frames (poach then re-pickup): chip and readout update.
- `bonus` 0 for tourist reads `Sightseeing {money(0)}`.
- Events for other cabs never reach these handlers; do not add handling to the first (all-cabs) switch.

## Tests

- `client/src/game/passengerCopy.test.ts`: every row of the strings table (table-driven), plus regular → `""`/undefined, plus an unknown kind cast to `PassengerKind` → regular behaviour.
- `client/src/game/presentation.test.ts`: `fareQuote` for regular, impatient (×2.5) and vip (×2); `dropoffBreakdown` for (a) a regular fare with tips, unchanged rows; (b) nervous with bonus → `Smooth ride` row and `Fare + tips + bonus = gross`; (c) group last leg → `Group bonus`; (d) bonus larger than gross is clamped; (e) overtime cut still shown. Update existing cases to the new one-argument signature without weakening them.
- If `hud.ts` has a DOM test file, add: regular fare hides chip and readout; nervous fare shows `Nervous` and `Calm bonus …`; fare → null hides both. If it has none, do not create a HUD test harness; say so.
- How-to-play: if a test exists, assert the Passengers section lists six kinds.

Do NOT test constants, CSS, or third-party code.

After the tests pass, break each rule once (group singular/plural, bonus clamp, regular hides the chip, the ×2.5 quote) and note which test went red.

## Pitfalls

- Never symlink `node_modules`; it is already cloned into the worktree.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- No code comments explaining why (the JSDoc lines in this brief are for you, not for the code). Never put `.env` in a command.
- `GameEvent` is discriminated by `kind`; the passenger kind field is always `passenger`.
- Keep logic out of `hud.ts` and `match.ts`: strings and arithmetic live in `passengerCopy.ts` and `presentation.ts`.
- New class names: `rg -n "hud-fare-kind|hud-fare-readout" client` must show only your additions.
- No new dependencies.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run.
- Do not start a dev server or a browser; a later task does the visual check.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report. Never read or print secret files or env output.
- Stay in the fence. If you need a change outside it, stop and ask the lead.
- Every search, loop and retry has an explicit bound.
- Use your own session's Co-Authored-By line.

## Fence

`client/src/game/passengerCopy.ts` (+ test), `client/src/game/presentation.ts` (+ test), `client/src/play/match.ts`, `client/src/play/presentation.ts` (+ test if present), `client/src/ui/hud.ts` (+ test if present), `client/src/ui/callouts.ts` (only if the pickup callout line needs it), `client/src/ui/howToPlay.ts` (+ test if present), `client/src/styles.css`. Do not touch `client/src/render/**`: another worker owns it right now. Nothing in `shared/`, `server/`, `docs/`.

Commit on `pt-t4` with an imperative subject of at most 72 characters. Do not push.

## Done check

From the worktree root, foreground:

```
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src
timeout 600 npx prettier --check client/src
timeout 600 npx vitest run --project client client/src/game client/src/play client/src/ui
```

Zero errors and zero warnings. Fix until it passes, at most 3 attempts per failure; then report what is still red with its output.

## Report

Your final reply is the report, under 3,000 characters. Commit BEFORE reporting.

```
SHA: <full sha>
Scoped tests: <command> → <result>
Break checks: <rule → test that went red>
Toast tone used for sight: <tone>
Removed: <fareTips and shift tips param: removed | kept because …>
Pitfalls: <each pitfall line: ok / n/a / fixed>
Open questions: <none | list>
```
