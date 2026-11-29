# vq-ground — ground, pavements and light

First read `docs/superpowers/ledger/briefs/vq-common.md` (in your worktree) and follow it.

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/vq-ground`, base SHA given in your message.
- Ports: server 3102, client 5202. Browser session `vq-ground`.
- Fence: `client/src/render/{stage,environment,terrainGeometry,groundDetail,roadBed,textures}.ts`, `client/src/render/post/*` and their tests. You own `textures.ts`; keep its existing exports working for other users (facades, landmarks, particles…).

## Goal

The baseline is washed out: pale pavement fills a third of the frame, contrast is low, shadows are weak and the haze is whitish (`street-corner.png`, `chase-1.png`). The references are sunny, saturated and crisp, with readable paving (`london-pickup.png`, `fa-fox1.png`).

- **Light and grade:** warm sun with clear, crisp shadows, a cyan-blue sky, light-blue distance haze (not grey/white), more saturation and contrast so colours pop as in the references. Keep it readable: the cab, route ribbon and HUD-facing markers must still stand out. Check both near and far views.
- **Pavement:** paving slabs with visible joints and a kerb that reads, as in `fa-fox1.png`; slightly warmer, less glaring than today so it no longer dominates the frame.
- **Big open ground:** wide plazas and empty lots between road and buildings should not read as blank concrete: vary the paving (e.g. larger setts/different tone for plazas), and use the terrain's existing park/plaza/other classes to break it up. Footprints and roads stay as they are.
- **Asphalt:** subtle texture or tone variation so roads do not look flat grey; markings stay crisp.

## Constraints

- Phone and `low` profiles must not get more expensive; post effects stay desktop/phone-high only, as today.
- Night/atmosphere changes made through `Stage.setAtmosphere` (if any callers use it) must keep working.
- Budgets from the ledger.

Report per the common template.
