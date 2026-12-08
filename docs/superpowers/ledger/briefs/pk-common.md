# Pack swap: common rules (every worker)

- Your workspace is the worktree named in your brief. Stay there even if a system note names another directory; those notes belong to the lead. Absolute paths only.
- First confirm `git log -1` shows your base SHA.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you.
- Report as soon as the done check passes. Commit on your branch BEFORE reporting. Do not push.
- `git commit` in a worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print `.env` files or env output.
- Stay in your fence. If you need a change outside it, stop and report what and why. Questions go to the lead only, never to another worker.
- Every search, loop and retry has an explicit bound.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- No new dependencies. No extra comments. No tests for constants, catalogs, JSON config or external libraries. Test behaviour: valid, edge and error cases. Spec descriptions ≤40 characters; context descriptions start with "when", "with" or "without". After your tests pass, break each new rule once and note which test went red.
- Your final reply is the report, under 3,000 characters, in this template:

```
SHA: <full sha>
Files: <list>
Scoped tests: <commands> → <results>
Art check: npm run art:check → <result, with your models' tris and bytes>
Visual: <paths of the renders/captures you looked at, and what you judged>
Mutation check: <rule → test that went red>
Pitfalls: <each pitfall below: ok / n/a / fixed>
Open questions: <none | list>
```

## Context (read before anything else)

- Ledger with the user's decisions and measured pack facts: `docs/superpowers/ledger/pack-swap.md`. The decisions are final; do not reopen them.
- Model pipeline rules: `docs/art/Model Delivery.md`, `docs/art/Art Direction.md` (section "Assets pipeline"; its look section is being replaced by the pack's look, ignore the chunky-toy rules). Budgets: `tools/art/budgets.json` (single source of every limit), checked by `npm run art:check` (`tools/art/check.ts`).
- The pack source is read-only, outside your worktree: `/Users/mswiszcz/Labs/Taxiworld/3dmodels/package/src/` (`FBX/Individual Assets/...`, `Blend/Assets.blend`, `Textures/T_SimpligonUniverse_*.png`). Never copy pack FBX/PNG/Blend files into the repo. Only derived GLB and KTX2 outputs go into `client/public/`.
- The FBX files reference their textures as `TextureNN.png` (and `.001` suffixes when imported twice): relink by the number, e.g. `Texture03` → `T_SimpligonUniverse_03_A.png`, `Texture02` → `T_SimpligonUniverse_02_A_01.png`. Use only the `_A` colour variant.
- Blender: `/Applications/Blender.app/Contents/MacOS/Blender --background --factory-startup --python <script> -- <args>`. It crashes inside the Bash sandbox (Metal GPU detection): run every Blender command with the sandbox off. Blender scripts live in `tools/art/` and are the source of truth; GLBs are committed build output. Reuse `tools/art/common.py` (`export`, `bake_vertex_ao`) instead of copying them.
- Atlas contract (already on your base, do not change): `client/src/render/packAtlas.ts` — `loadPackAtlas(set: "vehicles" | "characters" | "props", quality)` loads `textures/pack_<set>-<size>.ktx2`, size from `QualityProfile.packAtlas` (1024 desktop and phone, 512 low), sRGB, `flipY = false`, cached. Encode your set's atlas with `tools/art/ktx2.sh color-uastc <png> client/public/textures/pack_<set>-1024.ktx2 1024` and the same for 512. The client never reads a GLB's own texture: your layer's material must use the pack atlas as `map`.
- The renderer rebuilds colour from `material.color` and the atlas through the GLB's UVs; see the client files named in your brief.

## Pitfalls

- Never pin whole-city prop counts or exact defect counts in a test; assert rules on a small synthetic city.
- Any placement rule keyed on area or road kind must hold on `shared/data/school.json` (plazas and service roads only).
- Swatches in the pack atlas are flat colour squares; UVs that sit on a swatch edge bleed into the neighbour at 512 with mipmaps. Keep UVs at least 4 texels (at 4096) inside a swatch, or move them to the swatch centre.
- No geometry or art on surfaces the chase camera never sees.
- Judge models at full size from front, back and side, and in the game; change approach after two failed rounds.

## Visual check

Blender renders first (workbench, texture colour, front/back/side, 1600 px wide), saved to `$TMPDIR/pk-<task>/`. Then one in-game capture on the homelab box, following `docs/superpowers/ledger/briefs/remote-browser.md` (sandbox off; commit first; always `down` your stack; exit 75 = box unreachable, then report without the capture). Look at every image with the Read tool before you judge it.
