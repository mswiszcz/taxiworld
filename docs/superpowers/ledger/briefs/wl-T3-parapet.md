# T3 · River-wall parapet and coping (Fidelity Plan 6.2, Environment T11)

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/wl-parapet`, branch `wl-parapet`. Base SHA is in your prompt.

Read first: `docs/superpowers/ledger/briefs/wl-common.md`, `docs/superpowers/ledger/waterfront-landmarks.md`, `docs/art/fidelity/Fidelity Gap - Environment.md` lines 319–332, `shared/src/waterfront.ts`, `client/src/render/waterfrontGeometry.ts`, `client/src/render/cityGeometry.ts` around line 350 (call site) and `buildParapet` near line 3025 (bridge parapets: the style reference), `shared/src/physics.ts` lines 370–385 and `resolveShore` (line 711), `client/src/render/riverBank.city.test.ts`, `client/src/render/cityQuality.ts`, `client/src/render/groundChunks.ts`.

## Goal

The Thames wall gets a 1.1 m stone parapet with a coping along its top and a coping band on its river face, on both banks, drawn where the cab physically stops.

## Facts

- `CollisionWorld.shoreWalls` holds every `Waterfront.edges` segment, zero width, normal `(nx, ny)` pointing to land. The cab's collision circle stops at that line. Physics does not change in this task.
- Today the wall is drawn per edge in `waterfrontGeometry`: from `waterHeight - 0.5` up to `top = max(waterHeight + 0.2, grade + 0.045)`, plus a 0.18 m lip. Edges are split on a 2 m grid, so there are thousands.
- `banks` goes through `addChunked` into one `BatchedMesh` per chunk. Keep the parapet inside `banks` (same geometry, same material): no new draw call.

## Changes

1. **Parapet.** Replace the 0.18 m lip. Section, measured from the shore edge towards the river (the −n direction), heights above `top`:
   - body: 0.0 to 0.40 m out, 0 to 0.95 m up;
   - coping: −0.0 to 0.48 m out (0.08 m overhang on the river side only), 0.95 to 1.10 m up, lighter stone;
   - nothing at all on the land side of the edge: every parapet vertex satisfies `(p − a)·n ≤ 1e-6`. This is the physics agreement and it gets an invariant test.
     The wall face moves out to the body's river face, so the parapet does not float.
2. **Face coping band.** One horizontal band on the river face of the wall, 0.25 m tall, 0.06 m proud, its top 0.3 m below `top`, lighter stone.
3. **Where a road crosses the shore.** A bridge approach must stay open. Find how cars pass the shore line today (they do: bridges work; read `resolveShore`, `waterAt`, decks) and leave the parapet out over exactly the stretch a car can cross, plus 0.5 m each side. Derive the gap from the same shared data physics uses, in one exported pure function in `shared/src/waterfront.ts` (for example `openShore(edges, roads): BankEdge[]` or a flag on `BankEdge`), so drawing and collision read one rule. If physics turns out to block a stretch the drawn road crosses, stop and report: do not change physics.
4. **Ends.** At a map cut and at each side of a gap the parapet ends in a closed cap, not an open section.
5. **Triangle economy.** Per-edge boxes on a 2 m grid are too many. Before building the parapet, merge consecutive collinear edges whose `top` is linear along the run (tolerance 2 cm) into one run; the paving below keeps its own vertices. Leave out the faces nobody sees: the parapet's underside and the coping's underside. Keep the river face (the far bank shows it).
6. **Profiles.** Add one field to the city detail in `client/src/render/cityQuality.ts` (for example `waterfront: "full" | "plain"`): desktop and phone `full`; `low` `plain` = parapet body and top only, as one box section with no overhang and no face band. Pass it into `waterfrontGeometry`.
7. **Colours.** Body uses the middle limestone already in the file (`0x9e8e78`), coping and band the light one (`0xc0ad90`). No new colours, vertex colours only.
8. **Camera.** Check `client/src/render/cameraBoom.ts` (or wherever the chase camera collides): a 1.1 m parapet must not push the Close camera. If camera obstacles are built from a list that would now include the parapet, keep it out. Report what you found.

## Limits

- At most +25,000 triangles on desktop and phone and +10,000 on `low`, in the `london` city, measured as `banks` index count / 3 before and after. If merging cannot get there, report the number rather than cutting the section.
- Geometry build time for `banks` at most +30 ms on your machine (measure once with `performance.now()` in a test or script, do not commit the timing code).

## Tests (`client/src/render/waterfrontGeometry.test.ts` new, plus `riverBank.city.test.ts`)

- With a straight bank: parapet top is 1.10 m above `top`; no vertex on the land side (the invariant above); the coping overhangs the body on the river side only.
- With a bridge road crossing the edge: no parapet vertex within the gap; caps close both ends.
- With `plain`: fewer triangles than `full`, same top height, no vertex lower than `full`'s wall foot.
- With collinear edges: a 40 m straight run yields the same triangle count as a 4 m one, within one run's worth.
- Without a through-river: `banks` is undefined as today.
- Shared: the gap function, with a bridge, without roads, with a road that runs parallel to the shore and never crosses (no gap).
- City test: in all three Thames maps every parapet vertex stays on the river side of its edge, and the triangle limits hold.
- `shared/src/physics.test.ts:120` (car stops at the wall) stays green and untouched. Add one test there: a car driven at the wall stops with its circle not overlapping the parapet body (centre at least its radius from the edge line).

## Fence

`client/src/render/waterfrontGeometry.ts` and its new test, `client/src/render/riverBank.city.test.ts`, the call site lines in `client/src/render/cityGeometry.ts`, `client/src/render/cityQuality.ts` (one field) and any test that builds a `CityQuality` detail literal (`rg "roofDetail" client/src` before you add the field), `shared/src/waterfront.ts` and a test for it, one added test in `shared/src/physics.test.ts`, `docs/art/fidelity/phase6/`.

Export from `waterfrontGeometry.ts` what the next task needs to stand lamps on the parapet: the merged runs as `{ a: Vec2; b: Vec2; nx: number; ny: number; topA: number; topB: number }[]` (top = coping top height at each end, n pointing to land), returned next to `banks` and `bankPaving`. State in the report exactly what you exported.

## Done check

The common one with `--project client` for your files, `--project city` for `riverBank.city.test.ts`, `--project shared` for waterfront and physics tests, plus two captures on the box (near edge from a cab on Victoria Embankment; far bank across the river), desktop and low, committed per the capture rules. Look at them before you commit: a parapet across a bridge mouth, a floating coping or a gap at a corner is a failure.
