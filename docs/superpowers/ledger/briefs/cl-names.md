# cl-names — random name generator

Read `docs/superpowers/ledger/briefs/cl-common.md` first. Task `names`, ports 3163/5263.

## Problem (user)

6. "Add a random name generator" — for player/guest names, passengers and bots/rival cabs.

## Known (lead)

- Bots: `server/src/game/simulation.ts:97-118` `BOT_NAMES` (20 names), `:668` picks by `net % length`.
- Guests: `server/src/http/auth.ts:24-26` (username 3–20 chars), `:34` guest names; `shared/src/constants.ts:194` `GUEST_NAME_PATTERN`. Landing page has the field "YOUR CAB NAME" and a DRIVE button (find it under `client/src/`, e.g. `grep -rn "CAB NAME" client/src`).
- Customers have no names (`server/src/game/customers.ts:16-27`). Customer speech lines: `client/src/game/speech.ts:4`. Passenger HUD avatar: `client/src/play/match.ts` (`passengerColor`).

## What to do (exact)

1. New `shared/src/names.ts`:
   ```ts
   export function randomName(rand?: () => number): string; // "Ruby Okafor"-style first + last, London-flavoured mix, ≤ 20 chars, matches GUEST_NAME_PATTERN
   export function nameFromSeed(seed: number): string; // deterministic: same seed → same name
   export function randomCabName(rand?: () => number): string; // fun cab handle for the landing field, e.g. "Swift Sid", "Midnight Mabel"; ≤ 20 chars, matches GUEST_NAME_PATTERN
   ```
   Word lists inline (≥ 40 first names mixed gender/origin, ≥ 40 surnames, ≥ 30 adjectives for cab handles). Use a small seeded PRNG (mulberry32) for `nameFromSeed`. Export from `shared/src/index.ts` if the package has one.
2. Bots: replace `BOT_NAMES` with `randomName()` per bot (unique among bots in the match; retry at most 10 times).
3. Landing page: the cab-name field starts filled with `randomCabName()` and gets a small dice button (🎲 text or an icon drawn in CSS, styled like the page) that re-rolls it. The player can still type their own. Keep keyboard accessible (button with aria-label "Random name").
4. Guest login with an empty name (if the server allows it today) gets `randomCabName()`; do not change the validation rules otherwise.
5. Passengers: the client shows the passenger's name from `nameFromSeed(<customer id as number>)` (hash the id string if it isn't numeric) next to the passenger avatar in the HUD while carrying, and in the pickup speech line if one exists (e.g. "Ruby: To the Strand, please!"). No protocol change.

## Tests (behaviour)

Names match `GUEST_NAME_PATTERN` and ≤ 20 chars over 1000 draws; `nameFromSeed` is deterministic and varies over seeds (≥ 200 distinct over 1000 seeds); bot names unique in a match; dice button re-rolls the field. Break each rule once.

## Fence

New `shared/src/names.ts` (+test), `shared/src/index.ts` (export line), the `BOT_NAMES` hunk of `server/src/game/simulation.ts`, `server/src/http/auth.ts` (empty-name default only), the landing page file(s) under `client/src/` and its CSS, the passenger-HUD hunk of `client/src/play/match.ts` (not the guide arrow), `client/src/game/speech.ts`, their tests, docs: `docs/architecture/Server.md` (guest/bot names), `docs/art/UI and VFX.md` (landing field, HUD).

Report per gm-common plus screenshots of the landing page (before/after re-roll) and the HUD with a passenger name.
