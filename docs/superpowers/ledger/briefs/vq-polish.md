# vq-polish — close the remaining gap to the references

First read `docs/superpowers/ledger/briefs/vq-common.md` and follow it, with these overrides:

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/vq-polish`, base `c99a8ac`. Ports: server 3121, client 5221 (if taken, pick another free one in 3120–3129 / 5220–5229). Browser session `vq-polish`.
- Fence: `client/src/render/{stage,ambience,facades,facadeAtlas,quality}.ts`, `client/src/render/post/*` and their tests. No edits anywhere else, including `play/match.ts` (`window.__taxiworld.stats()` already gives draw calls and triangles in dev).
- **Hard time cap: 60 minutes total.** Screenshot attempts: at most 3 browser sessions. If the game will not load (machine load), report with what you have. Never loop on retries.

## Context

Three branches are already merged: building colours/shopfronts/roofs, ground and light, street life. After-screenshots: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/vq/after/a2.png`, `a3.png`, `a4.png`. Target: `docs/gdd/reference/london-pickup.png`.

## Remaining gaps (fix these)

1. **Drab shaded walls.** Walls facing away from the sun go grey-olive (`a4.png`, left of `a3.png`). In the reference shaded faces stay bright, clean and slightly cool. Tune the fill (hemisphere/environment) and the grade so shaded walls keep their hue; sunlit faces must not blow out.
2. **Sky.** The reference has many big, fluffy low-poly clouds framing the skyline. Today the sky is mostly empty from street level. More and larger clouds, placed so they are visible over rooftops from the chase camera (desktop; lower profiles scaled down via `quality.ts`).
3. **Landmark view.** Drive to Parliament / Elizabeth Tower (Westminster) and compare with `london-pickup.png`. Fix anything in your fence that makes it read worse than the reference (colour of stone, contrast against sky).

Keep the budgets from the ledger. Report per the common template, plus one before/after pair per gap.
