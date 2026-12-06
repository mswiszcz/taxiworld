# Brief T2: passenger types — server rules

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pt-t2`, branch `pt-t2`, base SHA given in your prompt.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1 --format=%H` shows the base SHA.

## Read first

- `docs/superpowers/specs/2026-12-06-passenger-types-design.md`, whole file. "Server rules" 1–15 and the last bullet of "Protocol" (`eventVisible`) are your task. The shared contract (`shared/src/passengers.ts`, protocol fields) is already merged on your base; the server currently fills every new field with the "regular" placeholder values. Replace those placeholders with real logic.
- `server/src/game/customers.ts`, `cab.ts`, `tips.ts`, `poaching.ts`, `fareTime.ts`, `bots.ts`, `snapshots.ts` (`eventVisible`, lines ~39–48).
- `server/src/game/simulation.ts`: `step` (tick order), `smash`, `splash`, `collide`, `poach`, `pigeonStrike`, `observeTips`, `rewardTip`, `handleFares`, `fareTimeFor`, `tryDropoff`, `runClocks`, `endFare`, `selfState`, and where `CarView` is built.
- Tests for style and fixtures: `server/src/game/simulation.test.ts` (pickup/drop-off cases around 391–470), `stunts.test.ts`, `poaching.test.ts`, `customers.test.ts`, `bots.test.ts`, `server/src/test/fixtures.ts` (`seededRandom`).
- `docs/architecture/Game Rules.md` sections Customers, Fare timer, Dropoff, Poaching, Tips for the current rules.

## Design constraints

- `simulation.ts` is already 1,180 lines. Put the per-kind fare rules (opening a fare from a customer, tip factor, scare, sight, settle/pay, next leg) in a new pure module `server/src/game/fares.ts` with its own `fares.test.ts`; `simulation.ts` calls it and owns events, stats and clocks. Keep group-leg selection inside `customers.ts`.
- `canBePoached` and `ramPoaches` in `poaching.ts` read `POACH` directly; make the threshold and immunity depend on the victim's fare (rule 13) there, not at the call sites. `pigeonStrike` and `bots.ts` call `canBePoached` and must get the VIP immunity for free.
- Known traps found in review of the spec:
  1. A ram poach runs inside `collide()` before `observeTips`, so the victim's fare can be null by the time scares and tips are evaluated. `observeTips` also uses `cab.fare!` unguarded. No scare, no tip, no crash on that tick.
  2. `TipTracker.observe` calls `pay()` itself, which advances the combo. For `tipFactor` 0 pass `carryingFare: false` and gate the `smash` path; do not scale an already-paid award to 0.
  3. For `tipFactor` 2 the multiplied amount must be the one that reaches `fare.tips`, the `tip` event and `rewardTip` (`stats.tipMoney`).
  4. `Fare` has no previous drop-off point; the next leg's timer starts from `options.city.dropoffs[previous destinationIndex]`.
  5. Adding `random()` calls in `spawnAt` changes the random sequence of seeded tests in `customers.test.ts`. If an existing test breaks only because the sequence moved, fix the test's setup, never weaken its assertion. Keep the number of extra `random()` calls for a non-group spawn at exactly one (the kind roll).
  6. 11 % of London spawn points sit within the tourist radius of a landmark: rule 8's "mark seen at pickup without paying" is required.
  7. A bot's `Goal` of kind `dropoff` has no destination index and `goalValid` only checks `cab.fare !== null` (`bots.ts` ~40, ~87, ~106).

## Rules that need care (in addition to the spec)

- A group customer released by a poach with zero later legs left stays `passenger: "group"` with `stops` 1; its last drop-off still pays the group bonus `GROUP.bonusPerStop * stops`, where `stops` is the count at that pickup.
- `Fare.stops` is fixed at pickup; `stopsLeft` is `later.length`.
- The time bonus factor for groups applies to the value added to `cab.timeLeft` and to the `timeBonus` sent in the event (same number).
- Event field `dropoff.tips` and `dropoff.bonus` are the amounts included before the overtime cut.
- Timer at pickup: round nothing; `timeLimit` is a float as today.
- Bots take every kind, as today. No bot-specific behaviour beyond rule 15.
- No persistence, leaderboard, challenge or client changes.

## Tests

Seed every random source. Prefer driving the real `Simulation` through its public surface for lifecycle rules (at least one test per kind goes through real pickup → drop-off), and unit-test `fares.ts` and the pool for the arithmetic and edge cases. Find out how existing tests place a customer and a cab; if you need a seam to force a passenger kind, prefer injecting the `random` function or building the `CustomerPool`/customer directly over adding test-only production code.

Cases (minimum):

1. Spawn: with a seeded random, kinds follow `pickPassenger`; a group gets 2 or 3 stops, later legs are distinct landmarks within the 150–700 m band of the previous drop-off; a city where no later leg fits yields `regular`; group colour uses the total distance; `view()` sends `passenger` and `stops`.
2. Impatient: timer is 0.7 × the regular timer for the same trip; pay is `roundCents(baseFare × 2.5 + tips)`.
3. Thrill: a tip pays double; the event amount, `fare.tips` and `stats.tipMoney` agree; a Poach tip is not doubled.
4. Nervous: no tip event, combo and nitro unchanged after a stunt and after a smash; calm bonus starts at the base fare; each of the five scare sources (traffic contact, cab contact, wall hit, splash, long landing) removes a quarter and emits `scare`; two scares inside 1.5 s count once; the bonus floors at 0 and stops emitting; a clean ride pays `2 × base`; timer × 1.2.
5. Tourist: timer × 1.6; a landmark in range at pickup is not paid; passing a landmark pays once; the destination landmark never pays; the fifth sight is not paid; the bonus is paid at drop-off and lost on failure.
6. Group: first drop-off pays leg 1, keeps the fare, switches destination, resets `tips`, gives a fresh timer from the routed distance between the two drop-off points, keeps the combo, emits `dropoff` with `stopsLeft` and `next`; `stats.fares` rises only at the last; the last drop-off pays the group bonus; time bonus is halved on every leg; failing on leg 2 loses the rest; in shared-clock overtime a drop-off ends the fare with no group bonus.
7. Poach: the released customer keeps kind and remaining legs, with `stops` and colour for what is left; a re-picked nervous passenger gets a fresh calm bonus; a re-picked impatient passenger keeps the carried timer (no second × 0.7).
8. VIP: a ram at 0.6 × `POACH.minClosingSpeed` steals a VIP and does not steal a regular; immunity ends after 1 s for a VIP and 3 s for a regular; shield still protects a VIP; `CarView.vip` is true only while carrying a VIP; pay is `baseFare × 2`.
9. Events: `scare` and `sight` reach only the owning cab's player through `eventVisible`; `dropoff` still reaches nearby players.
10. Bots: a bot carrying a group drives to the second drop-off after the first (its goal follows the leg).
11. Regular: one existing regular drop-off test asserts the full new `dropoff` event shape.

Do NOT test constants, zod schemas, type shapes or third-party code.

After the tests pass, break each numbered server rule in the spec once (15 rules plus the `eventVisible` rule) and list which test went red. A rule with no red test needs a test.

## Pitfalls

- Never symlink `node_modules`; it is already cloned into the worktree.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox.
- No code comments explaining why. Never put `.env` in a command.
- `GameEvent` is discriminated by `kind`; the passenger kind field is always `passenger`.
- Money stored or sent is rounded with `roundCents`.
- Existing world, simulation, rounds, stunts, poaching and bots tests must keep passing; only add the new event fields to exact-shape expectations.
- No new dependencies. No alias methods. No dead code left behind (the placeholder literals from the previous task must all be gone: `rg -n '"regular"' server/src --glob '!*.test.ts'` should show only real logic).
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report. Never read or print secret files or env output.
- Stay in the fence. If you need a change outside it (for example a shared constant or a protocol field), stop and ask the lead with the exact change you need.
- Every search, loop and retry has an explicit bound.
- Use your own session's Co-Authored-By line.

## Fence

`server/src/game/**` and `server/src/test/fixtures.ts`. Nothing in `shared/`, `client/`, `docs/`.

Commit on `pt-t2` (several commits are fine; imperative subjects of at most 72 characters). Do not push.

## Done check

From the worktree root, foreground:

```
timeout 600 npm run typecheck
timeout 600 npx eslint server shared
timeout 600 npx prettier --check server
timeout 900 npx vitest run --project server
```

Zero errors and zero warnings. Run the server project twice to catch a flake. Fix until it passes, at most 3 attempts per failure; then report what is still red with its output.

## Report

Your final reply is the report, under 3,000 characters. Commit BEFORE reporting.

```
SHA: <full sha>
Scoped tests: <command> → <result>
Break checks: <rule n → test that went red>   (16 lines, terse)
Pitfalls: <each pitfall line: ok / n/a / fixed>
Balance notes: <anything measured that looks off, e.g. landmarks per tourist trip>
Open questions: <none | list>
```
