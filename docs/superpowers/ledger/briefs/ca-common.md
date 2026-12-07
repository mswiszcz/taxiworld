# Collision accuracy — rules for every worker

- Your workspace is the worktree named in your prompt. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1` shows the base SHA from your prompt.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Report as soon as the done check passes. Commit BEFORE reporting.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard` (use `git merge --ff-only <sha>`).
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output. Never put `.env` in a command.
- Stay in the fence. If you need a change outside it, stop and ask the lead. Send questions to the lead only.
- Every search, loop and retry has an explicit bound.
- Your final reply is the report. Keep it under 3,000 characters.
- Use your own session's Co-Authored-By line. Commit on your branch, do not push. No new dependencies.
- Never pipe a check into another command before `git commit`.
- The ledger `docs/superpowers/ledger/collision-accuracy.md` is binding: its Decisions, Contract and Pitfalls sections.

## Report template

```
SHA: <full sha>
Scoped tests: <command> → <result>
Pitfalls: <each ledger pitfall line: ok / n/a / fixed>
Mutations: <rule → test that went red>
Files outside the listed fence touched: <none | list with reason>
Open questions: <none | list>
```
