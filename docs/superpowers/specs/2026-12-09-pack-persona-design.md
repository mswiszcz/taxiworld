---
title: Pack persona replacement — design
tags:
  - spec
  - art
  - characters
  - cosmetics
created: 2026-12-09
status: approved
---

# Pack persona replacement — design

Replaces the Tripo character kit (`body_base_*`, `hair_*`, `beard_*`, `hat_*`, `glasses_*`, `top_*`, `bottom_*`, `shoes_*`, `gloves_*`, `character_kit`, `character_jackets`) with modular persona pieces extracted from the purchased Poly Pro Universe pack (`3dmodels/package/src`).

## Intent

Traffic, pavement crowds, street props, trees, and the garage interior have moved to the Poly Pro Universe pack (`[[pack-swap]]`), leaving the player persona as the last remaining Tripo chunky-toy asset set. Replacing the persona with the pack's `Characters.fbx` (40 whole-body character meshes) and 38 head attachment FBXs (skipping the 2 earrings and 1 face mask) brings the driver, garage/showroom preview, party room, and HUD badge into the same visual language as the rest of the world — while sharing the already-shipped `pack_characters-{1024,512}.ktx2` atlas for zero extra texture downloads.

## User Decisions (2026-12-09)

1. **Modular 3-slot clothing split:** Split the pack's whole-body `SK_Char_*` meshes in Blender into separate `top`, `bottom`, and `shoes` pieces so players keep today's mix-and-match clothing slots.
2. **Style unlocks + free colour pickers:** Players unlock/buy styles (one shop item per piece, not per colourway) and tint `skin`, `hair`, `beard`, `top`, and `bottom` from free palettes via `pack_crowd`-style grey-ramp zoning.
3. **Remove the Face tab:** Drop `eyes`, `mouth`, `nose` shape presets and `eyeColor` (pack heads have no shape keys and no separate 3D face parts). Keep `skin` tone plus head attachments (`hair`, `beard`, `hat`, `glasses`).
4. **Pack catalogue without tiny clutter:** Include all 40 pack characters (split and deduplicated where identical) and all 38 core head attachments (+ 3 uniform hats extracted from built-in headgear on `Firefighter_Male`, `Pilot_Male`, and `Police_Male` = 41 total). Skip `earrings`, `mask`, and other tiny low-impact elements (such as separate eyebrow draw calls or tiny stray trim islands) to avoid wasting draw calls, and drop `gloves`.

## Goals, Non-goals, Anti-goals, Constraints

### Goals

- Every place showing the persona (editor turntable, garage/showroom preview, HUD badge, party room badge, player cab, rival cabs) renders the pack persona.
- Zero extra texture downloads: reuse `pack_characters-{1024,512}.ktx2` (already loaded for crowds via `loadPackAtlas("characters", quality)`).
- Clean waist, neck, and ankle seams across arbitrary `top × bottom × shoes` combinations in both standing and seated poses.
- Delete the legacy Tripo character kit GLBs, `character_kit-*.ktx2`, `character_jackets-*.ktx2`, painted-skin pipeline (`skins.json`, `skinTint.ts`, `skins.py`, etc.), and obsolete Tripo fit scripts/fixtures (keeping `intake.py` / `intake_core.py`, which `pack_crowd.py` and `pack_persona.py` depend on).
- Frame rate and rival draw-call independence from player count are preserved.

### Non-goals

- Synthesising face shape keys, eye colour tinting, or facial expressions (`cheer` / `fist_r` morph targets); `celebrate()` keeps the `Rig` arm raise.
- Gloves (the pack has none), earrings (`SK_Char_Attachment_Earring_Female_01..02`), face mask (`SK_Char_Attachment_Mask_Male`), and separate tintable eyebrow meshes — too small to read in gameplay and not worth extra slots or draw calls.
- Carrying over existing dev personas or old persona inventory rows (the game is pre-release per `CLAUDE.md`; bump `PERSONA_VERSION` to `4` and reset via migration).
- Encrypted model pack (tracked separately in `[[pack-swap]]`).

### Anti-goals

- Never copy pack FBX, Blend, or PNG source files into git or `client/public/`; only derived quantized GLBs are committed (pack licence rule).
- Never ship duplicate visually identical items (for example, 8 identical copies of the same black dress shoe) in the editor or shop.
- Never allow visible seam cracks or floating gaps between head/top, top/bottom, or bottom/shoes when mixing any two pack outfits.

### Constraints

- Blender 5.2.1 on macOS must run with the sandbox off (Metal GPU init crashes inside the sandbox).
- All 40 `SK_Char_*` meshes share one 36-bone armature (`HEAD_Z = 1.533 m`, bald top `1.764 m` male / `1.762 m` female, ankles at `foot.L/R = 0.085 m`, waist around `spine.01 ≈ 0.95 m`); `tools/art/pack_crowd.py` already maps this armature onto the 18-bone `crowd_anims.CANON` rig.
- `pack_characters` already embeds the 32-level `RAMP` (`x = 1600, y = 1296`, `block = 64`, `columns = 8`, `rows = 4`, `low = 0.12..high = 1.0`, `NEUTRAL = 0.8`) in an empty atlas region, with `GRADE = { saturation: 1.35, gamma: 0.8 }`.

## Pack Source Inventory & Catalogue Structure

Measured directly in `3dmodels/package/src/FBX/Individual Assets/Characters/`:

### Bodies (2)

- `body_base_male.glb` (1.75 m, head + neck extracted from `SK_Char_Casual_Male_01`).
- `body_base_female.glb` (1.68 m, head + neck extracted from `SK_Char_Casual_Female`).
- Both carry the full 18-bone rig and **2 material slots** (matching `pack_crowd.py` to save a draw call on every figure):
  - `skin`: head, neck, ears (tinted by `SKIN_TONES[persona.skin]`).
  - `detail`: the two 8-vertex eye islands, two 12-vertex eyebrow islands, and mouth (untinted pack atlas UVs).

### 40 `SK_Char_*` Source Outfits

- **16 matched Male + Female pairs (32 meshes):** `boss`, `casual` (`Casual_Male_01` / `Casual_Female`), `casual_jacket`, `doctor`, `farmer`, `gym`, `labour`, `old`, `police`, `prisoner`, `professional_01`, `professional_02`, `school` (`SchoolStudent`), `shop_01` (`ShopAssistant_*_01`), `shop_02` (`ShopAssistant_*_02`), `swimwear`.
- **6 male-only meshes:** `casual_02`, `casual_03`, `courier` (`CourierBoy_Male`), `firefighter`, `pilot`, `security`.
- **2 female-only meshes:** `skirt_01` (`Casual_Skirt_Female_01`), `skirt_02` (`Casual_Skirt_Female_02`).

**Opposite-body fitting:** Paired pieces use the native male and female source meshes (`<piece>.glb` and `<piece>_f.glb`). Unpaired pieces (the 6 male-only and 2 female-only) are refitted in Blender to the opposite body's canonical height (`1.68 m` female / `1.75 m` male) and canonical neck/waist/ankle seam rings. Because all 40 meshes already share the identical 36-bone armature, refitting preserves clean proportions and guarantees every clothing piece works on both bodies, so switching body in the editor never drops clothing.

**Deduplication rule:**

- `top`: keep all distinct upper-body silhouettes and trim details (up to 24; merge only if both geometry and `detail` faces are identical after zoning, e.g. `Casual_Male_02` vs `CourierBoy_Male` if their torsos prove identical).
- `bottom` and `shoes`: deduplicated explicitly in the manifest whenever geometry and `detail` trims are identical. Measured in Blender across the 40 characters: there are 14 unique male and 16 unique female shoe geometries (for example, 8 male outfits — `Boss`, `Pilot`, `Police`, `Professional_01`, `Professional_02`, `SchoolStudent`, `Security`, `ShopAssistant_01` — share the exact same 88-vertex dress shoe). Each distinct shoe and bottom style appears once in the catalogue with a clear player-facing name.

### 41 Head Attachments (38 Standalone FBXs + 3 Extracted Uniform Hats)

- **`hair` (22):** `hair_m_01`..`hair_m_12` (`SK_Char_Attachment_Hair_Male_01..12`) and `hair_f_01`..`hair_f_10` (`SK_Char_Attachment_Hair_Female_01..10`). Available on both bodies; grey-ramp `tint` material tinted by `hairColor`.
- **`beard` (6):** `beard_01`..`beard_06` (`SK_Char_Attachment_Beard_01..06`). Male body only (`bodyWears`); grey-ramp `tint` material tinted by `beardColor`.
- **`hat` (8):** `hat_courier` (`Hat_CourierBoy_Male`), `hat_sun` (`Hat_Female`), `hat_hardhat` (`Hat_Labour_Male`), `hat_cap_01` (`Hat_Male_01`), `hat_cap_02` (`Hat_Male_02`), plus 3 uniform hats extracted from disconnected head islands on `SK_Char_Firefighter_Male` (`hat_firefighter`), `SK_Char_Pilot_Male` (`hat_pilot`), and `SK_Char_Police_Male` (`hat_police`). Pack-native `detail` material. Hats that fully cover the scalp (`hat_firefighter`, `hat_hardhat`, and any others found to clip hair in the contact sheet) set `hidesHair: true` so `PersonaFigure` hides hair while worn.
- **`glasses` (5):** `glasses_01`..`glasses_05` (`SK_Char_Attachment_Glasses_01..05`). Pack-native `detail` material.
- **Skipped:** `SK_Char_Attachment_Earring_Female_01..02` and `SK_Char_Attachment_Mask_Male` are intentionally omitted so tiny attachments do not add slots or draw calls.

All head attachments are weighted 100% to `head`, positioned at the `head` bone origin (`1.533 m` pre-scale), and emitted as both `<piece>.glb` (male 1.75 m scale) and `<piece>_f.glb` (female 1.68 m scale). Emitting both scales ensures `skeletonFor` hits the `sameBinding` fast path (since `body_base_male` and `body_base_female` head joints differ by 4% in height) and keeps `pieceFile(piece, body)` uniform across every non-beard slot.

## Art Pipeline (`tools/art/pack_persona.py`)

Mirror `tools/art/pack_crowd.py`:

- **CLI & npm script:** `npm run art:persona` runs `/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python-exit-code 1 --python tools/art/pack_persona.py -- [--pack DIR] [--out DIR] [--renders DIR]`.

### 1. Rig Normalisation

Import `Characters.fbx`, run `pack_crowd.py`'s `lower_arms` onto `crowd_anims.CANON`, merge the 36 pack vertex groups into the 18-bone rig (`MERGED`, normalised), transform into the contract frame (`TO_CONTRACT`: +X forward, Z up, feet on `z = 0`), and scale to `1.75 m` (male) or `1.68 m` (female) using the **shared reference height** of bald `SK_Char_Casual_Male_01` / `SK_Char_Casual_Female` (not per-character max Z, so every body and clothing piece shares the exact same skeleton joint positions and satisfies `sameBinding`).

### 2. Built-in Headgear Extraction & Tiny Island Cleanup

- Before splitting `SK_Char_Firefighter_Male`, `SK_Char_Pilot_Male`, and `SK_Char_Police_Male`, separate disconnected mesh islands above `head` that are not the 6 standard face/ear islands (2 eye islands, 2 brow islands, 2 ear islands) and export them as `hat_firefighter`, `hat_pilot`, and `hat_police` weighted 100% to `head`.
- Drop tiny stray floating accessory islands (< ~3 cm, such as minuscule collar pins or ornament fragments) during cleanup so they do not waste triangles or draw calls.

### 3. Canonical Seam Splits (`Z_NECK`, `Z_WAIST`, `Z_ANKLE`) with Tucked Plugs

- **`Z_NECK`** (at `neck` bone base, ~1.49 m male / ~1.43 m female): bisect with `bmesh.ops.bisect_plane`.
  - Above → `body_base_*`, with the neck boundary loop extruded downward 2.5 cm and slightly tapered inward (tucked neck plug, weighted to `neck` / `chest`).
  - Below → torso / top, capped cleanly at `Z_NECK`.
- **`Z_WAIST`** (at `spine.01` bottom / `pelvis` top, ~0.93 m male / ~0.90 m female): bisect with `bmesh.ops.bisect_plane`.
  - Disconnected waist accessory islands (`Police` pouches/belt, `Labour_Female` belt, `Professional_Male` belt, `Casual_Skirt_Female_01` belt) are classified whole to `top` or `bottom` before bisecting so belts and pouches are never sliced in half.
  - `bottom_*` top ring gets an inward-tapered (~1.2 cm) upward (+2.5 cm) tucked waist plug weighted to `hips` / `spine`.
  - `top_*` bottom ring is capped/lipped inward ~1.2 cm so every top overlaps every bottom with zero seam crack or hollow back-face gap.
  - **Long coats / overalls** (`Doctor`, `Boss`, `Casual_Jacket`, `Firefighter`, `ShopAssistant_02` apron, `Farmer` overalls): bisect cleanly at `Z_WAIST` for modularity; where a coat's silhouette depends on a lower hem (e.g. `Doctor`, `Firefighter`), keep a short proud hem (+1.5 cm radial clearance over the canonical waist ring, extending ~5 cm below `Z_WAIST`) or cut cleanly at `Z_WAIST` — decided per piece in the manifest and verified visually in the cross-mix contact sheet.
- **`Z_ANKLE`** (at `foot` bone head, ~0.095 m male / ~0.091 m female): bisect per leg with `bmesh.ops.bisect_plane`.
  - `bottom_*` ankle ring gets a 1.5 cm downward tucked plug (inset ~0.6 cm) weighted to `shin_l/r`. For characters wearing tall boots in the pack (`Farmer`, `Firefighter`, `Labour`), re-point boot-cuff faces on the extracted `bottom_*` to trouser/skin colour so pairing those trousers with sneakers does not leave rubber boot shins.
  - `shoes_*` wraps up to `Z_ANKLE`; tall boots extend upward over the lower shin with +0.8 cm outward clearance so they cleanly sleeve over any `bottom_*` shin.

### 4. Face Zoning & Grey-Ramp UV Mapping

Reuse `pack_crowd.py`'s atlas loader, `check_ramp_area`, `graded`, `centred_on_swatches`, `wrapped_uvs`, and luminance-preserving grey-ramp mapping (`RAMP`, `NEUTRAL = 0.8`). Material slots assigned per piece type:

| Piece type           | Material slots & UV mapping                                                                                                                                                                                                                  |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `body_base_*`        | `skin` (head/neck/ears → grey ramp), `detail` (eyes, brows, mouth → original pack UVs)                                                                                                                                                       |
| `top_*`              | `skin` (faces matching hand median skin colour within `SKIN_DISTANCE` → grey ramp), `tint` (primary garment cloth cluster → grey ramp preserving relative shading), `detail` (trims, ties, badges, buttons, undershirts, stripes → pack UVs) |
| `bottom_*`           | `skin` (bare leg faces matching skin colour → grey ramp), `tint` (primary trouser/skirt/shorts cloth cluster → grey ramp), `detail` (belts, buckles, pockets, patterns → pack UVs)                                                           |
| `shoes_*`            | `skin` (bare foot/ankle faces on sandals/swimwear → grey ramp), `detail` (authored pack shoe colours → pack UVs)                                                                                                                             |
| `hair_*`, `beard_*`  | `tint` (all faces → grey ramp)                                                                                                                                                                                                               |
| `hat_*`, `glasses_*` | `detail` (original pack UVs, swatch-centred)                                                                                                                                                                                                 |

### 5. Export, Quantization & Visual Verification

- Limit to 4 bone weights per vertex (standard WebGL `SkinnedMesh` — no need for `pack_crowd.py`'s 2-bone custom-shader limit).
- Quantize with `intake_core.quantized`, check every GLB against `tools/art/budgets.json` via `contract.art_check`, and publish atomically via `contract.staging` / `contract.publish`.
- Note: `pack_persona.py` does **not** re-emit `pack_characters-*.ktx2`; `pack_crowd.py` remains the single owner of `pack_characters-{1024,512}.ktx2`.
- `--renders DIR` outputs:
  1. Per-piece front, side, and back workbench renders.
  2. Cross-mix seam contact sheet (diverse `top × bottom × shoes` mixes in both standing and seated poses).
  3. Hair × hat clearance sheet (to verify `hidesHair` flags).

## Data Model, Wire Format & Migration (`shared/src/persona.ts`, `server/`)

### Slots (`PERSONA_SLOTS`, 7)

```ts
export const PERSONA_SLOTS = ["hair", "beard", "hat", "glasses", "top", "bottom", "shoes"] as const;
```

- `REQUIRED_SLOTS`: `["top", "bottom", "shoes"]`.
- `bodyWears(body, slot)`: `slot !== "beard" || body === "male"`. All other 6 slots fit both bodies.

### Traits (`TRAITS`, 5)

```ts
const TRAITS = ["skin", "hairColor", "beardColor", "topColor", "bottomColor"] as const;
```

- Keep `SKIN_TONES` (8) and `HAIR_COLORS` (10).
- Add `CLOTHING_COLORS` (16 curated sRGB hex swatches covering everyday and uniform palettes: white, off-white/cream, charcoal, black, navy, royal blue, sky blue, red, burgundy/wine, orange, yellow/gold, olive, forest green, teal, brown/khaki, pink/purple).
- Remove `EYE_COLORS`, `FACE_PRESETS`, `FACE_FEATURES`, `SKIN_SHEET`, `SKIN_ROWS`, `pieceSkin`, and `pieceModel` (`piece === itemId`, one model file per item).

### Items (`PERSONA_ITEMS`)

- Style-based catalogue: `{ id: PersonaItemId, slot: PersonaSlot, name: string, price: number, hidesHair?: boolean }`. No fixed `color` or `second` field on items.
- **Free starter set (`price: 0`)** across every slot — multiple everyday tops, bottoms, shoes, hairstyles, beards, a starter cap, and glasses — so `randomPersona` and guests get wide variety.
- **Paid unlockables (`40`–`400` cabcoins**, matching existing cosmetic pricing): distinctive hairstyles, sunglasses, uniform hats (`hat_police`, `hat_pilot`, `hat_firefighter`, `hat_hardhat`), job and statement outfits (`boss`, `doctor`, `firefighter`, `pilot`, `police`, `security`, `prisoner`, `farmer`, `labour`, `swimwear`, jackets, skirts, boots).
- **Defaults:**
  - `male`: `hair_m_01`, `top_casual_01`, `bottom_casual_01`, `shoes_sneakers`, `topColor` blue, `bottomColor` navy.
  - `female`: `hair_f_01`, `top_casual_01`, `bottom_casual_01`, `shoes_sneakers`, `topColor` red, `bottomColor` navy.

### Wire Format (`PERSONA_VERSION = "4"`)

- Format: `"4"` + body (`m`/`f`) + 5 single-digit base-36 traits + 7 × 2-digit base-36 slot indices = **21 characters**.
- Existing fallback paths (`hello` → `defaultPersona`, localStorage → random free persona, `PUT /api/persona` → 400) already reject earlier versions cleanly without legacy readers.

### Migration (`server/migrations/016_pack_persona.sql`)

- Delete old persona item rows from `inventory` (matching legacy prefixes `hair_%`, `beard_%`, `hat_%`, `glasses_%`, `top_%`, `bottom_%`, `shoes_%`, `gloves_%`).
- `DELETE FROM personas;` so clients save fresh v4 personas.

## Client Renderer & Performance (`client/src/render/persona/`)

### `kit.ts` (`PersonaKit`)

- `createPersonaKit(quality)` takes `Pick<QualityProfile, "packAtlas" | "anisotropy">` (from `selectQuality(deviceTraits())` in `client/src/main.ts`) and loads `loadPackAtlas("characters", quality)` — sharing the exact cached `Texture` instance with `crowdMaterial` (zero extra texture download or GPU upload).
- Remove `skins()`, `skinRow()`, `itemSkin()`, `FACE_KINDS`, and `client/src/render/persona/skinTint.ts`.
- **Brightness compensation:** divide linear tint RGB by `ZONE_NEUTRAL` (`new Color().setRGB(0.8, 0.8, 0.8, SRGBColorSpace).r`, matching `client/src/render/models/crowdMaterial.ts`) on `skin` and `tint` materials so swatches match rendered colour and match crowd figures.
- Set `flatShading: true` on pack persona materials to match `crowdMaterial`.
- **Material tint lookup (`meshTint(kind, slot, persona)`):**
  - `"skin"` → `SKIN_TONES[persona.skin]`
  - `"tint"` → `HAIR_COLORS[hairColor]` (`hair`), `HAIR_COLORS[beardColor]` (`beard`), `CLOTHING_COLORS[topColor]` (`top`), `CLOTHING_COLORS[bottomColor]` (`bottom`)
  - `"detail"` → untinted (`#ffffff`)

### `figure.ts` (`PersonaFigure`)

- Drop `faceKeys`, `setKeys`, `body.face`, and `fist_r` / `cheer` morph calls.
- `shown(slot)`: skips `bottom` and `shoes` at `cab` detail; also skips `hair` whenever the worn `hat` has `hidesHair: true`.
- Attaches every mesh of every worn piece bound to `body.skeleton` via `skeletonFor`, applying `meshTint` per sub-mesh material (`skin`, `tint`, `detail`).

### `pose.ts` (`Rig`)

- Keeps the existing 18-bone pose math (`STANDING`, seated steering-wheel two-bone IK, `look()` neck/head yaw, `celebrate()` arm raise). Verify `SINK` and seat offset against pack seated captures.

### `rivals.ts` (`RivalDrivers`)

- Keep `RIVAL_SLOTS = ["hair", "hat", "top"]` plus `body` (head/neck).
- Split baked geometries into up to 3 tint buckets per file:
  - `skin`: tinted by `SKIN_TONES[persona.skin]` (covers both `body` head/neck and bare arms/hands on `top`).
  - `tint`: tinted by `hairColor` or `topColor`.
  - `detail`: untinted `#ffffff` (covers eyes, hats, badges, stripes).
- Use a shared textured `MeshStandardMaterial` bound to `pack_characters` (already loaded for crowds) with `flatShading: true` and `ZONE_NEUTRAL` brightness compensation for tinted layers, so rival hats, badges, and faces render crisply with zero extra texture download and draw calls still bounded solely by catalogue size, never player count.

### `badge.ts` & `stage.ts`

- Verify head framing (`EYE`, `LOOK`) and lighting on pack heads; no structural changes expected.

## Persona Editor UI (`client/src/game/personaEditor.ts`, `client/src/ui/personaEditor.ts`)

- **Tabs (6):** `Body`, `Hair`, `Top`, `Bottom`, `Shoes`, `Extras` (`Face` tab removed).
- **Per-tab contents:**
  - `Body`: `Body A` / `Body B` (`male` / `female`) + Skin tone swatches (`SKIN_TONES`).
  - `Hair`: Hair style grid (22) + Hair colour swatches (`HAIR_COLORS`); on Male body also Beard style grid (6 + `None`) + Beard colour swatches (`HAIR_COLORS`, shown while a beard is worn).
  - `Top`: Top style grid + Top colour swatches (`CLOTHING_COLORS`).
  - `Bottom`: Bottom style grid + Bottom colour swatches (`CLOTHING_COLORS`).
  - `Shoes`: Shoe style grid (pack-native colours, no colour row).
  - `Extras`: Hat (+ `None`) and Glasses (+ `None`).
- Remove the per-item colour dot (`item.color` no longer exists); keep the lock + cabcoin price badge and the try-on + buy footer flow intact.

## Budgets & Legacy Cleanup

### `tools/art/budgets.json`

- Update the `character kit` group (`onDemand: true`):
  - Remove `character gloves`.
  - Update `materials` (`body`: `["skin", "detail"]`, etc.) and `trisPerRoot` caps to pack counts: `body` ≤ 600, `hair` ≤ 950, `hat` ≤ 950, `glasses` ≤ 300, `beard` ≤ 260, `top` ≤ 1400, `bottom` ≤ 1050, `shoes` ≤ 400.
  - Raise `character kit` `maxBytes` to fit the full pack catalogue (measured after quantization + ~10% headroom; loaded on demand).

### Delete Legacy Tripo Persona Assets & Code

- Replace old persona GLBs in `client/public/models/` with pack outputs; delete `gloves_*.glb`.
- Delete `client/public/textures/character_kit-*.ktx2` and `client/public/textures/character_jackets-*.ktx2`.
- Delete `shared/src/skins.json`, `client/src/render/persona/skinTint.ts`, `tools/art/skins.py`, `tools/art/skinCells.ts`, `tools/art/skinCells.test.ts`, `tools/art/skinEncode.ts`, `tools/art/skinSheet.ts`, `tools/art/skinSheet.test.ts`, `tools/art/source/character_jackets.*`, and `checkSkins` from `tools/art/check.ts`.
- Delete Tripo character fit/standin scripts (`tools/art/fit.py`, `tools/art/fit_core.py`, `tools/art/fit_sheet.py`, `tools/art/fit_test.py`, `tools/art/placements.json`, `tools/art/intake_kit.py`, `tools/art/intake_standin.py`) and remove their scripts from `package.json` (updating `npm test` to drop `fit_test.py`).
- **Keep** `tools/art/intake.py`, `tools/art/intake_core.py`, and `tools/art/intake_test.py` (used by `pack_crowd.py` and `pack_persona.py`).

## Implementation Phases & Verification

1. **Phase 1 — Art pipeline (`tools/art/pack_persona.py`):** Build all GLBs, inspect contact sheets (individual pieces, cross-mix waist/neck/ankle seams standing and seated, hair × hat clearance), tune seam plugs / `hidesHair` / deduplication, update `tools/art/budgets.json`, pass `npm run art:check`.
2. **Phase 2 — Data, protocol & migration (`shared/`, `server/`):** Rewrite `shared/src/persona.ts` to v4, add `server/migrations/016_pack_persona.sql`, update `shared` and `server` tests.
3. **Phase 3 — Client renderer & editor (`client/`):** Update `kit.ts`, `figure.ts`, `rivals.ts`, `main.ts`, `personaEditor.ts`, `ui/personaEditor.ts`, and client tests; remove legacy skins, textures, and fit scripts.
4. **Phase 4 — Verification & docs:**
   - Run `npm run art:check`, `npm run typecheck`, `npm run lint`, and `npm test` (or `npm run remote:gate`).
   - Visual verification via remote headless capture (`npm run remote:capture` / `tools/remote/stack.sh`): garage preview, persona editor, HUD badge, seated driver in cab, and rival drivers on a London street.
   - Update docs: `[[Persona]]`, `[[Vehicles and Characters]]`, `[[Model Delivery]]`, `[[Tripo Queue]]`, `[[Protocol]]`, `[[Server]]`, `[[pack-swap]]`.

## Left to the Builder & Open Details

- Exact curated player-facing names and cabcoin prices for the pack styles.
- Exact deduplicated `bottom` and `shoes` manifest entries after automated geometry + `detail` hashing in `pack_persona.py`.
- Whether long coats (`Doctor`, `Firefighter`, `Boss`, `Casual_Jacket`) read better with a short proud hem (~5 cm below `Z_WAIST`) or a clean waist-length cut, judged from the Phase 1 cross-mix contact sheet.
- Exact `character kit` `maxBytes` cap measured after quantization.
