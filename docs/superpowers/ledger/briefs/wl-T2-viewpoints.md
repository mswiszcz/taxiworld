# T2 · Landmark viewpoints fed to fare routes (Fidelity Plan 6.3, Art Direction T10)

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/wl-viewpoints`, branch `wl-viewpoints`. Base SHA is in your prompt.

Read first: `docs/superpowers/ledger/briefs/wl-common.md`, `docs/superpowers/ledger/waterfront-landmarks.md`, `docs/art/fidelity/Fidelity Gap - Art Direction.md` lines 298–305 and the scorecard row 10, `server/src/game/customers.ts` (whole file), `shared/src/constants.ts` (`CUSTOMERS`, `CITY_HOTSPOTS`), `shared/src/dropoff.ts`, `client/src/game/navigation.ts` (`planRoute`), `client/src/dev/cameraParams.ts`, `client/src/dev/camera.ts`, `client/src/dev/cameraLook.ts`, `client/src/dev/lookMetrics.ts`, `client/src/render/landmarks.ts`.

## Goal

Three London viewpoints where Elizabeth Tower (`big-ben`) or the London Eye (`london-eye`) fills at least 8 % of frame height at the Close chase framing, and fares that drive the player through each one facing the landmark. At least one viewpoint per landmark.

## Part A · Measure (do this first)

1. Give the dev camera a way to measure a landmark's screen box, the same way it measures the cab: `look()` returns `cab` from `screenBox(readMask(stage))` with `maskLayer(actors.cab)` (`client/src/dev/camera.ts:174`, `:228`). Add `look().landmark`: the screen box of one landmark model, chosen by a query parameter. The landmark's merged mesh is built in `client/src/render/landmarkView.ts`; if masking one model needs a hook there, add the smallest one and say so in the report (another task edits that file: keep your change to one small exported accessor).
2. Add a way to place the dev cab at a world position and heading from the URL if none exists (check `cameraParams.ts` first).
3. On the GPU box, at the Close framing, 1600×900, desktop profile, sample candidate road points on the approaches: Whitehall and Parliament Street heading south, Westminster Bridge heading west, Bridge Street, Victoria Embankment heading south, York Road and Belvedere Road and Westminster Bridge heading east for the Eye. Sample at most 40 candidates. Record landmark height share and whether buildings or trees block it.
4. Pick the 3 best. Each must measure at least 0.08 of frame height on desktop and on `phone` (portrait is not required; phone landscape). If no candidate on an approach reaches 0.08, say so with the numbers: do not lower the bar and do not move the camera.

## Part B · Feed the fare routes

Contract (in `shared`, exported from `shared/src/index.ts`):

```ts
export interface LandmarkViewpoint {
  landmark: string;      // CityData.landmarks id, e.g. "big-ben"
  at: LatLon;            // on a drivable road
  heading: number;       // degrees, 0 = east, counter-clockwise: direction of travel facing the landmark
}
export const LANDMARK_VIEWPOINTS: Record<string, readonly LandmarkViewpoint[]>; // keyed by city id, like CITY_HOTSPOTS
```

Server behaviour (`server/src/game/customers.ts`):

- For each viewpoint of the city whose `landmark` id exists in `city.landmarks`, the pool holds an **approach stop**: a pickup stop on the road 120 to 250 m behind the viewpoint (against its heading, along the road graph), chosen once at construction.
- A customer spawned at an approach stop always has that viewpoint's landmark as destination.
- Approach stops are chosen with a share of spawns you set as one constant in `CUSTOMERS` (start at 0.15 of all spawns, taken from the hotspot share, not added on top). They obey every existing rule: `minFareDistance`, snap to a road, never on a bridge deck if existing stops avoid it, the existing per-stop occupancy rules.
- A viewpoint whose landmark is missing from the city, whose point does not snap to a drivable road within 15 m, or with no valid approach stop is skipped silently (district maps such as `london-soho` have neither landmark).
- Every city id in the data directory still constructs a pool: run the existing loops.

Route check (test, in the `city` vitest project because it loads London): for each London viewpoint, the route the client would draw (`planRoute`) from its approach stop to the landmark's drop-off passes within 15 m of the viewpoint with travel direction within 30° of its heading. If a viewpoint fails this, it is not a viewpoint: pick another.

## Tests

- Pool: with a viewpoint, a customer spawned at its approach stop has the landmark as destination; with a missing landmark, no approach stop and no throw; share 0 gives no approach spawns; the approach stop is at least `minFareDistance` from the drop-off.
- The route check above for all three.
- Screen-box helper: a pure test on a synthetic mask if you add a pure function; none for the DOM wiring.
- Not tested: the constant table itself.
- New numbers in `CUSTOMERS` go through every test that loops over customers: run `timeout 600 npx vitest run --project server` and `--project shared` in full.

## Limits

No runtime cost on the client outside the dev camera page. No new protocol fields: destinations already travel as an index. Do not change `planRoute` or fare pricing.

## Fence

`shared/src/constants.ts`, a new `shared/src/viewpoints.ts` with its test, `shared/src/index.ts` (export line only), `server/src/game/customers.ts` and its tests, `client/src/dev/*`, one small accessor in `client/src/render/landmarkView.ts`, a new `*.city.test.ts`, `docs/art/fidelity/phase6/` (captures).

## Done check

The common one with `--project server`, `--project shared`, `--project city` for your new file, plus the three measured captures (one per viewpoint, committed per the capture rules). In the report give a table: viewpoint, lat/lon, heading, landmark share on desktop and phone, approach stop distance.
