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
- Render: `tools/adart/render.sh 'parody-*'` (see [[Advertising#Adding a house creative]]). The PNGs land in `server/ads/`, quantised to 256 colours (Riemersma dither, which keeps gradients cleaner than Floyd–Steinberg here) because players download them while the city loads. The twelve parodies total about 1.5 MB.

### Upgrading with an illustration

All twelve have one (`tools/adart/art/parody-*.png`, 256-colour PNGs). They come from `tools/adart/generate.sh`, which reads one row per illustration from `tools/adart/parody-art.tsv`:

| Column | Holds                                                                                                      |
| ------ | ---------------------------------------------------------------------------------------------------------- |
| 1      | Id without the `parody-` prefix, e.g. `pigeon-post-tall`.                                                  |
| 2      | Reference images, space-separated: `reference/…` (`docs/gdd/reference`), `boards/…`, `tripo/<asset>/…`.    |
| 3      | The scene and its free zones, as fractions of the image (or of the banner band for wides).                 |
| 4      | Optional fit: `magick` operators that cut the raw to the kind's aspect. Empty means a centred aspect crop. |

1. `tools/adart/generate.sh [id ...]` (outside the Claude Code sandbox: Codex needs the network). For each id without a raw it runs `codex exec` with the shared prompt (house style, calm free zones, no text) plus the row's scene and references, and copies the image Codex made into `tools/adart/art/raw/parody-<id>.png` (gitignored). Up to 3 run in parallel (`ADART_JOBS`). `ADART_BOARDS` and `ADART_TRIPO` override where the reference boards and Tripo prop boards are read from (defaults: the `tripo-boards` worktree and the main checkout's `tools/art/tripo/out`).
2. It then fits the raw (column 4), resizes it to the art size of its kind and writes `tools/adart/art/parody-<id>.png`. An existing raw is only re-fitted, so tuning a crop costs no Codex run; delete the raw to draw a new one.
3. Run `tools/adart/render.sh 'parody-<slug>-*'` and check the PNG: copy must stay readable over the art.
4. If the art fights the copy, fix the art first (a calmer free zone, or a fit that moves or shrinks the subject), the HTML only when that fails.

Codex rarely respects the free zones exactly, so most fits move or scale the raw: `-virtual-pixel edge -set option:distort:viewport WxH+X+Y -distort SRT 0` cuts a window of any size and offset and extends flat backgrounds past the raw's edges (`mirror` instead of `edge` where the edge is busy). Wides are drawn at 3:2 with the scene in a middle band and cut to 4:1.

### Generation log (December 2026)

Fourteen Codex runs: one per brief plus two Big Ben retries. Everything else was fitting.

| Id                                 | Result                                                                                                                                                                                                                                                              |
| ---------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `parody-thames-tea-wide`           | First draw. Fit widens the band to the left with the teal.                                                                                                                                                                                                          |
| `parody-double-decker-gym-wide`    | First draw. Fit trims the bus outline and widens the plain red panel.                                                                                                                                                                                               |
| `parody-fish-and-quips-wide`       | First draw. The chips and gull sat under the navy panel, so the fit moves the right part of the image 300 px right (seam hidden by the panel).                                                                                                                      |
| `parody-knowledge-college-wide`    | First draw. Real landmarks (St Paul's, the Gherkin) on the map, no brands.                                                                                                                                                                                          |
| `parody-pigeon-post-tall`          | First draw, centred crop.                                                                                                                                                                                                                                           |
| `parody-mind-the-gap-dental-tall`  | First draw. Fit shrinks the tooth to 80 % so it clears the three-line heading and the tag.                                                                                                                                                                          |
| `parody-brolly-good-tall`          | First draw. Fit lifts the umbrella so the handle clears the heading.                                                                                                                                                                                                |
| `parody-queue-and-a-tall`          | First draw, centred crop.                                                                                                                                                                                                                                           |
| `parody-big-bens-watches-mural`    | Two retries. The first draw framed the scene in an inner card; the second was full-bleed but its watch was too big and needed mirrored edges. The third (kept) asks for a medium watch with sandstone all round and adds the `elizabeth_tower` board; centred crop. |
| `parody-scone-with-the-wind-mural` | First draw, centred crop.                                                                                                                                                                                                                                           |
| `parody-phone-box-hotel-mural`     | First draw. Fit shrinks it to 70 % so the moon clears "Hotel" and the box clears the tag.                                                                                                                                                                           |
| `parody-puddle-jumpers-mural`      | First draw. Fit lifts it so the detail line sits fully on the blue band; the detail line is dark instead of white.                                                                                                                                                  |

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
| `parody-big-bens-watches-mural`    | A giant golden pocket watch with a cream face, hands at ten past ten, the Elizabeth Tower clock face as its twin in the background, sparkles. Watch centred at y 230–780.               | Top 230 px (warm sandstone). Bottom 190 px (light sandstone, for dark text).                  | `docs/gdd/reference/london-pickup.png`, `tools/art/tripo/out/elizabeth_tower/board.png`                |
| `parody-scone-with-the-wind-mural` | A fat golden scone topped with jam, clotted cream and a strawberry, crumbs and cream swirls blowing away on white wind streaks. Scone at y 330–740, right of centre.                    | Top-left 600 × 300 px (pink). Bottom 180 px (pink, for dark text).                            | `tools/art/tripo/out/stall/board.png`                                                                  |
| `parody-phone-box-hotel-mural`     | A red phone box at night with a tiny made bed inside, warm light through the panes, a sleepy moon, stars, a glowing green blank sign on the left. Box centred at y 280–790.             | Top 250 px (dark night blue). Bottom 170 px (dark pavement, for cream text).                  | `tools/art/tripo/out/phone_box/board.png`                                                              |
| `parody-puddle-jumpers-mural`      | A pair of bright wellies (one red, one green) mid-jump over a big blue puddle, splash drops flying, a rubber-duck-yellow sunburst behind, a duck in the puddle. Boots at y 420–830.     | Top 400 px (sunny yellow). Bottom 90 px (puddle blue, for dark text).                         | `tools/art/tripo/out/duck/board.png`                                                                   |

## Related

- [[Advertising]] — slots, house ads, serving.
- [[Art Direction]] — palette and style.
