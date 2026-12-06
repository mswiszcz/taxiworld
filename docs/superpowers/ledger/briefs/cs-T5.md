# T5 — garage content: catalogue rows, decal designs, horn voices

Read first: `docs/superpowers/ledger/briefs/cs-common.md`, the spec's Contract section "New garage content (style kinds)" (ids, order, names, prices and values are exact), then `shared/src/cosmetics.ts`, `shared/src/cabBuild.ts`, `client/src/game/cabLook.ts`, `client/src/render/models/livery.ts`, the horn audio code (`rg HORN_VARIANTS client/src`), and how trails, roof signs and tints read their `value`.

## What to build

1. **Catalogue.** Append the twenty ids of the spec's table to the END of `COSMETIC_IDS` (after `rimsWire` and `spoilerWing`), in the table's order, and add their `COSMETICS` entries. Decal entries carry `cars: CAB_ONLY`. Nothing existing is reordered, renamed or removed.
2. **Decal designs.** Add `chevron`, `sweep`, `flag`, `finish`, `stars` to `DECAL_DESIGNS` in `cabLook.ts` and draw each in `livery.ts` in the style and resolution of the existing designs:
   - `chevron` (band): a row of chevrons along the band, no colour in the value (like `racing`; read how `racing` gets its colours and follow it).
   - `sweep` (stripe): one stripe that sweeps up from the front wheel arch to the rear roofline on each side.
   - `flag` (graphic): a Union Flag panel on each front door, in the flag's own red, white and blue; the value's colour is the white.
   - `finish` (graphic): a chequered finish-line panel on the rear quarter, chequers in the value's colour on the paint.
   - `stars` (graphic): a scatter of five-point stars of three sizes along each side, deterministic (no `Math.random` at draw time).
     Each must be recognisable at chase-camera distance and must not cover the windows, lights or plate. Check every place that parses a decal value (`design:colour` and bare `design`) accepts the new values, and that an unknown design still falls back as `cabLook.test.ts` pins.
3. **Horn voices.** Add `chime` and `tuk` to `HORN_VARIANTS` and implement each the way the existing voices are made (if they are synthesised, synthesise: `chime` = a short music-box phrase like an ice-cream van, original melody, not a known tune; `tuk` = two quick high nasal beeps. If the existing voices are audio files, stop and report instead of adding files).
4. **Everything else in the table is data only** (paints, roof signs, trails, tints): confirm each renders through the existing path by reading the consumer of its kind; no new code.
5. **Garage tabs.** Confirm the new items appear in the right garage tab through the existing kind → tab mapping. If a tab's grid breaks with the longer lists that is the visual pass's job; do not restyle.

## Rules

- `encodeBuild` stores an index per kind, at most 35 per kind: confirm no kind exceeds it and that the pinned literal build in `shared/src/cabBuild.test.ts` still passes unchanged. If it does not, you reordered something.
- A decal on a cab other than the Hackney Classic stays impossible (`fitsCar`).
- Tests (behaviour only): the look built from a build with each new decal value has that design and colour (`cabLook.test.ts` style); each new horn variant resolves instead of falling back to `classic`; a round trip through `encodeBuild`/`decodeBuild` keeps a new paint and a new decal. Livery drawing: one test per new design that it draws without throwing through the same seam the existing livery tests use (if livery has no test seam in node, do not invent a canvas mock; say so).
- Do not edit the lines `rimsWire`/`spoilerWing` or any `cars:` field of an existing item.

## Fence

`shared/src/cosmetics.ts` (append only), `shared/src/cosmetics.test.ts`, `shared/src/cabBuild.test.ts` (add only), `client/src/game/cabLook.ts` (+ test), `client/src/render/models/livery.ts` (+ test), the horn audio module and its test. Nothing else. `client/src/render/models/car.ts` belongs to task T1 (in parallel): if a new decal needs a change there, stop and report.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project shared
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client client/src/game client/src/render/models/livery.test.ts
```

All clean (the ledger's known-red GLB tests are outside this list). Fix until it passes, at most 3 attempts. Commit as "Add paints, signs, trails, horns, tints and decals to the garage".

## Amendments (builder check) — these override the text above where they differ

- `bandOf` in `client/src/game/cabLook.ts` (near line 90) maps every band value except `"racing"` to the stock checker, so `"chevron"` would render as a checker. Make it resolve band designs by name with the same unknown-value fallback as today. Test: "gives the chevron band its design".
- New designs are added to `DECAL_DESIGNS` and to `paintDecal` in `livery.ts` (near line 186).
- A horn voice needs an entry in `HORN_VARIANTS` and in `HORNS: Record<HornVariant, HornVoice>` in `client/src/audio/sound.ts` or wherever `rg "HORNS"` finds it (near line 23); the voices are synthesised. That file and its test are in your fence.
- `tools/art/budgets.json` and the cab render tests belong to task T1; do not touch them.
