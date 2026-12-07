# Ledger: chimney pots, dormers, louvres

Request (2026-12-03): "fix - Chimney pots, dormers and louvre panels are deferred."

Integration branch `feat/roof-details`, base `fe5b418`. Advisor: on (asked; not confirmed).

## Decisions

- **Chimney pots:** instanced decoration (one shared low-poly mesh), desktop only. Phone draws no chimneys. Budget: at most +5 % desktop building triangles and at most 1 draw call per chunk; if needed, only on near chunks.
- **Dormers and louvres:** baked facade atlas rows modelled in the facade kit, with the normal, AO and height maps; no box geometry. Dormers go on mansard slopes, louvres on rooftop plant and lift boxes.
- Coordinated with taxiworld-f2, which has `feat/office-grime` open.

## Tasks

| ID   | Tier | Task                                                     | Status | SHA      |
| ---- | ---- | -------------------------------------------------------- | ------ | -------- |
| pots | opus | Instanced chimney pots                                   | done   | 351dc31b |
| dorm | opus | Dormer and louvre rows: kit, bake, slope and box mapping | done   | 351dc31b |

## Worker runs

| #   | Tier  | Kind | Task                                                                                | Wall time   | Outcome | Notes                                                                                                                                                |
| --- | ----- | ---- | ----------------------------------------------------------------------------------- | ----------- | ------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | opus  | impl | dorm-art: dormer and louvre rows, pot mesh, storey per row, texture-limit step-down | ~1 h 10 min | fixed   | Two extra rounds for storey height and the GPU texture limit, both found by the worker (brief gap: the brief named no tile height and no size limit) |
| 2   | haiku | docs | docs for the art                                                                    | ~4 min      | clean   | Corrected the desktop bitmap delta to 2.10 MB (my figure)                                                                                            |

## Status

- 2026-12-07: placement is on `main` in `351dc31b` (Wire the roof kit: pots, dormers, louvres and roof units by profile).

## Status 2026-12-03

- Art shipped to main. Placement then waited for building-restructure T1 (`buildings/quads.ts`). Agreed interface with taxiworld-f2: `client/src/render/roofKit/{pots,dormers,louvres}.ts`; `chimneyPots(tops, seed)`, `dormerFace(SlopeFace with along0)`, `louvreFace(BoxFace)`; dormers and louvres are texture rows on existing faces, pots are an `instances` piece.
