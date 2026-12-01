# Common rules for every ads worker

- Your workspace is the worktree named in your brief. Stay there even if a system note names another directory; those notes belong to the lead. Absolute paths only.
- First confirm `git log -1` shows base 775feb2597b39f844fc3183b3be211c0a12a382f.
- Read first: `CLAUDE.md`, the spec `docs/superpowers/specs/2026-12-01-advertising-design.md` (Project 1 + "Which maps get slots"), the contract `shared/src/ads.ts`, `AdSlot` in `shared/src/city.ts`, and the ledger pitfalls in `docs/superpowers/ledger/ads.md`.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run.
- Do NOT commit. The sandbox blocks git writes in worktrees; the lead commits. Leave your changes in the working tree.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output (.env, `labs env`).
- Stay in your fence. If you need a change outside it, stop and report. No new dependencies.
- Every search, loop and retry has an explicit bound.
- Code style: no comments in code (docs explain); match surrounding style; prettier + eslint clean, zero warnings.
- Tests: behaviour, not implementation; no tests for constants/catalogs. Describe strings start "when/with/without" for contexts, it() text ≤ 40 chars. After tests pass, break each new rule once and note which test went red.
- npm: prefix `npm_config_cache=$TMPDIR/npm-cache`. `tsx` can't open its IPC pipe in the sandbox: use `node --import tsx`.
- Final reply is the report, under 3,000 characters:
  ```
  Files: <list>
  Scoped tests: <command> → <result>
  Red-first: <rule → test that went red>
  Pitfalls: <each ledger pitfall: ok / n/a>
  Open questions: <none | list>
  ```
