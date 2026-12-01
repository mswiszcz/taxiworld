# Review: cab-polish range f1d9e1d..0895073 (feat/cab-world)

Read-only review. Order: architecture, correctness, tests, performance, docs.
Checks run:

- vitest on simulation, traffic, customers, client/net, physics, crowdMood and trafficClearance: 272/272 pass.
- `validateCity` on all four shipped maps: 0 errors (london took 599 ms).
- One standalone traffic probe (script in this folder: `probe.ts`) that confirmed finding 1.

## S1: breaks play

### 1. Traffic brakes for a cab that is behind it, so it stops 8 m before every lane end

`server/src/game/traffic.ts:490-494` (next-lane loop in `nearestAhead`) and `traffic.ts:498-509` (`cabOnLane`)

`cabOnLane` projects the cab onto the lane with `directedAlong`, which clamps to the lane's ends. It then measures `lateral` only across the tangent at that clamped point, and ignores the real distance that `directedAlong` already returns. The next-lane loop also has no `along > 0` guard. So any cab standing behind the start of the next lane, on its straight extension, projects to `along = 0` with `lateral ≈ 0`. On a straight road that includes a cab tailing the traffic car on its current lane. The car then sees a leader at `gap = remaining` and stops dead once `remaining < 8`.

Probe: two collinear one-way lanes of 200 m. A traffic car cruises at 12 m/s with a cab following 25 m behind at 12 m/s. With no cab, the minimum speed is 12.00. With the cab, the minimum speed is 0.00 at x = 192, which is 8 m before the lane end. It stays stopped until `patience` (4 s) turns off the next-lane check.

In play, every car you follow brake-checks you at each junction, and you rear-end it or get knocked about. The same clamp also makes a car on the current lane brake for a cab that is past the lane's end on its extension line.

Fix: in `cabOnLane`, use `directedAlong(...).distance` (measured from the driving line, with the lane offset applied) as `lateral`. Also reject projections clamped to the end points: require `0 < along < length`, or require the cab's distance to the clamped point to be ≤ `cabLateral`. In the next-lane loop, require `spot.along > 0`.

Test to add: "ignores a cab behind it", with collinear lanes and the car near the lane end. The existing "does not brake for a cab in the next lane" only covers the 90° loop, where the clamp happens to give a large lateral.

## S2: visible bug or real risk

### 2. Client skips airborne traffic, but the server still collides with it

`client/src/net/prediction.ts:166` (`car.lift > 0 || …` continue) vs `server/src/game/traffic.ts:194-212` (`hit`) and `simulation.ts:766`

The server's traffic `state.z` is ground height. Lift lives only in `knock.lift`, and `resolveCarPair` gates on `|a.z - b.z| > 1.2`, so `hit()` ignores lift. Knocks now hop at up to 12 m/s, which gives about 3.3 m of lift.

Scenario: you knock a car, it flies up, and you drive on under it. The client test "drives under it" passes. The server resolves the contact against a car 3 m overhead, so the cab gets a soft push (the knocked, low-kick branch) or a second knock with more spin and hop. Then a correction arrives.

`Client.md` states the client contact works "the way the server's `Traffic.hit` does", which is not true.

Fix: in `Traffic.hit`, return false when `car.knock && car.knock.lift > 0`, matching the client. Alternatively compare `z + lift` on both sides. Add a server test next to "drives under it".

### 3. Knocked-car state differs: client wall vs server soft push, plus the 1 s memory has no server counterpart

`client/src/net/prediction.ts:163-181` vs `server/src/game/traffic.ts:198-205`

The server treats a knocked car (`car.knock` set, which includes the ~1.2 s slide and the recovery after it) with the light body. A low kick pushes both cars. A higher kick re-knocks it every tick it overlaps. The server keeps no memory of earlier knocks.

The client cannot see `knock` state (`TrafficView` carries only `lift`), which leads to two mismatches:

- **Car knocked by another cab, or knocked more than 1 s ago and still sliding:** the client treats it as a 1000 kg wall and the cab bounces off. The server lets the cab shove through it.
- **Car the client knocked itself, within the last 1 s:** the client ignores the car entirely and drives through it. The server keeps resolving and pushing.

Scenario: pushing a tumbling car along a kerb, or ploughing through a pile-up. This causes rubber-banding of 1–2 m.

Fix (choose one):

- (a) Add `knocked: boolean` (or knock time) to `TrafficView`. The client then uses the knocked-body branch exactly as the server does, and the 1 s memory is dropped.
- (b) Give the server the same per-cab 1 s memory, and send `knocked` so others resolve with the light body.

I recommend (a): it removes a client-only rule.

### 4. Extrapolation divides by snapshot arrival spacing, so jittered arrivals fling entities

`client/src/net/interpolation.ts:68-76`, with frames stamped with `now` at `client/src/play/match.ts:515-516`

`lead = min(ahead, 100) / (last.time - before.time)` uses client arrival times. Extrapolation runs only after a delivery stall. Stalls often end in a burst where two snapshots arrive 1–2 ms apart. If the next stall follows, then lead ≈ 100/1.

Example: a traffic car that moved 0.7 m between the two server snapshots is pushed about 35–70 m ahead for a few frames. The `TELEPORT_DISTANCE` check only applies to the source displacement, not to the extrapolated one.

Fix: stamp frames with server time (`tick × TICK_DT × 1000`, offset once to the local clock), or compute velocity from the tick delta, as `TrafficTrack` already does. Also clamp the extrapolated displacement, for example to `TELEPORT_DISTANCE × lead`.

Test to add: two frames 1 ms apart.

### 5. Input queue never drains a standing backlog, so latency ratchets up to cap (6 ticks, about 100 ms)

`server/src/game/inputQueue.ts:28-38`

Extra steps are allowed only while `debt > 0`, and debt comes only from empty ticks. Any backlog that builds without a preceding wait stays at that depth forever (one in, one out). Ways it builds:

- The server drops ticks past `MAX_CATCH_UP_TICKS` (`world.ts:110-114`) under load or GC.
- The client runs a hair fast.
- A burst arrives longer than the debt owed.

Once the backlog hits cap, every new input pushes out the oldest one, so real throttle and steer values are discarded (only hop and dash survive), and corrections follow. A standing queue also delays this cab for every other player, and for pickups and traffic hits, by up to 100 ms. Tests cover wait, catch-up and cap, but not recovery from a standing queue.

Fix: track the queue length over a window. When it stays above 1 for N ticks (for example 30), allow one extra step at most once per M ticks. The total stays bounded (for example ≤ 2 % over ticks), so the speed-hack guarantee holds in a weaker, bounded form. Document that in `Server.md`.

## S3: minor

### 6. Effect timers diverge between client and server under waits and catch-up

`client/src/net/prediction.ts:150` ticks effects once per predicted step. The server ticks them once per server tick (`Server.md`, "Effect timers still tick once per server tick"). During wait or catch-up ticks, Turbo Tea, spin and slick end at different moments, so you get a small correction at effect end.

`Client.md` still says the replay "predict[s] identically". Either tick effects per step on the server for queued humans, or note the gap in the docs.

### 7. Benched (non-solid) cabs and party "held" cabs still steer traffic

`server/src/game/simulation.ts:430-433` passes every cab to `traffic.step`, but `solid()` excludes benched cabs and every cab while held. Traffic can queue behind an invisible benched cab, then give up after 12 s and respawn.

Fix: pass only `solid(cab)` cabs.

### 8. A customer reserved for the seeker itself does not count as interested

`server/src/game/customers.ts:303-309`. The filter `reservedFor === null || now >= reservedUntil` treats a customer held for this cab (poach priority) as missing, so one extra spawns in view.

Fix: `!reservedForOther(customer, seekerNet, now)`. That needs the net on `Watcher`.

### 9. Per-tick allocation in the traffic follower loop

`traffic.ts:479-483` allocates a `cabs.filter(...)` array for every traffic car on every tick: 300 × 60 per second. `consider` closures and `Leader` objects add to that.

Fix: compute the reachable cabs once per car without allocating, or bucket the cabs once per tick.

### 10. Crowd dodges scan every car, not the nearby set

`worldView.ts:703-710` passes `this.threats` (all traffic and cabs, up to about 300) to `Reactions.react` for every near crowd member, every frame. With `MOVING_SPEED` now 0.5 m/s, almost every moving car is evaluated (`atan2` and `sin` in `dangerHalfWidth`). `nearCars` is already computed.

Fix: pass `this.nearCars` (radius `CROWD_RADIUS + PUSH_RADIUS` covers it). `walkers.update` (`worldView.ts:681`) can use the same list.

### 11. Pedestrians are pushed out of the un-shoved traffic pose

`worldView.ts:567-577` shoves drawn traffic out of the cab, but `collectCars` and `escapeCars` use the raw `pose` (`trafficMover`). So people are cleared from where the car isn't drawn, and can stand inside the shoved car by up to the shove distance, about 2 m.

Fix: store the shove per id and apply it in `trafficMover`.

### 12. Draw-time clearance gates on `pose.z === 0`, so it pops at landing

`worldView.ts:571`. `pose.z` is the interpolated lift, which reaches exactly 0 only once both frames have 0. On landing next to the cab, the shove switches on in one frame, a jump of up to the full overlap.

Fix: use a small threshold (lift < 0.2), or fade the shove in by lift.

### 13. A traffic car seen for the first time takes the top surface

`client/src/net/prediction.ts:225`. `groundHeight(x, y, Infinity)` puts a car under a bridge onto the deck for its first snapshot, so a cab on the deck can predict a hit against it for one snapshot.

Fix: use the interpolated `trafficPoses` height, or `terrainHeight` when there is no history.

### 14. Merged abutment tip uses one height across the whole crossing width

`shared/src/physics.ts:787-798`. The tip height is `heightAt(midpoint)` across the merged deck plus 2.5 m flare each side. That can be about 30 m on dual carriageways. On a bank that slopes across the road, one carriageway meets the street with a ledge of cross-slope × half-width (about 0.75 m at 5 %). Before, each carriageway had its own tip height.

The validator passes on the current maps, but it does not check that the tip meets the terrain flush. Consider sampling the tip height per edge (left and right), or adding a validator check for tip step versus terrain.

### 15. Per-frame allocations in `drawTraffic` and `clearance`

`worldView.ts:559-565` allocates the `cab` and `cabSize` objects every frame. `trafficClearance.ts:25-29` allocates two heading arrays and four axis tuples per nearby car, and returns a new `Shove` object. This is small but sits on the hot path; hoist or reuse the scratch objects.

## Docs not backed by code

- **`Client.md` traffic contact:** "resolves the cab … the way the server's `Traffic.hit` does … Cars with lift (in the air) … are skipped". The server does not skip lift and has no 1 s memory (findings 2 and 3).
- **`Server.md`/traffic spacing:** "within 1.8 m of the car's driving line". The code measures across the tangent at a clamped projection, not distance to the line (finding 1).
- **`Client.md` prediction:** "predict identically". This no longer holds for effect timers under the input queue (finding 6).
