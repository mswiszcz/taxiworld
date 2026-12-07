# Ledger — hold-to-burn nitro

Spec: `docs/superpowers/specs/2026-12-07-hold-nitro-design.md`. Integration branch `feat/hold-nitro`. No written plan (user skipped it); the tasks below are the plan.

## Decisions

- User: sustained thrust while held; style refills with or without a fare; passive refill cut to 60 s; one continuous bar.
- Lead: top speed is today's ceiling (`maxSpeed × 1.25`); burn stays lit through hops; braking ends it; `self.boosting` on the wire; no bot nitro; shortcut and sight tip unchanged; Bridge Jump keeps "three stars need nitro".
- Lead: T1 keeps the `NITRO.tipRefill` key so T2 can run beside it; task D renames it to `styleRefill`.

## Tasks

| Task | Tier  | What                                                                                  | Depends | Status          | Next action   |
| ---- | ----- | ------------------------------------------------------------------------------------- | ------- | --------------- | ------------- |
| T1   | opus  | shared physics, stat rename, protocol, input queue, prediction seam, lessons, compile | -       | running         | verify, merge |
| T2   | haiku | style refill without a fare (`tips.ts`, `simulation.ts`)                              | -       | merged 8dfe0cbb | none          |
| T3   | opus  | client: held input, gauge, HUD bar, touch button, effects, school, how-to-play        | T1      | waiting         | dispatch      |
| D    | haiku | `tipRefill` → `styleRefill`, docs from code                                           | T1–T3   | waiting         | dispatch      |
| R    | opus  | review of the merged range                                                            | T1–T3   | waiting         | dispatch      |
| V    | opus  | drive on the remote box: hold, release, empty, refill with an empty cab; HUD bar      | T3      | waiting         | dispatch      |
| G    | lead  | gate on the merge result with `main`                                                  | D, R, V | waiting         | run           |

## Worker runs

| #   | Tier            | Kind          | Task                  | Wall time | Outcome  | Notes                                                                                                                                                                     |
| --- | --------------- | ------------- | --------------------- | --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | general-purpose | builder check | spec against the code | 3 min     | accurate | 6 questions, 1 contradiction (sight tip); all folded into the spec                                                                                                        |
| 2   | haiku           | impl          | T2 style refill       | 9 min     | clean    | 4 break checks; created `tips.test.ts`, which the brief wrongly named as existing (brief gap); smash refills once per smash step, watch for cone-row farming in the drive |
