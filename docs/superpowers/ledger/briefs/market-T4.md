# T4 — ad visibility + sight line (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t4`, branch `ads-t4`, base `16ca3a069d42f71b689cd08285e87d33cb73bc3e`. Read `market-common.md` first, then spec section "Impression pipeline" (the `adVisible` and `sightBlocked` bullets).

## 1. `shared/src/physics.ts` — new public method on `CollisionWorld`

```ts
sightBlocked(ax: number, ay: number, bx: number, by: number): boolean
```

True iff the segment A→B properly crosses at least one edge of a building footprint. Use the existing private `footprintIndex()` grid (buildings only; never `this.walls`, which also holds billboard legs and blockades). Visit cells covering the segment's bounding box: `this.footprintIndex().forEachNear((ax+bx)/2, (ay+by)/2, Math.hypot(bx-ax, by-ay)/2, visit)` and dedupe footprints with a `Set`. Skip footprints whose bbox does not overlap the segment bbox. For each `footprint.edges` segment test proper intersection with orientation signs `o1 = cross(B−A, P−A)`, `o2 = cross(B−A, Q−A)`, `o3 = cross(Q−P, A−P)`, `o4 = cross(Q−P, B−P)`: blocked iff `o1*o2 < 0 && o3*o4 < 0` (strict: touching or collinear is not blocked). Return early on the first hit. Do not change any other behaviour in physics.ts.

Tests in `shared/src/physics.test.ts` (new `describe("sightBlocked")`): build a `CollisionWorld` the way existing tests do (find the helper there) with one square building 10×10 at the origin; segment through it → true; segment passing beside it → false; segment ending exactly on the facade (touching) → false; segment along an edge (collinear) → false; long segment crossing two cells and a building in the far cell → true; a billboard ad slot leg between the points (add `adSlots`) → false.

## 2. `server/src/ads/visibility.ts`

```ts
export interface Viewer {
  x: number;
  y: number;
  heading: number;
}
export type SightCheck = (ax: number, ay: number, bx: number, by: number) => boolean;
export function adVisible(slot: AdSlot, viewer: Viewer, sightBlocked: SightCheck): boolean;
```

Exactly the spec bullet: face point `F = position + 0.5·(cos h, sin h)` except posts (`F = position`); `d = viewer − F`; false if `|d| === 0` or `|d| > AD_VIEW_DISTANCE[kind]`; `faceAngle = acos(clamp(dot(n, d/|d|), -1, 1))` with `n = (cos h, sin h)`, posts use `min(faceAngle, π − faceAngle)`; require `faceAngle < AD_FACE_ANGLE`; `headingAngle = acos(clamp(dot((cos viewer.heading, sin viewer.heading), −d/|d|), -1, 1))`, require `< AD_HEADING_ANGLE`; finally `!sightBlocked(viewer.x, viewer.y, F.x, F.y)` (call it last, only when the cheap checks pass).

Tests `server/src/ads/visibility.test.ts` with a fake `sightBlocked` (`() => false` / `() => true`, and one spy asserting it is not called when out of range): billboard facing east at origin, cab 50 m east heading west → true; 121 m → false; 119 m → true; cab behind the billboard (west, heading east) → false; cab at 75° off the normal → false, 65° → true; cab heading away (east) → false; heading 55° off → true; post viewed from behind → true (double-sided); post 31 m → false; wall at 79/81 m; blocked sight → false; viewer exactly at F → false.

## Fence

`shared/src/physics.ts` (one new method + nothing else), `shared/src/physics.test.ts`, `server/src/ads/visibility.ts`, `server/src/ads/visibility.test.ts`.

## Done check

`timeout 600 npx vitest run --project shared shared/src/physics.test.ts`, `timeout 600 npx vitest run --project server server/src/ads/visibility.test.ts`, `npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck`, `timeout 600 npx eslint shared server/src/ads` — exit 0.
