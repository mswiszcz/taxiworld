# Cab shop — common rules (every worker)

- Your workspace is the worktree named in your brief. Work only there, with absolute paths. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows your base SHA.
- Read `docs/superpowers/specs/2026-12-06-cab-shop-design.md` (the contract: authoritative names, numbers and strings) and the Pitfalls section of `docs/superpowers/ledger/cab-shop.md`. Every pitfall there applies to you.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- Commit on your branch BEFORE reporting. `git commit` in a worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never push, never set core.hooksPath, never `git reset --hard`, never stash.
- Never chain a commit after a test or merge with `;` or a pipe: use `&&`, and never pipe a test command into `rg`/`tail` before a commit.
- If a command is denied, stop and report; do not ask the lead to run it.
- Never read or print secret files or env output (`.env`, Keychain). Key names only.
- Stay in your fence. If you need a change outside it, stop and report what and why. Questions go to the lead only, never to another worker.
- No new dependencies. No extra comments (code should read on its own). No alias methods. No tests for constants, catalogues, zod schemas or external libraries. Test behaviour with valid, edge and error cases. Spec descriptions ≤40 characters; context descriptions start with "when", "with" or "without".
- After your tests pass, break each new rule once and note which test went red.
- Every search, loop and retry has an explicit bound.
- Use your own session's Co-Authored-By line.
- Your final reply is the report, under 2,500 characters, open questions first, in this template:

```
Open questions: <none | list>
SHA: <full sha>
Files: <list>
Scoped tests: <commands> → <results>
Mutation check: <rule → test that went red>
Pitfalls: <each ledger pitfall: ok / n/a / fixed>
```
