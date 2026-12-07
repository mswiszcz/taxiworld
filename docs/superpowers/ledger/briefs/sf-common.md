# Street fixes: common rules for every worker

Read this file, then your own brief, then `docs/superpowers/ledger/street-fixes.md` (decisions and pitfalls). The pitfalls there are rules for you.

## Workspace

- Your workspace is the worktree named in your brief. Stay there, with absolute paths, even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1 --format=%H` shows the base SHA in your brief.
- `node_modules` is already cloned into the worktree. In the sandbox `~/.npm` is not writable: prefix npm commands with `npm_config_cache=$TMPDIR/npm-cache`.
- Scratch files go in `$TMPDIR/<your task id>/` only. Never in the repo, never in a shared temp folder.

## Working rules

- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Commit BEFORE reporting. `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`. Do not push.
- Never pipe a test command into another command before `&& git commit`.
- If a command is denied, stop and report it; do not work around it.
- Never read or print secret files or env output (.env, `labs env`, Keychain).
- Stay in your fence. If you need a change outside it, stop and report the exact change you need. Questions go to the lead only.
- Every search, loop and retry has an explicit bound.
- No new dependencies. No comments in code. No tests for constants or config. Test behaviour, not implementation. Spec descriptions are at most 40 characters; contexts start with "when", "with" or "without".
- Do not edit files under `docs/` except where your brief says so. A docs worker runs last.
- Use your own session's Co-Authored-By line.

## Browser and visual work

Follow `docs/superpowers/ledger/briefs/remote-browser.md`: stacks on the homelab box, sandbox off for `tools/remote/*`, one stack per worker, always `down` your stack before reporting. Exit 75 means the box is unreachable; only then work locally (load the `chromium-testing` skill first, one headless session, closed when done). Screenshots are fetched into your own scratch folder.

## Report

Your final reply is the report, under 3,000 characters:

```
SHA: <full sha>
Scoped tests: <command> → <result>
Pitfalls: <each ledger pitfall line: ok / n/a / fixed>
Measured: <numbers a docs writer needs: constants chosen, counts, sizes>
Screenshots: <absolute paths, if any>
Open questions: <none | list>
```
