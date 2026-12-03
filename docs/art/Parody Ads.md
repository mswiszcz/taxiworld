---
title: Parody Ads
tags:
  - art
  - advertising
aliases:
  - Parody creatives
---

# Parody Ads

Fictional London pun brands for in-world billboards, posts and wall murals. They exist for builds that must not show anything with an advertising purpose (Poki: no paid ads, no promos of our own features). The ids are `PARODY_CREATIVES` in `shared/src/ads.ts`; the server serves the PNGs like house ads ([[Advertising#House ads]]). Which build draws them is decided on the client, not here.

> [!warning] Rules for every parody
>
> - Fictional brands only. No real brands, logos, products, people or lookalike trade dress.
> - PEGI 12 clean. No politics, religion or royalty. No jokes that need alcohol.
> - No URLs, QR codes or social handles. A fake phone number with letters (`0207 BREW`) is the only "contact".
> - Big brand name and a short tagline, readable from the cab at speed. The small detail line is a bonus.

## The twelve

| Id                                 | Slot      | Brand                  | Tagline                         | Detail                                          |
| ---------------------------------- | --------- | ---------------------- | ------------------------------- | ----------------------------------------------- |
| `parody-thames-tea-wide`           | billboard | Thames Tea             | Steep discounts!                | Ring 0207 BREW · brewed since teatime           |
| `parody-double-decker-gym-wide`    | billboard | Double Decker Gym      | Two levels of pain.             | Leg day upstairs · Ring 0207 SQUAT              |
| `parody-fish-and-quips-wide`       | billboard | Fish & Quips           | Battered, never bruised.        | Open till the gulls go home                     |
| `parody-knowledge-college-wide`    | billboard | The Knowledge College  | Learn every street. Eventually. | Only 25,000 streets to go                       |
| `parody-pigeon-post-tall`          | post      | Pigeon Post            | We'll wing it.                  | Delivery by noon-ish                            |
| `parody-mind-the-gap-dental-tall`  | post      | Mind the Gap Dental    | We fill gaps.                   | Open wide · Ring 0207 SMILE                     |
| `parody-brolly-good-tall`          | post      | Brolly Good Umbrellas  | Rain or shine. Mostly rain.     | Brolly good value since forever                 |
| `parody-queue-and-a-tall`          | post      | Queue & A              | Britain's favourite queue.      | Now serving No. 47 · Ask anything. Please wait. |
| `parody-big-bens-watches-mural`    | wall      | Big Ben's Watch Repair | We've got time for you.         | Open round the clock · Ring 0207 TICK           |
| `parody-scone-with-the-wind-mural` | wall      | Scone With The Wind    | Here today, scone tomorrow.     | Fresh from 6am · jam first, obviously           |
| `parody-phone-box-hotel-mural`     | wall      | Phone Box Hotel        | Cosy rooms. Very cosy.          | One guest at a time · Ring 0207 RING            |
| `parody-puddle-jumpers-mural`      | wall      | Puddle Jumpers         | Splash out!                     | Wellies for every weather (rain)                |

## How a parody is built

- Source: `tools/adart/parody-<slug>-<kind>.html`, sharing `tools/adart/parody.css` (Lilita One, outline, tag pill, the mural brick wall and mortar).
- Each page has three layers inside `.face`:
  1. **Fallback scene**: CSS background plus outlined SVG motifs. It is the finished look while no illustration exists.
  2. **`.art`**: `background-image: url(art/parody-<slug>-<kind>.png)`, `cover`, centred. When the file exists it hides the whole fallback scene; when it is missing it is transparent.
  3. **`.copy`**: brand, tagline, detail, and any plate the text sits on (the Fish & Quips and Knowledge College panels, the Queue & A ticket). Always drawn by HTML, never baked into the illustration.
- Murals: the brick border and mortar overlay stay HTML; the illustration fills only the painted area.
- Render: `tools/adart/render.sh 'parody-*'` (see [[Advertising#Adding a house creative]]). The PNGs land in `server/ads/`.

### Upgrading with an illustration

1. Generate the image from the brief below at the art size of its kind.
2. Save it as `tools/adart/art/parody-<slug>-<kind>.png`.
3. Run `tools/adart/render.sh 'parody-<slug>-*'` and check the PNG: copy must stay readable over the art.
4. If the art fights the copy, fix the art (repaint the free zone calmer), not the HTML.

| Kind      | Art size (px) | Notes                                       |
| --------- | ------------- | ------------------------------------------- |
| billboard | 2048 × 512    | Full face.                                  |
| post      | 512 × 768     | Full face.                                  |
| wall      | 720 × 976     | Painted area inside the 24 px brick border. |

## Illustration briefs (Codex)

Shared style for every brief: polished stylised low-poly 3D render, glossy toy-like materials, saturated sunny arcade palette ([[Art Direction#Palette]]), soft studio light, chunky readable silhouettes, people as blocky toy figures. **No text, letters, numbers, logos or signage of any kind in the image.** Keep the free zones calm (flat colour or soft gradient in the tone given) because the HTML prints copy there.

Reference images (read-only, do not copy into the repo):

- Style target: `docs/gdd/reference/boards/vehicle-taxi-driver.png` (cab and driver), `character-driver.png` (the look for any person), `env-ny-downtown-kit.png` and `env-sf-hill-kit.png` (environment palette and props). They live on the `tripo-boards` branch: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/tripo-boards/docs/gdd/reference/boards/`.
- Concept frames: `docs/gdd/reference/london-pickup.png` (best London match, how signage sits in the street), `ny-downtown-rush.png`, `sf-big-air.png`, `sf-dropoff.png`, `storyboard.png`.
- Props in the same style: `tools/art/tripo/out/<asset>/board.png` in the main checkout (`/Users/mswiszcz/Labs/Taxiworld/tools/art/tripo/out/`, not committed). Assets include `pigeon`, `gull`, `duck`, `swan`, `phone_box`, `post_box`, `lamp_post`, `bus`, `blackcab`, `cabbie`, `stall`, `bus_stop` and `ped_*`.

| Id                                 | Subject and composition                                                                                                                                                                 | Free zone (tone)                                                                              | Reference                                                                                              |
| ---------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------ |
| `parody-thames-tea-wide`           | A cream teapot with blue bands tipping a stream of tea into a cup on a saucer, sitting on the Thames embankment wall, river along the bottom edge. Subject in the right 750 px.         | Left 1260 px, full height (deep teal, darker to the bottom-left).                             | `docs/gdd/reference/london-pickup.png` (river, embankment)                                             |
| `parody-double-decker-gym-wide`    | The side of a red double-decker bus seen flat on: upper-deck window with purple dumbbells and a blocky figure lifting, lower-deck window with kettlebells. Windows in the right 560 px. | Left 1300 px of both decks (flat bus red, cream livery band at y 232–268).                    | `tools/art/tripo/out/bus/board.png`, `character-driver.png`                                            |
| `parody-fish-and-quips-wide`       | Left: a golden battered fish winking. Right: a paper cone of chips with a lemon wedge, a gull peeking at it. Blue and white tile wall behind.                                           | Centre x 500–1570 is covered by the HTML navy panel; anything there is hidden.                | `tools/art/tripo/out/gull/board.png`, `tools/art/tripo/out/stall/board.png`                            |
| `parody-knowledge-college-wide`    | A black cab wearing a graduation mortarboard, driving a winding yellow route over a toy street map of London (top-down three-quarter view). Subject in the right 800 px.                | Left 1200 px is covered by the HTML navy panel. Top-right 480 × 70 px light (detail sticker). | `tools/art/tripo/out/blackcab/board.png`, `tools/art/tripo/out/cabbie/board.png`                       |
| `parody-pigeon-post-tall`          | A London pigeon in flight carrying a sealed envelope in its beak, speed lines, a few low-poly clouds. Bird centred at y 280–600.                                                        | Top 270 px (deep sky blue). Bottom 160 px (white cloud bank).                                 | `tools/art/tripo/out/pigeon/board.png`                                                                 |
| `parody-mind-the-gap-dental-tall`  | A cheerful tooth mascot with a gap-toothed grin and a sparkle, standing on a yellow platform edge. Tooth centred at y 260–620.                                                          | Top 260 px (mint). Bottom 150 px (yellow platform edge, flat).                                | `docs/gdd/reference/boards/character-driver.png` (face style)                                          |
| `parody-brolly-good-tall`          | A big red and white umbrella open against diagonal rain, drops bouncing off it, a lamp post edge in the background. Umbrella in the top 350 px.                                         | Bottom 410 px (soft lilac rain, calm).                                                        | `tools/art/tripo/out/lamp_post/board.png`                                                              |
| `parody-queue-and-a-tall`          | Five blocky toy pedestrians queuing patiently in a neat line at a bus stop, side view, each a different bright outfit. Queue at y 360–620.                                              | Top 340 px is covered by the HTML ticket. Bottom 140 px (peach, flat).                        | `tools/art/tripo/out/bus_stop/board.png`, `ped_cap_man`, `ped_casual_woman`, `ped_yellow_woman` boards |
| `parody-big-bens-watches-mural`    | A giant golden pocket watch with a cream face, hands at ten past ten, the Elizabeth Tower clock face as its twin in the background, sparkles. Watch centred at y 230–780.               | Top 230 px (warm sandstone). Bottom 190 px (light sandstone, for dark text).                  | `docs/gdd/reference/london-pickup.png` (Elizabeth Tower)                                               |
| `parody-scone-with-the-wind-mural` | A fat golden scone topped with jam, clotted cream and a strawberry, crumbs and cream swirls blowing away on white wind streaks. Scone at y 330–740, right of centre.                    | Top-left 600 × 300 px (pink). Bottom 180 px (pink, for dark text).                            | `tools/art/tripo/out/stall/board.png`                                                                  |
| `parody-phone-box-hotel-mural`     | A red phone box at night with a tiny made bed inside, warm light through the panes, a sleepy moon, stars, a glowing green blank sign on the left. Box centred at y 280–790.             | Top 250 px (dark night blue). Bottom 170 px (dark pavement, for cream text).                  | `tools/art/tripo/out/phone_box/board.png`                                                              |
| `parody-puddle-jumpers-mural`      | A pair of bright wellies (one red, one green) mid-jump over a big blue puddle, splash drops flying, a rubber-duck-yellow sunburst behind, a duck in the puddle. Boots at y 420–830.     | Top 400 px (sunny yellow). Bottom 90 px (puddle blue, for white text).                        | `tools/art/tripo/out/duck/board.png`                                                                   |

## Related

- [[Advertising]] — slots, house ads, serving.
- [[Art Direction]] — palette and style.
