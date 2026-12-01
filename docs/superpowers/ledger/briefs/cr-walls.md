# cr-walls: people never stand inside buildings

Read `cp-common.md` first (substitute branch/worktree/session `cr-walls`, screenshots in `scratchpad/cr/walls/`). Base SHA: see dispatch message. Ports: server 3161, client 5261.

Read: ledger `docs/superpowers/ledger/cab-polish.md` "Round 2" findings; `shared/src/physics.ts` (`CollisionWorld` :247, `addWall`, `forEachEdge`, `isBlocked` :349, `pointInPolygon` :1077); `client/src/render/crowdMood.ts` (`Reactions.react`/`dodge` :182-246, `pose` :248-283, `escapeCars` :120-140); `client/src/render/worldView.ts` (`drawCrowd`, `drawCustomers`); `client/src/render/fauna/fauna.ts` (:343-353), `fauna/behaviour.ts` (:84-86); their tests.

## Rules

1. New `CollisionWorld.keepOutside(x, y, radius, out): boolean` in `shared/src/physics.ts`:
   - Store each building footprint (polygon + bounding box) in the world's existing spatial grid cells (or a parallel grid) when the world is built.
   - If (x, y) lies inside a building footprint: move it to the nearest point on that footprint's boundary, then `radius` further outward (away from the polygon's interior). Return true.
   - Else, if (x, y) is within `radius` of any wall edge: move it to exactly `radius` from the nearest such edge, on the side it was already on. Return true.
   - Else leave it and return false. `out` receives the result in every case. No allocation per call.
2. Every drawn figure position is passed through `keepOutside` (radius 0.35 for people, 0.4 for dogs) as the last step before drawing, after dodge, push-aside and walker offsets: near walkers, far walkers, customers (figure + shadow; the pickup ring stays on its kerb point), dogs. Do it in `worldView.ts` (`drawCrowd`, `drawCustomers`) and `fauna.ts` where the final position is set.
3. Dodge side: `Reactions` gets an optional `isFree(x, y): boolean` (wired from worldView to `!world.isBlocked(x, y, 0.35)` plus not inside a footprint — expose a cheap `insideBuilding(x, y)` on CollisionWorld if needed). When choosing the leap side: if the landing point on the preferred side is not free, use the other side; if neither is free, use the side whose landing point is free at the shortest distance tried among 4, 3, 2, 1 m; if none, don't leap (stay, the push-aside still applies).
4. Order of push-aside vs walls: run `escapeCars` then `keepOutside`; if `keepOutside` moved the figure back inside a car footprint, leave it (the car will move); never loop.

## Tests (behaviour, ≤ 40-char names, contexts start with when/with/without)

- keepOutside: point deep inside a big footprint ends on the outside within radius+ε of the boundary; point near a wall is moved to radius; point in the open is untouched; concave (L-shaped) footprint corner case.
- dodge: picks the open side when a wall is on the preferred side; shortens when both sides are tight; does not leap when boxed in.
- a customer pushed by a car toward a wall ends outside the building.
  After they pass, break each rule once and report which test went red.

## Visual check

Harness page (cp-common) with real WorldView against a real city (london) around a narrow street with buildings close to the pavement: cab passing at 2 and 15 m/s, screenshots in `scratchpad/cr/walls/`; nobody inside a wall. Delete the harness before committing.

## Fence

`shared/src/physics.ts` (new `keepOutside`/`insideBuilding` and the footprint index only), `shared/src/physics.test.ts`, `client/src/render/crowdMood.ts`(+test), `client/src/render/worldView.ts` (`drawCrowd`, `drawCustomers`, wiring), `client/src/render/fauna/fauna.ts`, `fauna/behaviour.ts`, docs `docs/architecture/Client.md` crowd paragraph, `docs/architecture/Terrain and Physics.md` collision world section.
