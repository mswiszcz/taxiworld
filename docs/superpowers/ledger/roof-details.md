# Ledger: chimney pots, dormers, louvres

Request (2026-12-03): "fix - Chimney pots, dormers and louvre panels are deferred."

Integration branch `feat/roof-details`, base `fe5b418`. Advisor: on (asked; not confirmed).

## Decisions

- **Chimney pots:** instanced decoration (one shared low-poly mesh), desktop only. Phone draws no chimneys. Budget: at most +5 % desktop building triangles and at most 1 draw call per chunk; if needed, only on near chunks.
- **Dormers and louvres:** baked facade atlas rows modelled in the facade kit, with the normal, AO and height maps; no box geometry. Dormers go on mansard slopes, louvres on rooftop plant and lift boxes.
- Coordinated with taxiworld-f2, which has `feat/office-grime` open.

## Tasks

| ID   | Tier | Task                                                     | Status                        | SHA |
| ---- | ---- | -------------------------------------------------------- | ----------------------------- | --- |
| pots | opus | Instanced chimney pots                                   | running                       |     |
| dorm | opus | Dormer and louvre rows: kit, bake, slope and box mapping | waiting on taxiworld-f2 scope |     |

## Worker runs

| #   | Tier | Kind | Task | Wall time | Outcome | Notes |
| --- | ---- | ---- | ---- | --------- | ------- | ----- |
