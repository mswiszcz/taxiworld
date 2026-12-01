# cp-knock: harder, speed-dependent traffic knocks; followers brake for cabs

Read `cp-common.md` first. Base SHA: see dispatch message. Ports: server 3157, client 5257.

Read: `server/src/game/traffic.ts` (`TRAFFIC_KNOCK` :36, `hit()` :180, `knock()` :207, `tumble()` :238, `gapAhead`/`nextSpeed` ~:475, `place()` ~:512), `server/src/game/traffic.test.ts` (block "when a cab hits a car" :194), `simulation.ts:724 collide()` and where the traffic step is called, `docs/architecture/Terrain and Physics.md` / `Server.md` traffic sections.

## 1. Knock strength scales with the hit

Today a hit flings the car at Δv × 1.3 capped 22 m/s, hop `min(4.5, kick × 0.3)`, spin × 0.9 capped 7. The user wants "much more, dependent on the hit speed". New rules in `knock()` (`kick` = the raw Δv magnitude it already gets):

- fling factor = `fling + flingPerKick × kick` with fling 1.3, flingPerKick 0.06; velocity = Δv direction × kick × that factor, capped at `maxSpeed` 45.
- hop: `rise = max(rise, min(maxHop, hop × kick + hopSquare × kick²))` with hop 0.25, hopSquare 0.012, maxHop 12.
- spin factor 1.4, maxSpin 14.
- `minKick` 1.5 and the gentle-touch path stay as they are.
- Expected feel: a 5 m/s tap barely lifts the car; a 20 m/s hit throws it ~2 m into the air and several car lengths away, spinning.

Check whether `lift` can grow without bound or tunnel through walls at 45 m/s (walls are tested in "is stopped by walls"); if the faster car can pass through a wall in one tick, substep its slide, and report it.

## 2. Lane followers brake for cabs

`gapAhead`/`nextSpeed` only see other traffic, so a car keeps driving into a cab stopped in its lane. Make cabs count as obstacles exactly like traffic ahead: a cab whose centre is ahead of the follower along its heading within the same lookahead distance used for traffic, and within 1.8 m laterally of the lane line, counts as a car ahead with speed = the cab's velocity projected on the follower's heading (min 0). Pass the cab positions/velocities from `simulation.ts` into the traffic step (minimal signature change; keep the existing tests compiling).

## Tests (behaviour, ≤ 40-char names, contexts start with when/with/without)

- harder hit → farther displacement after 1 s (compare 8 vs 20 m/s cab).
- harder hit → higher peak lift.
- a 20 m/s hit lifts the car above 1.5 m (peak of the lift curve).
- follower stops behind a cab parked in its lane; does not brake for a cab in the next lane.
- update existing tests whose numbers change; don't delete behaviour tests.
  After they pass, break each new rule once and report which test went red.

## Fence

`server/src/game/traffic.ts`, `traffic.test.ts`, `server/src/game/simulation.ts` (only the traffic step call / cab data passed in), the traffic paragraphs of `docs/architecture/Server.md` or `Terrain and Physics.md` that state the knock numbers. No client changes.

Visual check: run your server + client, drive into traffic at speed (or use a harness), screenshot a knocked car in the air. Not required if the game will not cooperate; then say so.
