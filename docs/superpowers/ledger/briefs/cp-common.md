# Common rules (every cab-polish worker)

Read `docs/superpowers/ledger/briefs/gm-common.md` and follow it, with these substitutions:

- Branch `cp-<task>`, base SHA given in your task brief. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/cp-<task>`. Browser session `cp-<task>`.
- Screenshots go to `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/cp/<task>/`.
- Ledger: `docs/superpowers/ledger/cab-polish.md` (read the findings and decisions; do not edit it).
- Other workers run in parallel: interior (cab models), knock (traffic knocks, server), hail (customer spawns, server), crowd (pedestrian dodging), traffic (client traffic vs cab), bridges, slopes (buildings on slopes). Stay in your fence; in a shared file edit only the functions your brief names.
- Mapgen (only if your brief allows it): `cd <worktree> && NODE_USE_ENV_PROXY=1 node --import tsx tools/mapgen/index.ts <city>` for london, london-westminster, london-covent-garden, london-soho (sandbox off). First `cp -c -R /Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache <worktree>/tools/mapgen/`.
- The headless browser runs the game at 1–2 fps. For visual checks prefer a temporary harness page that builds the real views around a fixed spot, with the camera placed where the chase camera would be (behind and above a cab). Delete harness files and any dev-only hooks before committing.
- Update the docs your change makes wrong (Obsidian Markdown, every sentence backed by code) in your own commit; list them in the report.
- Done check = the gm-common checks plus `timeout 600 ./node_modules/.bin/vitest run` (all projects) and `tsc -p shared`/`tsc -p tools` if you touched them.
- Ports: given in your task brief.
