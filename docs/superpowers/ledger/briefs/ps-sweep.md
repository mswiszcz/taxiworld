# ps-sweep: client data and party models, driver → persona

Read `ps-common.md` in this directory first.

Your base already contains the shared switch: `DriverId`, `DRIVERS` and the `outfit` cosmetic kind are gone; the hello message takes `persona`; `RosterEntry.persona` and `PartyMemberView.persona` are encoded strings (`encodePersona`); `PartyResultEntry` and `LeaderboardEntry` have no driver. `client/` does not typecheck at your base. You fix ONLY the files in your fence; rendering and screens belong to another task and stay red.

## Changes (exact)

1. `client/src/app/storage.ts`:
   - `Loadout.driver: DriverId` becomes `persona: string` (encoded).
   - Remove the `DRIVER_IDS` validation. A stored loadout's `persona` is valid when `personaSchema.safeParse(value).success`.
   - Remove `driver` from `DEFAULT_LOADOUT`. `loadLoadout()`: when the stored value has no valid `persona` (first visit, or an old loadout that still has `driver`), build one with `encodePersona(randomPersona(Math.random))`, SAVE the completed loadout with `saveLoadout`, and return it, so the same persona comes back on the next call. The other fields keep their current validation and defaults. An old `driver` key is not written back.
   - `client/src/app/storage.test.ts`: replace the driver cases with: a first visit returns a valid persona and the next call returns the same string; an old loadout `{ car, driver: "ruby" }` keeps its car and gains a persona; an invalid persona string is replaced; a valid one is returned untouched and nothing is written.
2. `client/src/net/worldModel.ts`: the roster field `driver` becomes `persona: string`; `UNKNOWN_CAB` uses `encodePersona(defaultPersona("male"))`. Rename the field in the model's public type to `persona` too. Update `worldModel.test.ts`.
3. `client/src/play/partySession.ts`: the hello sends `persona: loadout.persona` where it sent `driver`. Update `partySession.test.ts`.
4. `client/src/game/partyRoomModel.ts`: `MemberRow` gains `persona: string`, copied from `PartyMemberView.persona`. Update its test.
5. `client/src/game/partyCardsModel.test.ts`, `partyBoard.test.ts`, `partyFlow.test.ts` and their sources if they name a driver: fixtures use `persona: encodePersona(defaultPersona("male"))` where the type needs one, and drop `driver` where the type no longer has it.
6. `client/src/ui/leaderboard.ts`: the ride line shows the car name only (`CARS[entry.car]?.name ?? entry.car`); remove the `DRIVERS` import.
7. `client/src/ui/privacy.ts`: the copy that says "car and driver" says "car and persona".
8. Outfit removal: `client/src/game/cabLook.ts` (the `outfit` field of `CabLook` and everything that sets it) and `cabLook.test.ts`; `client/src/game/garage.ts` and `client/src/ui/garage.ts` (the `outfit` label and its place in the extras kinds) and `garage.test.ts`.
9. Afterwards `rg -n "DriverId|DRIVER_IDS|DRIVERS|DriverSpec|outfit" <each file in your fence>` returns nothing.

Do not delete a test's assertions to make it pass: change the fixture and keep what the test checked.

## Fence

Exactly these files (and no others):

```
client/src/app/storage.ts            client/src/app/storage.test.ts
client/src/net/worldModel.ts         client/src/net/worldModel.test.ts
client/src/play/partySession.ts      client/src/play/partySession.test.ts
client/src/game/partyRoomModel.ts    client/src/game/partyRoomModel.test.ts
client/src/game/partyCardsModel.ts   client/src/game/partyCardsModel.test.ts
client/src/game/partyBoard.ts        client/src/game/partyBoard.test.ts
client/src/game/partyFlow.ts         client/src/game/partyFlow.test.ts
client/src/game/cabLook.ts           client/src/game/cabLook.test.ts
client/src/game/garage.ts            client/src/game/garage.test.ts
client/src/ui/leaderboard.ts         client/src/ui/privacy.ts
client/src/ui/garage.ts
```

If a file outside the fence must change for one of your files to compile on its own terms, report it; do not touch it.

## Done check

```
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client client/src/app client/src/net client/src/play client/src/game
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx eslint <the fence files>
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check <the fence files>
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p client --noEmit > "$TMPDIR/tsc.txt" 2>&1; rg -n "<each fence file path>" "$TMPDIR/tsc.txt"
```

The last command must print nothing for your fence files (errors in other files are expected). Paste the count of remaining errors per other file in the report: the wiring task uses it.
