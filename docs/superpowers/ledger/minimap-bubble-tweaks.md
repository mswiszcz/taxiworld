# Minimap and hail bubble tweaks

Branch `feat/minimap-bubble-tweaks`, base `71318e3`.

## Decisions

- See-through map: half the HUD width and height, centred (`inset: 25%`), no border and no shadow. The 10 % black fill and 70 % roads stay.
- Look-ahead: the follow discs (small, medium, touch) stay north-up. The frame centre moves ahead of the cab along its heading by 30 % of the disc radius (`LOOK_AHEAD = 0.3`). No smoothing. Full and see-through are unchanged.
- Hail bubble: anchored on the customer's kerb point (`WorldView.kerbPoint`), where the figure stands, 2.1 m above the ground there. It does not follow the short dodge hop.

## Tasks

| #   | Task                                             | Tier   | Branch       | Status     | Verified SHA | Next action |
| --- | ------------------------------------------------ | ------ | ------------ | ---------- | ------------ | ----------- |
| T1  | Minimap: see-through size and border, look-ahead | haiku  | `mb-minimap` | merged     | ed1a585      | none        |
| T2  | Hail bubble on the kerb point                    | haiku  | `mb-bubble`  | merged     | 33bfbb2      | none        |
| T3  | Docs (`Client.md`, `Navigation.md`)              | haiku  | integration  | dispatched |              | verify      |
| T4  | Visual pass on the GPU box                       | opus   | integration  | dispatched |              | read report |
| T5  | Review of the merged range                       | sonnet |              | dispatched |              | read report |

## Worker runs

| #   | Tier   | Kind   | Task                   | Wall time | Outcome  | Notes                                                                                                                                                               |
| --- | ------ | ------ | ---------------------- | --------- | -------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku  | recon  | minimap modes map      | 1 min     | accurate |                                                                                                                                                                     |
| 2   | haiku  | recon  | hail bubble anchor map | 1 min     | accurate |                                                                                                                                                                     |
| 3   | haiku  | impl   | T1 minimap             | 6 min     | clean    | brief gap: fence and done check missed `minimapRoute.test.ts`, a second caller of `followFrame`; worker stopped at the fence, lead fixed the frame literal at merge |
| 4   | haiku  | impl   | T2 hail bubble         | 6 min     | clean    | built a fake DOM for the test because the client vitest env is node                                                                                                 |
| 5   | haiku  | docs   | T3 docs                | 2 min     | clean    |                                                                                                                                                                     |
| 6   | opus   | visual | T4 visual pass         | 9 min     | clean    | all 3 targets reached on the GPU box; S2 label density on the see-through map at 1280x720 left open for the user                                                    |
| 7   | sonnet | review | T5 merged range        | 2 min     | accurate | S1/S2/S3 0/1/3; S2: kerb anchoring had no test                                                                                                                      |
| 8   | haiku  | impl   | review fix round       | 2 min     | clean    | item 3 (test literals) left undone by rule: no export only for a test; brief gap: lead said an existing rule hides the N badge, none did                            |
