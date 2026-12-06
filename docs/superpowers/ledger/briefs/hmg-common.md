# Common rules (every hmg worker)

- Work only in your own worktree, with absolute paths. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows your base SHA.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- Commit on your branch BEFORE reporting. Do not push. `git commit` in a worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- Never pipe a test command into `rg`/`tail` before `&& git commit`.
- Never read or print `.env` files or env output. Key names only.
- If a command is denied, stop and report. Stay in your fence. If you need a change outside it, stop and report what and why. Questions go to the lead only.
- No new dependencies. No code comments (code should read on its own). No tests for constants, catalogs, zod schemas or external libraries. Test behaviour, with valid, edge and error cases. Spec descriptions are at most 40 characters; context descriptions start with "when", "with" or "without". No alias methods. Remove code your change leaves dead.
- The client vitest environment is node: no DOM and no canvas. Behaviour that must be tested lives in a pure function.
- When you change a signature, `rg` its callers, tests included (`rg`, never `grep`).
- `client/src/play/match.ts`, `client/src/ui/hud.ts` and `client/src/styles.css` are edited by other workers in parallel. Touch only the lines your brief names; do not reformat or reorder anything else in them.
- After your tests pass, break each new rule once and note which test went red.
- Every search, loop and retry has an explicit bound. Fix until the done check passes, at most 3 attempts, then report.
- Do not edit anything under `docs/`. A docs worker runs after the merge.
- Use your own session's Co-Authored-By line.
- Done check, all in the foreground from the worktree root:
  - `npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project <client|server|shared> <your test files>`
  - `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck`
  - `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint`
- Your final reply is the report, under 2,500 characters, open questions first:

```
Open questions: <none | list>
SHA: <full sha>
Files: <list>
Scoped tests: <commands> → <results>
Mutation check: <rule → test that went red>
Pitfalls: <each ledger pitfall: ok / n/a / fixed>
```
