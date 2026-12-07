# Brief: bus hitbox and tighter Close Shave

## Workspace

- Worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/bus-hitbox-close-shave`
- Branch: `feat/bus-hitbox-close-shave`, base `51d0ea8dba562a6c6612825f5150e9f0d034c6b4`
- Work only there, with absolute paths, even if a system note names another directory.
- `git commit` needs the sandbox off. Commit on the branch. Do not push. No new dependencies.
- Never put `.env` in a shell command. Use `trash`, not `rm`; `rg`, not `grep`. Temp files in `$TMPDIR`.
- Prefix npm commands with `npm_config_cache=$TMPDIR/npm-cache`.

## Read first

- `/Users/mswiszcz/Labs/Taxiworld/CLAUDE.md` and `docs/superpowers/ledger/briefs/ca-common.md` (project rules: no code comments, test behaviour not constants, spec names ≤ 40 chars starting contexts with when/with/without).
- `docs/superpowers/ledger/collision-accuracy.md` (what the previous change did and its known limits).
- `shared/src/physics.ts` from `CarBody` to `flungVelocity` (capsule contact: half length = `radius`, half width = `CAR_WIDTH_SHARE × radius`).
- `shared/src/constants.ts` (`TRAFFIC_CONTACT_BODY`, `CAR_WIDTH_SHARE`, `TIPS.nearMiss`).
- `server/src/game/traffic.ts`, `server/src/game/simulation.ts` (`obstaclesAround`, `observeTips`, traffic pair resolution), `server/src/game/tips.ts` (`observePasses`).
- `client/src/net/prediction.ts` (`meetTraffic`, `TRAFFIC_BODY`), `client/src/net/trafficLead.ts`, `client/src/render/vfx/comicWords.ts` (`BumpWatch`), `client/src/play/streetSmash.ts` (`smashersFrom`), `client/src/render/models/traffic.ts` (`trafficLook`, `BUS_EVERY`).

## Task 1: the bus gets a bus-sized hitbox

Today every traffic car, the bus included, collides as a 4.4 m × 2.0 m capsule, so the ends of a bus can be driven through. Which car is a bus is decided on the client only (`id % BUS_EVERY === 4` in `client/src/render/models/traffic.ts`).

Rules:

1. Move the "which traffic id is a bus" rule into `shared` so server, prediction and renderer use one function. The renderer's `trafficLook` must call it; delete the client-only copy of the rule. No wire-format change: the id already travels in snapshots.
2. Measure the bus model's real footprint (length and width in metres as drawn in game, after any scale the renderer applies) and record how you measured it in your report. Give the bus a contact body from that: half length and half width. The body spec type gains an explicit half width for bodies that are not car-proportioned; cars and cabs keep `CAR_WIDTH_SHARE × radius`. Do not change the car or cab shape.
3. Everything that collides with or measures against a traffic car must use that car's own body: server cab↔traffic and traffic↔traffic pairs (heavy and knocked), the client predictor (`meetTraffic`, contacts, predicted knock), `BumpWatch`, `smashersFrom`, and the tip obstacles in `simulation.ts`. Server and predictor must stay identical (there is a parity test in `server/src/game/traffic.test.ts`; extend it with a bus).
4. Check every broadphase and reach that assumes the car size (`MAX_CAR_RADIUS` in `shared/src/physics.ts`, `TRAFFIC_BODY.radius * 2` in `traffic.ts`, the box reject in `carContact`, `obstaclesAround`'s `reach`, the predictor's body filter, `TRAFFIC_LEAD`). A bus must not be skipped by any of them.
5. Lane following: followers measure centre-to-centre gaps (`TRAFFIC_SPACING.stop` = 8 m, spawn spacing). A stopped car behind a bus, a bus behind a car and a bus behind a bus must not overlap and should leave about the same bumper gap two cars leave today. Same for a bus stopping behind a cab.
6. Walls: keep the wall test for a knocked bus sensible. Decide whether the existing circle radius is right for a bus and say why in the report; do not make a knocked bus stick in streets it drove down.
7. A knocked bus keeps the current knock behaviour (it flies like a car). Do not retune mass or fling.

Tests (behaviour, on small synthetic setups):

- a cab driving into the rear end, the front end and the side of a bus is stopped at the bus body, at each of several speeds including one fast enough to cover more than the bus width in a tick;
- a cab passing alongside a bus with clear air between the bodies has no contact;
- a cab touching a car at a position that would be inside a bus body but outside a car body: contact for the bus id, none for a car id;
- server and predictor agree on a bus contact (parity test);
- stopped queues with a bus in each position do not overlap;
- after the tests pass, break each new rule once and say which test went red.

## Task 2: Close Shave measured from the bodies

Today a Close Shave counts when the centres are within `cab radius + obstacle radius + TIPS.nearMiss.distance` (7.4 m for two cars). The bodies are now about 2 m wide, so a pass with up to 5.4 m of air beside the cab pays the tip.

Rules:

1. "Near" means the gap between the two capsule bodies is at most `TIPS.nearMiss.distance`. Use the shared capsule contact with slack for this, with each obstacle's own body (so a bus is measured from the bus body). No separate distance formula.
2. Set `TIPS.nearMiss.distance` to 1.5 (metres of air between the bodies). Intent: passing a car in the adjacent lane counts, passing two lanes away does not.
3. Everything else in the rule stays: minimum speed, cooldown, no tip when the pass included a collision, combo reset on touching traffic, other cabs count as obstacles.
4. Keep `obstaclesAround` cheap: a box reject before the capsule test.

Tests: side pass with 1 m of air pays; side pass with 2.5 m of air does not; nose-to-tail pass close behind/ahead along the same line follows the same body-gap rule; a pass beside a bus is measured from the bus body; existing tip tests updated only where the old centre distance was assumed.

## Docs (Obsidian flavour, same commit series)

Update `docs/architecture/Game Rules.md` (Close Shave rule), `docs/architecture/Server.md` and `docs/architecture/Terrain and Physics.md` (traffic bodies, bus), `docs/architecture/Client.md` if the predictor text names the body, `docs/gdd/Game Design Document.md` if it states the Close Shave distance. Every sentence must match code. Add a short "Bus hitbox and Close Shave" section to `docs/superpowers/ledger/collision-accuracy.md` and remove the bus item from its known limits.

## Done check

Run in the foreground, each wrapped in `timeout 600`:

```
npm_config_cache=$TMPDIR/npm-cache npx vitest run --project shared --project server
npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client
npm_config_cache=$TMPDIR/npm-cache npm run typecheck
npm_config_cache=$TMPDIR/npm-cache npm run lint
```

Fix until all pass, at most 3 attempts each. Zero warnings. Do not run a browser.

## Report

```
SHA: <full sha>
Bus footprint: <length × width, how measured>
Scoped tests: <command> → <result>
Rules broken on purpose: <rule → test that went red>
Decisions: <walls, spacing, anything you chose>
Open questions: <none | list>
```
