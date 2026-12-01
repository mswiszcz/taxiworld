# Common rules (every cab-life worker)

Read `docs/superpowers/ledger/briefs/gm-common.md` and follow it, with these substitutions:

- Branch `cl-<task>`, base SHA `7396631b051011d327459e34fc5e33f997ec4d3d`. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/cl-<task>`. Browser session `cl-<task>`.
- Screenshots go to `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/cl/<task>/`.
- Ledger: `docs/superpowers/ledger/cab-life.md` (read it; do not edit it).
- Other workers run in parallel on other fences: crowd (pedestrians), hail (customers + guide arrow), interior (cab interior colours), names (name generator), bounce (traffic knocks), bridges, awnings. Stay in your fence; shared files list the hunks you own.
- Mapgen (bridges only): `cd <worktree> && NODE_USE_ENV_PROXY=1 node --import tsx tools/mapgen/index.ts <city>` for london, london-westminster, london-covent-garden, london-soho (sandbox off). First `cp -c -R /Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache <worktree>/tools/mapgen/`.
- Judge visual results from the chase camera in the live game (drive or place the cab there), not only from numbers or a fixed camera. A temporary dev-only spawn/teleport hook is fine; delete it before committing.
- Update the docs your change makes wrong (Obsidian Markdown, every sentence backed by code) in your own commit; list them in the report.
- Done check = the gm-common checks plus `timeout 600 ./node_modules/.bin/vitest run` (all projects) and `tsc -p shared`/`tsc -p tools` if you touched them.
