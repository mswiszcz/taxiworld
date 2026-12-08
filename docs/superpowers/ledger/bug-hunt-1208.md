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

| Task      | Branch            | Status                                                                                                      | Last SHA |
| --------- | ----------------- | ----------------------------------------------------------------------------------------------------------- | -------- |
| roads     | fix/bh-roads      | done: 2, 3, 3.1, 6; rounds 2-5 for the Waterloo step, bare islands, plaza band, footways, crowd off asphalt | 28d911c7 |
| markings  | fix/bh-markings   | done: 7, 3.1 markings, 11                                                                                   | 7baac57c |
| buildings | fix/bh-buildings  | done: 4, 8, 9; soho I10 +1 accepted (checker sampling, geometry unchanged)                                  | 4dde5fe6 |
| props     | fix/bh-props      | done: 1, 5, 10 (mapgen + props slice of the four London maps)                                               | a8f78d29 |
| integrate | fix/bug-hunt-1208 | merged to main on the user's request, 2026-12-09, after a gate of the merge with main                       | see git  |

## Open

- Plazas now look like slab pavement everywhere (Sutton Walk band fix). The user decides whether squares keep their own stone.
- school.json: 4 hand-placed lesson props stand on course roads (`tools/schoolgen/layout.ts`); left as is.
- 40 crowd lane points in London remain on asphalt edges (1.1 m road mask cells); threshold 0.75 chosen over 0.5, which lost 404 crossings.
