# T4 · Water colour (Fidelity Plan 6.2, Environment T11)

Workspace: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/wl-water`, branch `wl-water`. Base SHA is in your prompt.

Read first: `docs/superpowers/ledger/briefs/wl-common.md`, `client/src/render/textures.ts` (`waterTexture`, lines 28–49), `client/src/render/terrainGeometry.ts` lines 15–30, `client/src/render/cityView.ts` around line 341 (`waterMaterial`).

## Change 1 · `waterTexture()` in `client/src/render/textures.ts`

Keep `swell`, `wave`, `crest`, the size, the repeat and the return. Replace the `shade` line and the three channel lines with a ramp between two colours plus a white crest:

```ts
const body = Math.max(0, Math.min(1, 0.5 + swell * 0.32 + wave * 0.12));
const foam = Math.min(1, crest * 0.85);
const i = (y * size + x) * 4;
pixels.data[i] = (TROUGH[0] + (SWELL[0] - TROUGH[0]) * body) * (1 - foam) + CREST[0] * foam;
pixels.data[i + 1] = (TROUGH[1] + (SWELL[1] - TROUGH[1]) * body) * (1 - foam) + CREST[1] * foam;
pixels.data[i + 2] = (TROUGH[2] + (SWELL[2] - TROUGH[2]) * body) * (1 - foam) + CREST[2] * foam;
```

with module constants next to the function:

```ts
const TROUGH = [0x1d, 0x7f, 0xd8] as const;
const SWELL = [0x3f, 0xa9, 0xf5] as const;
const CREST = [0xea, 0xf6, 0xff] as const;
```

Write the three channel lines as a loop over the channel index if the linter objects to the repetition.

## Change 2 · terrain water node colour

In `client/src/render/terrainGeometry.ts` the water node colour is `#2E7FB8` (near line 22). Change it to `#2A8CE0`. Leave `BANK_COLOR` alone.

## Change 3 · nothing else

Do not touch `waterMaterial`, roughness, the environment map or any other colour. If `rg -n "37 \+ shade|2E7FB8|2e7fb8" client shared tools --glob '!node_modules'` shows another copy of either colour, report it; do not change it.

## Tests

`rg -n "waterTexture|2E7FB8|2e7fb8" client/src --glob '*.test.ts'` first. Update any test that pins the old values to the new ones. Do not add a test for the colours (constants). The client vitest environment is `node`: if `waterTexture` is not testable there today, add no test.

## Fence

`client/src/render/textures.ts`, `client/src/render/terrainGeometry.ts`, and a test file only if it pins the old value.

## Done check

```sh
timeout 600 npx vitest run --project client client/src/render/terrainGeometry.test.ts
timeout 600 npm run typecheck
timeout 600 npm run lint
```

No browser work in this task: the lead captures the water with the other waterfront work. Report in the common template; "Triangles added" is 0.
