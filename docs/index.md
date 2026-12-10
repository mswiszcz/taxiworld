---
title: Taxiworld docs
tags:
  - index
---

# Taxiworld docs

Multiplayer arcade taxi game in the browser, set in real cities generated from OpenStreetMap.

## Launch & distribution

- [[Launch Roadmap]] — single-page master launch checklist, architecture & Chromebook perf upgrades, and post-launch roadmap.
- [[Launch Plan]] — Poki-first upload schedule, build status and launch checklist.
- [[Poki]] — the Poki test build: parody billboards, guest-only players, SDK touch points, privacy notice, test-upload checklist.
- [[Distribution Platforms]] — where else to ship: ranked portals, the Poki exclusivity decision, and what each new portal needs.
- [[Advertising]] — in-world ad slots, rotation with parody fallback, and slot formats.
- [[Portal]] — the self-serve advertiser portal (`portal/`) for paid billboard campaigns.
- [[Parody Ads]] — fictional London parody brands and creatives used in portal/parody billboard mode.

## Game design

- [[Game Design Document]] — the game we want: identity, pillars, anti-goals, .io multiplayer, private parties, Driving School, weekly city rotation (after release), daily city events, districts, economy and cosmetic metaprogression.
- [[Retention and Revenue Plan]] — prioritized pre-release & scaling backlog (`R0`–`R4`) targeting $100k–$150k+ net via load/mobile fixes, retention mechanics, rewarded monetization, Poki, Discord, and Steam.
- [[Improvement Loop]] — how an improvement loop runs, what "better" means, the ranked backlog and loop log.
- [[Crazy Taxi Analysis]] — research on Crazy Taxi 1 and 3 that the design adapts, with sources.
- [[Production Quality Backlog]] _(archived)_ — early Dec 4 reference-board audit and acceptance gates (superseded by [[GFX Overhaul]] and [[GFX Phase 4 Plan]]).

> [!note]
> Numbers in the design come from `shared/src/` (constants, roster, physics, protocol). When code changes a rule, update the GDD in the same change.

## Audio

- [[Music Direction]] — the soundtrack's style, how the clips were generated and cut, and how to add a track.
- [[Sound Shopping List]] — every sound effect the game needs and what to buy or make for each.

## Architecture & performance

- [[Client]] — three.js render pipeline, netcode (prediction + interpolation), controls, party screens, procedural models.
- [[Server]] — Fastify API, guest and account sessions, Postgres schema, worlds, party state, tick loop, benchmark.
- [[Protocol]] — WebSocket messages, party messages and HTTP, compact snapshot format, interest management, events.
- [[Game Rules]] — exact numeric rules: shifts, customers, poaching, items, tiers, bots, tips, combos, parties, Driving School.
- [[City Pipeline]] — OpenStreetMap → `shared/data/<city>.json`, the day's events derived at load, how to add a city or district, the hand-authored Driving School level, ODbL attribution.
- [[Terrain and Physics]] — heightfield terrain, bridge decks, water polygons, collision world, and shared arcade car physics.
- [[Navigation]] — shared road graph, route planning, guide arrow, route ribbon and minimap route.
- [[Persona]] — the player's figure: data, wire string, sanitising, storage, the shop, the character kit, detail levels, the badge.
- [[Instant Load]] — pre-baked `.twcity` binary packs, IndexedDB + HTTP caching, speculative Garage preloading, and waterfall removal.
- [[Performance Report]] — measured London city pack bottlenecks, zero-loss GPU/CPU optimization architecture, and phased implementation roadmap.
- [[Chromebook 4x FPS Plan]] — sampled CPU shares and ordered full-quality optimization experiments toward 60 FPS on N4020 Chromebooks.
- [[Chromebook Performance]] — N4020-class 6× CPU-throttled London startup and driving measurements and priorities.
- [[London Startup and Frame Rate]] _(archived)_ — original water-bird stall diagnosis and cold bandwidth floor validation.
- [[Local Setup]] — running the stack locally.
- [[Remote Offload]] — run the gate, headless captures and browser e2e on the homelab box.
- [[Test Suite]] — vitest projects (`client`, `city`), local runs with `test:related`, the local worker cap and measured suite times.

## Art

- [[Art Direction]] — target look, palette, lighting and the model pipeline.
- [[GFX Overhaul]] — visual audit against GDD targets, shader overhaul spec (A–I), and phased execution plan.
- [[GFX Phase 4 Plan]] — hero cab (`cabbie`), blocky toy-hero pedestrians, and arcade chase camera milestones (4A/4B done, 4C open).
- [[Model Delivery]] — Blender/Tripo delivery contracts, `budgets.json`, `art:audit`, and `art:inspect` / `art:inspect:game` workflows.
- [[Cab Customisation]] — 16 cab customisation slots, material swaps, UV1 decal projection, and body kits.
- [[Vehicles and Characters]], [[Animals]], [[City and Landmarks]], [[UI and VFX]], [[Game Feel]] — per-area art specs.
- [[Textures]] — procedural and baked texture atlases (`facade`, `shopfront`, `props`, `pack_*`, KTX2).
- [[Asset Backlog]] — every asset still missing, by pipeline (Tripo, Codex, Blender, textures).

### Completed / archived art plans

- [[GFX Phase 3 Plan]] _(done)_ — Street Life, shopfront facades, and Thames/park nature overhaul.
- [[Low-Poly Fidelity Plan]] _(archived)_ — Dec 5–7 five-discipline fidelity gap plan.
- [[Graphics Gap]] _(archived)_ — early Dec 3 gap analysis against concept frames.
- [[London 3D Art Brief]] _(archived)_ — initial three-shot London asset brief.
- [[Tripo Reference Boards]] _(archived)_ — orthographic reference boards for Tripo image-to-3D.
- [[Tripo Queue]] _(archived)_ — original Tripo image-to-3D queue and budgets.
