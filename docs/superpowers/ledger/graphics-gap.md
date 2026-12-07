# Ledger: Graphics Gap steps 1, 2, 3, 6

Spec: [[Graphics Gap]] (`docs/art/Graphics Gap.md`). Integration branch `feat/graphics-gap`, worktree `.claude/worktrees/graphics-gap`, base `60cae29`.

## Decisions (2026-12-03)

- KTX2 encoder: Homebrew `basisu` (Basis Universal 2.50), build-time only. No npm dependency. The decoder ships from `three/examples/jsm/libs/basis/`.
- Landmark rebuild against the boards is a separate, later run. This run only checks which streets frame the existing landmarks (in the final visual pass).
- KTX2 support detection without the game renderer: textures load before `Stage` exists (`match.ts:289` vs `:332`), so `ktx2.ts` probes a throwaway WebGL2 context, which reports the same compressed formats.
- The facade atlas stays a canvas (it composites baked PNG rows with painted rows at runtime). Only files that ship as-is become KTX2: the prop atlas and the new surface packs.
- Surface textures are greyscale detail packed four to an RGBA texture (one sample per pixel):
  - **Walls pack:** R brick, G stucco, B stone_blocks, A roof_slate.
  - **Ground pack:** R asphalt, G paving_slabs, B stone_blocks, A foliage. This matches the channel order of the ground's surface weights (asphalt, slab, plaza, grass).
  - Each channel is normalised to mean 0.5. Shaders use `1 + strength * (sample - 0.5) * 2` as a multiplier on the existing colour.
- Pack size: `Math.min(quality.groundTexture, 512)`: 512 on desktop and phone, 256 on low.
- Wall-base ambient occlusion already exists in the facade shader for every profile (`WALL_OCCLUSION`), and the ground occlusion rings do the same for the ground. Step 3's "bake AO" is therefore covered, and no new AO work is planned.
- Clouds already follow the camera (`ambience.ts:318`). They are missing from the frame because of their elevation and the buildings in the way, so they are tuned in the light task (C).
- Buses are already about 11 % of traffic (`traffic.ts:19-39`). Nothing to do.

## Tasks

| ID  | Tier  | Task                                                                 | Depends | Fence                                                                                                                        | Status | Branch | SHA      | Next action |
| --- | ----- | -------------------------------------------------------------------- | ------- | ---------------------------------------------------------------------------------------------------------------------------- | ------ | ------ | -------- | ----------- |
| A1  | haiku | Texture build tools: `ktx2.sh`, `pack.py`, encode prop atlas + packs | —       | `tools/art/ktx2.sh`, `tools/art/textures/pack.py`, `client/public/textures/**`                                               | merged | gg-a1  | 8bb238ca | none        |
| A2  | haiku | `ktx2.ts` loader, Vite transcoder serving, prop atlas on KTX2        | —       | `client/src/render/ktx2.ts(+test)`, `propAtlas.ts(+test)`, `client/vite.config.ts`                                           | merged | gg-a2  | 53a28e4b | none        |
| C   | opus  | Light, colour, outdoor environment, tone mapping, clouds             | —       | `stage.ts`, `environment.ts`, `post/*`, `models/car.ts`, `models/parts.ts`, `garagePreview.ts`, `ambience.ts`                | merged | gg-c   | eb76a2ef | none        |
| D1  | haiku | Trees, planters, kerbs, markings (D3, D4 folded in)                  | —       | scatter, kerbs, markings                                                                                                     | merged | gg-d1  | ab0dbd2  | done        |
| B   | opus  | Surface packs on walls, roofs and ground                             | A1, A2  | `facadeAtlas.ts`, `cityGeometry.ts` (surface attribute), `facades.ts`, `groundDetail.ts`, `cityView.ts`, `quality.ts`, tests | merged | gg-b   | 22d2139  | done        |
| V   | opus  | Visual pass vs `london-pickup.png`, landmark framing                 | all     | read-only + tuning numbers                                                                                                   | done   |        | d4832c84 | none        |
| R   | opus  | Final review of the merged range                                     | V       | read-only                                                                                                                    | done   |        | 01f87020 | none        |
| Doc | haiku | Docs from code                                                       | R       | `docs/**`                                                                                                                    | merged | gg-doc | 0a4f7d96 | none        |

D3 and B both touch `cityGeometry.ts`, in separate hunks. The lead merges them.

## Worker runs

| #   | Tier  | Kind  | Task                               | Wall time         | Outcome  | Notes                                                                                                                                                                   |
| --- | ----- | ----- | ---------------------------------- | ----------------- | -------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | haiku | recon | texture loading                    | ~3 min            | accurate |                                                                                                                                                                         |
| 2   | haiku | recon | light and post                     | ~3 min            | accurate | found unused `setAtmosphere`, `bakedMaterial`                                                                                                                           |
| 3   | haiku | recon | surfaces                           | ~3 min            | accurate |                                                                                                                                                                         |
| 4   | haiku | recon | dressing and kerbs                 | ~3 min            | accurate |                                                                                                                                                                         |
| 5   | haiku | impl  | D1 street detail (D3+D4 folded in) | ~6 min            | clean    | merged 71d2206; bevel forced two test-arithmetic updates, done right                                                                                                    |
| 6   | haiku | impl  | A1 texture tools                   | ~8 min + 2 rounds | fixed    | round 1 (brief gap): pack scale only shrank → flat stucco/asphalt; RDO 1 → 5x WebP download. round 2 (lead measurement): ETC1S for colour atlas, 158 KB vs 565 KB UASTC |
| 7   | haiku | impl  | A2 KTX2 loader                     | ~8 min + 1 round  | fixed    | worker found duplicate wasm; brief gap: KTX2Loader already resolves the transcoder via import.meta.url, plugin removed                                                  |

Decision added: colour atlases encode as ETC1S (`ktx2.sh color`), packed data as UASTC linear (`ktx2.sh data`). WebP prop atlases deleted (54606cb).
| 8 | opus | impl | C light and colour | ~20 min | clean | Neutral tone mapping; sky PMREM env; recon false claim: `bakedMaterial` is used (worldView.ts) — worker caught it |

Follow-ups for the lead after B merges (outside C's fence):

- `cityGeometry.ts:134` `ROAD_COLORS`: blue-tinted roads read navy in shade. Change to `#4C4A48` / `#53504D` / `#5B5854`.
- `cityView.ts` cloud counts: 26/16/10 → 36/24/14.
- A bright window glare in narrow streets comes from the facade glass reflection, not the light. Check it in the visual pass.
- Docs mentioning `setAtmosphere`, glass `envMapIntensity` and the studio environment go to the docs worker.
  | 9 | opus | impl | B surface packs | ~25 min | clean | report truncated by harness; resent on request. Known limits: slate rows follow world xz, not the slope; skyline outskirts stay untextured (distant filler) |

Lead touch-up 6abb7fa: road colours warmed, clouds 36/24/14. The visual pass then set roads to `#5C5C60`/`#636366`/`#6A6A6C`.
| 10 | opus | review | R final review | ~12 min | — | S1 0 / S2 3 / S3 7. F3 premise partly false (civic/gothic never get gables); F6 premise false: the seam (wrap diff 12.7 vs inner 7) is already in the 512 source tile from tile.py, not from the resize |
| 11 | haiku | impl | F fix round (F1–F3, F5–F9) | ~6 min | clean | worker caught two false premises in the review and said so |

Accepted, not fixed: F4 (bricks squeezed on short walls, wall u snapped to 4 m bays), F10 (BC3/ETC2-EAC channel bleed, docs note). Open: mild wrap seam in the tile.py tiles; slate rows follow world xz.
| 12 | opus | visual | V visual pass + tuning | ~35 min | clean | found NaN-normal bloom glare from `flatShading` (approval crossed with its report; applied in a second commit); retuned road, fill, env, bloom |

Gate on d4832c8 (clean detached checkout): 203 files, 3212 tests pass; typecheck clean; lint clean except this ledger's formatting (fixed here).
| 13 | haiku | docs | Doc from code | ~10 min | clean | found a real bug: `pack.py` used `sys.exit` without importing `sys` (lead fixed) and a stale ledger line |
