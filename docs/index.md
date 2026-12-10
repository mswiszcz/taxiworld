---
title: Taxiworld docs
tags:
  - index
---

# Taxiworld docs

Multiplayer arcade taxi game in the browser, set in real cities generated from OpenStreetMap.

## Game design

- [[Game Design Document]] — the game we want: identity, pillars, anti-goals, .io multiplayer, private parties, Driving School, weekly city rotation (after release), daily city events, districts, economy and cosmetic metaprogression.
- [[Retention and Revenue Plan]] — prioritized pre-release & scaling backlog (`R0`–`R4`) targeting $100k–$150k+ net via load/mobile fixes, retention mechanics, rewarded monetization, Poki, Discord, and Steam.
- [[Improvement Loop]] — how an improvement loop runs, what "better" means, the ranked backlog and loop log.
- [[Production Quality Backlog]] — reference-board audit, London quality milestones, and acceptance gates for city expansion.
- [[Crazy Taxi Analysis]] — research on Crazy Taxi 1 and 3 that the design adapts, with sources.
- [[Music Direction]] — the soundtrack's style, how the clips were generated and cut, and how to add a track.
- [[Sound Shopping List]] — every sound effect the game needs and what to buy or make for each.

> [!note]
> Numbers in the design come from `shared/src/` (constants, roster, physics, protocol). When code changes a rule, update the GDD in the same change.

## Architecture

- [[City Pipeline]] — OpenStreetMap → `shared/data/<city>.json`, the day's events derived at load, how to add a city or district, the hand-authored Driving School level, ODbL attribution.
- [[Server]] — Fastify API, guest and account sessions, Postgres schema, worlds, party state, tick loop, benchmark.
- [[Advertising]] — in-world ad slots, rotation with parody fallback, and slot formats.
- [[Game Rules]] — exact numeric rules: shifts, customers, poaching, items, tiers, bots, tips, combos, parties, Driving School.
- [[Protocol]] — WebSocket messages, party messages and HTTP, compact snapshot format, interest management, events.
- [[Persona]] — the player's figure: data, wire string, sanitising, storage, the shop, the character kit, detail levels, the badge.
- [[Client]] — three.js render pipeline, netcode (prediction + interpolation), controls, party screens, procedural models.
- [[Instant Load]] — pre-baked `.twcity` binary packs, IndexedDB + HTTP caching, speculative Garage preloading, and waterfall removal.
- [[Performance Report]] — measured London city pack bottlenecks, zero-loss 20×–100× GPU/CPU optimization architecture, and phased implementation roadmap.
- [[Navigation]] — shared road graph, route planning, guide arrow, route ribbon and minimap route.
- [[Poki]] — the Poki test build: parody billboards, guest-only players, SDK touch points, privacy notice, test-upload checklist.
- [[Launch Roadmap]] — single-page master launch checklist, architecture & Chromebook perf upgrades, and post-launch roadmap.
- [[Launch Plan]] — Poki-first launch strategy, build status and the to-do list.
- [[Distribution Platforms]] — where else to ship: ranked portals, the Poki exclusivity decision, and what each new portal needs.
- [[Local Setup]] — running the stack locally.
- [[Remote Offload]] — run the gate, headless captures and browser e2e on the homelab box.
- [[Test Suite]] — vitest projects (`client`, `city`), local runs with `test:related`, the local worker cap and measured suite times.

## Art

- [[Art Direction]] — target look, palette, lighting and the model pipeline.
- [[Vehicles and Characters]], [[Animals]], [[City and Landmarks]], [[UI and VFX]], [[Game Feel]] — per-area art specs.
- [[Tripo Reference Boards]] — Codex-generated front/right/back/left boards per asset for Tripo image-to-3D.
- [[Tripo Queue]] — which boards go through Tripo, budgets and the cleanup each needs.
- [[Asset Backlog]] — every asset still missing, by pipeline (Tripo, Codex, Blender, textures).
- [[Graphics Gap]] — what separates the game from the concept frames, and the plan to close it on phones.
- [[GFX Overhaul]] — harsh-truth visual audit against GDD targets, full shader overhaul spec (A–I), non-shader gaps, and phased execution plan.
- [[Low-Poly Fidelity Plan]] — five-discipline gap analysis against the reference frames and the phased plan to reach that low-poly look.
- [[London 3D Art Brief]] — first model, rig and environment deliveries for the London reference scenes.
