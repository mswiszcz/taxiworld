# T4: GPS setting (party and personal)

Read `docs/superpowers/ledger/briefs/hmg-common.md` first and follow it. You own the internals; the behaviour and names below are fixed.

## Read first

- `docs/architecture/Navigation.md` (guide arrow, route ribbon), `docs/architecture/Game Rules.md` "### Settings" (near line 652), `docs/architecture/Protocol.md` near line 211 (`partySettings`)
- Party option, end to end, using `locked` as the reference: `shared/src/party.ts:91-105`, `shared/src/protocol.ts:60-71,134-136`, `client/src/ui/partyRoom.ts:221-302`, `client/src/game/partyRoomModel.ts:49-71`, `client/src/play/partySession.ts:232`, `server/src/game/party.ts:200,233,279-283`, `server/src/game/partyStore.ts`, `server/src/game/partyRegistry.ts`, tests `shared/src/protocol.test.ts:297`, `client/src/game/partyRoomModel.test.ts:155`, `server/src/game/party.test.ts`
- Personal option, end to end, using `guideArrow` as the reference: `client/src/app/storage.ts:17,115-121`, `client/src/game/menuContext.ts`, `client/src/ui/modalLayer.ts:217-224`, `client/src/play/match.ts:188,819-859`, tests `client/src/app/storage.test.ts:53-84`
- Guidance in the match loop: `client/src/play/match.ts:1054-1061` (guidance, metres, aim, `showRoute`), `:1089-1098` (arrow), `:1140-1151` (minimap route), `:1228-1240`; `client/src/game/navigation.ts` (`Navigator`, `metresLeft`, `planRoute`); `client/src/game/partyHud.ts` (`guides`)

## What "GPS" means

GPS is the route: the chevron ribbon on the road, the route line on the minimap, and the 3D guide arrow over the cab. When GPS is off, none of the three is shown. These stay whatever the setting: the destination beacon and its label, the destination flag on the minimap, and the distance to the destination, which is then the straight-line distance (`metresLeft` already falls back to a straight line when there is no route; make sure that is what happens).

## Behaviour

Party setting:

1. `PartySettings` gains `gps: boolean`, default `true` in `DEFAULT_PARTY_SETTINGS`, in the zod schema, and everywhere a settings object is built or copied.
2. The host sees a "GPS" checkbox in the party room next to the lock control, built the same way. Members see its state the way they see the other settings. The model gets `withGps(settings, on)` beside `withLocked`, unless `withLocked` is already generic enough to reuse.
3. The server accepts, stores and broadcasts it exactly as it does `locked`. A party stored before this change has no `gps`: reading it must yield `true`, never fail and never drop the party. Find where stored settings are parsed and state in the report what you did there.
4. A message without `gps` from an old client: decide by how the schema treats `locked` today (required or defaulted) and do the same; say which.
5. Bots are not affected.

Personal setting:

6. Storage key `taxiworld.gps`, `loadGps()` / `saveGps(on)`, default `true`, same shape and failure handling as `loadGuideArrow` / `saveGuideArrow`.
7. A "GPS" on/off row in the match pause menu settings, built like the guide arrow row, saved when changed and applied at once without leaving the match. No key binding. Not in the driving school menu; the school is untouched.

Effective rule, as one pure function (put it where it reads best, for example `client/src/game/navigation.ts`):

```ts
export function gpsOn(personal: boolean, party: PartySettings | undefined): boolean;
```

8. `gpsOn` is `personal && (party?.gps ?? true)`. Outside a party (solo, daily) only the personal setting counts.
9. With GPS off: no ribbon, no minimap route (`route: []`), and the guide arrow is hidden even when its own toggle is on. The arrow's saved toggle is not changed; when GPS comes back the arrow returns to what the player chose.
10. With GPS off the client should not plan routes at all if that is a clean change in `Navigator`; the distance must still be right (straight line) and the beacon target must not change. If skipping planning is not clean, keep planning and only hide.
11. Fog and `mode.guides` keep working as today; GPS off is one more reason to hide, not a replacement.
12. The party setting can change while a match is running only if the code already lets settings change then. Read how the match learns the party settings; the match must use the current value, not a copy taken at start, if a newer one can arrive. State in the report what you found.
13. When the host has turned GPS off, the pause menu must say so: the GPS row shows off and cannot be changed, with a short note such as "Off for this party". The guide arrow row and the G key then do nothing visible; the same note on that row is enough. If the menu has no way to show a disabled row, add the smallest one and describe it in the report.
14. Accessibility: the new checkbox and row have a real label, work from the keyboard, and follow the focus rules of their neighbours.

## Tests

- `gpsOn`: on/on, personal off, party off, both off, no party.
- Storage: default, round trip, a broken stored value, storage that throws (mirror the guide arrow cases).
- Model: `withGps` keeps the other settings.
- Server: host sets `gps: false` and members receive it; a non-host cannot; a stored party without `gps` reads as on.
- Not the zod schema itself, not constants.
- `rg` every test and fixture that builds a `PartySettings` literal and add the field.

## Fence

`shared/src/party.ts`, `shared/src/protocol.ts`, `server/src/game/party*.ts`, `client/src/ui/partyRoom.ts`, `client/src/game/partyRoomModel.ts`, `client/src/play/partySession.ts`, `client/src/app/storage.ts`, `client/src/game/menuContext.ts`, `client/src/ui/modalLayer.ts`, `client/src/game/navigation.ts`, `client/src/game/partyHud.ts`, `client/src/play/match.ts` (only: construction near line 188, the menu callbacks near 819–859, lines 1054–1061, the arrow update near 1089, the `route:` line near 1147), `client/src/styles.css` only for the new checkbox and the disabled row, plus the tests of all of these and any test or fixture the new field breaks.

Another worker changes `match.ts` line 1100 (`beacon.show`) and the `updateHud` call and signature, and `hud.ts`. Do not touch those lines.

## Done check

The common done check, run once per project with the test files you touched (`--project shared`, `--project server`, `--project client`). Server tests need the dev Postgres and Redis from the environment; if they cannot connect, say so and do not work around it.
