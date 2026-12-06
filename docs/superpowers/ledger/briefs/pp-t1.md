# T1 — passport: shared rule, contracts, compile-through

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/feat/passport`, branch `feat/passport`. Base: the commit whose subject is `Add the passport ledger and T1 brief` (confirm with `git log -1`).
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Report as soon as the done check passes. Commit BEFORE reporting. Commit on `feat/passport`, do not push.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output (.env). Never put `.env` in a command.
- Stay in the fence. If you need a change outside it, stop and ask the lead.
- Every search, loop and retry has an explicit bound.
- Your final reply is the report. Keep it under 3,000 characters.
- Use your own session's Co-Authored-By line.
- No new dependencies.

## Read first

- `docs/superpowers/specs/2026-12-06-passport-design.md` — sections Rules and Protocol.
- `shared/src/passengers.ts` and `shared/src/passengers.test.ts` — style reference for a shared rule module and its test.
- `shared/src/shopApi.ts` and how `shared/src/index.ts` exports it — style for the API types file.
- `client/src/game/passengerCopy.ts` + its test — style for a pure client module.

## What this task is

It lands the pure rule and every type the later tasks build on, and makes the whole repo compile with inert defaults. It adds NO behaviour to the server or the client: no stamp is ever awarded after this task. Later tasks (T2 server, T3 database, T4–T6 client) replace the defaults.

## Exact API

### `shared/src/passport.ts` (new; add `export * from "./passport.ts";` to `shared/src/index.ts`)

```ts
export const PASSPORT = {
  stampCoins: 10,
  goldCoins: 10,
  pageCoins: 150,
  goldPageCoins: 300,
} as const;

export interface StampView {
  landmark: string;
  gold: boolean;
}

export type StampKind = "stamp" | "gold";

export interface StampResult {
  stamp: StampKind | null;
  coins: number;
}

/** Ids of the landmarks that have a drop-off point, in `landmarks` order. `dropoffs[i]` belongs to `landmarks[i]`. */
export function passportPage(
  landmarks: readonly { id: string }[],
  dropoffs: readonly (unknown | null)[],
): string[];

/** Applies one paid drop-off to `passport` (landmark id → gold) and returns what it earned. Mutates `passport`. */
export function stampLandmark(
  passport: Map<string, boolean>,
  page: readonly string[],
  landmark: string,
  speedy: boolean,
): StampResult;
```

Rules for `passportPage`: keep `landmarks[i].id` when `dropoffs[i] !== null && dropoffs[i] !== undefined`. A `dropoffs` array shorter than `landmarks` drops the rest.

Rules for `stampLandmark`, in this order:

1. `landmark` is not in `page` → return `{ stamp: null, coins: 0 }`, `passport` unchanged.
2. `landmark` not in `passport`: set `passport.set(landmark, speedy)`. `stamp` is `"gold"` when `speedy`, else `"stamp"`. `coins = stampCoins`, plus `goldCoins` when `speedy`.
3. `landmark` in `passport` with value `false` and `speedy`: set it to `true`. `stamp = "gold"`, `coins = goldCoins`.
4. Otherwise (already gold, or stamped and not speedy) → `{ stamp: null, coins: 0 }`, unchanged.
5. Page bonuses, only when rule 2 or 3 applied, counted over the ids in `page` only (ids in `passport` that are not in `page` are ignored):
   - rule 2 applied and every id in `page` is now in `passport` → `coins += pageCoins`.
   - the landmark became gold in this call (rule 2 with `speedy`, or rule 3) and every id in `page` now has value `true` → `coins += goldPageCoins`.
   - both can apply in one call (a one-landmark page, speedy: 10 + 10 + 150 + 300 = 470).

Check your implementation against these cases (page `["a","b"]`):

| passport before   | landmark | speedy | result                               | passport after            |
| ----------------- | -------- | ------ | ------------------------------------ | ------------------------- |
| empty             | `a`      | false  | `stamp`, 10                          | a:false                   |
| empty             | `a`      | true   | `gold`, 20                           | a:true                    |
| a:false           | `a`      | false  | null, 0                              | a:false                   |
| a:false           | `a`      | true   | `gold`, 10                           | a:true                    |
| a:true            | `a`      | true   | null, 0                              | a:true                    |
| a:true            | `a`      | false  | null, 0                              | a:true (never downgraded) |
| a:false           | `b`      | false  | `stamp`, 10 + 150 = 160              | a:false, b:false          |
| a:true            | `b`      | true   | `gold`, 10 + 10 + 150 + 300 = 470    | a:true, b:true            |
| a:true, b:false   | `b`      | true   | `gold`, 10 + 300 = 310               | both true                 |
| a:false, b:false  | `b`      | true   | `gold`, 10 (a is not gold, no bonus) | a:false, b:true           |
| a:false, old:true | `b`      | false  | `stamp`, 160 (`old` ignored)         | adds b:false              |
| empty             | `zzz`    | true   | null, 0                              | empty                     |

### `shared/src/passportApi.ts` (new; export it from the index the same way `shopApi.ts` is)

```ts
import type { CityId } from "./constants.ts"; // import CityId from wherever shopApi/other shared files import it

export interface PassportStamp {
  landmark: string;
  name: string;
  /** null = not stamped */
  gold: boolean | null;
}

export interface PassportResponse {
  city: CityId;
  total: number;
  stamps: PassportStamp[];
}
```

### `shared/src/protocol.ts`

- `WelcomeMessage` gains `passport: StampView[] | null;` (after `ads`).
- The `dropoff` member of `GameEvent` gains `stamp: StampKind | null;` and `stampCoins: number;` (after `next`).
- If the file has any encoder/decoder or zod schema for server→client events or the welcome message, carry the new fields through unchanged. (Client→server zod schemas are not affected.)

### `server/src/game/progress.ts`

```ts
// ShiftOutcome gains, after `metrics`:
stamps: StampView[];

export interface PassportSource {
  /** Stamps `ownerId` holds in `city`. Guests included. */
  load(ownerId: string, city: CityId): Promise<StampView[]>;
}
```

### `server/src/game/cab.ts`

`CabProfile` gains `passport: StampView[] | null;` (after `loadout`). Do not add anything to `Cab`.

### `server/src/http/gameSocket.ts`

`GameSocketDeps` gains `passport: PassportSource;` (after `loadouts`). In `hello`, the profile literal gets `passport: null`. Do not call `load` (T2 does).

### `server/src/app.ts`

Pass `passport: { load: () => Promise.resolve([]) }` in the `registerGameSocket` deps (T3 replaces it with the repository).

### `client/src/game/passport.ts` (new)

```ts
import type { StampKind, StampView } from "@taxiworld/shared";

export class Passport {
  /** `page`: landmark ids in page order. `stamps`: what the server sent; ids not on the page are ignored. */
  constructor(page: readonly string[], stamps: readonly StampView[]);
  /** page.length */
  readonly total: number;
  /** page landmarks that are stamped (gold ones included) */
  get stamped(): number;
  /** page landmarks that are gold */
  get gold(): number;
  /** true when `landmark` is on the page and not stamped. false for ids not on the page. */
  isMissing(landmark: string): boolean;
  /** "stamp": mark stamped, keep gold if it already was. "gold": mark stamped and gold. Ids not on the page are ignored. */
  apply(landmark: string, kind: StampKind): void;
}
```

### `client/src/play/match.ts`

Add ONE field to the `Match` class, next to its other state fields, and nothing else: `passport: Passport | null = null;` (not `private`, later tasks in other files read it; if lint demands a member-accessibility keyword follow the file's convention). If lint flags it as unused-never-assigned, it is still fine as a public field; do not add a setter.

## Compile-through (inert defaults)

Typecheck will list every site. Expected ones:

- `server/src/game/simulation.ts`: the bot profile literal in `addBot` → `passport: null`; the `dropoff` event pushed in `tryDropoff` → `stamp: null, stampCoins: 0`; the `ShiftOutcome` literal in `bank` → `stamps: []`.
- `server/src/game/world.ts`: the `welcome` literal → `passport: null`.
- `server/src/test/fixtures.ts` `profileFor` → `passport: null`.
- `ShiftOutcome` literals in tests (`server/src/db/shiftSink.test.ts`, `server/src/http/api.test.ts`, `server/src/http/wallet.test.ts`, `server/src/game/adBonusStore.test.ts`, `server/src/game/world.test.ts`, `server/src/game/rounds.test.ts`) → `stamps: []`.
- Full `welcome` assertion in `server/src/game/world.test.ts` → `passport: null`.
- `dropoff` event literals/assertions in `server/src/game/passengers.test.ts`, `server/src/game/simulation.test.ts`: add `stamp: null, stampCoins: 0` only where the test asserts or builds the whole event (a `toEqual` on the full object, or a typed literal). Leave `toMatchObject` / partial assertions alone.
- Anything in `client/src` (for example `client/src/dev/cameraFx.ts`) that builds a full `dropoff` event or `WelcomeMessage` literal → the same inert values.

Use exactly these inert values. Do not change any assertion's meaning, do not delete or weaken a test.

## Tests

- `shared/src/passport.test.ts`: `passportPage` (null and undefined drop-offs skipped, order kept, short `dropoffs`), and `stampLandmark` with every row of the table above (use `it.each` or separate cases; assert result AND the map after).
- `client/src/game/passport.test.ts`: `Passport` — counts from the constructor, ids off the page ignored (constructor and `apply`), `isMissing` for missing / stamped / gold / off-page, `apply("stamp")` on a gold landmark keeps gold, `apply("gold")` on a missing landmark makes it stamped and gold.
- Do NOT test the `PASSPORT` constant values on their own, the API types, or the protocol types.
- Context descriptions start with "when" / "with" / "without"; test names at most 40 characters.
- After the tests pass, break each rule of `stampLandmark` once (rules 1–5, both bonuses) and each `Passport` method once, and list in the report which test went red for each. Restore the code after each break.

## Pitfalls

- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox.
- No tests for constants, zod schemas or config. Test behaviour.
- No code comments explaining why. The two doc comments in the API block above may stay as written; add no others.
- `GameEvent` is discriminated by `kind`.
- A stamp is keyed by landmark id (string), never by landmark index.
- Client tests run in the node environment: no DOM.
- Never pipe a test or lint command into another command before `git commit`: the pipe hides the failure.

## Fence

You may create: `shared/src/passport.ts`, `shared/src/passport.test.ts`, `shared/src/passportApi.ts`, `client/src/game/passport.ts`, `client/src/game/passport.test.ts`.
You may edit: `shared/src/index.ts`, `shared/src/protocol.ts`, `server/src/game/progress.ts`, `server/src/game/cab.ts`, `server/src/http/gameSocket.ts`, `server/src/app.ts`, `client/src/play/match.ts` (the one field and its import only), and the compile-through sites listed above (inert values only). Any other file the typechecker forces: inert values only, and name it in the report.

## Done check (all must pass; fix until they do, at most 3 attempts each)

```sh
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/feat/passport
timeout 600 npm_config_cache=$TMPDIR/npm-cache npm run typecheck
timeout 600 npx eslint .
timeout 600 npx prettier --check .
timeout 600 npx vitest run shared/src/passport.test.ts client/src/game/passport.test.ts server/src/game/world.test.ts server/src/game/passengers.test.ts server/src/game/simulation.test.ts server/src/db/shiftSink.test.ts
```

If `timeout` is not found, use `gtimeout`; if neither exists run the command plainly in the foreground.

## Report (your final reply, nothing else)

```
SHA: <full sha>
Scoped tests: <command> → <result>
Break checks: <rule/method → test that went red>, one line each
Files outside the listed fence touched by compile-through: <none | list>
Pitfalls: <each pitfall line: ok / n/a / fixed>
Open questions: <none | list>
```
