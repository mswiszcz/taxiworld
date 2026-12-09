---
title: Cab Customisation
tags:
  - art
  - client
  - server
  - economy
---

# Cab Customisation

Visual customisation across all ten player cabs at the level of NFS: Most Wanted (2005): universal 10-slot body-kit geometry, 7 rim profiles with paintable brake calipers, special paint finishes, layered procedural decals plus an imagegen vinyl wrap atlas, grounded neon underglow, and a Street Rep + skill milestone progression fence. Visual parts are cosmetics, never tuning: they change nothing about handling (see [[Game Rules#Shop]]). The London black cab is a separate body for the Hackney Classic with a fixed stock livery (`LONDON_KINDS`: `roofSign`, `trail`, `horn`, `underglow`).

The mesh source uses sculpted Poly Pro Universe vehicle FBXs (`tools/art/pack_cabs.py`) combined with modular Blender kit parts (`tools/art/cabbie.py`, `tools/art/vehicles.py`, and shared `tools/art/car_parts.py`) as the single source of truth; the slots, data model, protocol and renderer stay ready for any future Tripo cab. Stock `Variant 0` body-kit nodes leave the sculpted Poly Pro bodywork cleanly unobstructed (flush UK number plates on `frontBumper_0`/`rearBumper_0`, clean empties on `skirts_0`/`hood_0`/`mirrors_0`/`roofScoop_0`). Related: [[Vehicles and Characters]], [[Tripo Queue#1. Player cab (1)]], [[Fidelity Gap - Vehicles and Characters]] (T1, T9, VC-12…21, VC-32).

## Slots

| Slot          | Kind id                                                               | What changes                                       | Variants / options                                                                      | Mesh?               |
| ------------- | --------------------------------------------------------------------- | -------------------------------------------------- | --------------------------------------------------------------------------------------- | ------------------- |
| Front bumper  | `frontBumper`                                                         | nose bumper, intercooler & aero splitter           | 0 stock, 1 sport splitter, 2 GT aero canard bumper, 3 outlaw bash bar                   | part node           |
| Rear bumper   | `rearBumper`                                                          | tail bumper, diffuser & tow hook                   | 0 stock, 1 sport diffuser, 2 GT twin-tunnel diffuser, 3 widebody valance                | part node           |
| Side skirts   | `skirts`                                                              | sill blades & widebody wheel-arch overfenders      | 0 stock rubbing strip, 1 sport skirt, 2 GT aero blades, 3 widebody arches               | part node           |
| Hood          | `hood`                                                                | bonnet panel, scoop, vents or blower               | 0 plain, 1 scoop, 2 vented track bonnet, 3 chrome supercharger blower                   | part node           |
| Spoiler       | `spoiler`                                                             | boot / roof wing                                   | 0 stock wing (where fitted), 1 lip, 2 none, 3 big wing, 4 dual-plane swan-neck GT wing  | part node (2 none)  |
| Roof scoop    | `roofScoop`                                                           | roof scoop, twin vents or rally lightbar           | 0 stock empty, 1 rally scoop, 2 twin carbon vents, 3 outlaw rack + lightbar             | part node (0 empty) |
| Rims          | `rims`                                                                | wheel face (with brake rotor & caliper behind)     | 0 five-spoke, 1 deep dish, 2 split six, 3 wire, 4 apex 6-spoke, 5 euro mesh, 6 turbofan | part node per wheel |
| Rim paint     | `rimPaint`                                                            | metallic rim tint (`rim` material)                 | black, bronze, white, gunmetal, red, chrome, cyan, gold                                 | material            |
| Tyre stance   | `tyres`                                                               | rim scale, ride height & negative wheel camber     | 0 stock, 1 low profile, 2 balloon, 3 slammed + camber (`-0.055m` drop, `0.085 rad`)     | client transform    |
| Calipers      | `caliper`                                                             | brake caliper paint (`caliper` material)           | red, yellow, blue, lime, purple, gold                                                   | material            |
| Mirrors       | `mirrors`                                                             | mirror head & stalks                               | 0 stock, 1 aero bullet, 2 GT carbon twin-stalk, 3 fender-mount JDM stalks               | part node           |
| Exhaust tips  | `exhaust`                                                             | tail pipes (`exhaust_0..3`)                        | 0 stock (empty on EVs), 1 oval cannon, 2 quad GT titanium, 3 twin angled cannons        | part node           |
| Roof sign     | `roofSign`                                                            | roof sign colour                                   | sign colours                                                                            | material            |
| Underglow     | `underglow`                                                           | grounded radial additive neon plane under chassis  | cyan, amber, magenta, lime, violet, crimson, ice white, `spectrum` live HSL pulse       | client mesh         |
| Lights        | `lightTint`                                                           | headlamp lens colour                               | tints                                                                                   | material            |
| Window tint   | `windowTint`                                                          | glass colour and opacity                           | tints                                                                                   | material            |
| Paint         | `paint`                                                               | body colour                                        | colours                                                                                 | livery texture      |
| Paint finish  | `finish`                                                              | roughness, metalness, weave or Fresnel shader      | gloss, metallic, pearl, matte, mirror chrome, 2×2 carbon weave, Fresnel chameleon       | livery + material   |
| Vinyls/Decals | `decalWrap`, `decalColor`, `decalBand`, `decalStripe`, `decalGraphic` | layered side + bonnet vinyls and procedural shapes | 8 colourless vinyl wraps + free `decalColor` swatches + bands + stripes + graphics      | livery texture      |
| Number plate  | (free text)                                                           | plate text on your own cab                         | any valid custom plate                                                                  | plate texture       |

All 10 playable cars (`cabbie` through `pickup`) now carry `CarMetrics` + `car_parts.py` universal 10-slot body kits and UV1 `decal` projection, so Body Shop, Wheels, Paint, Vinyls, and Neon & Extras work universally across the entire fleet.

## Imagegen Vinyl Atlas & Showroom Posters

- **`tools/art/build_vinyl_atlas.py`** composes 8 bespoke colourless monochrome white-on-alpha vinyl decals (`tools/art/source/vinyls/*.png`) into `client/public/vinyls/vinyl_atlas.png` (2×4 grid of 1024×512 cells, 2048×2048 RGBA) and writes `shared/src/vinylAtlas.json` (`mwHero`, `inferno`, `dragon`, `razor`, `graffiti`, `hexCarbon`, `voltage`, `crownApex`). Both `livery.ts` (2048² car canvas tinting with player-chosen `decalColor`) and `garage.ts` (CSS-masked UI wrap thumbnails) sample from this atlas.
- **Underground Showroom Posters:** `poster_tuning.png` and `poster_speed.png` under `tools/art/source/garage_posters/` pack into `client/public/textures/garage_posters-{1024,512}.ktx2` via `ktx create` (`uastc`) and mount on the showroom back wall in `ShowroomRoom`.

## Street Rep & Skill Progression Fencing

- **`shared/src/progression.ts`**: defines 5 Street Rep Tiers (`T1 Rookie` 0 Rep, `T2 Cruiser` 250 Rep, `T3 Tuner` 800 Rep, `T4 Outlaw` 2000 Rep, `T5 Most Wanted` 4500 Rep), `shiftRep(...)` formula, `SCHOOL_STAR_REP`, `ITEM_UNLOCKS` (tier gates, milestone requirements such as drifts/poaches/airtimes/stamps, and Driving School licence grades), `unlockStatus(...)`, and `nextUnlockTeaser(...)`.
- **`server/migrations/017_garage_progression.sql` & `ProgressionRepository`**: persists per-owner `owner_progress`, awards Rep and stats on completed shifts and school stars, merges guest progress during registration handover, and emits `repEarned`, `tierBefore`, `tierAfter` on `shiftOver`.
- **Server & UI Fencing**: `POST /api/shop/buy` enforces `unlockStatus` authoritatively (`HTTP 403` when locked). In the Garage UI, locked items and cars display their corner lock badge + Info Card unlock requirement progress bar while still letting players preview every locked part and vinyl live on the 3D showroom cab; buying an item automatically equips it.

## Part contract

The contract binds the placeholder and the Tripo cab alike. `npm run art:check` enforces the node list and the triangle budgets (`tools/art/budgets.json`, family `cab`).

- **Root:** one root node `cabbie`, metres, +X forward, Z up in Blender (glTF Y up).
- **Fixed nodes (unchanged):** `body`, `wheel_fl/fr/rl/rr`, `steer_fl/fr` (empties, front wheels are their children), `door_l` (hinged at its front edge), `driver_seat` (empty), `steering_wheel`.
- **Part nodes:** `<slot>_<variant>` children of the root, for example `frontBumper_1`, `hood_0`, `spoiler_1`. Rims are children of each wheel and carry the wheel suffix: `rims_2_fl`. Every part shares the cab origin: it is modelled in place, so attaching it is just adding it. No socket empties are needed while parts share the origin; a socket (`socket_<slot>`) is only worth adding when one part has to fit several bodies.
- **Seams:** a part's open edge sits on the body's seam line. The body under a part is closed, so swapping a part never shows a hole.
- **Materials** (by name; the client swaps them): `paint_*` (painted panels, carry the livery), `trim`, `chrome`, `glass`, `light_head`, `light_brake`, `light_reverse`, `light_indicator`, `rim`, `tyre`, `interior`, `plate`, `sign_*`, `sign_text`.
- **UVs:** UV0 is the neutral base-colour atlas (the placeholder writes the decal projection there too, until the Tripo atlas exists). UV1 is the decal space below; every `paint_*` face needs it.
- **Triangles:** the whole `cabbie` with the default kit is ≤ 6,500; the heaviest legal combination (heaviest variant per slot) is ≤ 8,500 (same `6,500` / `8,500` budget for `car` and `trike`). `art:check` builds both kits from the slots listed in the `cab`/`car`/`trike` families of `budgets.json` (`slots`, `heaviestTris`), counting rims once per wheel; `cabbie.py` exports into a staging directory, runs `tools/art/check.ts` on that file and only moves it into place when the check passes, so the kit rule lives in `budget.ts` alone. Part node names come from `shared/src/partNode.json`, which `partNode` and the Blender scripts (`tools/art/contract.py`) both read. Today on `cabbie`: 5,543 default, 7,991 heaviest.

### Decal space (UV1)

One square, sampled by the livery texture. Each face goes to the region of its dominant normal:

| Region          | v range              | u                                                  |
| --------------- | -------------------- | -------------------------------------------------- |
| Left side (+Y)  | 0 – 0.375            | 0 at the nose, 1 at the tail (reads left to right) |
| Right side (−Y) | 0.375 – 0.75         | 0 at the tail, 1 at the nose                       |
| Top             | 0.75 – 0.875         | 0 at the nose, 1 at the tail; v across the width   |
| Rear face       | 0.875 – 1, u 0 – 0.5 | across the width                                   |
| Front face      | 0.875 – 1, u 0.5 – 1 | across the width                                   |

Sides map height 0 – 2 m and length ±2.4 m. Text drawn upright in canvas reads correctly on both sides.

The 2048² livery canvases (`liveryTexture` in `render/models/livery.ts`) are cached per paint and decal set in an LRU of 10 (`render/lruCache.ts`); the least recently used one is disposed and re-painted if it comes back. Custom `decalColor` swatches are free (`price: 0`) so players can tint any wrap, stripe, graphic, or chequer band freely.

Only meshes that can take paint carry the UV sets: painted meshes, plus the body and the parts that merge into it (they must share the body's attribute set, see [[#Rendering]]). Their unpainted faces sit at (0, 0). Wheels, rims and tyres carry none. UV0 is a copy of UV1 that holds the slot for a future atlas. This took `cabbie.glb` from 460,600 to 265,528 bytes.

## Cutting the Tripo cab

**Recommended:** one Tripo generation of the whole cab, cut in Blender by a script.

- The script holds named cut planes per slot (bumper planes 0.35 m in from each end below the belt, skirt band below the rocker line between the arches, bonnet faces ahead of the windscreen above the wing line, spoiler as everything behind the rear screen above the boot) and assigns faces to vertex groups, then separates each group into its `<slot>_0` node.
- It caps the body behind each cut (fill the seam loop) so swaps never show holes, and writes UV1 by the projection above.
- Variants 1+ are generated in Tripo separately, using the cut stock part as the image prompt. The same script conforms them: scale to the stock part's bounds and snap the open boundary to the seam loop.

Why not generate every part separately: separate generations never share a surface, so seams, curvature and texel density drift. One cut whole guarantees the stock kit matches; only the variants need conforming.

## Data model

Shared, in `shared/src/cosmetics.ts`:

- `COSMETIC_KINDS` covers every slot. Every cosmetic — both `PART_SLOTS` (body-kit kinds) and `STYLE_KINDS` (paint, finish, tints, decals, roof sign, trail, horn, underglow) — is equipped **per car** (`cosmetics[car]` and `parts[car]`), so buying or switching to a new car starts clean without inheriting another car's customisations. Ownership (`inventory`) remains account-wide.
- A `Cosmetic` has `id`, `kind`, `name`, `price`, `value` (colour, variant index, finish or decal design) and, for parts, `cars` (compatible cars; no `cars` list means every cab, as for rims, tyres, spoilers and exhaust tips).
- `CAB_BODIES = ["hackney", "london"]`. The London body takes only `roofSign`, `trail` and `horn` (`LONDON_KINDS`).
- `effectiveCosmetics(car, body, cosmetics, parts)` returns what is drawn: incompatible parts and London-forbidden kinds are dropped.
- `encodeBuild` / `cabBuildSchema` (zod) pack a build into a short string for the roster.
- **Append-only ids:** the build string stores each kind by its position in `COSMETIC_KINDS` and each item by its position within its kind in `COSMETIC_IDS`, and portal builds can lag the server. So kinds and ids are never removed or reordered: a new id goes at the end of `COSMETIC_IDS`, a new kind at the end of `COSMETIC_KINDS` (after `PART_SLOTS`, since growing `STYLE_KINDS` would shift every part slot). A kind holds at most 35 items (one base-36 character); `shared/src/cabBuild.ts` throws at load past that.
- Plate text: `PLATE_PATTERN`, 2–8 characters of A–Z, 0–9, space or hyphen; the current UK format (`AB12 CDE`) is rejected. Older formats (prefix `A123 BCD`, suffix `ABC 123D`, dateless, Northern Irish) are not checked. The plate form sits in the garage's Extras category, so the London body keeps it.

### Persistence

- Livery kinds stay in `equipped_cosmetics (owner_id, car, kind)` per car (migration `018_per_car_cosmetics.sql`).
- Body-kit parts go in `equipped_parts (owner_id, car, slot, item)`, mirroring `equipped_tuning` (migration `007_cab_parts.sql`).
- The plate goes in `cab_plates (owner_id, plate)`. `owner_id` is text since migration `012_owner_loadouts.sql`: an account id or a guest id ([[Server#Postgres schema]]).
- Buying uses the shared `inventory` and wallet. The body choice is not stored server-side: like the car, the client keeps it in its saved loadout and sends it in `hello`.

### Shop API

- `POST /api/shop/equip { item, car }`: every equippable item needs `car`; a body-kit part that does not fit that car is `400 "That part doesn't fit this car"`.
- `POST /api/shop/unequip { part, car }` clears a body-kit slot; `{ kind, car }` clears a style kind on that car.
- `POST /api/shop/plate { plate }` sets the plate (400 on a bad pattern).
- `GET /api/shop` returns per-car `cosmetics`, `parts`, and `tuning`, plus `plate`.

## How others see your build

- `hello` gains `body`.
- The server builds the effective build when the cab joins and sends it in the roster entry as `build`: the version `1`, the body letter (`h` hackney, `l` london), then one base-36 character per `COSMETIC_KINDS` entry (`0` = stock, else the item's index in its kind plus one). About 25 bytes per cab, sent with the roster only.
- **Forward tolerant:** a client reads the slots it knows and ignores extra trailing ones from a newer server; missing trailing slots are stock. An unknown version shows the stock look.
- **Plates stay private:** the roster carries no plate, so other players see a blank plate. Your own plate comes back to you alone in `welcome.plate`.
- Snapshots (`CarView`) are unchanged, so snapshot size does not grow.
- The client decodes with `cabBuildSchema`; an unknown index falls back to stock.

## Rendering

- **Own cab and garage:** `buildCar` keeps the equipped part node per slot and removes the rest, scales the rims for the tyre profile, then merges each fitted part into its host's mesh of the same material (body for body-kit parts, the wheel for the rim hub; plates stay separate), so the kit costs no extra draw calls. A part whose attributes differ from its host (another attribute set, or indexed against non-indexed) cannot merge and stays a mesh of its own; `npm run art:check` fails on such a part, so a shipped cab never relies on that fallback. Part nodes are recognised by `partNode` in `shared/src/cosmetics.ts` (`<slot>_<variant>[_<tag>]` with a known slot), which the client and the checker share. It swaps glass and headlamp materials for the tints and paints the livery. Measured on the dev camera (desktop, own cab + one rival): pickup 219 → 215 draw calls, corner 230 → 226.
- **Livery:** one 512² canvas per distinct paint + decal set (`models/livery.ts`), in UV1 space: paint colour, the sill shading of the old projected finish, then the decal layers. The paint material samples it on channel 1 with a white base colour. Finish sets roughness and metalness (pearl adds a faint emissive sheen). The own rig is built before `Stage.warm`, so its livery program is warmed; remote bakes copy UV1 into UV0 and sample a channel-0 clone of the texture, the same program as any textured remote cab. An authored atlas on UV0 (the future Tripo cab) keeps the old atlas × paint path without decals until the livery is composited into the atlas.
- **Remote cabs** are baked per distinct build: the rig is merged into one vertex-coloured mesh per texture (the livery and the untextured rest), drawn as instanced layers. Identical builds (all stock cabs and every bot) share one batch. The batch key (`bodyLookKey` in `game/cabLook.ts`) leaves out what the bake throws away: trail, horn, plate, window tint (the glass is its own layer per car and tint) and every finish but pearl (the bake keeps only the vertex colour, and only pearl's sheen brightens it).
  - **Bound:** a room holds up to 100 players, and almost every customised build is unique, so only the `fullCabBuilds` nearest distinct builds (10 desktop, 6 phone, 4 low, from `QualityProfile`) draw fully baked. The rest draw with their paint-only look (`paintOnlyLook`: body, paint and finish on stock parts and the stock band), shared by every cab of that paint. Stock builds never use up the limit. The selection (`fullBuilds`) and eviction (`staleBuilds`) live in `render/cabBuilds.ts`.
  - **No mid-frame bakes for full builds:** a roster entry (welcome or `joined`) pre-bakes its paint-only and full batches in an idle callback (`requestIdleCallback`, or a 1 ms timeout where it is missing). A full build that is chosen but not baked yet draws paint-only and is baked in the next idle callback. A batch not drawn for 30 s is disposed.
  - **Cost:** 2 draw calls per batch in view plus 1 glass layer per car and tint, doubled in the shadow pass. Measured on the dev camera corner preset with 20 distinct remote builds in view: desktop 222 → 308 calls before the bound, 222 → 252 with it; low 132 → 148.
- Per-part-variant batching (one layer per part variant shared across builds) was rejected: the livery is per build anyway, so it would add draw calls (one per slot variant in view) without saving any.

## London black cab

- A body option in the home screen's cab strip for the Hackney Classic's handling. It uses the cab mesh in the existing black-cab traffic look: black gloss paint, no checker band, stock kit, amber sign.
- The garage locks the paint, decal and body-kit categories with an explanation. Roof sign, trail, horn and the plate (Extras category) still apply.
- Decals, bumpers, skirts and the hood list only the cab in `cars` (roadster and hatch have no UV1 decal space). On other cars the Decals category is locked and `cabBuild` drops decals; bumpers, skirts and hood are never fitted there.

## Cab shop additions

- **Wire Wheels** (`rimsWire`) is rims variant 3, `rims_3_<wheel>` on every wheel. **Big Wing** (`spoilerWing`) is spoiler variant 3, `spoiler_3`. Both fit every cab.
- **Dawn Float** and **Shoreditch Volt** (`ecar`): their stock exhaust is an empty `exhaust_0` node, so a cab with no tip shows nothing. `exhaust_1` is the oval tip.
- **Horn voices**: `chime` (Ice-Cream Chime) and `tuk` (Tuk-Tuk Beep) are the new `horn` values.
- **Decal designs**: `chevron`, `sweep`, `flag`, `finish` and `stars`, drawn in `render/models/livery.ts`, with the colour after the colon in the item's `value`.
- The server drops everything else from the effective build, so other players see the same.
