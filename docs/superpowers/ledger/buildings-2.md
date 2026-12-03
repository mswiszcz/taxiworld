# Ledger: buildings pass 2 (floating roofs, intersections)

Request (2026-12-03): "there are still issues with buildings - either intersecting with each other or rooftops still broken". Screenshots `/tmp/claude-501/user2-{1..4}.png`:

1. A parapet or mansard band floats above the wall top with sky between.
2. A coping or gable strip floats diagonally in the air over a brick building.
3. A whole pitched roof floats above its building with a gap.
4. A church portico intersects a neighbouring building.

Integration branch `feat/buildings-2`, base `ce634f7`. Advisor: on (asked; not confirmed).

## Tasks

| ID    | Tier | Task                                                          | Status  | SHA |
| ----- | ---- | ------------------------------------------------------------- | ------- | --- |
| roof  | opus | Find and fix floating roofs, bands and copings (cityGeometry) | running |     |
| xsect | opus | Diagnose building intersections, fix outside cityGeometry     | running |     |

## Worker runs

| #   | Tier | Kind | Task | Wall time | Outcome | Notes |
| --- | ---- | ---- | ---- | --------- | ------- | ----- |
