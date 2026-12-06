# Shortcuts — common brief (every worker reads this first)

Spec: `docs/superpowers/specs/2026-12-06-shortcuts-design.md`. Feasibility facts with file:line evidence and coordinates: `docs/superpowers/ledger/briefs/sc-recon.md` (written at an older commit; line numbers may have moved, `rg` for the symbol).

## Workspace rules

- Your workspace is the worktree named in your prompt. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1` shows the base SHA from your prompt.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run.
- Use `node_modules/.bin/<tool>` directly (`npx` tries the network). Do not install dependencies; no new dependencies.
- `git add`/`git commit` in this worktree needs the Bash sandbox off (`dangerouslyDisableSandbox: true`). Database-backed vitest files need it off too. Never amend, never `git reset --hard`, never push. Commit on your branch BEFORE reporting; end the commit message with your own session's Co-Authored-By line.
- Never read or print any env file (names starting `.env`) or secrets. If a command is denied, stop and report.
- `trash`, not `rm`. `rg`, not `grep`. Temp files under `$TMPDIR`.
- Stay in your fence. If you need a change outside it, stop and say so in the report.
- The machine is under heavy load from other sessions: whole-suite runs time out. Run the scoped done check from your brief with `--maxWorkers=4`.

## Code rules

- No code comments. No alias methods, no speculative options or flags, no dead code.
- Tests: behaviour, not implementation; descriptions start `when`/`with`/`without` in contexts; spec names at most 40 characters; factories, seeded randomness; no tests for constants, types or config. After the tests pass, break each new rule once and list which test went red.
- World: metres, `x` east, `y` north; heading radians, 0 = east, counter-clockwise.

## Contract (already on your base, do not change)

```ts
// shared/src/city.ts
export interface Road { /* … */ parapets?: false }
export interface ShortcutGate { left: Vec2; right: Vec2 }
export interface Shortcut {
  id: string;          // "jubilee-dash"
  name: string;        // "Jubilee Dash"
  path: Vec2[];        // centre line, end to end
  gates: ShortcutGate[]; // first and last are end gates; any between are checkpoints in path order
  maxSeconds: number;
  noSmash?: true;
}
export interface CityData { /* … */ shortcuts?: Shortcut[] }   // absent in districts and school levels

// shared/src/school.ts
export function crossesGate(previous: Point, car: Point, gate: LessonGate): boolean  // works for ShortcutGate

// shared/src/constants.ts
TIPS.shortcut = { label: "Shortcut", amount: 4 }

// shared/src/protocol.ts, tip event
{ kind: "tip"; net: number; tip: TipKind; amount: number; combo: number; shortcut?: string }  // shortcut = Shortcut.id
```

## Report (final reply, under 3,000 characters)

```
SHA: <full sha>
Scoped tests: <command> → <result with counts>
Break checks: <rule → test that went red>
Files outside the fence touched: <none | list with reason>
Open questions / things that look wrong: <none | list>
```
