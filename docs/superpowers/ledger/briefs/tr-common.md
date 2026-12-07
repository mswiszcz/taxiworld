# Common rules (traffic roster workers)

- Work only in your own worktree, with absolute paths. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows your base SHA.
- Read `docs/superpowers/ledger/traffic-roster.md` first: decisions, the `traffic.glb` contract and the pitfalls list. They are binding.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Commit on your branch BEFORE reporting. Do not push. `git commit` in a worktree needs the Bash sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never `git reset --hard`, never set core.hooksPath.
- Prefix npm and npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox: use `node --import tsx` or run it with the sandbox off.
- Never read or print `.env` files or env output. Key names only.
- If a command is denied, stop and report. Stay in your fence. If you need a change outside it, stop and report what and why. Questions go to the lead only.
- No new dependencies. No comments in code (it should read on its own). No tests for constants, catalogues, zod schemas or external libraries. Test behaviour with valid, edge and error cases. Spec descriptions ≤ 40 characters; context descriptions start with "when", "with" or "without".
- After your tests pass, break each new rule once and note which test went red.
- Before changing any exported signature, `rg` the whole repo for its callers, tests included, and fix every one.
- Every search, loop and retry has an explicit bound.
- Low-end devices are the target. No per-frame allocation in draw paths, no extra draw calls, no extra full-screen work.
- Your final reply is the report, under 3,000 characters, in this template:

```
SHA: <full sha>
Files: <list>
Scoped tests: <commands> → <results>
Mutation check: <rule → test that went red>
Pitfalls: <each ledger pitfall: ok / n/a / fixed>
Numbers: <what the brief asks you to measure>
Open questions: <none | list>
```
