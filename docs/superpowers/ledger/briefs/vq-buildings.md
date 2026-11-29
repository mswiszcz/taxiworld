# vq-buildings — buildings that look like the references

First read `docs/superpowers/ledger/briefs/vq-common.md` (in your worktree) and follow it.

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/vq-buildings`, base SHA given in your message.
- Ports: server 3101, client 5201. Browser session `vq-buildings`.
- Fence: `client/src/render/{facades,facadeAtlas,cityGeometry,skyline}.ts` and their tests. `textures.ts` belongs to another worker; if you need a change there, report it.

## Goal

Today long runs of cream stucco with flat tops and sparse shopfronts make every street read the same (baseline `chase-1.png`, `chase-2.png`). In the references each building is its own colour block with a clear silhouette and a lively ground floor. Make Westminster, Covent Garden and Soho streets read like `london-pickup.png` and `fa-fox1.png`:

- **Colour variety:** neighbouring buildings differ; much more brick and the Art Direction pastels; cream/Portland reserved for civic buildings. Saturated but not garish, inside the palette.
- **Ground floors:** street-facing ground floors of ordinary buildings mostly read as shopfronts (big glazing, doors, a coloured fascia band/sign board, awnings where they fit), as in `fa-fox1.png`. Civic and glass buildings keep their own treatment.
- **Silhouettes:** roof variety on townhouses/brick terraces (low-poly pitched or mansard roofs, chimneys), cornices and trim that catch the light, some height variety along a terrace without breaking the footprint truth.
- **Windows:** crisp white surrounds and sills on traditional styles; they already read well, keep that.
- The outskirts (`skyline.ts`) should match the new look at a distance.

## Constraints

- Deterministic per footprint (no `Math.random`), same as today.
- Party walls (`Building.party`) stay bare: no cornice, roof overhang or awning crossing into the next building.
- Landmark restyles (gothic, civic) keep working; check Parliament and Trafalgar in the browser.
- Budgets from the ledger; all three quality profiles still work, `low` stays the cheapest.

Report per the common template.
