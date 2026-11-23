---
title: Taxiworld docs
tags:
  - index
---

# Taxiworld docs

Multiplayer arcade taxi game in the browser, set in real cities generated from OpenStreetMap.

## Game design

- [[Game Design Document]] — the game we want: identity, pillars, anti-goals, .io multiplayer, weekly city rotation, economy and cosmetic metaprogression.
- [[Improvement Loop]] — how an improvement loop runs, what "better" means, the ranked backlog and loop log.
- [[Crazy Taxi Analysis]] — research on Crazy Taxi 1 and 3 that the design adapts, with sources.

> [!note]
> Numbers in the design come from `shared/src/` (constants, roster, physics, protocol). When code changes a rule, update the GDD in the same change.

## Architecture

- [[City Pipeline]] — OpenStreetMap → `shared/data/<city>.json`, how to add a city, ODbL attribution.
- [[Server]] — Fastify API, guest and account sessions, Postgres schema, worlds, tick loop, benchmark.
- [[Game Rules]] — exact numeric rules: shifts, customers, poaching, items, tiers, bots, tips, combos.
- [[Protocol]] — WebSocket messages, compact snapshot format, interest management, events.
- [[Client]] — three.js render pipeline, netcode (prediction + interpolation), controls, procedural models.
- [[Navigation]] — shared road graph, route planning, guide arrow, route ribbon and minimap route.
- [[Local Setup]] — running the stack locally.
