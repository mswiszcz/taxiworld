# Task B — worlds send house ads (server)

Workspace: /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-b (branch ads/b). Read `ads-common.md` next to this file first (base SHA is given in your prompt, not the one in ads-common).

Read: `server/src/game/world.ts` (constructor, `add()` welcome with the `ads: []` stub, `step()`, `sendSnapshots`), `server/src/game/world.test.ts` (welcome test ~:128, how clients and ticks are faked), `server/src/ads/rotation.ts` (`assignAds`, `changedAds`), `server/src/ads/houseAds.ts`, `shared/src/ads.ts` (`AD_ROTATION_MS`), and how `WorldOptions` is spread into `Simulation` (`new Simulation({ city, shifts, ...options })`) so a new option does not leak into simulation options in a way that breaks typing.

## Change (`server/src/game/world.ts`)

- `WorldOptions` gains `clock?: () => number` (default `Date.now`). Make sure it is not passed into `Simulation` if Simulation's options type rejects it; destructure it out.
- World keeps `adRound: number` and `ads: AdAssignment[]`, computed in the constructor:
  `adRound = Math.floor(clock() / AD_ROTATION_MS)`, `ads = assignAds(city.data.adSlots, HOUSE_CREATIVES, adRound)`.
- `add()` welcome sends `ads: this.ads` (replace the stub).
- `step()`: compute `round = Math.floor(clock() / AD_ROTATION_MS)`. If it differs from `adRound`: `next = assignAds(...)`, `changed = changedAds(this.ads, next)`, store both, and if `changed.length > 0` send `{ t: "ads", ads: changed }` to every connected client of this world (all of them, no distance filter). Do it before snapshots in that step.
- Party worlds use the same `World` class (check `server/src/app.ts` createWorld and `server/src/game/party.ts`); nothing extra needed if so — confirm in the report.

## Tests (`server/src/game/world.test.ts`, inject `clock`)

- welcome carries the assignment for a fixture city with slots (use `buildTestCity` overrides or extend the fixture with an `adSlots` argument the same way `props` is passed).
- crossing a round boundary sends `ads` with only changed slots to every client.
- no `ads` message while the round is unchanged.
- a city without slots never sends `ads`.
  Update the existing welcome test expectation (`ads: []`) only if its fixture now has slots.

## Fence

`server/src/game/world.ts`, `server/src/game/world.test.ts`, `server/src/test/fixtures.ts` (only to pass `adSlots`).

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-b
timeout 600 ./node_modules/.bin/vitest run --project server
timeout 600 ./node_modules/.bin/tsc -p server --noEmit
./node_modules/.bin/eslint server/src/game/world.ts server/src/game/world.test.ts server/src/test/fixtures.ts
./node_modules/.bin/prettier --check server/src/game/world.ts server/src/game/world.test.ts server/src/test/fixtures.ts
```

Fix until it passes, at most 3 attempts.
