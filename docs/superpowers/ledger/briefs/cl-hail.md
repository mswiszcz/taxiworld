# cl-hail — no single target after a drop-off; random interested people along the road

Read `docs/superpowers/ledger/briefs/cl-common.md` first. Task `hail`, ports 3161/5261.

## Problem (user)

2. "After the player finishes, don't lead him to one specific person, just randomize around people who are interested in taking a ride, keep randomizing, along the road."

## Known (lead)

- `server/src/game/simulation.ts:977-988` `tryDropoff` calls `guideCustomer`; `:632-636` reserves a customer for that cab for 30 s (`GUIDED_CUSTOMER_SECONDS` `:82`).
- `server/src/game/customers.ts`: `ensureNear` `:134-156` (reuse/spawn within 150 m, ≥30 m from cabs), `customerTarget` `:63-66` (12 + 0.6/cab, 12–120), `chooseStop` `:231-250` (hotspot / near empty cab / any spawn point), `trim` `:162-171` (INTEREST_RADIUS 250 m). Stops are `city.spawnPoints`.
- Client: `client/src/game/navigation.ts` (`pickableCustomers` `:42-46`, nearest 3 `:184-186`, `planRoute`, `aimPoint`), `client/src/play/match.ts:981-1000` feeds the guide arrow (arrow can also be hidden by the player; keep that toggle).

## Decisions (lead)

- No reservation of one customer for one cab after a drop-off (remove `guideCustomer` and the reservation path entirely, plus `pickableCustomers` filtering that only existed for it).
- While a cab is empty: guide arrow hidden (no single target). The player finds fares by seeing interested people hail along the roads.
- Interested people keep appearing at random places along roads around every empty cab: a few within sight (e.g. 3–5 within 40–200 m, on the kerb of a road, spread in different directions, not all on the cab's current road), and the set keeps re-rolling: people the cab ignored or drove away from fade out after a while (say 20–40 s) and new ones appear elsewhere along the road, without ever popping in or out within ~30 m of a cab or on camera if avoidable. Total pool caps stay. Pick exact numbers from play; state them.
- Arrow returns while carrying a fare (drop-off) exactly as today.

## Tests (behaviour, server + client)

After a drop-off no customer is reserved; an empty cab always has ≥N interested people within the band after the refresh; ignored people expire and are replaced elsewhere; spawns respect the cab-distance and road rules; arrow hidden when empty, shown when carrying. Break each rule once.

## Fence

`server/src/game/customers.ts`, the customer/drop-off/guide hunks of `server/src/game/simulation.ts` (not `collide()`, not bots' names), `shared/src/constants.ts` (customer constants), `client/src/game/navigation.ts`, the guide-arrow hunks of `client/src/play/match.ts`, their tests, `docs/architecture/Game Rules.md`, `docs/architecture/Navigation.md`, `docs/art/UI and VFX.md` (guide arrow), `docs/architecture/Server.md` (customers). Bots (`server/src/game/bots*`) may use customers; keep them working, adapt only what breaks.

Report per gm-common plus: a 2-minute live drive after a drop-off — count of distinct interested people seen and how often the set changed; chase-camera screenshots.
