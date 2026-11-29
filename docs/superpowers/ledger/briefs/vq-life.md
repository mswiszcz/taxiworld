# vq-life — busy, alive streets

First read `docs/superpowers/ledger/briefs/vq-common.md` (in your worktree) and follow it.

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/vq-life`, base SHA given in your message.
- Ports: server 3103, client 5203. Browser session `vq-life`.
- Fence: `client/src/render/{scatter,crowd,crowdMood,streetLife,ambience}.ts` and their tests. Models in `tools/art/city_props.py` / `client/public/models/` are outside the fence: if a new prop is truly needed, report it instead.

## Goal

Next to the references the streets are sparse: few trees, people and props per metre of pavement, and wide pavements stay empty (baseline `chase-1.png`, `street-corner.png`). The references show pavements lined with trees, lamp posts and many pedestrians, with shop-side clutter (`london-pickup.png`, `ny-downtown-rush.png`, `sf-dropoff.png`). Art pillar 3: busy, alive streets.

- **Pavement life:** more pedestrians spread along pavements (not only near fares), in small groups, facing and walking along the street, on desktop; fewer on lower profiles.
- **Street furniture:** denser, more rhythmic tree and lamp lines on major and minor roads; shop-side props (planters, bins, benches, stalls) against building fronts on wide pavements; nothing blocking the drivable road.
- **Wide pavements and plazas:** fill them with trees, benches, planters and people so they read as places, not empty lots.
- Keep every existing rejection rule (roads, footprints, junctions, landmarks, spawns, ramps, smashables, water). Gameplay must not change: smashables and collision keep working, nothing new on the carriageway.

## Constraints

- Deterministic placement (position hashes, no `Math.random` for placement).
- Budgets from the ledger; scatter stays one `BatchedMesh`; crowds stay instanced. Density per profile goes through `quality.ts`: report the values you want.

Report per the common template.
