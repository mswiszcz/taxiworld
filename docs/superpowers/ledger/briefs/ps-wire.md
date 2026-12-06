# ps-wire: put the persona into the game client

Read `ps-common.md` in this directory first. You own all of `client/`. Design within the rules below; where a rule and the code disagree, say so in the report instead of forcing it.

## State of your base

Merged already: the shared contract and protocol switch, the client data sweep (`storage.ts` has `Loadout.persona: string`, `worldModel` roster entries and `MemberRow` carry `persona: string`), the editor (`client/src/game/personaEditor.ts`, `client/src/ui/personaEditor.ts`) and the renderer modules (`client/src/render/persona/`: `createPersonaKit`, `PersonaFigure`, `RivalDrivers`, `personaBadge`, `selectDetail`, `projectedHeight`). Read all of those first; they were written to be wired by you, and you may change them where wiring shows a flaw.

`client/` does not typecheck: start with `timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p client --noEmit`. About 28 errors in `main.ts`, `play/match.ts`, `play/partySession.ts` (+ test), `render/garagePreview.ts`, `render/models/car.ts`, `render/models/driver.ts`, `render/worldView.ts`, `ui/hud.ts`, `ui/landingScreen.ts`, `ui/portrait.ts`.

Not merged yet: the server side (`PUT /api/persona`, `ShopState.persona` filled in) and the kit models (`client/public/models/body_base_*.glb`, pieces, `character_kit-*.ktx2`). Everything you write must behave when a model file is missing (the renderer modules already skip missing files) and you cannot run the game end to end. A visual pass with the full stack follows your task.

## Rules

1. **Outbound message types.** `shared/src/protocol.ts` exports `HelloRequest` and `ClientRequest` (`z.input`: the persona is the encoded string on the wire) next to `HelloMessage` / `ClientMessage` (parsed, server side). Everything the client SENDS is typed with the request types. Finish what the sweep left in `play/partySession.ts` and its test.
2. **One kit per session**, created once at app start with the atlas size the prop atlas uses, and passed down. Never a module-level singleton hidden in a render file.
3. **Own cab** (`render/models/car.ts`, `render/worldView.ts`, `play/match.ts`): `buildCar` takes a `Persona | undefined` where it took a driver id and seats a `PersonaFigure` (pose `seated`) at `driver_seat`. The cab's update drives the figure's `update`; the tip fist pump calls its `celebrate`. Delete `render/models/driver.ts` and the `driver_arm` handling that only served the old model. Keep the cockpit camera working: `render/cameraDirector.ts` finds and hides the driver by name; keep its tests' assertions and adapt names once, in one place.
   - Detail: compute the figure's projected height from the camera each frame (or at a fixed, stated cadence) and feed `selectDetail` with the previous value; `full` → `setDetail("full")`, anything else → `"cab"`. The own cab's driver is never hidden by distance.
4. **Rival cabs**: the baked batch has NO driver and its key no longer contains one (`cabBatch`, `batchPrefix`). Rival drivers are drawn by one `RivalDrivers` instance, following how `SeatedPassengers` is fed in `worldView.ts` (same lean matrix, the driver seat instead of the passenger seat). Per rival and frame: `selectDetail` on its projected height; `none` → not added. Draw calls must not grow with the player count: state the measured count for 1 and for 50 rivals in a test.
   - A roster entry's persona string is decoded once per entry (cache by string), with `personaSchema`; a string that fails to parse draws `defaultPersona("male")`.
5. **HUD badge** (`ui/hud.ts`, `ui/portrait.ts`): `driverPortrait` is deleted (`passengerAvatar` stays). The badge is an `<img>` (alt `Your persona`) whose `src` is set when `personaBadge` resolves; until then the badge box is empty and keeps its size. A rejected badge leaves it empty and logs one warning.
6. **Landing screen** (`ui/landingScreen.ts`): the Driver option group and its detail panel (bio, catchphrase) are replaced by a persona card: the badge, and a button `Edit persona` that opens the editor. Drive must work without opening it.
   - The editor needs a preview: build a small stage (its own canvas and renderer, the persona standing, detail `full`, pointer drag turns it, `prefers-reduced-motion` respected for any idle motion) that exists only while the dialog is open and releases its WebGL context on close. Browsers cap live contexts; the landing preview and the badge renderer already hold some.
   - Editor options: `owned()` and `balance()` come from the same `ShopState` the garage uses (one fetch, shared; do not fetch the shop twice); `guest` from the session; `buy(piece)` calls the existing `buyItem` and updates that shared state so the garage balance follows; `register()` opens the existing sign-up dialog; `done(persona)` saves it (rule 8).
7. **Garage preview** (`render/garagePreview.ts`): shows the car with the persona **standing beside it** on the driver's side (UK: the right, `+z` in model space), facing the camera, detail `full`. No seated driver in this preview.
8. **Saving and syncing a persona.** Put the decision in a pure module (`client/src/game/personaSync.ts`) and test it:
   - `done(persona)`: store `encodePersona(persona)` in the loadout at once (the game uses the local copy for the hello). For an account also `PUT /api/persona` (add `savePersona(token, persona: string): Promise<ShopState>` to `client/src/app/api.ts`, next to `buyItem`).
   - If that PUT fails: keep the local persona, mark the loadout `personaUnsaved: true` (add this optional field to `Loadout` in `storage.ts`, persisted), and show the landing notice `Could not save your persona. It is kept on this device.` using the screen's existing notice mechanism.
   - Whenever a `ShopState` arrives for an account: if the loadout is `personaUnsaved` → PUT the local one again and clear the mark on success; else if `shop.persona` is a string that parses → it replaces the local persona (and the card, preview and badge update); else (`null`) → PUT the local one.
   - Guests never call the route.
   - Concurrency: saves are serialised, newest wins; a response to an older save never overwrites a newer local persona.
   - Signing out keeps the local persona.
9. **Party room** (`ui/partyRoom.ts`): each member row shows that member's badge (`MemberRow.persona`, 40 px `<img>`, empty alt because the name is next to it). Badges are requested once per distinct persona string.
10. **Leftovers**: `dev/cameraActors.ts` fixtures, `render/worldView.test.ts`, `render/cameraDirector.test.ts`, `render/models/car.test.ts`; remove `driver` from `MODEL_FILES` in `render/models/library.ts` (the file `client/public/models/driver.glb` and its art script are removed by a later task: do not touch `tools/` or `client/public/`). CSS: delete rules that lose their last user (`.choice-portrait`, `.hud-portrait`); `rg` each class before deleting and each new class before adding; new classes are prefixed `persona-`.
11. Afterwards `rg -n "DriverId|DRIVER_IDS|DRIVERS|DriverSpec|buildDriver|driverPortrait|catchphrase" client/` returns nothing.
12. Keep logic out of the DOM and scene files: decisions (sync, detail choice, which rivals to draw, badge de-duplication) live in pure functions with tests. Do not delete a test's assertions to make it pass.

## Tests

- `personaSync`: every branch of rule 8, including the stale-response case.
- `buildCar` with a persona puts the figure's root under `driver_seat`; the baked use has no driver; `celebrate` reaches the figure.
- World view: the batch key ignores the persona (two rivals with different personas share a batch); rivals at `none` are not added; draw-call count for 1 and 50 rivals.
- Roster persona decode: cached, and an invalid string falls back.
- Existing tests keep their assertions.

## Fence

Everything under `client/src/`. Not `client/public/`, not `shared/`, not `server/`, not `tools/`, not docs. If the shared contract needs a change, stop and report.

## Done check

```
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p client --noEmit
timeout 900 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx eslint client
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check client
```

Also run the client's production build script if `client/package.json` has one, and report its result.

## Report additions

- What you changed in the merged renderer or editor modules, and why.
- The cadence of the detail check and the measured rival draw calls.
- Anything you could not verify without the server or the kit files, as a checklist for the visual pass.
