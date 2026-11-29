# D — district maps from mapgen

Generate three London district maps as normal city data files.

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties-districts`, branch `parties-districts`, base `6e74f6dc84a0ef0e1a989849e60dce1a3c5ce5a6`. First confirm `git log -1` shows that SHA. Work only there, with absolute paths, even if a system note names another directory.
- Do NOT commit. The lead commits.

## Read first

- Spec: `docs/superpowers/specs/2026-11-26-private-parties-design.md`, section "Districts". Ledger pitfalls: `docs/superpowers/ledger/parties.md`.
- `docs/architecture/City Pipeline.md`, `tools/mapgen/*.ts` (`cities.ts`, `index.ts`, `validate.ts`, `perimeter.ts`), `shared/src/city.ts`.

## Deliver

1. Add three `CityConfig` entries to `tools/mapgen/cities.ts`, with these exact ids:
   - `london-westminster`: Westminster & the Eye. Big Ben, Westminster Abbey, Parliament Square, London Eye, Churchill War Rooms, Downing Street.
   - `london-covent-garden`: Covent Garden & the Strand. Covent Garden Market, Royal Opera House, Somerset House, London Transport Museum, Charing Cross.
   - `london-soho`: Soho & Piccadilly. Piccadilly Circus, Leicester Square, Chinatown, Trafalgar Square, National Gallery, St Martin-in-the-Fields.
     Add an optional `parent?: string` field to `CityConfig`, set to `"london"` for each. Each bbox sits inside London's bbox and is roughly 0.8–1 km on a side. Districts may overlap. `featuredLandmarks` is London's list filtered to those inside the box. Keep `expectWater` and `verticalScale` correct for each box: Westminster touches the Thames, so check the other two.
2. Generate each with `npm run mapgen -- <id>`. It calls the Overpass API and an elevation service. Find their hosts in `tools/mapgen/overpass.ts` / `elevation.ts`. If the sandbox blocks the network, rerun that one command with the sandbox disabled. Be polite to Overpass: one district at a time.
3. Each must pass mapgen's own validation (`validate.ts`). If a threshold can't hold for a district (for example a minimum landmark count), stop and report the numbers. Don't relax thresholds on your own.
4. Prove each file loads in the game: add a server test that loads each district JSON through `createCityRuntime` (`server/src/game/simulation.ts`), for example next to an existing city-loading test. Assert one real property per district: at least one drop-off landmark and the spawn points inside the bounds. Do not test the catalog itself.
5. Do not regenerate `shared/data/london.json`.

## Fence

`tools/mapgen/**`, new `shared/data/london-*.json` files, and one new or extended server test file. Nothing in `shared/src` (another worker owns the city id list).

## Done check (foreground, `timeout 600`, at most 3 fix attempts)

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties-districts
timeout 600 npx tsc -p tools --noEmit
timeout 600 npx vitest run --project server <your test file>
timeout 600 ./node_modules/.bin/eslint tools
timeout 600 ./node_modules/.bin/prettier --check tools
```

Prefix npm with `npm_config_cache=$TMPDIR/npm-cache`. `tsx` can't open its IPC pipe in the sandbox, so run mapgen unsandboxed.

## Report

For each district: bbox, size in metres, file size, and the counts of roads, buildings, landmarks (with names), spawn points and props, plus whether it has water. Also list your files, test results, and the pitfall lines (ok / n/a).
