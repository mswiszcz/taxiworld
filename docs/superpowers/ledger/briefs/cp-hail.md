# cp-hail: interested people in the player's view

Read `cp-common.md` first. Base SHA: see dispatch message. Ports: server 3156, client 5256.

Read: `server/src/game/customers.ts` (`refresh` :170, `surround`, `spawnAt`, `expire` :247, `inSight`), `customers.test.ts` (block "when refreshed around an empty cab" :86 and the expiry block :146), `simulation.ts:1075-1090` (Watcher built from the cab), `shared/src/constants.ts` CUSTOMERS, `docs/architecture/Game Rules.md` customer/hailing paragraphs.

## Problem

After a drop-off the player sees nobody to pick up: `surround()` spawns only at unseen spots 40–200 m away. The user wants new customers spawned in sight so there is someone to pick up immediately.

## Rule (add to `surround()`; keep the existing sector top-up as it is)

For each empty cab (a seeker):

1. Count interested, unreserved customers "in view": distance 25–110 m from the cab and |bearing − cab heading| ≤ 45°.
2. If fewer than 2, spawn customers until there are 2 in view, using `city.spawnPoints` inside that view band. Pick the candidate with the smallest angle off the heading; ties → nearer first. Skip a point that is within 15 m of an existing customer or within 30 m of another cab (reuse the existing keep-clear rule). The cab's own road is allowed for these view spawns.
3. Respect `CUSTOMERS.max` (stop when the pool is full).
4. If no candidate exists in the band, spawn nothing (no fallback).
5. View spawns get the normal lifetime; `expire()` already keeps people while they are in sight — leave it.

Remove or rewrite the test that asserts no spawns in sight; the sector top-up rule ("only on unseen stops") still applies to the sector spawns and keeps its test.

## Tests (behaviour, ≤ 40-char names, contexts start with when/with/without)

- puts two people in the cab's view.
- adds none when two are already in view.
- never spawns behind the cab (bearing > 45°).
- prefers points nearest the heading line.
- keeps the pool cap.
- spawns none when the band has no points.
  After they pass, break each rule once and report which test went red.

## Fence

`server/src/game/customers.ts`, `customers.test.ts`, the customer-spawning paragraph of `docs/architecture/Game Rules.md` (and `docs/gdd` only if it states the old "out of sight" rule). No client changes.

Visual check: run your server + client, join, screenshot the chase view right after spawning — a hailing customer should be visible ahead.
