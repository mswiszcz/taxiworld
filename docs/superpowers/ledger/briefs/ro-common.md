# Remote offload — common rules for every worker

## Workspace rules

- Your workspace is the worktree named in your task brief. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1` shows the base SHA in your task brief.
- Run every check in the FOREGROUND wrapped in `timeout 600` (or the larger bound your brief gives). Never end your turn waiting for a background run: its notification will not reach you.
- Report as soon as the done check passes. Commit BEFORE reporting. Commit on your branch, do not push (there is no remote).
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output (`.env`, Keychain). `.env.example` is not secret and may be read with the Read tool. Never put `.env` in a Bash command.
- Stay in the fence. If you need a change outside it, stop and ask the lead in your report.
- Every search, loop and retry has an explicit bound.
- Your final reply is the report. Keep it under 3,000 characters.
- Use your own session's Co-Authored-By line.
- No new npm dependencies. No code comments (project rule: code explains itself, docs explain why).
- `rg` not `grep`, `trash` not `rm` on the Mac. Temp files in `$TMPDIR`.

## The box

- Reach it with `homelab '<remote shell command>'` (an ssh wrapper: `exec ssh user@host "$@"`). It cannot take ssh options. Stdin and stdout pass through, so `git archive <sha> | homelab 'tar -x -C dir'` works. Every `homelab` call needs the Bash sandbox off (`dangerouslyDisableSandbox: true`); inside the sandbox it fails with `Operation not permitted`.
- Ubuntu 24.04, x86_64, 12 threads, 62 GB RAM, Docker 29 (the user is in the `docker` group, no sudo needed). No Node on the host.
- Box rules, no exceptions:
  1. No `sudo`. Install nothing on the host. Everything runs in Docker.
  2. Write only under `~/taxiworld-remote/` on the box.
  3. Every container, network, volume and image you create has a name starting with `tw-`.
  4. Never stop, restart, remove or reconfigure anything not named `tw-*`. `ollama`, `open-webui`, `searxng` and `storykit-pipeline` belong to the user. Never run `docker system prune`, `docker volume prune` or any prune.
  5. Publish no ports (`-p`). Containers talk over a private Docker network.
  6. Remove every container, network and run directory you created before you report. Images may stay.

## Shared contract (both scripts follow it exactly)

- `REMOTE="${TAXIWORLD_REMOTE:-homelab}"`: the command that runs a remote shell command.
- Remote root, relative to the remote home: `taxiworld-remote`. A run's files: `taxiworld-remote/runs/<run id>/`. The npm cache shared by all runs: `taxiworld-remote/npm-cache/`.
- Node image: `node:24.22.2-bookworm` (the Mac runs Node 24.22.2).
- A ref is resolved on the Mac with `git rev-parse --verify --quiet "<ref>^{commit}"`. Only the 40-hex SHA is ever put into a remote command string.
- Code is shipped with `git -C <repo> archive <sha> | $REMOTE "mkdir -p … && tar -x -C …"`.
- Containers run as the remote user (`-u $(id -u):$(id -g)`, evaluated on the box) with `-e HOME=/tmp -e npm_config_cache=/npm-cache`, so files in the run directory stay removable without sudo.
- Exit codes: `0` pass, `1` a step failed, `2` usage or unknown ref, `75` the box is unreachable (the `$REMOTE` command returned 255).

## Report template

```
SHA: <full sha>
Scoped tests: <command> → <result>
Pitfalls: <each rule above you hit: ok / n/a / fixed>
Open questions: <none | list>
```
