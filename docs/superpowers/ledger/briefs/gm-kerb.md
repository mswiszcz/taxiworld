# gm-kerb — waiting passengers stand on the pavement, not the road

Read `docs/superpowers/ledger/briefs/gm-common.md` first and follow it. Your worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-kerb` (branch `gm-kerb`, base SHA in your prompt). Ports: server 3137, client 5237, browser session `gm-kerb`.

## Problem

The user wants people kept off the streets. Waiting customers are drawn at their server stop, and stops are `city.spawnPoints`, which lie on road centrelines: measured on London, 4–6 m inside the carriageway (p10 −6 m, p50 −4 m from the road edge). Screenshot: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/gm/crowd/fare-dropped.png` (three customers with rings standing on the asphalt, left).

## Decision (lead)

Client-only display offset; the server, protocol and pickup rules do not change (pickup stays within `PICKUP_RADIUS` 9 m of the server position).

New pure module `client/src/render/kerbside.ts`:

```ts
export function kerbside(
  stop: Vec2,
  roads: readonly Road[],
  isClear: (x: number, y: number) => boolean,
  seed: number,
): Vec2;
```

Rules:

1. Find the nearest segment of any road whose kind cars drive on (use `BOT_ROAD_KINDS` from `@taxiworld/shared`, or the same drivable set physics uses; state which). Distance from `stop` to that segment's centreline = `d`.
2. If `stop` is already outside that road (`d > width/2`), return `stop`.
3. Otherwise the two candidates are the points perpendicular to the segment at `width/2 + KERB_STEP` (KERB_STEP = 1.2 m) from the centreline, on each side, at the stop's projection along the segment. Try the side `seed % 2 === 0 ? left : right` first, then the other. A candidate is valid when `isClear(x, y)` (caller passes: not blocked by a building/wall with a 0.4 m radius, not in water) and it lies outside every drivable road (`distance to centreline > width/2` for all drivable roads within 20 m).
4. Neither valid → return `stop` unchanged.
5. The result is never more than `width/2 + KERB_STEP` from `stop` (so ≤ ~8 m on the widest roads, inside the 9 m pickup radius); if a road is wider than 14 m, return `stop` unchanged.

Use in `client/src/render/worldView.ts` `drawCustomers`: the figure, shadow, ring and marker of each waiting customer use the kerbside point. Cache the point per customer id in a `Map<number, Vec2>` (customer positions never change while waiting); drop entries for ids no longer in `frame.customers` each frame without allocating per frame beyond new ids. The facing yaw toward the cab uses the kerbside point. Jumpers, minimap, guide arrow and route ribbon are unchanged.

## Tests (`kerbside.test.ts`, behaviour)

- a stop on a road centreline moves to the pavement just past the edge;
- it prefers the seeded side and falls back to the other when the first is blocked;
- a stop already on the pavement stays put;
- both sides blocked → stays put;
- the moved point stays inside the pickup radius of the stop;
- with the real `shared/data/london.json`: ≥ 90 % of spawn points move off the drivable roads and none moves more than 9 m (fast: build `isClear` from `CollisionWorld`).
  After they pass, break each rule once and note which test went red.

## See it

Screenshot the same spot as the crowd screenshot (a temporary harness is fine, delete it before committing): waiting customers on the pavement with rings; and the cab picking one up from the kerb lane.

## Fence

New `client/src/render/kerbside.ts` (+ test), `client/src/render/worldView.ts` (`drawCustomers` and its cache only), `docs/art/Vehicles and Characters.md` (one line where waiting customers are described), `docs/architecture/Client.md` (module list line).

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/gm-kerb
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
timeout 600 ./node_modules/.bin/vitest run --project client
timeout 600 ./node_modules/.bin/eslint client
timeout 600 ./node_modules/.bin/prettier --check client docs
```

Report per gm-common, plus the London share of stops moved and the max move.
