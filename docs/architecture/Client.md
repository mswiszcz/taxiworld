---
tags:
  - architecture
  - client
  - netcode
  - rendering
  - mobile
---

# Client

Browser client for Taxiworld v2 ([[Game Design Document]]): Vite + TypeScript + three.js, no UI framework. It renders a city with terrain from [[City Pipeline|CityData]], drives the player's cab with local prediction (shared physics and effects) and talks to the [[Server]] over one WebSocket ([[Protocol]]). Gameplay rules are the server's; see [[Game Rules]].

> [!info] Run it
> `npm run dev` at the repo root starts the server on :3000 and Vite on :5173. Vite proxies `/api` and `/ws` to `TAXIWORLD_SERVER_URL` (default `http://localhost:3000`), so the client always uses same-origin URLs. Example: `TAXIWORLD_SERVER_URL=http://localhost:3100 npm run dev -w client`.

## Module map

Pure modules (no DOM, no WebGL) carry the logic and have unit tests. Glue modules wire them to three.js and the DOM.

| Folder    | Module                                                                                                                            | Kind      | Role                                                                                                                                                                                                                                                    |
| --------- | --------------------------------------------------------------------------------------------------------------------------------- | --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `app/`    | `api.ts`                                                                                                                          | glue      | `fetch` wrapper: guest/login/register (the guest token is sent on register, the previous one on `createGuest`), `/api/me`, city, leaderboard with `period`, shop, challenges, first-drive metric. Errors become `ApiError`.                             |
|           | `storage.ts`                                                                                                                      | glue      | Session, last name, last car/driver, mute and guide arrow (`taxiworld.guideArrow`, default off) in `localStorage`, every access in try/catch.                                                                                                           |
|           | `validation.ts`                                                                                                                   | pure      | Account rules (`USERNAME_PATTERN`, `PASSWORD_MIN_LENGTH`) and guest names (`GUEST_NAME_PATTERN`).                                                                                                                                                       |
| `input/`  | `mapping.ts`, `controls.ts`                                                                                                       | pure/glue | Key and gamepad bindings, `EdgeTrigger`, `DriveInputSampler`; commands (Enter, Q/Y, Esc, M, C, G); merges every `ControlSource`.                                                                                                                        |
|           | `touchPad.ts`                                                                                                                     | pure      | `TouchPad` (`ControlSource`): floating stick math, pointer-id → button tracking, tap latching, item/pause commands.                                                                                                                                     |
|           | `touchMode.ts`                                                                                                                    | glue      | `html.touch` class (coarse pointer or first touch), `buzz` haptics, fullscreen + landscape lock on Drive.                                                                                                                                               |
| `net/`    | `worldModel.ts`                                                                                                                   | pure      | `Roster` (welcome + `joined`/`left`) and `readSnapshot` → own cab, remote cabs with names/looks, decoded `Snapshot`.                                                                                                                                    |
|           | `prediction.ts`                                                                                                                   | pure      | `CarPredictor`: own-cab prediction with `applyEffects`, traffic contact, reconciliation, correction offset. `TrafficTrack`: traffic velocity and height from snapshots.                                                                                 |
|           | `interpolation.ts`                                                                                                                | pure      | `InterpolationBuffer` for remote cabs and traffic, with a 100 ms extrapolation when snapshots run late.                                                                                                                                                 |
|           | `socket.ts`                                                                                                                       | glue      | `GameSocket` with reconnect backoff.                                                                                                                                                                                                                    |
| `game/`   | `format.ts`, `board.ts`, `fare.ts`, `navigation.ts`, `screenSpace.ts`, `propMirror.ts`, `angles.ts`                               | pure      | HUD text, live board rows, rating window, road routes and arrow aim ([[Navigation]]), name-tag fade, crown pointer, prop mirror.                                                                                                                        |
|           | `dial.ts`, `tipStack.ts`, `objective.ts`, `minimapRoute.ts`                                                                       | pure      | Speedometer mapping, tip panel stack and combo meter, objective chip text, minimap route and rim pinning; `menuTabs.ts`: pause menu tabs and their arrow-key order.                                                                                     |
|           | `cameraView.ts`                                                                                                                   | storage   | Camera view list and cycling order; `loadView` / `saveView` keep the choice in localStorage (`taxiworld.camera`) ([[#Chase camera]]).                                                                                                                   |
|           | `coinPrediction.ts`                                                                                                               | pure      | Own-cab coin prediction: hide at once, keep on confirm, restore after 0.5 s ([[Game Feel#Prediction]]).                                                                                                                                                 |
|           | `ceremony.ts`, `presentation.ts`, `speech.ts`                                                                                     | pure      | Shift-start countdown and swoop, callout queue and count-ups, speech lines ([[Game Feel]]).                                                                                                                                                             |
|           | `garage.ts`, `nitro.ts`, `wallet.ts`, `cabLook.ts`, `firstDrive.ts`                                                               | pure      | Shop state and stat deltas, nitro charges and refill detection, mission card and payout lines, cosmetic loadout → look, first-drive timing ([[#Garage]], [[#Cosmetics rendering]], [[#Metrics]]).                                                       |
| `audio/`  | `gearbox.ts`, `sequencer.ts`                                                                                                      | pure      | Engine gears and pitch, procedural music loop.                                                                                                                                                                                                          |
|           | `sound.ts`                                                                                                                        | glue      | WebAudio engine, screech, cues, music bus with ducking.                                                                                                                                                                                                 |
|           | `bark.ts`                                                                                                                         | glue      | Procedural dog bark, played through `Sound.play` on the effects bus.                                                                                                                                                                                    |
| `render/` | `terrainGeometry.ts`, `cityGeometry.ts`, `roadBed.ts`, `routeRibbon.ts`                                                           | pure      | Height grid → terrain mesh sunk under roads; buildings, draped roads, bridge decks, water, ramps, route ribbon → `BufferGeometry` (tested in Node).                                                                                                     |
|           | `crowd.ts`, `crowdMood.ts`, `carMotion.ts`, `suspension.ts`                                                                       | pure      | Pavement spot sampling and LOD, pedestrian moods and poses, fist-pump and door curves, spring-damper body dynamics.                                                                                                                                     |
|           | `groundTilt.ts`, `nearFade.ts`                                                                                                    | pure      | Ground levelling: five-probe slope, wheel lift, step rule, airborne levelling ([[Vehicles and Characters#Ground levelling]]); particle fade distance to the camera.                                                                                     |
|           | `kerbside.ts`                                                                                                                     | pure      | Display point for a waiting customer: off the road centreline onto the pavement, within pickup range. `WorldView.kerbPoint` caches it; boarding jumps start from it. The pickup ring stays on the stop, because it marks the real `PICKUP_RADIUS` zone. |
|           | `figures.ts`                                                                                                                      | glue      | Instanced pedestrians with posed arms.                                                                                                                                                                                                                  |
|           | `passengers.ts`, `models/cabin.ts`                                                                                                | glue      | Cabin furniture and passenger seat from the model nodes; `Riders` (who sits in which cab, hidden mid-jump); seated passengers in own and rival cabs ([[Vehicles and Characters#Cabin interior]]).                                                       |
|           | `facades.ts`, `streetMarkings.ts`, `landmarks.ts`, `scatter.ts`, `river.ts`, `skyline.ts`, `cityMath.ts`                          | pure      | City dressing rules: facade styles, lane markings and zebras, landmark plan, street-life scatter, river path, outskirts.                                                                                                                                |
|           | `facadeAtlas.ts`, `modelBake.ts`, `landmarkView.ts`, `streetLife.ts`, `ambience.ts`, `assets.ts`                                  | glue      | Facade atlas shader, GLB → vertex-coloured (or atlas-UV) geometry, landmarks, batched street props, clouds/gulls/boats/horizon.                                                                                                                         |
|           | `cityView.ts`, `worldView.ts`, `instanceLayer.ts`, `particles.ts`, `stage.ts`, `chaseCamera.ts`, `markers.ts`, `garagePreview.ts` | glue      | Materials, instanced layers, effects, lights, camera, arrow, beacon.                                                                                                                                                                                    |
|           | `propHits.ts`, `shatter.ts`                                                                                                       | pure      | Street-prop hit grid; shatter chunk recipes, regrow clock ([[Game Feel#Shattering street props]]).                                                                                                                                                      |
|           | `coinView.ts`, `chunks.ts`                                                                                                        | glue      | Instanced spinning coins and ring hoops; pooled tumbling debris chunks.                                                                                                                                                                                 |
|           | `cameraMoments.ts`                                                                                                                | glue      | Intro swoop and punch-in applied after the chase camera.                                                                                                                                                                                                |
|           | `cameraDirector.ts`, `mountedCamera.ts`, `cabMounts.ts`                                                                           | glue      | Camera view owner: chase or mounted (hood, cockpit) view, mount points on the own cab, trimming of glass, driver, lamps and shell per view; the rear passenger is never trimmed ([[#Chase camera]]).                                                    |
|           | `models/*`                                                                                                                        | glue      | GLB cars (with tiers), drivers, traffic, pedestrians; procedural props and effect overlays.                                                                                                                                                             |
|           | `fauna/placement.ts`, `fauna/flock.ts`, `fauna/behaviour.ts`, `fauna/budget.ts`                                                   | pure      | Animal placement from city data, pigeon flock flights, startle/climb/fetch/leash behaviours, per-profile caps ([[Animals]]).                                                                                                                            |
|           | `fauna/fauna.ts`, `fauna/animalLayer.ts`                                                                                          | glue      | One instanced, vertex-animated mesh per species, leads and blob shadows.                                                                                                                                                                                |
|           | `post/postSettings.ts`, `vfx/cabFx.ts`                                                                                            | pure      | Quality level → post passes; car state → VFX emission rules.                                                                                                                                                                                            |
|           | `cameraObstacles.ts`, `cameraBoom.ts`, `shadowSnap.ts`, `occlusion.ts`, `groundOcclusion.ts`, `groundDetail.ts`                   | pure      | Camera collision, shadow texel snapping, baked AO profile and skirts, procedural ground detail.                                                                                                                                                         |
|           | `contactShadows.ts`, `post/occlusionPass.ts`                                                                                      | glue      | Instanced blob shadows; half-resolution GTAO on the composer depth.                                                                                                                                                                                     |
|           | `post/postChain.ts`, `post/gradePass.ts`, `vfx/*`                                                                                 | glue      | Composer (bloom, grade + vignette), smoke, skid marks, speed trails, coins, comic hit words ([[UI and VFX#Hit words]]).                                                                                                                                 |
| `play/`   | `match.ts`                                                                                                                        | glue      | One session: socket, fixed-step loop, events, rendering, HUD.                                                                                                                                                                                           |
|           | `coinRun.ts`, `streetSmash.ts`                                                                                                    | glue      | Coins: snapshot masks, prediction, pops, bonus; shattering street props for every cab.                                                                                                                                                                  |
|           | `presentation.ts`                                                                                                                 | glue      | `Presentation`: ceremony, callouts, speech bubbles, camera moments and sound cues for `Match`.                                                                                                                                                          |
| `ui/`     | `landingScreen.ts`, `authForm.ts`, `leaderboard.ts`, `hud.ts`, `howToPlay.ts`, `nameTags.ts`, `minimap.ts`, `icons.ts`, `dom.ts`  | glue      | Screens and overlays as plain DOM. Shared stylesheet: `src/styles.css`; the garage imports `ui/garage.css`.                                                                                                                                             |
|           | `speedometer.ts`, `portrait.ts`, `cityCard.ts`                                                                                    | glue      | SVG speed dial, driver/passenger portraits, London world card.                                                                                                                                                                                          |
|           | `callouts.ts`, `speechBubbles.ts`, `resultsCard.ts`, `loadingScreen.ts`                                                           | glue      | Countdown and pickup/drop-off callouts, world speech bubbles, staged results card, loading screen.                                                                                                                                                      |
|           | `popups.ts`                                                                                                                       | glue      | World-anchored "+£0.20" and "TRAIL BONUS" popups.                                                                                                                                                                                                       |
|           | `touchControls.ts`                                                                                                                | glue      | Touch overlay: stick zone, DRIFT/HOP/DASH/ITEM, pause, rotate overlay; Pointer Events → `TouchPad`. DASH is disabled without a nitro charge.                                                                                                            |
|           | `garage.ts`, `garage.css`                                                                                                         | glue      | Garage dialog: Tuning / Style / Challenges tabs, shop calls, guest register CTA ([[#Garage]]).                                                                                                                                                          |
| `game/`   | `partyRoute.ts`, `partyFlow.ts`                                                                                                   | pure      | `parseRoute` for `/p/:code`, `rejoinSession`, and `PartyFlow`: turns server messages into screens and effects (mount, unmount, prefetch, send, fatal).                                                                                                  |
|           | `partyRoomModel.ts`, `partyCardsModel.ts`, `partyBoard.ts`, `partyCountdown.ts`                                                   | pure      | Room settings edits and the start rule, card rows and podium, the party board rows, countdown beats and benched cabs.                                                                                                                                   |
| `play/`   | `partySession.ts`                                                                                                                 | glue      | `PartySession`: owns the party socket, `PartyFlow`, the round matches, the room, the cards and the stage. `dispose` tears them all down.                                                                                                                |
|           | `partyRounds.ts`                                                                                                                  | glue      | `PartyRounds`: one `Match` per round, mounted and unmounted as the flow says. Gameplay messages wait (up to 20 000) until the round's handlers attach.                                                                                                  |
|           | `partyHost.ts`                                                                                                                    | glue      | `PartyStage`: the party's DOM host, with the match stage, the connecting screen and an overlay layer.                                                                                                                                                   |
|           | `cityCache.ts`                                                                                                                    | glue      | `CityCache`: city JSON by id, keeps the two most recently used cities.                                                                                                                                                                                  |
| `ui/`     | `partyRoom.ts`, `partyCards.ts`                                                                                                   | glue      | The waiting room (code, link, players, settings, Start), the "waiting for others" card, the interlude card and the results podium.                                                                                                                      |

## Screens

```mermaid
flowchart LR
  boot{account token?} -- yes, /api/me ok --> landing
  boot -- no / 401 --> landing[Landing]
  landing -- Drive as guest --> guest[POST /api/auth/guest] --> match[Match]
  landing -- Drive with account --> match
  landing -- Log in / Register dialog --> landing
  match -- Esc → Back to garage --> landing
  match -- WS error unauthorized --> landing
```

- **Landing** = instant play: the TAXIWORLD logo and the London world card, cab name (prefilled from last time, validated with `GUEST_NAME_PATTERN`), car and driver pickers with the rotating 3D preview, big **Drive**. A guest token is reused while the name is unchanged (the server rate-limits guest creation to 5 per minute), otherwise `POST /api/auth/guest` creates one. **Log in / Register** opens a `<dialog>` with the account form; signed-in players drive under their username and their shifts reach the persistent boards.
- **Leaderboard panel**: Day / Week / All-time tabs (`?period=day|week|all`, ARIA tabs with arrow-key navigation), showing money, fares and the licence grade badge.
- **Match**: loading screen (logo, London card, progress bar, rotating tips) while the city downloads and builds, then the game view with HUD. Drivers are on shift immediately; each shift opens with the start ceremony (camera swoop, 3 · 2 · 1 · GO! on the first shift, GO! afterwards). See [[Game Feel]].

### Party

- **Routes.** `/p/:code` is the party route. `parseRoute` reads the code with `parsePartyCode`, and a malformed code shows the `notFound` message. **Play with friends** on the landing screen calls `POST /api/parties`, navigates to `/p/<code>` and joins at once, without the lookup.
- **Join.** Opening `/p/:code` calls `GET /api/parties/:code`. A failure shows the `notFound` message for a 404 and the API error otherwise. After a successful lookup:
  - if a session is stored, the stored party code (`taxiworld.party`) equals this code, and no notice is pending, the client joins at once. That is the rejoin on reload;
  - otherwise the landing screen shows the party invite (host name, a notice if the party is locked) with the usual name, car and driver step. **Drive** then joins.

  `joinParty` stores the code. Leaving the party, or a fatal error, clears it.

- **Socket.** The party socket sends `hello { party, token, car, driver }` to `new URL(ws, gameSocketUrl(location))`. Close codes `4404` and `4409` stop reconnecting ([[Protocol#Close codes]]).
- **Flow.** `PartyFlow` turns server messages into screens (connecting, room, round, interlude, results) and effects. `roundStart` mounts the round. `welcome` mounts it if nothing is mounted yet, which covers a rejoin. A `partyState` in the room unmounts the round.
- **Maps.** Each round is one `Match` built for `round.map`. The match loads the city through `cities.load`. Mounting a round unmounts the previous one first, which disposes its city view. During an interlude, `nextMap` is prefetched with `cities.load`.
- **Room and cards.** `partyRoom.ts` is the waiting room: code, copy link, players with kick (host), rounds, one map per round, bots, lock and Start, which needs two connected members. `partyCards.ts` draws the "waiting for others" card for a driver whose clock has run out, the interlude card and the results podium. The podium stays up until the player presses **Back to room**.
- **Benched cabs.** Remote cabs that are parked and off shift are removed from the frame (`isBenched` in `play/match.ts`).

## Garage

The shop, tuning, styling and challenges share one `<dialog>`, opened from the **Garage** button on the landing screen (its label shows the Cab Coins balance). Guests and account holders both see it. Data comes from `/api/shop` and `/api/challenges`; the rules are in [[Game Rules]].

- **Tuning**: four slots (Engine, Suspension, Tyres, Body). Parts are equipped per car and each card lists its stat changes against the stock spec (`partDeltas`). Another car is tuned by picking it on the landing screen.
- **Style**: paint, roof sign, trail, horn and outfit. One item per kind is equipped at a time.
- **Challenges**: progress rows (money stats shown in £), reward and an "ends in" label from the board's end time.
- **States**: each item shows its price and one state: Buy, Equipped, Owned, or "Need N more" (Buy disabled).
- **Guests** see prices but no action buttons. The CTA "Register to keep your Cab Coins and shop" closes the dialog and opens the register form.
- **Preview**: every `ShopState` the garage loads or receives calls `onShopState`, and the landing screen passes `cabLook(state.cosmetics)` to `GaragePreview.setLook`, so the 3D preview shows equipped paint, roof sign and outfit. Guests see the stock look.
- **No double buys**: a `busy` flag drops a second request, and every action button is disabled while one is in flight (`aria-busy` on the dialog). Focus returns to the item's button after the response.
- **Accessibility**: tabs are ARIA tabs (roving `tabindex`, Left and Right arrows, `aria-selected`). Status messages go to a polite live region, action buttons carry full labels ("Buy Racing Green"), swatches and the horn icon are `aria-hidden`. Closing the dialog returns focus to the Garage button unless the register CTA was used.

## Render pipeline

1. `fetchCity("london")` (cached per page load) and a client `CollisionWorld` built from the same data as the server.
2. `CityView`:
   - **Terrain**: `buildTerrainGeometry` turns the 8 m height grid (`decodeHeights`) into one indexed mesh, two triangles per cell, plus an outer ring of vertices 900 m beyond the grid at the edge heights so the horizon has no cliff. Vertex colours: paving by default, grass in parks, paving tint in plazas, mud under water; nodes within 3 cells of water blend towards a dark bank colour. Parks and plazas are painted, not separate meshes.
   - **Buildings**: footprint → `ExtrudeGeometry` (no floor) from `Building.base` (the lowest ground under the footprint) up by `height`, styled per building (wall/trim/roof colours, window rows from the facade atlas, shopfronts, parapet, awnings, chimneys) → merged per **256 m chunk**. Landmark footprints can be hidden or restyled; see [[City and Landmarks]].
   - **Roads**: every polyline is subdivided to ≤ 3 m steps along (`drapeLine`) and to ≤ `roadSpan` across (2.5 m desktop, 3.5 m phone, 5 m low), and every vertex sits on the original terrain surface (`meshHeight`) plus 0.10–0.13 m per kind. The terrain mesh itself is drawn from `sinkRoadBed` heights: every grid node inside a non-bridge carriageway drops to the lowest original surface within 4 m minus 0.1 m, so no terrain triangle can rise through the asphalt. Kerbs (non-pedestrian roads) are a bevel each side: a 0.06 m face up from the road edge, then 0.45 m sloping down to the pavement, draped every 6 m.
   - **Ground layer order**: road layers draw after everything opaque, in a fixed order, without writing depth: terrain (writes depth) → building contact shading (`renderOrder` 1) → kerbs, then asphalt by kind pedestrian → service → minor → major in one mesh (`renderOrder` 2) → lane markings and zebras (`renderOrder` 3) → route ribbon (transparent). Overlaps are resolved by draw order instead of depth, so junctions and stacked ribbons never z-fight. Lane markings and zebra crossings are one more draped mesh 0.03 m above the road.
   - **Bridges**: one stone slab per crossing from the shared `bridgeSpans` (the physics deck, sampled at `CollisionWorld.groundHeight`), its top asphalt between kerbed footways out onto the 16 m abutments, parapets on the physics rails, wall piers down to the ground, and a steel truss or arches over spans of 150 m or more, all merged into one mesh; see [[City and Landmarks#Streets]].
   - **Water**: each water area is a flat shape at its own level (lowest terrain node inside it, river at `terrain.waterLevel`) + 0.35 m, with an animated bright-blue texture; the river continues past the map edge.
   - **Ramps**: wedges built from the ramp footprint on the terrain, slope and front face hazard-striped, sides red.
   - **Smashables**: stall, bin and bollard GLBs baked to vertex colours, one `InstancedMesh` per kind; a broken prop gets a zero-scale matrix.
   - **Landmarks, street life, ambience**: hero models, one solid and one glow `BatchedMesh` of trees/lamps/phone boxes/benches/bus stops/planters (one shared texture atlas), clouds, gulls, boats, outskirts blocks and the horizon ring. `match.ts` loads the city JSON and `loadCityAssets` (`CITY_MODELS` GLBs through `assets.ts` and the prop atlas sized by the quality profile) in parallel, and `CityView.animate(time, cameraPosition)` drives the Eye, culling and ambience. Details and budgets: [[City and Landmarks]].
3. `Fauna` (`render/fauna/`): ambient animals near your cab — dogs on leads beside crowd pedestrians, pigeon flocks that take off, ducks and swans, squirrels, cats, foxes and the Household Cavalry. `Fauna.update(time, ownCab, cameraPosition, carThreats)`, where `carThreats` is the own cab, remote cabs and traffic as `Mover`s (`WorldView.carThreats`); leashed dogs flee any of them and are pushed out of car footprints runs after `CityView.animate`; at most 11 draw calls. See [[Animals]].
4. `Stage`: sky dome shader, fog from 220 m, hemisphere light, one warm shadow-casting sun that follows the player (±70 m box centred 25 m ahead, texel-snapped), PMREM room environment for reflections, ACES at exposure 1.0 and the post chain. Pixel ratio cap, antialiasing, shadow map size, fog distance and post level come from the [[#Quality profile]]; the far plane sits 150 m past the fog and the sky dome just inside it. `setAtmosphere()` recolours sky, background and fog together. Values and the post chain: [[UI and VFX#Lighting and post]].

> [!tip] Coordinates
> World `(x, y, z)` (east, north, absolute height) maps to three.js `Vector3(x, z, -y)` via `toScene`. Heading is used directly as `rotation.y`, because models face +x and three.js rotates counter-clockwise seen from above.

### Dynamic world (`WorldView`)

Everything that moves is drawn through `InstanceLayer` (an `InstancedMesh` that grows by doubling and is refilled every frame), so draw calls do not scale with entity count:

| Layer                                       | Batches                                                                                                                                      |
| ------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Remote cabs                                 | one per car × driver × tier in view; each cab model (with its driver) baked to one geometry                                                  |
| Traffic                                     | one per body style (5 cars, black cab, bus); car bodies tinted per instance                                                                  |
| Customers and crowds                        | 6 pedestrian variants × (body, left arm, right arm, still figure) + ring + marker                                                            |
| Parcels                                     | one spinning, bobbing gift box with a "?" texture                                                                                            |
| Oil slicks                                  | one dark glossy puddle, shrinking in its last 2 s                                                                                            |
| Pigeons                                     | 7 flapping birds per flock, smoothed towards the snapshot position                                                                           |
| Double-Decker / Brolly / Pea-Souper / Royal | bus overlay (cab scaled ×1.2), striped umbrella dome, fog cloud on rivals, additive glow                                                     |
| Particles                                   | one `Points` buffer: gold/royal trails, Turbo Tea exhaust flame, smash debris, parcel pop, dash flames and pickup sparkles from `CabEffects` |

Your own cab keeps the full rig (spinning wheels with a motion-blur disc at speed, smoothed steering, body on springs with roll, pitch, bounce and landing squash, glowing head/brake/reverse lights, seated driver, fist-pump on tips, door swing on pickup and dropoff) and is rebuilt when its tier changes. Remote cabs lean through their instance matrix ([[Game Feel#Cab body dynamics]]). Every cab levels to the ground from its wheel contacts ([[Vehicles and Characters#Ground levelling]]). Spin-outs add a fast visual yaw on top of the physics heading. Customers leap into the cab on pickup, hop out and cheer on dropoff, and arc 4 m towards the attacker when poached, while the real customer is hidden. Pavement crowds within 35 m of your cab cheer for 2.2 s after a tip or dropoff, leap clear when a car bears down on them and are pushed out of any car footprint, then kept outside buildings and 0.35 m off walls (`CollisionWorld.keepOutside`). A leap tries its full distance on the preferred side, then on the other side, then 1 to 4 m on either side, and does not leap when all of those land inside a building or a wall; only customers hail the cab. See [[Vehicles and Characters#Crowds and customers]].

### Effects warm-up

Smash effects must not compile shaders or upload textures mid-drive. Before the loading screen closes, `Match.start` awaits `ComicWords.prepare()` (waits up to 2 s for the Lilita One font, then draws every hit word texture; if the font arrives later the words are redrawn, and a rejected font load draws with the fallback) and `Stage.warm(textures)` (skips compilation when the WebGL context is lost and gives `compileAsync` up to 5 s): it runs `renderer.compileAsync` against a half-float render target when the post chain is on (so materials get the post-chain program variant, without tone mapping), uploads the word textures with `initTexture`; then `Match.start` renders one frame behind the loading screen. The loading screen closes in a `finally`, so a failed warm-up never leaves it up. Hidden objects are compiled too, because `compile` walks the whole scene.

Idle effect systems cost nothing per frame:

- `ChunkPool` keeps its mesh visible and draws `count` instances, so its programs (lit and shadow depth) exist from the first frame. It starts with one zero-scale primer instance, drawn by the warm-up frame so the GPU pipeline is built before the first smash, and dropped on the first update. While chunks live it uploads only the live range of the matrix and colour buffers; with none alive it skips the update.
- `Particles.update` returns at once when nothing is alive and nothing was emitted since the last update; the frame a last spark dies uploads once more to clear it.
- `SoftPoints` (smoke, coins, confetti in `CabEffects`) works the same way, and while puffs live it uploads only the slot range from the first to the last live puff.
- `CityView.setPropBroken` uploads only the changed prop's matrix (`setInstanceMatrix` adds a 16-float update range).

Measured in a headless harness on London Westminster (Chrome headless shell, frame time with `gl.finish`, idle frame ~1 ms): the first street-prop smash took ~21 ms and compiled 3 programs (instanced chunk material, its shadow depth material, the word sprite); each first-use hit word added ~1–2 ms for its texture. After the warm-up the first smash takes ~2 ms, no program is compiled after load and words cost nothing extra. The warm-up adds about 60–75 ms of loading (compile and texture upload); its frame takes ~120–135 ms, but it replaces the cold first frame (~240 ms) the game would otherwise show first. Waiting for the font costs nothing extra when the landing page has already loaded it.

### Cab tiers

| Tier   | Look                                                                          |
| ------ | ----------------------------------------------------------------------------- |
| plain  | roster paint (taxi yellows), dark bumpers                                     |
| chrome | chrome belt-line strips and bumper bars                                       |
| gold   | gold metallic body, chrome trim, gold sparkle trail                           |
| royal  | gold body, glowing purple trim, ground glow, dense gold/violet particle trail |

### Broken props

`PropMirror` (pure) applies breaks and restores to the client `CollisionWorld` and reports which instances to hide or show. Props smashed by local prediction hide immediately (with a debris burst); `welcome.brokenProps` resets the mirror to the server's set at join, and `propBroken` / `propRestored` events (sent to everyone) break and restore props afterwards. Any newly hidden prop after the join gets a debris burst.

The decorative street life is separate: `StreetSmash` breaks it locally for any cab that drives into it and regrows it after 45 s, without the server ([[Game Feel#Shattering street props]]).

### Ads (`AdView`)

`AdView` (`render/adView.ts`) draws `CityData.adSlots` and is owned by `CityView`, built from the same city and ground heights.

- **Frames**: one instanced mesh each for legs, panels and poles, built once per city. A billboard has two legs at 4.5 m either side and a 12 × 3 m panel on the frame; a post has a pole and a panel; a wall has no frame. Sizes come from `AD_FACES`.
- **Faces**: every slot has one face per side (billboard: one, post: two back to back, wall: one, set 0.06 m off the facade with a polygon offset). Faces with the same kind and creative share one instanced mesh and one material. Unassigned slots show a flat placeholder colour.
- **Creatives**: `apply(ads)` records each `[slotId, creativeId]` and rebuilds the face meshes. Unknown slot ids and ids that fail `AD_CREATIVE_ID` are skipped. A creative loads once per id through `TextureLoader` from `adCreativeUrl(id)`, is cached for the view's life, and is disposed with the view. A failed load logs a warning and leaves the placeholder.
- **Where it is applied**: `welcome.ads` on join and `ads` messages during play (`match.ts`).
- **Reporting shown ads**: `onShown` fires after a 500 ms debounce. It lists each `[slotId, creativeId]` whose creative texture has loaded and has not been reported for that slot yet. `match.ts` (`sendAdsLoaded`) sends them as `adsLoaded`, in chunks of `AD_LOADED_MAX` (1,000). `welcome` clears the reports, so a reconnect reports again.

### Coins

`CoinRun` keeps the last snapshot's coin groups (`site`, `mask`), rebuilds coin positions from `coinSites(city, world)` at load (same list as the server) and draws them through `CoinView` (two instanced layers: coins and ring hoops). Own-cab collection is predicted; see [[Game Feel#Coins]].

## Netcode

```mermaid
sequenceDiagram
  participant C as Client
  participant S as Server
  C->>S: hello {token, city, car, driver}
  S->>C: welcome {net, roster, resumed}
  loop every TICK_DT (1/30 s)
    C->>C: sample input, applyEffects + stepCar (prediction)
    C->>S: input {seq, ...}
  end
  loop 15 Hz
    S->>C: snapshot (tuples, decodeSnapshot)
    C->>C: reconcile own cab, buffer remote cabs and traffic
  end
  S->>C: events [joined, left, poach, parcel, itemUsed, tip, ...]
  C->>S: useItem (Q / Y)
```

- `welcome` resets the roster, the predictor and both interpolation buffers and restarts `seq` at 0 — after a fresh join and after a resume alike (`lastInputSeq` restarts on the server too).
- Snapshots are decoded with `decodeSnapshot`; `readSnapshot` splits out the own cab and joins remote cabs with their roster entry (name, car, driver, `bot`). A cab missing from the roster renders as a generic cab rather than disappearing. Anything missing from a snapshot is out of range and removed.

### Prediction and reconciliation (own cab)

- The match loop runs fixed `TICK_DT` steps (at most 5 per frame). Each step samples one `DriveInput`, runs `applyEffects(spec, input, effects)` then `stepCar` with the client `CollisionWorld` (terrain, decks, ramps, smashables), ticks the effects down with `tickEffects`, resolves traffic contact, stores the input as pending and sends it with the next `seq`.
- On every snapshot, inputs with `seq ≤ self.lastInputSeq` (the last input the server simulated, see [[Server#Input queue]]) are dropped. The car resets to the server state, the effects reset to `self.effects`, and the remaining inputs are replayed with the same order (effects applied, step, tick) as the server's `stepCab`. Both sides tick effect timers once per simulated input, so Turbo Tea, spin, Double-Decker and slick end on the same input; the server's held steps after a late input also tick them, and the client cannot predict those.
- The snapshot carries `airborne` (flag bit 16) but no `vz`, `airTime` or cooldowns. On the ground, `vz` is recomputed from the ground gradient (exactly what the server's settle step stores); in the air, `vz` and `airTime` come from the predicted state of the last acknowledged input.
- Traffic contact: on every snapshot `TrafficTrack` turns `snapshot.traffic` into bodies with a velocity (position change over the server ticks between two snapshots; zero for new or teleported cars), the server's `knocked` flag and a height (`groundHeight(x, y, previous z + DECK_STEP)`; a car seen for the first time takes the top surface `groundHeight(x, y)` when the snapshot's `deck` flag says it is on a bridge lane, else `terrainHeight`, the same rule the server places lane cars by). After each step and effect tick, the predictor moves each car to that step's time (`car + v × ticks ahead`, at most 0.5 s) and resolves the cab against it with the rules of the server's `Traffic.hit`: cars with lift above 1.2 m (`airborne`) and cars more than 1.2 m above or below are skipped; a trial `resolveCarPair` against a light body (mass 0.8) runs first; a car the server reports knocked keeps that trial result (the server's soft push or re-knock); otherwise, if the car's kick stays under 1.5 m/s the cab is pushed out of a heavy body (mass 1000), and if not the cab keeps the trial result and remembers the knock for 1 s. A remembered car is skipped, because the client cannot predict where it flies; the memory covers only cars the server has not reported since: a reconcile drops the remembered knocks of every car in the snapshot, which from then on goes by the server's flag. The knocked set belongs to the predicted timeline: each pending input stores it, and a reconcile replays from the set of the last acknowledged input. On the client a knocked car does not move when pushed, while the server moves it by its share. These numbers come from `TRAFFIC_CONTACT_BODY` in `shared/src/constants.ts`, which the server's `TRAFFIC_BODY` and `TRAFFIC_KNOCK` read too (`TRAFFIC_CONTACT` in `net/prediction.ts` adds only `lead` and `memory`).
- The difference between the old and new prediction becomes a visual offset that decays exponentially (rate 10/s). Errors over 12 m or 90° (splash respawn, new shift) snap.

- The predictor is built from `welcome.spec`, the server's spec for this cab with its tuning parts applied (`tunedSpec`), not the stock spec. Each snapshot's `nitro` goes into reconciliation, so the nitro charge is server-authoritative and predicted dashes replay from it. The server rounds nitro to four decimals on the wire, fine enough that the predicted dash gate agrees with the server's.

### Interpolation (remote cabs, traffic)

Snapshots are stamped with their arrival time and server tick and buffered (32 frames; a frame whose tick is not newer than the last is dropped); rendering samples at `now − 100 ms` (linear position, shortest-arc heading, snap over 30 m). When the newest snapshot is older than the render time, each entity keeps moving along its last step for up to `EXTRAPOLATION_MS` (100 ms), then holds. The velocity and heading rate come from the last two frames divided by their server tick gap (not their arrival gap, so a burst of snapshots arriving together does not fling anything), with the speed capped at `MAX_EXTRAPOLATED_SPEED` (70 m/s); teleported and new entities hold. Traffic tuples carry no ground height: each car follows `groundHeight(x, y, previous z)` so it stays on the road it is on (under or over a viaduct). A car drawn for the first time starts on the top surface when its snapshot `deck` flag is set (`TrafficPose.deck`, pushed by `play/match.ts`) and on the ground below every deck otherwise. Their `Pose.z` carries the knock lift from the snapshot (`car.lift`, `play/match.ts`), and when a hop lands `TrafficPoses` starts a damped wobble that plays for 1.5 s. `TrafficPoses` (`render/trafficPoses.ts`) then pitches and rolls each car to the ground under its four wheels with the cab's `TiltFollower` (`render/groundTilt.ts`; axles from the body footprint, `trafficAxles`), smoothed over time, and the car is drawn with `InstanceLayer.pushMatrix` (still one draw call per body style).

Traffic is drawn about 100 ms plus half a round trip behind the server, while the own cab is predicted ahead, so a car the cab is touching would be drawn inside it. `drawTraffic` therefore pushes each car within 1.2 m of the cab's height out of the drawn cab along the line between the centres (`clearance`, `render/trafficClearance.ts`): the push is the oriented-box overlap of the two footprints along that line (cab `CAB_FOOTPRINT`, ×1.2 as a Double-Decker; car from its model), starting 1.5 m before contact and blending into the full overlap by 1.5 m of overlap (`CLEARANCE_FADE`), so the drawn car never overlaps the cab and nothing pops. The push is scaled by `1 - lift / 0.5 m` (`SHOVE_LIFT`), so a knocked car eases in as it lands. Pedestrians and customers are cleared from the drawn car (the threat mover takes the pushed position, with velocity from the sampled motion), and the crowd's dodge reads only the cars within reach. Only the drawing and the crowd move; prop smashing and other systems use the sampled pose.

### Connection

`GameSocket` resends `hello` on every open and retries after 0.5 s, 1 s, 2 s … capped at 8 s; the HUD shows a red banner with the countdown. `error unauthorized` returns to the landing screen with a notice (an expired guest pass just needs Drive again). In a party, close codes `4404` and `4409` end the connection instead, see [[Protocol#Close codes]].

## HUD

Layout, kit and styling: [[UI and VFX]]. Data sources:

| Element                   | Source                                                                                                                                                                                                                                                                                                                                                   |
| ------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| TIME panel                | `self.timeLeft` while on shift; red pulse under 10 s                                                                                                                                                                                                                                                                                                     |
| FARE panel, rank chip     | `self.money`; `#rank of ranked`, `self.fares`, `self.poaches`                                                                                                                                                                                                                                                                                            |
| Driver badge + fare bar   | loadout driver portrait; `self.fare.timeLeft / timeLimit`, SPEEDY/NORMAL/SLOW from `ratingWindow` (> 50 %, > 20 %)                                                                                                                                                                                                                                       |
| Objective chip            | `objective()`: destination landmark (`city.landmarks[fare.destination]`) with the picked-up customer's colour, or customers in the snapshot                                                                                                                                                                                                              |
| Live board                | snapshot `b` (top 5) named through the roster; your row highlighted, crown holder with a crown, BOT badge. The title toggles it; collapsed by default on touch                                                                                                                                                                                           |
| Item slot (bottom centre) | `self.item` icon + name + **Q / Y** hint; flashes on `parcel` and `itemUsed`. On touch it lives in the ITEM button instead                                                                                                                                                                                                                               |
| Name tags                 | pooled DOM labels above remote cabs: name, **BOT** badge, crown, border in the tier colour; full opacity to 35 m, fading out by 110 m, shrinking with distance                                                                                                                                                                                           |
| Crown pointer             | snapshot `w`: when the crown cab is off-screen (or behind), a pill with an arrow and the distance sits on the screen edge in its direction                                                                                                                                                                                                               |
| Bursts (above your cab)   | `pickup` "PICK UP!", `dropoff` money + rating + time bonus, `poach` "POACHED! +£3.00" / "+£10.00 BOUNTY" / "Passenger stolen by <name>!"                                                                                                                                                                                                                 |
| Tip stack, COMBO ×N       | `tip` events (label from `TIPS`, amount, combo; air time from the local landing), parcel and item names                                                                                                                                                                                                                                                  |
| Toasts                    | fare failed, splash, spun out, mute, human drivers clocking in                                                                                                                                                                                                                                                                                           |
| Speedometer               | predicted speed in mph; flame while boosting (dash or Turbo Tea)                                                                                                                                                                                                                                                                                         |
| Pea-Souper                | when **you** are fogged: thick yellow-grey overlay, guide arrow, route ribbon and minimap hidden                                                                                                                                                                                                                                                         |
| Speed lines               | `CabFx.speedLines`: near top speed, after a dash, full on Turbo Tea                                                                                                                                                                                                                                                                                      |
| Results card              | `shiftOver`: big licence grade letter (E…S) on a ray burst, money, fares, poaches, rank; **Enter** (or the button) starts the next shift. Cab Coins payout lines come from `shiftPayoutLines`: Cab Coins earned, `shift bonus` when above zero, then the total. Guests get a "Register to keep your Cab Coins" line and a note to log in from the garage |
| Next-shift prompt         | off shift with no card open: a button, "Press Enter…" / "Tap to start…" by input mode                                                                                                                                                                                                                                                                    |
| Minimap                   | 600 m north-up disc: roads and areas, parcels, customers by colour, cabs (bots dimmer), the planned road route (yellow hunting, green carrying), checkered flag to the destination, crown pinned to the rim                                                                                                                                              |
| Nitro bar                 | `NitroGauge` on the predicted nitro (`predictor.state.nitro`). Three segments, one per dash charge (`NITRO_SEGMENTS` = 1 / `dashCost`); fills ease towards the level. Dimmed (`is-low`) below one charge; flashes (`is-refill`) when the level jumps by at least half `tipRefill`. Screen readers get "Nitro: N of 3 dash charges".                      |
| Mission card              | `missionCard(self.mission)`, on shift only: text, `progress/target`, `+` reward, progress bar. Bumps on progress, `is-done` when complete, celebrates on `missionDone`. Spoken summary in a polite live region.                                                                                                                                          |
| Cab Coins counter         | `self.wallet` in the "Cab Coins earned this shift" panel; counts up with `tickToward`, `is-ticking` while catching up.                                                                                                                                                                                                                                   |
| Attribution               | `city.attribution` in full, bottom-centre in small text and in the pause menu (OSM + elevation credits)                                                                                                                                                                                                                                                  |

### Guide arrow and beacon

The guide arrow is a player setting, **off by default**: **G** or the pause menu's Settings tab toggles it, the choice is kept in localStorage (`taxiworld.guideArrow`, `loadGuideArrow` / `saveGuideArrow`) and announced as a `Guide arrow: on/off` notice. While off, `GuideArrow.shown` is false and the arrow is hidden in every camera view; the route ribbon, minimap and pickup ring are unchanged. When shown, the guide arrow floats 3.1 m above the cab, green, and only while carrying: an empty cab has no target, so no arrow and no route. It points at a look-ahead point 32 m along the planned road route (straight at the target inside 40 m), turns toward it with exponential smoothing, dips its nose 0.3 rad and rolls its flat face toward the camera. The same route is drawn on the road as a chevron ribbon and on the minimap; see [[Navigation]]. In mounted views it sits 7 m ahead of the eye along the pose heading and 0.9 m below it (`markers.ts`). In every view it fades out as the camera comes within 4 m and is hidden inside 2 m. While empty, the nearest waiting customer within 40 m (`CLOSE_RANGE`) gets a lime `PICKUP_RADIUS` ring centred on the server stop: the zone where the pickup counts. The figure stands inside it, at its kerbside point (`WorldView.kerbPoint`). The nearest waiting customer also gets the hail speech bubble within 90 m. The destination is the fare's drop-off point, and it gets a glowing column, pulsing `DROPOFF_RADIUS` rings at ground height, a checkered flag and a constant-size "DROP-OFF" label.

### Chase camera

Five views, cycled with **C** (gamepad **View**) in the order Close → Far → Further → Hood → Cockpit. The choice is kept in localStorage (`taxiworld.camera`) and announced as a `Camera: <view>` notice for 1.5 s of game time (`CameraDirector`, `game/cameraView.ts`, `ui/notice.ts`); a new press replaces the notice. The three chase views share `ChaseCamera` with the framings in `CHASE_FRAMINGS`:

| View    | Behind | Height | Height in air | Look ahead | Look height |
| ------- | ------ | ------ | ------------- | ---------- | ----------- |
| Close   | 9 m    | 3.2 m  | 2.1 m         | 10 m       | 1 m         |
| Far     | 14 m   | 5 m    | 3.6 m         | 14 m       | 1 m         |
| Further | 22 m   | 10.5 m | 8 m           | 18 m       | 0 m         |

Speed pulls each view back by its lag (1, 1.5 or 2 m). Position is locked to the cab and yaw is smoothed. The FOV opens from 50° to 56° with speed. Dashes, big landings and smashes call `kick(fov, shake)`, which only chase views apply (no shake with reduced motion). Hood and Cockpit are mounted views: the camera sits on the chassis at a mount point with FOV 62° (hood) or 72° (cockpit), plus up to 5° at top speed. Yaw comes from the pose heading, so the cosmetic oil-slick and pigeon spin does not turn it. Pitch follows the chassis; the cockpit dips 0.08 rad. Roll is half the suspension roll, clamped to ±0.05 rad (about ±2.9°), and with reduced motion the pitch and roll are not followed. The hood mount is 0.25 m ahead of the windscreen and 0.35 m above its bottom edge; the cockpit mount is the driver's eye. Own lamp halos are hidden whenever a mounted view is chosen. Inside the cockpit (seated, within 0.6 m of the mount) everything under `driver_seat` and the glass is hidden (the passenger under `passenger_seat` stays), the body panels except the riders swap to double-sided copies, and a dark steering-wheel rim (torus, radius 0.17 m, 288 triangles) shows. `CameraDirector.dispose()` releases the cockpit material clones and the rim; `Match` calls it on teardown and when the own rig is rebuilt. Camera collision (`CameraBoom` + `CameraObstacles`, built by `CityView` from the building footprints, topped at each building's drawn roof from `buildCityGeometry`): pulls in short of walls, rises while pulled in, never closer than 1.1 m to a wall and 1.8 m above the terrain along the view ray. Details: [[UI and VFX#Camera]].

## Controls

| Action                   | Keyboard       | Gamepad (standard mapping)  |
| ------------------------ | -------------- | --------------------------- |
| Throttle / brake-reverse | W / S or ↑ / ↓ | RT / LT                     |
| Steer                    | A / D or ← / → | Left stick (dead zone 0.15) |
| Handbrake                | Space          | B                           |
| Dash                     | Shift          | X                           |
| Hop                      | E or Ctrl      | A                           |
| Use item                 | Q              | Y                           |
| Next shift               | Enter          | Start                       |
| Menu                     | Esc            | –                           |
| Camera view              | C              | View (button 8)             |
| Guide arrow              | G              | –                           |
| Mute                     | M              | –                           |

Hop and dash are edge-triggered and latch until the next tick; Q / Y, Enter, Esc, M, C and G are commands. Keys aimed at a focused button or input are left to the browser, except Esc.

### Pause menu

**Esc** (touch: the pause button) toggles one modal panel (`Hud.showMenu`): the title "Paused", the line that the meter keeps running (online play never pauses), ARIA tabs **How to play · Controls · Settings**, then **Resume** (focused on open) and **Back to garage**, then the full attribution.

- Tabs follow the ARIA tabs pattern: roving `tabindex`, Left / Right wrap, Home / End (`tabForKey` in `game/menuTabs.ts`). Each tab owns its own `tabpanel`; long content scrolls inside the panel, never the page.
- The last-opened tab is kept in memory for the session and reopens next time; How to play is the first.
- **How to play** (`ui/howToPlay.ts`): the goal, finding, picking up and delivering a fare, tips and stunts, poaching, items, Cab Coins and missions. Every number is read from `@taxiworld/shared` (and the rating thresholds from `game/fare.ts`) at render time; key names switch to touch wording in touch mode.
- **Controls**: the controls table (touch variant in touch mode).
- **Settings**: radio groups for Camera view (the five views), Guide arrow (on/off) and Sound (on/off). A change applies at once and persists, through the same `Match` setters as **C**, **G** and **M** (`setView`, `setGuideArrow`, `setMuted`); a key press while the menu is open updates the radios (`Hud.syncMenu`).

### Touch

`Controls` merges keyboard, gamepad and every `ControlSource` (today: the `TouchPad`) with `mergeControls`, so all of them drive at once and prediction and input sending are unchanged.

| Action                   | Touch                                                                             |
| ------------------------ | --------------------------------------------------------------------------------- |
| Steer                    | Floating stick: touch anywhere in the left 45 %, drag left/right                  |
| Throttle / brake-reverse | Same stick, up / down (analog)                                                    |
| Handbrake                | Hold **DRIFT**                                                                    |
| Hop / Dash               | Tap **HOP** / **DASH** (a tap shorter than a frame still fires: taps are latched) |
| Use item                 | Tap **ITEM** (shows the held item, dimmed when empty); one `useItem` per tap      |
| Menu                     | Pause button, top right                                                           |
| Next shift               | Tap the prompt or the results card button                                         |

Stick math (`joystickAxes`): the drag vector is clamped to a 60 CSS px radius and normalised, a radial dead zone of 0.12 is cut and the rest rescaled from zero, then steer = −sign(x)·|x|^1.4 (left positive, finer near centre) and throttle = −y (up = throttle, down = brake).

- Pointer Events with `setPointerCapture`; pointers are tracked by id, so the stick and any buttons work together. `pointerup`, `pointercancel` and `lostpointercapture` release that pointer; window `blur`, `visibilitychange` and an orientation change release everything.
- **Touch mode** (`html.touch`) turns on for `(pointer: coarse)` or on the first touch pointer. It shows the overlay, swaps hints to touch wording (pause menu controls table, prompt, results button) and enables `buzz` haptics: `navigator.vibrate` 25 ms on pickup and tips, 60 ms on dropoff and poach (no-op where unsupported, e.g. iOS).
- **Drive** from touch mode requests fullscreen and then `screen.orientation.lock("landscape")`; failures are ignored (iOS Safari supports neither on a page).
- **Portrait** during a match shows a "Rotate your phone" overlay over everything. The game keeps running; touches cannot reach the controls and held input is released.

> [!warning] Browser gestures
> The game surface (`.game`) sets `touch-action: none`, no text selection or callouts, and blocks `contextmenu` and Safari `gesturestart`. `html, body` have `overscroll-behavior: none` against pull-to-refresh. The viewport meta is `width=device-width, initial-scale=1, viewport-fit=cover` with no `user-scalable=no`, so the landing page can still be zoomed.

## Mobile layout

Under `html.touch` nothing sits under the thumbs:

| Element            | Where                                                                |
| ------------------ | -------------------------------------------------------------------- |
| Stick hint ring    | bottom-left; the live stick appears under the thumb                  |
| Buttons            | thumb arc bottom-right: DRIFT (88 px) in the corner, DASH, HOP, ITEM |
| Pause              | top-right corner, 48 px                                              |
| Minimap            | top-right, left of pause, 80–120 px                                  |
| Toasts             | right edge, below the minimap                                        |
| Badge, board, tips | top-left; board collapsed behind its title, tips under it            |
| Speedometer        | bottom centre                                                        |
| Objective, combo   | centre column under the TIME / FARE panels                           |
| Attribution        | bottom-left, under the stick hint                                    |

All positions respect `env(safe-area-inset-*)`, HUD text scales with `clamp()` on viewport height, buttons in menus are at least 52 px tall. The landing screen stacks below 900 px wide with a sticky **Drive** button; below 500 px tall (phone landscape) preview and picks sit side by side and the preview sticks while the picks scroll.

> [!note] Known overlap
> The crown edge pointer can sit over the bottom-right buttons when the crown is behind and to the right. It takes no input, so touches still reach the buttons.

## Quality profile

`render/quality.ts` picks one profile from `deviceTraits()` (coarse pointer, `navigator.deviceMemory`, `hardwareConcurrency`) with `selectQuality`; `Stage` reads it.

| Profile   | When                                   | Pixel ratio cap | Antialias       | Shadow map | Fog far | Post    | VFX scale |
| --------- | -------------------------------------- | --------------- | --------------- | ---------- | ------- | ------- | --------- |
| `desktop` | fine pointer                           | 1.75            | 4× MSAA in post | 2048²      | 850 m   | `full`  | 1         |
| `phone`   | coarse pointer                         | 1.5             | 4× MSAA in post | 1024²      | 700 m   | `light` | 0.6       |
| `low`     | coarse pointer and ≤ 3 GB or ≤ 4 cores | 1               | canvas MSAA     | off        | 550 m   | `off`   | 0.35      |

With post on, the canvas is created without antialiasing and the composer's render target carries the MSAA samples instead. Texture detail per profile: facade atlas tile 512 / 256 / 128 px, ground detail texture 1024² / 512² / 256², anisotropy cap 16 / 4 / 2 (three clamps it to the GPU limit). `Stage` resets `renderer.info` once per frame, so `__taxiworld.stats()` counts every pass, not just the last one.

## Performance

Measured on the generated London data (2949 buildings, 1995 roads, 400 smashables, 40 ramps):

| Item                             | Value                                                                |
| -------------------------------- | -------------------------------------------------------------------- |
| `buildTerrainGeometry` (Node)    | ~215 ms, 1 mesh, ~118k triangles                                     |
| `buildCityGeometry` (Node)       | ~275 ms                                                              |
| Building chunks                  | 77 meshes, ~229k triangles                                           |
| Road ribbons + kerbs (draped)    | 1 mesh, ~313k triangles (desktop span; phone and low are coarser)    |
| Road graph on the client         | ~115 ms once, after the first frame; 2367 nodes; a path ≈ 0.1–0.2 ms |
| Lane markings and zebras         | 1 mesh, ~61k triangles                                               |
| Street-life props                | 2 `BatchedMesh` (solid, glow), 5085 instances                        |
| Bridges (decks, parapets, piers) | 1 mesh, ~16k triangles                                               |

The busy-scene browser figures are in [[#Busy scene]].

### Busy scene

See the table filled from a live run (draw calls include the shadow pass). In development builds `window.__taxiworld.stats()` returns `{ calls, triangles, geometries, cabsDrawn, peopleDrawn, customerCues, particles }` for the last frame. With 90–140 pedestrians and customers drawn the frame took 141–155 calls (people add at most 24 layers plus 6 shadow casters, whatever the crowd size).

> [!note] Headless numbers
> The fps measured in headless Chrome uses SwiftShader (software GL) and says nothing about a laptop GPU. The draw call and triangle counts are the useful figures.

## Models

Cars, drivers, traffic and people are GLBs authored as Blender Python scripts in `tools/art/` and loaded through `render/assets.ts` (`loadLibrary` in `render/models/library.ts`); see [[Vehicles and Characters]] for files, node names, materials and budgets. City models (landmarks, street props, smashables, boats, gulls, clouds) come from the same pipeline; see [[City and Landmarks#Models]].

- **Hackney Classic (`cabbie`)**, **Thames Roadster (`roadster`)**, **Soho Hopper (`hatch`)**: chunky yellow taxis with a checker stripe, `TAXI` roof sign, plates, open side windows and the driver's arm on the ledge; tier paint and trim are material swaps.
- **Drivers**: blocky figure with sunglasses; flat cap, beanie or spiky hair; skin, hair and jacket from the roster.
- **Traffic**: sedan, hatchback, van, estate, compact (red, blue, white, teal, purple, orange), black cab and red double-decker.
- **Pedestrians and customers**: six blocky variants with posable arms; shirt tinted per instance.
- **Props**: GLB hot-dog cart (`stall`), litter bin and bollard; ramps hazard-striped.
- **Animals** (`animals.glb`): dog, cat, fox, squirrel, pigeon, duck, swan, horse with rider, ball; see [[Animals]].
- **Overlays** (procedural): red double-decker body, striped umbrella dome, pea-soup cloud, pigeon flock, royal glow.

## Cosmetics rendering

The roster carries each cab's loadout. `cabLook()` (pure) turns it into a `CabLook` of paint, roof sign, trail, outfit and horn. Only ids of the matching kind count, and an unknown horn falls back to `classic`. An empty loadout is the stock look (`DEFAULT_LOOK`: no overrides, classic horn). Your own cab and remote cabs use the same mapping.

- **Paint**: `car.ts` swaps the body material for the bought colour. Plain and chrome tiers keep it. Gold and royal tiers always use gold paint, so bought paint does not show on them (current design).
- **Roof sign**: the `sign_#` material takes the bought colour.
- **Trail**: `CabEffects.setTrailColor` tints the speed trail; unset keeps the default streak colours.
- **Outfit**: the driver's jacket colour (`buildDriver`).
- **Horn**: `Sound.setHorn` selects one of five voices: classic, bugle, duck, bus, foghorn.
- **Materials**: `paint()` caches one material per colour, roughness and metalness; roof sign materials are cached per colour.

## Audio

A WebAudio sawtooth through a low-pass filter hums with speed; tips, pickups, dropoffs, parcels, items and poaches play short blips. The context starts on the Drive click or first key press. M toggles mute.

## Metrics

`FirstDrive` (pure) reports the first throttle press while on shift. `observe` returns `performance.now()` rounded to whole milliseconds, which is time since page load, and only the first time per page load (the instance lives in `match.ts`). `Match` posts `{ ms }` to `/api/metrics/first-drive` with the session token; failures are ignored.

## Related

- [[Server]]
- [[Protocol]]
- [[Game Rules]]
- [[Terrain and Physics]]
- [[City Pipeline]]
- [[City and Landmarks]]
