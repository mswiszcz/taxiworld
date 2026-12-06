# Persona: common rules (every worker)

- Work only in your own worktree, with absolute paths. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows your base SHA.
- Do NOT commit, push, stash, reset or checkout. The lead commits. Leave your changes in the working tree.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` cannot open its IPC pipe in the sandbox; use `node --import tsx` or run it unsandboxed.
- Never read or print `.env` files or env output. Key names only.
- If a command is denied, stop and report. Stay in your fence. If you need a change outside it, stop and report what and why. Questions go to the lead only, never to another worker.
- No new dependencies. No extra comments (code reads on its own; a doc comment only where behaviour is not obvious). No alias methods. No tests for constants, catalogues, zod schemas or external libraries. Test behaviour with valid, edge and error cases. Spec descriptions are at most 40 characters; context descriptions start with "when", "with" or "without".
- After your tests pass, break each new rule once and note which test went red. Restore the code afterwards.
- Never pipe a test command into `rg`/`tail` in a way that hides its exit code.
- Every search, loop and retry has an explicit bound.
- Read the spec `docs/superpowers/specs/2026-12-06-persona-design.md`, the ledger `docs/superpowers/ledger/persona.md` (decisions and pitfalls) and the contract `shared/src/persona.ts` before you start. Names in the contract are authoritative: copy them, never retype from memory.
- Your final reply is the report, in this template, under 3,000 characters:

```
SHA: none (uncommitted, base <sha>)
Files: <list>
Scoped tests: <commands> → <results>
Mutation check: <rule → test that went red>
Pitfalls: <each ledger pitfall: ok / n/a / fixed>
Open questions: <none | list>
```
