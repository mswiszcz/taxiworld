# cp-crowd: people never clip through vehicles

Read `cp-common.md` first. Base SHA: see dispatch message. Ports: server 3155, client 5255.

Read: `client/src/render/crowdMood.ts` (`DODGE_SPEED` :38, `HIT_HALF_WIDTH`, `impactSeconds` :72-81, `react` :128-133, `Mover`, `trackMover`), `walkers.ts` (`CAR_CLEARANCE` :39, crossing check :177), `fauna.ts` (threats :312), `client/src/render/worldView.ts` (`drawCrowd` incl. the `if (far)` branch ~:655, `drawCustomers`, `collectCars`, `trafficMover`), `crowd.ts` (`near` spatial grid, far distance :66), their tests, `docs/architecture/Client.md` crowd section, `docs/art/Vehicles and Characters.md` people section.

## Problem

Pedestrians, customers and dogs visibly pass through the player cab (and traffic). They have no physics, only a client dodge that fails when the vehicle is slow (< 6 m/s), sliding sideways, turning toward them after their one leap, or when they are far-LOD walkers.

## Rules

1. Dodge trigger: any threat moving faster than 0.5 m/s. Lookahead time = `max(1.2, (3 + 0.15 × speed) / speed)` seconds (replaces the `DODGE_SPEED` gate).
2. Danger lane half-width = `1.0 + |sin(slip)| × 2.2 + 0.5`, where slip is the angle between the threat's velocity and its heading (use the heading the Mover already has or add it to `Mover`).
3. A figure may dodge again during its leap or recovery when a new threat's impact time is shorter than the one it is dodging.
4. Push-aside pass, after reactions, every frame: any figure whose drawn position lies inside a threat's footprint (oriented box 4.4 m × 2.0 m centred on the vehicle, expanded by 0.4 m) is moved to the nearest point just outside that expanded box. Applies to near walkers, far walkers (no animation change for far ones), customers (move the figure and its shadow; the pickup ring stays at the kerb point) and dogs. Threats: own cab, remote cabs, traffic (use `collectCars`). Use `crowd.near` / existing grids so cost stays bounded.
5. Road crossing: while a walker is on the carriageway, re-check threats every 0.25 s; if any threat's impact time is under 2 s, the walker crosses at 2× speed until off the road.
6. Dogs: threats include traffic and remote cabs, not only the own cab.

## Tests (behaviour, ≤ 40-char names, contexts start with when/with/without)

One or more per rule: dodges a cab creeping at 2 m/s; a sliding cab threatens someone beside its path; re-dodges a closer second threat; a figure inside a footprint ends outside it (box rotated 30°); a crossing walker hurries when a car approaches; a dog flees traffic. After they pass, break each rule once and report which test went red.

## Fence

`client/src/render/crowdMood.ts`, `walkers.ts`, `fauna.ts`, `crowd.ts`, their tests, and in `client/src/render/worldView.ts` only `drawCrowd`, `drawCustomers`, the fauna call and `collectCars`/`trafficMover` (another worker edits `drawTraffic`; do not touch it). Docs: the crowd paragraphs in `docs/architecture/Client.md`.

Visual check: harness or live — cab moving slowly through a group of pedestrians; screenshots show nobody inside the cab body.
