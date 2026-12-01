# Task P — billboard and post legs block cars (shared physics)

Workspace: /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-p (branch ads/p). Read `ads-common.md` next to this file first.

Also read: `shared/src/physics.ts` (WorldSource ~:43, CollisionWorld constructor ~:199, `addWall` ~:339, `addProp` ~:350, `isBlocked` ~:293, `resolveWalls` ~:300) and `shared/src/physics.test.ts` (find the blockade / building-wall collision tests and copy their style).

## Change

1. `WorldSource` adds `"adSlots"` to the optional `Partial<Pick<CityData, ...>>` list.
2. In the CollisionWorld constructor, after props: every slot in `source.adSlots ?? []` goes through a new private `addAdSlot(slot)`.
3. Legs (all geometry in world metres; `n = (cos heading, sin heading)` is the face normal, `u = (-sin heading, cos heading)` runs along the face):
   - billboard: two legs at `position - n*0.4 ± u*4.5`, radius 0.3.
   - post: one leg at `position`, radius 0.12.
   - wall: nothing (it is painted on a building, which already collides).
4. A leg is a wall segment with `ax=bx, ay=by` and `halfWidth = radius`, added with the same `walls.addSegment` call `addWall` uses. Check that `resolveWalls` and `isBlocked` handle a zero-length segment (distance to a point). If they divide by the segment length, use a 0.01 m segment along `u` instead and say so in the report.

Export nothing new unless tests need it.

## Tests (in `shared/src/physics.test.ts`)

- with a billboard: `isBlocked` true at each leg, false at the face centre `position` (between the legs, the face is 5 m up).
- with a billboard: a car driven at the left leg is stopped/pushed (copy the blockade test's stepping pattern).
- with a post: `isBlocked` true at the post position.
- with a wall slot alone (no building): `isBlocked` false at its position.

## Fence

`shared/src/physics.ts`, `shared/src/physics.test.ts`.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-p
timeout 600 ./node_modules/.bin/vitest run --project shared
timeout 600 ./node_modules/.bin/tsc -p shared --noEmit && timeout 600 ./node_modules/.bin/tsc -p server --noEmit && timeout 600 ./node_modules/.bin/tsc -p client --noEmit && timeout 600 ./node_modules/.bin/tsc -p tools --noEmit
./node_modules/.bin/eslint shared/src/physics.ts shared/src/physics.test.ts
./node_modules/.bin/prettier --check shared/src/physics.ts shared/src/physics.test.ts
```

Fix until it passes, at most 3 attempts.
