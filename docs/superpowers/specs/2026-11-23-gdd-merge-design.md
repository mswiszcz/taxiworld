---
title: GDD merge design
tags:
  - spec
  - gdd
created: 2026-11-23
status: draft
---

# GDD merge — design

## Intent

One design source an agent can read cold and then loop on improvements. It must say what game the user wants, what exists today, and how to judge "better". Today the vision is split across `Game Design Document.md` and `IO Design v2.md`, both stale against the code.

## Approaches

| Option         | Shape                                                             | Trade-off                                                     |
| -------------- | ----------------------------------------------------------------- | ------------------------------------------------------------- |
| A              | One big GDD with roadmap and checklist inside                     | One place, but every loop churns the stable intent            |
| B              | GDD folder, one note per system                                   | Load only what you need, but more files to keep consistent    |
| **C (picked)** | Stable `Game Design Document.md` + changing `Improvement Loop.md` | GDD rarely changes; the loop note is the one every loop edits |

## Decided with the user

- **Identity:** a joyful, globe-trotting taxi playground; delivering the passenger is half the fun, the other half is how spectacularly you get there. Reference images: `docs/gdd/reference/`.
- **Multiplayer:** .io at the core. Cities are packed with real players, constantly around, competing hard (shared customers, poaching, parcels, crown, live board).
- **Cities:** one live city for everyone, rotating weekly; the community votes on the next. Needs a generator that turns map data into a playable city (exists: `tools/mapgen`, only London generated). Each city needs a signature feature (SF hills, NY traffic, London river).
- **Metaprogression:** cosmetics (real money or in-game currency) and tuning parts (body kit, suspension, engine): sidegrades that change handling within the car's envelope, never power.
- **Currency:** street coins go to the wallet, not the score; shift rank/placement pays at the end; challenges (daily, weekly, city) pay too.
- **Score:** £ only (fares + tips). No separate points; style shows through louder tip popups and combos.

## My calls (stated, not objected to)

- Tuning parts earned with in-game currency only, never sold for real money.
- Guests earn currency but keep it only after registering.
- Premium currency for cash buys cosmetics only; rates left to tuning.
- Challenges reward style, never grind.
- Lap/position race HUD in the references is a "maybe later" mode, not core.
- Desktop and mobile web are first-class (touch shipped).
- City is voteable before hero landmarks and flavour packs exist.

## Deliverables

1. **`docs/gdd/Game Design Document.md`, rewritten.** Sections: one-liner and identity; pillars; anti-goals; reference images; session flow and core loop; fares, tips, combos; multiplayer (.io: poaching, parcels, coins, visible rank, crown, bots, live board); cities (rotation, vote, generator, signature features, what is city-specific); economy and metaprogression (currency sources, wallet, cosmetics, tuning parts, shop, guests); controls and platforms; HUD and feel; audio; legal; related. Numbers are not copied: link `[[Game Rules]]` and `shared/src/`. Crazy Taxi comparisons kept only where they explain why a rule exists.
2. **`docs/gdd/Improvement Loop.md`, new.** How a loop runs (read GDD → pick backlog item → build → measure → update both notes); the "better" checklist (time to first drive, contested fares per shift, tips per minute, next-shift rate, visual check against references); backlog of gaps between the build and the GDD.
3. **Delete `docs/gdd/IO Design v2.md`**; repoint every `[[IO Design v2]]` link.
4. **Fix stale tip names** in `docs/architecture/Game Rules.md` (Crazy Drift/Through/Hop → labels in `constants.ts`).
5. **Reference images:** keep `docs/gdd/reference/`; drop duplicates against `docs/art/reference/` and repoint art docs if any move.
6. **Update `docs/index.md`.**

## Non-goals

No code changes. No new numbers invented for unbuilt systems (shop prices, currency rates, challenge rewards stay open in the backlog).

## Left to the builder

Wording, section order within the outline above, which CT comparisons survive.
