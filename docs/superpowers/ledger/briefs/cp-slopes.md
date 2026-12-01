# cp-slopes: buildings stand level on sloped streets

Read `cp-common.md` first. Base SHA: see dispatch message. Ports: server 3153, client 5253.

Read: `client/src/render/cityGeometry.ts` (`buildingParts` :330-344, `groundSpan` :361-380, `plinth` :393-415, `streetFacingEdges`, awnings :349/:682), `client/src/render/facadeAtlas.ts` (:268 shopfront band, :300 wall darkening), tests `client/src/render/cityGeometry.test.ts:128-175`, docs `docs/art/City and Landmarks.md:49-50`, `docs/architecture/City Pipeline.md:87,140`, memory rule: judge from the driving camera, not from numbers.

## Problem (user, asked twice)

On sloped streets buildings look tilted: a ground-floor band of blue glass runs diagonally along the pavement, coloured base strips tilt. Recon: facades are level, but the facade starts at the highest ground on the whole perimeter (back wall included); the downhill part is filled with basement window storeys that the sloping pavement cuts diagonally, and the stone plinth is a wedge from ~0 uphill to ~3.5 m downhill.

## Required result

Like a real hillside street: every building stands level, floors and window rows horizontal, sitting on a plain stone base that meets the pavement; long terraces step down the hill; no window or shopfront band is cut by the pavement; shopfronts are at street level.

Lead's design (adapt if the screenshots say otherwise, and say why):

- Facade start = highest ground along the street-facing walls + 0.15 m (whole perimeter only for buildings without street frontage).
- Plinth = one level stone block from below the lowest ground up to the facade start, with a small coping lip; no window texture.
- Basement windows only on walls whose highest ground is at least one storey + 0.6 m below the facade start (whole windows above the pavement); otherwise stone.
- Shopfront only where the plinth under that street wall is ≤ 1.2 m; otherwise that wall's ground band shows the upper-floor window row.
- Steep frontage (drop along the street > 2.5 m): split the footprint into slices across the slope (2–4), each with its own facade start, so the terrace steps down. Slices share walls cleanly (no z-fighting, no gaps).
- Wall darkening measured from the pavement, not the facade start.
- Awnings follow their slice's facade start.

## Process

Find the street in the user's screenshot (narrow sloped street in London, terraces both sides, shopfronts with awnings) or any street with grade > 6 % in london / london-soho. Before/after screenshots from the chase camera position (behind and above a cab on that street), both looking uphill and downhill. Look at them yourself and iterate.

## Tests

Behaviour: facade start uses street-facing ground; plinth is level; no basement windows cut by the ground; a steep terrace is split into level slices that step down; shopfront dropped above a tall plinth. ≤ 40-char names, contexts start with when/with/without. Update `cityGeometry.test.ts:128-175` where behaviour changes. Break each rule once and report which test went red.

## Fence

`client/src/render/cityGeometry.ts` (building functions only: `buildingParts`, `groundSpan`, `plinth`, awning placement, new helpers; another worker edits `buildBridges` in the same file), `client/src/render/facadeAtlas.ts`, their tests, the docs above. No mapgen data changes.
