---
title: Bug hunt 2026-12-08 ledger
tags:
  - ledger
  - bugs
---

# Bug hunt 2026-12-08

Eleven visual and placement bugs reported by the user from play. The user asked for every fix first and one test round at the end, not one batch at a time. Base `097abad3`. Integration branch `fix/bug-hunt-1208`.

User screenshots (copies): `/private/tmp/claude-501/s/012816893540/scratchpad/bh/img1.png` … `img10.png`.

| #   | Bug (user's words, shortened)                                     | Screenshot | Worker           |
| --- | ----------------------------------------------------------------- | ---------- | ---------------- |
| 1   | People are too eager to jump into the street                      | none       | props            |
| 2   | After some distance, culling drops the road (not rendered)        | img1       | roads            |
| 3   | Bridge joining looks horrible                                     | img2       | roads            |
| 3.1 | Pavement missing in the middle of the street; markings intersect  | img10      | roads + markings |
| 4   | Windows still rendered on building edges                          | img3       | buildings        |
| 5   | Benches: face the street, close to buildings, tilted to the slope | img4       | props            |
| 6   | Two pavements intersecting                                        | img5       | roads            |
| 7   | Road junctions need proper painting                               | img6       | markings         |
| 8   | Some buildings still have huge foundations                        | img7       | buildings        |
| 9   | Corner dormers on mansard roofs are off                           | img8       | buildings        |
| 10  | Bins and other props in the street: never spawn props on the road | none       | props            |
| 11  | "LOOK RIGHT/LEFT" placement makes no sense                        | img9       | markings         |

## Tasks

| Task      | Branch            | Worktree                                                                                                                         | Status                                                                                                                                                   | SHA                                                                                       | Next action                                                                                         |
| --------- | ----------------- | -------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| roads     | fix/bh-roads      | .claude/worktrees/bh-roads round 2 done 9310d4ac (plazas now look like pavement: ask user); round 3: scatter excludes hole fills | 9310d4ac                                                                                                                                                 | wait for round-3 SHA, then merge all into bh-int, restart server, gate once               |
| markings  | fix/bh-markings   | .claude/worktrees/bh-markings                                                                                                    | done (7, 3.1b, 11)                                                                                                                                       | 7baac57c                                                                                  | merged                                                                                              |
| buildings | fix/bh-buildings  | .claude/worktrees/bh-buildings                                                                                                   | done (4, 8, 9); soho I10 +1 accepted: checker sampling artefact, geometry unchanged                                                                      | 4dde5fe6                                                                                  | merged into bh-int                                                                                  |
| props     | fix/bh-props      | .claude/worktrees/bh-props                                                                                                       | done (1, 5, 10; london.json props slice spliced)                                                                                                         | c0166182                                                                                  | merged into bh-int 926c4d33                                                                         |
| integrate | fix/bug-hunt-1208 | .claude/worktrees/bh-int                                                                                                         | gate 7b9dea60: FAIL 1 test (walkers jaywalk test timeout → props); user QA: pedestrians walking a footway down the road centre on bare asphalt (→ roads) | 1af467e5 gate PASS (9400 tests) incl. roads 28d911c7 + main dc9e5f8e; QA server restarted | merged to main on user's request (2026-12-09); open: plazas now look like pavement (user to decide) | user QA on :5310 (server :3310, db taxiworld_bh1208, redis db 5); then merge remaining tips, gate once |
