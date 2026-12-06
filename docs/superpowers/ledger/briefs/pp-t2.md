# T2 — passport: server game (load at hello, cab state, drop-off, outcome, welcome)

Read `docs/superpowers/ledger/briefs/pp-common.md` first: its rules, pitfalls, contract summary and report template all apply.

## Read first

- `docs/superpowers/specs/2026-12-06-passport-design.md` — Rules 1–8, Protocol, Server.
- `shared/src/passport.ts` (the pure rule you call) and its test.
- `server/src/http/gameSocket.ts` `hello` (the loadout is awaited there; the profile is built after it).
- `server/src/game/cab.ts` (`CabProfile`, `Cab`), `server/src/game/simulation.ts`: `join`, `resume`, `beginShift`, `tryDropoff`, `checkMission` (reference for coins that go to `cab.wallet` and skip `stats.coins`), `bank` (builds `ShiftOutcome`), and every place a cab leaves a world.
- `server/src/game/world.ts` `add` (builds `welcome` for first join and resume).
- `server/src/game/host/` — the profile crosses to a worker by structured clone; `ShiftOutcome` crosses back the same way. Plain arrays and Maps survive; keep `CabProfile.passport` and `ShiftOutcome.stamps` as plain arrays of `StampView`.
- `server/src/test/fixtures.ts`, `server/src/test/simulation.ts`, `server/src/game/passengers.test.ts` — test style and helpers.

## What to build

Today the base compiles with inert defaults: the profile's `passport` is always `null`, the `dropoff` event always carries `stamp: null, stampCoins: 0`, the outcome's `stamps` is always `[]`, `welcome.passport` is always `null`. Make them real.

1. **Load at hello** (`gameSocket.ts`). For a public join (`message.party === undefined`) load `this.deps.passport.load(player.id, message.city)` and put the result on the profile. For a party join the profile's `passport` is `null` and `load` is not called. A rejected `load` must not fail the join: log it through the logger this file already uses and join with `passport: []`. Keep the existing "phase changed while awaiting" guard correct after the new await (load it alongside the loadout rather than adding a second sequential wait if that keeps the guard simple).
2. **Cab state** (`cab.ts`, `simulation.ts`). `Cab` gains `passport: Map<string, boolean> | null` (landmark id → gold) and `stamps: Map<string, boolean>` (landmarks stamped or upgraded during the current shift → their gold state now).
   - `join`: `passport` is a Map built from `profile.passport`, or `null` when `profile.passport` is `null`, when `profile.bot`, or when the simulation has `options.party`. A cab with `passport === null` never stamps.
   - `beginShift` clears `stamps`. It must NOT touch `passport`: the passport lives as long as the cab (across shifts and across a resume inside the grace period).
   - `resume` keeps the cab, so it keeps its passport; the profile passed on a resume (freshly loaded from the database, possibly older than the cab's state) must not replace it.
3. **Page.** Compute once per simulation: `passportPage(city.data.landmarks, city.dropoffs)`.
4. **Drop-off** (`tryDropoff`). The base already captures the delivered landmark index for the event's `landmark` field. After the fare is rated and paid, when `cab.passport` is not null: call `stampLandmark(cab.passport, page, <landmark id>, rating === "speedy")`. When it returns a stamp: add `coins` to `cab.wallet` (not `stats.coins`, not `cab.money`), record `cab.stamps.set(id, <gold state now>)`, and put `stamp` and `stampCoins` on the event. Every paid drop-off counts: Slow ones, each leg of a group fare (each leg has its own landmark), and a poached passenger delivered by the poacher (it stamps the deliverer's passport). A failed fare and a stolen fare never reach `tryDropoff`'s pay path and so never stamp: keep it that way.
5. **Outcome** (`bank`). `stamps` = the cab's per-shift map as `StampView[]`. Check every path that ends a human's shift or removes the cab (shift clock at zero, leaving, disconnect past the grace period, world shutdown): wherever `walletEarned` reaches a `ShiftOutcome` today, the stamps of that shift must reach it too. If there is a path where a human's wallet coins are dropped today, the stamps may be dropped with them; say so in the report rather than changing it.
6. **Welcome** (`world.ts`). `passport` is read from the cab: `null` when `cab.passport` is null, else its entries as `StampView[]`. On a resume this is the cab's current state, including stamps earned before the disconnect.
7. The shift's `walletEarned` in the `shiftOver` event and in the outcome includes the stamp coins (it is `cab.wallet`); no new field.

## Edge cases to handle and test

- Human, public world: first delivery to a landmark → event `stamp: "stamp"`, `stampCoins: 10`, wallet +10, `stats.coins` unchanged, `cab.money` changed only by the fare.
- Speedy first delivery → `"gold"`, 20. Second delivery to the same landmark, not speedy → `stamp: null`, 0, wallet unchanged. Stamped earlier, now speedy → `"gold"`, 10.
- A profile that arrives with a stamp already held → delivering there again pays nothing.
- Bot → never stamps (`stamp: null`), even if a test hands it a non-null profile passport.
- Party world → never stamps, `welcome.passport` is `null`.
- Group fare: each leg stamps its own landmark; the event's `stamp` belongs to the leg just delivered.
- A landmark without a drop-off point cannot be a destination; do not add handling for it beyond what `stampLandmark` does.
- The passport survives the next shift (`startShift`): a stamp from shift 1 is not paid again in shift 2, and shift 2's outcome does not list it again.
- The passport survives a resume: `welcome.passport` after a resume lists the stamp earned before the disconnect.
- Outcome: `stamps` lists exactly the landmarks stamped or upgraded in that shift, with `gold` as it stands at shift end (stamped then made gold in one shift → one entry, `gold: true`).
- `hello` with a failing `PassportSource.load` → the player still joins, `welcome.passport` is `[]`. `hello` for a party → `load` not called.
- Page bonus through the real path: a small test city (or the existing test runtime with every other landmark pre-stamped via the profile) where one delivery completes the page → `stampCoins` includes 150.

## Tests

Put simulation cases in a new `server/src/game/passport.test.ts` (use the helpers in `server/src/test/`; extend `profileFor` in `server/src/test/fixtures.ts` with an optional passport instead of copying it). Add the hello cases to `server/src/http/gameSocket.test.ts` and the welcome/resume cases to `server/src/game/world.test.ts`. Do not re-test `stampLandmark`'s table (it is covered in `shared`); test that the simulation wires it correctly. After the tests pass, break each numbered rule above once and list which test went red.

## Fence

Edit: `server/src/http/gameSocket.ts`, `server/src/http/gameSocket.test.ts`, `server/src/game/cab.ts`, `server/src/game/simulation.ts`, `server/src/game/world.ts`, `server/src/game/world.test.ts`, `server/src/test/fixtures.ts`, `server/src/test/simulation.ts`, other `server/src/game/*.test.ts` files only where a new required `Cab` field breaks a literal. Create: `server/src/game/passport.test.ts`.
Do NOT touch `server/src/app.ts`, anything under `server/src/db/`, `server/migrations/`, `server/src/auth/`, `shared/`, `client/` or docs: other workers own them. `app.ts` passes a stub `PassportSource` for now; another task replaces it. If you need a change to `shared/src/passport.ts` or the protocol, stop and report.

## Done check

```sh
timeout 600 npx tsc -p shared --noEmit && timeout 600 npx tsc -p server --noEmit
timeout 600 npx eslint server shared
timeout 600 npx prettier --check server shared
timeout 600 npx vitest run --project server
```

(If `--project server` is not a valid project name, run `npx vitest run server/src`.)
