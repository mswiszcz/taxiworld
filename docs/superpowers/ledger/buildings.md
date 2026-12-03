# Ledger: buildings pass and painted sky

Request (2026-12-03): "a thorough pass through the buildings, those look broken and unusually flat. Use Codex to generate proper good-looking textures. Fix the sky with a proper skybox texture, not those clouds." Integration branch `feat/buildings`, base `d9f8494`. Advisor: off.

## Decisions

- Sky:
  - A Codex panorama (variant 1), composed to an equirect with two copies around 360° and clouds at 0–37°, at 4096 (desktop) and 2048 (phone, low). It is ETC1S KTX2, flipped vertically, because compressed textures ignore `flipY`.
  - It is drawn on a camera-following sphere that samples the compressed texture (no cube target).
  - The environment comes from `PMREM.fromScene` at 256.
  - The 3D cloud models and all cloud code are removed. The pea-soup overlay stays.
- Buildings, from the Opus diagnosis:
  - **Geometry:** slope UVs in metres, textured gables with stone coping, chimneys in brick with a stone top and no pots, zinc mansard decks and ridges, textured plant boxes, and `wallSurface` values 0–7. The constant is `WALL_SURFACE`: plain, brick, stucco, stone, slate, clay, zinc, felt (flat decks).
  - **Textures:** Codex draws `brick_bold`, `stucco_aged`, `stone_ashlar`, `roof_slate_rows`, `roof_clay_tile`, `lead_zinc`, `roof_felt` and `weathering_macro`.
  - **Packs:**
    - walls: R brick, G stucco, B stone, A weathering
    - roofs: R slate, G clay, B zinc, A felt
  - **Shader, after art and geometry:** two packs, a weathering layer (one more sample on walls), a fine relief effect from the texture, and lighting (a lower sun, weaker fill). Phone gets pitched and mansard roofs; low stays flat.
  - Dormer and louvre facade rows are deferred.

## Tasks

| ID      | Tier  | Task                                       | Status  | SHA     |
| ------- | ----- | ------------------------------------------ | ------- | ------- |
| diag    | opus  | Building diagnosis (read-only)             | done    | —       |
| sky-art | haiku | Sky panorama generator + compose           | merged  | b41b060 |
| sky     | opus  | Skybox replaces dome and clouds            | merged  | 86a030e |
| art     | haiku | Codex building textures + packs            | merged  | 26261d6 |
| geo     | opus  | Roof UVs, gables, chimneys, surface tags   | merged  | 8185e33 |
| shade   | opus  | Shader, lighting, phone roofs, visual pass | merged  | ae211ca |
| fix     | opus  | Review fixes for shader and sky            | merged  | f8f47e4 |
| art2    | haiku | Felt flat-roof texture, bolder slate       | merged  | 9abc001 |
| R       | opus  | Final review                               | merged  |         |
| doc     | haiku | Docs                                       | running |         |

## Worker runs

| #   | Tier  | Kind   | Task                           | Wall time          | Outcome  | Notes                                                                                                                                                                                  |
| --- | ----- | ------ | ------------------------------ | ------------------ | -------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku | recon  | sky and cloud code             | ~4 min             | accurate | report truncated by the harness                                                                                                                                                        |
| 2   | opus  | diag   | buildings                      | ~35 min            | accurate | found the clouds inside the city, roof UVs at 0, and roofs off on phone                                                                                                                |
| 3   | haiku | impl   | sky art                        | ~4 min + 1 round   | fixed    | brief gap: compose mapped clouds to 50–70° elevation                                                                                                                                   |
| 4   | opus  | impl   | sky                            | ~20 min + 1 round  | fixed    | lead asked for a compressed sphere instead of an RGBA cube: 25 → 5.6 MB desktop sky (9.8 MB with PMREM). The worker caught the PMREM size itself                                       |
| 5   | haiku | impl   | art (7 Codex textures + packs) | ~12 min            | clean    | stopped for the sheet review as told; the lead removed the 3 tiles no longer used                                                                                                      |
| 6   | opus  | impl   | geo                            | ~25 min + 2 rounds | fixed    | brief gap: pots at 8 % were impossible (the worker measured +58 %); the lead's cut reply crossed its report. Final +3.7 % triangles. `WALL_SURFACE` lives in facades.ts (import cycle) |
| 7   | opus  | impl   | shade                          | ~35 min + 2 rounds | fixed    | brief gap: phone roofs +72 % (roofDetail bundled chimneys); flat decks untagged; base darkening doubled. Fence widened for the split                                                   |
| 8   | haiku | impl   | art2 (felt + bold slate)       | ~5 min             | clean    |                                                                                                                                                                                        |
| 9   | opus  | review | final range                    | ~8 min             | accurate | 0 S1, 3 S2 (anisotropic mip boost, grime on roof-box tops, relief NaN), 8 S3                                                                                                           |
| 10  | opus  | impl   | fix (review + 2 extras)        | ~25 min + 1 round  | clean    | found the haze ring and Shard placed inside the city (also on main): the long grey slab                                                                                                |
| 11  | haiku | docs   | docs                           | ~10 min            | clean    | listed 6 doc/code gaps; lead fixed the README width and added measured figures                                                                                                         |
