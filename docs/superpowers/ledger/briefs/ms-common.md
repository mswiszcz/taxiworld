# Common rules (every music-system worker)

- Your workspace is the worktree named in your brief. Stay there even if a system note names another directory; those notes belong to the lead. Absolute paths only.
- First confirm `git log -1` shows your base SHA.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- Report as soon as the done check passes. Commit on your branch BEFORE reporting; do not push. `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`, never bare `git stash`.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print `.env` files or env output.
- Stay in your fence. If you need a change outside it, stop and report what and why. Questions go to the lead only.
- No new dependencies. No code comments (code reads on its own). No tests for constants, catalogues or external libraries. Test behaviour: valid, edge and error cases. Spec descriptions ≤40 characters; context descriptions start with "when", "with" or "without".
- After your tests pass, break each new rule once and note which test went red, then restore.
- Every search, loop and retry has an explicit bound.
- Read the ledger `docs/superpowers/ledger/music-system.md` (decisions and pitfalls) and the spec `docs/superpowers/specs/2026-12-07-music-system-design.md`.
- Your final reply is the report, under 3,000 characters, in this template:

```
SHA: <full sha>
Files: <list>
Scoped tests: <commands> → <results>
Mutation check: <rule → test that went red>
Pitfalls: <each ledger pitfall: ok / n/a / fixed>
Open questions: <none | list>
```
