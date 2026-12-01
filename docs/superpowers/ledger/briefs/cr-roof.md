# cr-roof: clean rooflines on big and sloped buildings

Read `cp-common.md` first (substitute branch/worktree/session `cr-roof`, screenshots in `scratchpad/cr/roof/`). Base SHA: see dispatch message. Ports: server 3162, client 5262.

User screenshot: `/var/folders/m8/vr_1jgmd4gd4d8g88ntmb7hm0000gn/T/orca-drops-501/orca-drop-f2Pe5F/Screenshot 2026-12-01 at 12.20.07.png` (look at it). National Gallery (`shared/data/london.json` buildings[2881]), seen from the north: a pale grey parapet band along the roof, stepped and misaligned between pieces, plus a separate pale box, covering the top window row; cornice looks cut.

Read the ledger "Round 2" findings (root causes with path:line), `docs/superpowers/ledger/briefs/cp-slopes.md` (why terraces are sliced), `client/src/render/cityGeometry.ts` (`buildingParts`, `terraceSlices`, `sliceParts`, `parapet`, `plinth`, `coping`), `client/src/render/landmarks.ts:84-88,245-253`, `facadeAtlas.ts`, `docs/art/City and Landmarks.md`.

## Required result

From the chase camera, big buildings read as one clean building: one level roofline (or clean whole-storey steps on long terraces), parapets aligned and only over blank wall, every window row whole, no stray boxes. The terrace stepping from cp-slopes must still work on narrow terraced streets (Bedford Street, Essex Street — check them again, no diagonal bands, shopfronts at street level).

Lead's design (adapt with reasons):

- Don't slice monumental or large buildings: civic/gothic styles, restyled landmark anchors, or footprints larger than ~40 m on a side / many vertices. They stand on one level plinth (plain stone, no basement windows unless whole storeys fit).
- Body height measured from the lowest slice start: `bodyH = max(MIN, base + height − min(starts))`, snapped to whole storeys (plus the ground-floor storey when there are shops); every slice uses that body height so window rows line up and the parapet covers only blank wall above the last row.
- Slice-to-slice drops rounded to whole storeys so parapets step cleanly.
- `landmarks.ts:88` restyle height measured from the footprint's highest ground (or the facade start), so the landmark building is tall enough above its plinth.

## Process

Find the shot's view (camera north of the gallery looking south) and reproduce it before/after from chase-camera height, plus Bedford/Essex Street before/after. Look at the images yourself and iterate. Report the building triangle count before/after for london (it was 423k after cp-slopes).

## Tests

Behaviour: big/civic footprint is not sliced; slices share one body height with whole-storey steps; top window row fully below the parapet; restyled landmark height measured from its highest ground. Update existing slope tests only where behaviour changes, with reasons. ≤ 40-char names. Break each rule once and report which test went red.

## Fence

`client/src/render/cityGeometry.ts` (building functions), `client/src/render/facadeAtlas.ts`, `client/src/render/landmarks.ts` (restyle height only), their tests, `docs/art/City and Landmarks.md`, `docs/architecture/City Pipeline.md` building lines.
