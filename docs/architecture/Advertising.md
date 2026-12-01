---
tags:
  - architecture
  - advertising
  - mapgen
  - server
  - client
aliases:
  - Ads
  - In-world advertising
---

# Advertising

In-world ad surfaces: billboards, posts and wall murals in every city. Project 1 of the [[2026-12-01-advertising-design|advertising design]] is built: slots come from mapgen, and the server fills them with **house ads**, Taxiworld's own promos, which rotate every 3 minutes. Paid campaigns are later projects.

## Pieces

| Stage           | Where                                                                                  | What it does                                                                                              |
| --------------- | -------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| Slot generation | `tools/mapgen/adSlots.ts`, [[City Pipeline#Advertising slots]]                         | Writes `adSlots` into `shared/data/<city>.json`.                                                          |
| Slot checks     | `tools/mapgen/validate.ts`                                                             | Rejects slots that block roads, ramps, landmarks or spawn points, and checks ids.                         |
| Contract        | `shared/src/ads.ts`, `AdSlot` in `shared/src/city.ts`                                  | Slot kinds, face sizes, `AdAssignment`, rotation period, creative id pattern and URL.                     |
| Collision       | `shared/src/physics.ts` `addAdSlot`                                                    | Billboard legs and post poles are solid. Panels and walls are not.                                        |
| Assignment      | `server/src/ads/rotation.ts`, `server/src/ads/houseAds.ts`, `server/src/game/world.ts` | Picks a creative per slot from the clock and broadcasts changes. See [[Server#Worlds and the tick loop]]. |
| Creative files  | `server/src/http/adCreatives.ts`, `server/ads/*.png`                                   | Serves the PNGs. See [[Server#HTTP API]].                                                                 |
| Rendering       | `client/src/render/adView.ts`                                                          | Builds frames and faces, and swaps textures when `ads` arrives. See [[Client]].                           |
| House art       | `tools/adart/*.html`, `tools/adart/render.sh`                                          | Source HTML for the house creatives, rendered to PNG.                                                     |

Messages: `welcome.ads` gives the full assignment on join, and `ads` carries changed slots during play. See [[Protocol]].

## Slot formats

Sizes come from `AD_FACES` in `shared/src/ads.ts`. Every slot of one kind uses the same face. Creatives must match the pixel size, or they are stretched.

| Kind      | Face (m, W × H) | Elevation (m) | Creative (px) | Aspect | Notes                                       |
| --------- | --------------- | ------------- | ------------- | ------ | ------------------------------------------- |
| billboard | 12 × 3          | 5             | 2048 × 512    | 4:1    | Panel on two legs at ±4.5 m, one side.      |
| post      | 1.2 × 1.8       | 0.6           | 512 × 768     | 2:3    | Pole, two faces back to back.               |
| wall      | 6 × 8           | 4             | 768 × 1024    | 3:4    | Painted mural on a building wall, no frame. |

## House ads

- The server assigns creative `list[(slot.id + round) mod n]`, where `round = floor(clock / AD_ROTATION_MS)` and `AD_ROTATION_MS` is 3 minutes. Each kind's list is `HOUSE_CREATIVES` in `server/src/ads/houseAds.ts`.
- Every world of a city computes the same assignment, so no coordination is needed.
- A change sends only the changed slots to all clients in the world.
- Creative ids must match `^[a-z0-9][a-z0-9-]{0,63}$`. The server rejects anything else with a 404.

## Adding a house creative

1. Write `tools/adart/house-<name>-<kind>.html`, where `<kind>` is `wide` (billboard), `tall` (post) or `mural` (wall). `render.sh` picks the pixel size from that suffix and fails on any other.
2. Make the page use the Lilita One font. `render.sh` waits for it and fails with "font not loaded" if it is missing.
3. Open an `agent-browser` session named like `ADART_SESSION` (default `taxiworld-adart`) before running the script. Open it outside the Claude Code sandbox: `render.sh` does not start the session itself.
4. Run `tools/adart/render.sh`. It renders every HTML file in `tools/adart/` to `server/ads/<file name>.png`, so one run re-renders them all.
5. Add the id (`house-<name>-<kind>`) to `HOUSE_CREATIVES` in `server/src/ads/houseAds.ts`. A PNG that is not listed is served but never shown.
6. Look at it from the cab against the reference art. The spec asks for this, and the render script does not check it.

## Later projects

Not built yet, per [[2026-12-01-advertising-design]]:

- Campaigns in Postgres, with weighted selection and pacing.
- Server-side impression counting, sampled from cab positions.
- Advertiser portal under `portal/`.
- Stripe top-ups, a balance ledger and an admin review queue.
