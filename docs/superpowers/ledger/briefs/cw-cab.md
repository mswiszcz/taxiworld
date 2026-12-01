# cw-cab — passenger in the cab, cab interior

Read `docs/superpowers/ledger/briefs/cw-common.md` first. Task name `cab`, ports 3150/5250, browser session `cw-cab`.

## Problem (user)

1. "The passenger is not visible in the car."
2. "Fix the car interior."

## Known (lead)

- The cab models (`client/public/models/*.glb`, loaded via `client/src/render/models/library.ts`, built in `client/src/render/models/car.ts`) have a `driver_seat` node; `car.ts:355` seats the driver there (`buildDriver`, `models/driver.ts`). No passenger is ever added. `client/src/play/match.ts` keeps `passengerColor` (customer tint) only for the HUD avatar; `match.ts:534`/`animateRiders` animates the boarding jump into the cab and the exit at drop-off.
- `client/src/render/cabMounts.ts` handles the cockpit view: hides glass/driver, swaps shell panels to DoubleSide, adds a steering-wheel rim. Camera views live in `client/src/game/cameraView.ts` / `client/src/render/chaseCamera.ts` / `cameraDirector.ts`.
- Other cabs (rivals, bots) are drawn as instanced batches in `worldView.ts` (`cabBatches`); their snapshot shows whether they carry a fare (check `shared/src/protocol.ts`).

## What to do

1. **Investigate first**: screenshot the own cab from the chase camera, the cockpit view and a close orbit, empty and with a fare, for every cab model. List what is wrong with the interior (missing seats/dashboard, holes, z-fighting, backfaces, see-through shell, driver clipping, floating parts, wrong scale) with screenshots. Fix every item you find.
2. **Passenger**: while a fare is aboard, a seated passenger figure (reuse the customer/pedestrian look in that customer's tint — `models/people.ts` or the walker figures) sits in the back seat (rear passenger side for a taxi), visible through the windows from the chase camera and from the cockpit (turn of the head is a bonus, not required). Appears when the boarding jump lands, disappears when the exit animation starts; a poached passenger moves with the fare. Rival cabs carrying a fare show a passenger too if the snapshot says so and it stays cheap (one extra instance per carrying cab); if the instanced path makes that hard, report and do the own cab only.
3. If a seat node is missing in a model, derive the back-seat position from the existing nodes (driver seat mirrored back) in code; no image/asset files. Editing the .glb files is out of scope.

## Tests (behaviour)

Pure helpers: passenger seat placement from the mounts, visible ⇔ carrying (including poach and drop-off timing), cockpit trim keeps the passenger visible. Break each rule once.

## Fence

`client/src/render/models/{car,driver,people}.ts`, `client/src/render/cabMounts.ts` (+ tests), new files under `client/src/render/`, the rider/passenger hunks of `client/src/play/match.ts`, the cab hunks of `client/src/render/worldView.ts` (not `drawTraffic`, not buildings/roads), `docs/art/Vehicles and Characters.md`, `docs/architecture/Client.md`.

## Done check

gm-common checks for client (+ shared if touched). Screenshots before/after: chase, cockpit, orbit; empty vs carrying.
