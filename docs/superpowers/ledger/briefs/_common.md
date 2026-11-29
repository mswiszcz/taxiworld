# Common rules (every worker)

- Work only in your own worktree, with absolute paths. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows your base SHA.
- Do NOT commit, push, stash or reset. The lead commits. Leave your changes in the working tree.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` can't open its IPC pipe in the sandbox; use `node --import tsx` or run it unsandboxed.
- Never read or print `.env` files or env output. Key names only.
- If a command is denied, stop and report. Stay in your fence. If you need a change outside it, stop and report what and why. Questions go to the lead only.
- No new dependencies. No extra comments (code should read on its own). No tests for constants, catalogs, zod schemas or external libraries. Test behaviour, with valid, edge and error cases. Spec descriptions ≤40 characters; context descriptions start with "when", "with" or "without".
- After your tests pass, break each new rule once and note which test went red.
- Read `docs/superpowers/ledger/parties.md` (pitfalls) and `docs/superpowers/ledger/contract-parties.md` (the shared contract: authoritative names and rules). Spec: `docs/superpowers/specs/2026-11-26-private-parties-design.md`.
- Every search, loop and retry has an explicit bound.
- Report in this template. Anything over 3,000 characters goes in `<worktree>/REPORT.md`, with the path in your reply:

```
SHA: none (uncommitted, base <sha>)
Files: <list>
Scoped tests: <commands> → <results>
Mutation check: <rule → test that went red>
Pitfalls: <each ledger pitfall: ok / n/a / fixed>
Open questions: <none | list>
```
