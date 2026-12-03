---
title: Parody Ads
tags:
  - art
  - advertising
aliases:
  - Parody creatives
---

# Parody Ads

Fictional pun brands for in-world billboards, posts and wall murals. They exist for builds that must not show anything with an advertising purpose (Poki: no paid ads, no promos of our own features), and every other build shows them too: CrazyGames allows no ads outside its SDK, and a local run should look like the portals ([[Advertising#Billboard modes]]). The ids are `PARODY_CREATIVES` in `shared/src/ads.ts`; the server serves the WebP files from `server/ads/` and assigns them to every slot without an eligible paid campaign.

> [!warning] Rules for every parody
>
> - Fictional brands only. No real brands, logos, products or lookalike trade dress.
> - No real people, and that includes royals. Generic crowns, guardsmen and corgis are fine.
> - PEGI 12 clean. No politics or religion. No jokes that need alcohol.
> - No URLs, QR codes or social handles.
> - Big brand name and a short tagline, readable from the cab at speed.

## The set

Finished posters with their text drawn in, made in ChatGPT (December 2026). The six murals after The Taxi-Odyssey are wall versions of billboard brands, each drawn with its billboard attached as reference. Rejected from that batch: "BritBox" (a real streaming brand) and "The Queen's Brew" (shows Queen Elizabeth II).

| Id                               | Slot      | Brand                    | Tagline                               | Fit                                            |
| -------------------------------- | --------- | ------------------------ | ------------------------------------- | ---------------------------------------------- |
| `parody-baker-st-crackers-wide`  | billboard | Baker St. Crackers       | The cracker that cracks the case!     | 3:1, widened                                   |
| `parody-britbites-wide`          | billboard | BritBites Cereal         | The Breakfast Strikes Back            | 3:1, widened                                   |
| `parody-crack-on-wide`           | billboard | Crack On!                | Properly Crunchy                      | 3:1, widened                                   |
| `parody-airport-taxi-wide`       | billboard | Airport Taxi             | On a wing and a fare!                 | 3:1, widened                                   |
| `parody-queens-leaf-wide`        | billboard | Queen's Leaf             | Brewed for the Queue                  | 3:1, widened, patch                            |
| `parody-royal-brew-corgi-wide`   | billboard | Royal Brew               | A Proper Cuppa for Every Adventure    | 3:1, widened                                   |
| `parody-royal-brew-city-wide`    | billboard | Royal Brew               | A Proper Cuppa for a Busy City        | 3:1, widened                                   |
| `parody-london-loops-wide`       | billboard | London Loops             | Make breakfast a royal treat!         | 3:1, widened                                   |
| `parody-royal-pigeon-post-wide`  | billboard | Royal Pigeon Post        | Faster than a UFO… and more reliable! | 3:1, widened                                   |
| `parody-brick-and-better-wide`   | billboard | Brick & Better           | Mind the Gap in Your Wall             | 2:1, widened                                   |
| `parody-remote-island-wide`      | billboard | Remote Island Vacay      | Close enough to take a taxi!          | 2:1, widened                                   |
| `parody-taxi-repair-shop-wide`   | billboard | Taxi Repair Shop         | Back on the road in a cab!            | 2:1, widened                                   |
| `parody-pigeon-post-tube-tall`   | post      | Royal Pigeon Post        | Faster than the Tube!                 | 2:3, as is                                     |
| `parody-space-taxi-tall`         | post      | The Space Taxi vs Aliens | In theatres now                       | 2:3, as is                                     |
| `parody-taxi-man-mural`          | wall      | The Taxi Man             | In theatres now                       | 3:4, as is                                     |
| `parody-taxi-odyssey-mural`      | wall      | The Taxi-Odyssey         | Coming soon                           | 3:2, heightened                                |
| `parody-brick-and-better-mural`  | wall      | Brick & Better           | We've Got Your Back Wall.             | 2:3, bottom trimmed                            |
| `parody-baker-st-crackers-mural` | wall      | Baker St. Crackers       | Elementary, my dear snacker.          | 2:3, trimmed 60 px top (in `src`), rest bottom |
| `parody-london-loops-mural`      | wall      | London Loops             | Loop the Loop before the Tube.        | 2:3, bottom trimmed                            |
| `parody-queens-leaf-mural`       | wall      | Queen's Leaf             | Worth the wait. Obviously.            | 2:3, bottom trimmed                            |
| `parody-taxi-repair-shop-mural`  | wall      | Taxi Repair Shop         | From wreck to rank in a day.          | 2:3, bottom trimmed                            |
| `parody-airport-taxi-mural`      | wall      | Airport Taxi             | Beat the plane. Probably.             | 2:3, bottom trimmed                            |

Queen's Leaf had a stray glyph after its ™, painted over with the red next to it before fitting.

## Slot sizes

| Kind      | Upload size (px) | Shipped WebP (px) | Aspect |
| --------- | ---------------- | ----------------- | ------ |
| billboard | 2048 × 512       | 1536 × 384        | 4:1    |
| post      | 512 × 768        | 384 × 576         | 2:3    |
| wall      | 768 × 1024       | 576 × 768         | 3:4    |

Shipped parodies are WebP at quality 80 and 3/4 of the advertiser upload size, because players download every creative while the city loads. The 22 parodies total about 1.5 MB.

A face is a plane of the slot's size in metres (`AD_FACES`), so any other aspect is stretched.

## Adding or replacing a parody

1. Put the poster at `tools/adart/parody/src/<slug>-<wide|tall|mural>.png`. The folder is gitignored; the committed result is the WebP in `server/ads/`.
2. Run `tools/adart/extend.sh <slug>-<kind>` outside the Claude Code sandbox (Codex needs the network). It writes `server/ads/parody-<slug>-<kind>.webp` at the shipped size above.
3. Add the id to its kind in `PARODY_CREATIVES`.
4. Remove an id from the catalog and its WebP together.

### How `extend.sh` fits a poster

- A poster with the slot's aspect is only resized. A wider billboard is centre-cropped; a taller post or mural loses its bottom, because posters keep their logo at the top.
- A narrower poster gets margins painted by Codex on both sides: left and right for billboards, top and bottom for murals. The poster is scaled to work size (1024 px high for billboards, 1536 px wide for murals), placed on a magenta canvas of the slot's aspect, and each margin is sent to Codex as a 1536 × 1024 crop: magenta margin plus the poster edge as context. Codex repaints the whole crop, but only the margin and a 48 px feathered overlap are kept, so the poster itself is never changed.
- Each painted margin is cached in `tools/adart/parody/raw/<id>-<side>.png`. Re-running only re-composites; delete a cached side to paint it again.
- Codex runs share the account's usage limit with other sessions ([[Textures]], [[Tripo Reference Boards]]). Coordinate before a batch.
