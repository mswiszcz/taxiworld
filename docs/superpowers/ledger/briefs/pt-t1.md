# Brief T1: passenger types — shared contract and compile-through

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pt-t1`, branch `pt-t1`, base SHA given in your prompt.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1 --format=%H` shows the base SHA.

## Read first

- `docs/superpowers/specs/2026-12-06-passenger-types-design.md`, sections "Shared contract" and "Protocol". They are the contract; copy names, values and strings from there exactly.
- `shared/src/protocol.ts` (whole file), `shared/src/protocol.test.ts`, `shared/src/constants.ts` lines 1–70, `shared/src/index.ts`.
- Style reference for a small shared module with a test: `shared/src/economy.ts` and `shared/src/economy.test.ts`.

## What to build

### 1. `shared/src/passengers.ts` (new) and its export from `shared/src/index.ts`

Exactly the constants, types and two functions in the spec's "Shared contract" code block. `PASSENGER_KINDS` is `Object.keys(PASSENGERS) as PassengerKind[]`.

`pickPassenger(roll)`:

- total = sum of every `share`.
- Walk `PASSENGER_KINDS` in order, adding `share / total` to a running sum; return the first kind whose running sum is greater than `roll`.
- `roll < 0`, `roll >= 1` or `NaN` returns `"regular"`.
- Examples with the spec's shares (44, 12, 12, 10, 8, 8, 6): `0` → regular, `0.4399` → regular, `0.44` → impatient, `0.5599` → impatient, `0.56` → thrill, `0.68` → nervous, `0.78` → group, `0.86` → tourist, `0.94` → vip, `0.9999` → vip, `1` → regular, `-0.1` → regular, `NaN` → regular. Guard against floating-point drift so these exact examples hold (compare against cumulative integer shares: `roll * total < cumulativeShare`).

`baseFare(distance)` returns `FARE_BASE + distance * FARE_PER_METER`.

### 2. `shared/src/protocol.ts`

Apply every bullet of the spec's "Protocol" section except the last one (`eventVisible` is server work, not yours):

- `CustomerView`: add `passenger: PassengerKind`, `stops: number`.
- `CustomerTuple`: the 5-or-7 union. `encodeCustomer` emits 5 elements when `passenger === "regular" && stops === 1`, else 7 with `PASSENGER_KINDS.indexOf(passenger)` and `stops`. `decodeSnapshot` maps a missing or unknown passenger index to `"regular"` and missing stops to `1`.
- `CarView`: add `vip: boolean`. `CAR_FLAGS.vip = 32`; set it in `encodeCar`, read it in `decodeCar`.
- `SelfState.fare`: add `passenger: PassengerKind`, `bonus: number`, `stopsLeft: number`. `encodeSelf` rounds `bonus` with the existing `cm`.
- `GameEvent`: `pickup` gains `passenger: PassengerKind; stops: number`. `dropoff` gains `passenger: PassengerKind; tips: number; bonus: number; stopsLeft: number; next: number | null`. Add `{ kind: "scare"; net: number; bonus: number }` and `{ kind: "sight"; net: number; landmark: number; amount: number; bonus: number }`.

### 3. Compile-through (no behaviour change)

After step 2 the server and client no longer typecheck. Make every workspace typecheck again by supplying the "regular" value at each place that builds one of the changed shapes. Use exactly these values and nothing cleverer; a later task replaces them with real logic:

| Shape            | Values                                                                              |
| ---------------- | ----------------------------------------------------------------------------------- |
| `CustomerView`   | `passenger: "regular"`, `stops: 1`                                                  |
| `CarView`        | `vip: false`                                                                        |
| `SelfState.fare` | `passenger: "regular"`, `bonus: 0`, `stopsLeft: 0`                                  |
| `pickup` event   | `passenger: "regular"`, `stops: 1`                                                  |
| `dropoff` event  | `passenger: "regular"`, `tips: fare.tips`, `bonus: 0`, `stopsLeft: 0`, `next: null` |

For the `dropoff` event in `server/src/game/simulation.ts` `tryDropoff`, read `fare.tips` before `endFare` clears the fare (the local `fare` constant already holds it).

Known places (find the rest with `npm run typecheck`; there may be more):

- Server: `server/src/game/customers.ts` `view()`, `server/src/game/simulation.ts` (`selfState`, the `pickup` push in `handleFares`, the `dropoff` push in `tryDropoff`, wherever a `CarView` object is built), `server/src/game/snapshots.ts` if it builds any of them.
- Tests with exact shape matches: `server/src/game/simulation.test.ts` (around lines 412, 452, 467), `server/src/game/poaching.test.ts` (around 133), `shared/src/protocol.test.ts` (28, 63), `client/src/net/worldModel.test.ts` (13, 36), `client/src/render/worldView.test.ts` (60), `client/src/game/navigation.test.ts` (29).
- Dev stage: `client/src/dev/cameraActors.ts` (around 118).
- Any client code or fixture that builds a `CarView`, `CustomerView`, `SelfState` or a `dropoff`/`pickup` event literal.

Do not add any passenger behaviour to the server or client. Do not touch `client/src/game/presentation.ts` logic, `client/src/ui/**`, `client/src/render/**` non-test files or `client/src/play/**` beyond what a type error forces; if a type error forces a change there, make the smallest one and list it in your report.

## Tests

In `shared/src/passengers.test.ts`:

- `pickPassenger` returns the kind for each example roll listed above (table-driven, one `it.each`).
- over 10,000 evenly spaced rolls (`i / 10000`), the count per kind equals `share * 100` for every kind.

In `shared/src/protocol.test.ts` (extend the existing snapshot round-trip tests in their style):

- a regular one-stop customer encodes to a 5-element tuple and decodes back to `passenger: "regular"`, `stops: 1`.
- a `group` customer with `stops: 3` encodes to 7 elements and round-trips.
- a tuple whose passenger index is out of range (for example `99`) decodes to `"regular"`.
- a car with `vip: true` round-trips, and `vip: false` round-trips.

Do NOT test: constant values, `baseFare`, type shapes.

After the tests pass, break each new rule once (the `roll >= 1` guard, the 5-tuple shortcut, the unknown-index fallback, the vip flag bit) and note in the report which test went red for each. Restore the code afterwards.

## Pitfalls

- Never symlink `node_modules`; it is already cloned into the worktree.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- No code comments explaining why (the two JSDoc lines in the spec's code block are not wanted in the code either). Never put `.env` in a command.
- `GameEvent` is discriminated by `kind`; the passenger kind field is always named `passenger`.
- Do not weaken or delete an existing assertion to make a test pass; add the new fields to the expected value.
- No new dependencies.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output.
- Stay in the fence. If you need a change outside it, stop and ask the lead.
- Every search, loop and retry has an explicit bound.
- Use your own session's Co-Authored-By line.

## Fence

- `shared/src/passengers.ts`, `shared/src/passengers.test.ts`, `shared/src/index.ts`, `shared/src/protocol.ts`, `shared/src/protocol.test.ts`.
- Compile-through edits only (the values table above) in `server/src/**` and `client/src/**`.
- Nothing under `docs/`.

Commit on your branch `pt-t1` with an imperative subject of at most 72 characters. Do not push.

## Done check

Run from the worktree root, each in the foreground:

```
timeout 600 npm run typecheck
timeout 600 npx eslint shared server client
timeout 600 npx prettier --check shared server client
timeout 600 npx vitest run --project shared
timeout 600 npx vitest run --project server server/src/game/simulation.test.ts server/src/game/poaching.test.ts server/src/game/customers.test.ts
timeout 600 npx vitest run --project client client/src/net client/src/render/worldView.test.ts client/src/game
```

Zero errors and zero warnings. Fix until it passes, at most 3 attempts per failure; then report what is still red with its output.

## Report

Your final reply is the report, under 3,000 characters. Commit BEFORE reporting.

```
SHA: <full sha>
Scoped tests: <command> → <result>   (one line per done-check command)
Break checks: <rule broken → test that went red>   (four lines)
Compile-through edits: <path:line list>
Pitfalls: <each pitfall line: ok / n/a / fixed>
Open questions: <none | list>
```
