# Common rules (every cab-world worker)

Read `docs/superpowers/ledger/briefs/gm-common.md` and follow it, with these substitutions:

- Branch `cw-<task>`, base SHA `a17d4a0c409439234d0b6e203e3d10ded2e5042e`. Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/cw-<task>`.
- Screenshots go to `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/cw/<task>/`.
- Ledger: `docs/superpowers/ledger/cab-world.md` (read it; do not edit it).
- Other workers run in parallel on other fences: cab (car model, passenger), roads (mapgen roads, markings, road meshes), traffic (server traffic, traffic drawing), buildings (building placement vs terrain). Stay in your fence.
- Mapgen: `cd <worktree> && NODE_USE_ENV_PROXY=1 node --import tsx tools/mapgen/index.ts <city>` for london, london-westminster, london-covent-garden, london-soho (sandbox off). First `cp -c -R /Users/mswiszcz/Labs/Taxiworld/tools/mapgen/.cache <worktree>/tools/mapgen/` (complete cache, no downloads needed).
- Road-smoothness measure: `node /private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/cw/../gm/bumps.mjs <city.json>` (road curvature/grade along centrelines); terrain: `node /private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/cw/../gm/slopes.mjs <city.json>`.
- Judge visual results from the chase camera in the live game (drive or place the cab there), not only with numbers or a fixed camera. A temporary dev-only spawn/teleport hook is fine; delete it before committing.
- Report also the before/after numbers your brief asks for.
