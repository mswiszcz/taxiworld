# Ledger — hold-to-burn nitro

Spec: `docs/superpowers/specs/2026-12-07-hold-nitro-design.md`. Integration branch `feat/hold-nitro`. No written plan (user skipped it); the tasks below are the plan.

## Decisions

- User: sustained thrust while held; style refills with or without a fare; passive refill cut to 60 s; one continuous bar.
- Lead: top speed is today's ceiling (`maxSpeed × 1.25`); burn stays lit through hops; braking ends it; `self.boosting` on the wire; no bot nitro; shortcut and sight tip unchanged; Bridge Jump keeps "three stars need nitro".
- Lead: T1 keeps the `NITRO.tipRefill` key so T2 can run beside it; task D renames it to `styleRefill`.

## Tasks

| Task | Tier  | What                                                                                  | Depends | Status                                                          | Next action       |
| ---- | ----- | ------------------------------------------------------------------------------------- | ------- | --------------------------------------------------------------- | ----------------- |
| T1   | opus  | shared physics, stat rename, protocol, input queue, prediction seam, lessons, compile | -       | merged b31ed02b                                                 | none              |
| T2   | haiku | style refill without a fare (`tips.ts`, `simulation.ts`)                              | -       | merged 8dfe0cbb                                                 | none              |
| T3   | opus  | client: held input, gauge, HUD bar, touch button, effects, school, how-to-play        | T1      | merged f4fe9676; lead check of typecheck + client tests running | read check result |
| D    | haiku | `tipRefill` → `styleRefill`, docs from code                                           | T1–T3   | waiting                                                         | dispatch          |
| R    | opus  | review of the merged range                                                            | T1–T3   | running on f4fe9676                                             | triage findings   |
| V    | opus  | drive on the remote box: hold, release, empty, refill with an empty cab; HUD bar      | T3      | running on f4fe9676                                             | triage findings   |
| G    | lead  | gate on the merge result with `main`                                                  | D, R, V | waiting                                                         | run               |

## Worker runs

| #   | Tier            | Kind          | Task                                                | Wall time | Outcome  | Notes                                                                                                                                                                                                                                                                                                        |
| --- | --------------- | ------------- | --------------------------------------------------- | --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | general-purpose | builder check | spec against the code                               | 3 min     | accurate | 6 questions, 1 contradiction (sight tip); all folded into the spec                                                                                                                                                                                                                                           |
| 2   | haiku           | impl          | T2 style refill                                     | 9 min     | clean    | 4 break checks; created `tips.test.ts`, which the brief wrongly named as existing (brief gap); smash refills once per smash step, watch for cone-row farming in the drive                                                                                                                                    |
| 3   | opus            | impl          | T1 physics, first cut                               | 28 min    | fixed    | physics clean, 9 break checks; thrust window 1–2 s in the brief gave a boost weaker than six dashes and a 0.2 s Three Fares margin (brief gap: lead never ran the new thrust through the school lessons); worker's question crossed with its report (timing)                                                 |
| 4   | opus            | impl          | T1 round 2: thrust × 0.8 of old impulse, thresholds | 7 min     | clean    | starter cab to ceiling in 0.90 s (others 0.67–1.00 s); Bridge Jump 40 → 34.85, margin 5.25 s; Three Fares 37 → 36.75, margin 0.65 s (hatch plain 36.1, pickup expert 37.4), accepted by the lead: the school map is small and rarely edited; one flaky server test under load ("delivers most fares speedy") |
| 5   | opus            | impl          | T3 client input, gauge, HUD bar, effects, copy      | 17 min    | clean    | 4 break checks; listed what the removed boost tail guarded; slide-off keeps the hold like the drift button; dev camera boost stage now 2 s; one early check run went to the background and was rerun in the foreground                                                                                       |

- Decision (lead, mid-run): thrust scaled so the starter cab reaches the ceiling in 0.8–1.2 s; lesson thresholds at the midpoint, margin ≥ 1 s.
- Note: `shared/src/cityEvents.test.ts` "seals both ends of every shut stretch" timed out at 5 s once under load on the laptop, passes alone; watch it at the gate.
