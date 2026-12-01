# cl-fix-bridges — review findings on bridge spans

Read `docs/superpowers/ledger/briefs/cl-common.md` first (base SHA in your prompt supersedes the one there). Task `fix-bridges`, ports 3167/5267. No browser needed unless you change visuals.

Review report: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/cl/review.md` — fix S2-2, S2-3 and S3-6 exactly as described there:

1. **S2-2**: `validateCity` (`tools/mapgen/validate.ts`) reports every `road.bridge` that is not inside any span from `bridgeSpans` (loops, T/stub groups, no outer ends), with road name/id. No silent fallback. Current four cities must still validate (Soho's existing "no water" error aside).
2. **S2-3**: the client lays out spans/rails with the same height sampler as physics (`terrain.heightAt`), e.g. expose it through `CitySurface` (`client/src/render/cityView.ts`); keep `surfaceHeight` only for pier/abutment ground bottoms. Visible rails == blocking rails.
3. **S3-6**: validation error when a bridge road strays from its span axis by more than its width (curved/L-shaped groups would become wide slabs). Must pass on current data; if it doesn't, report the case before changing anything.

Tests: one behaviour test per rule (unlinked bridge reported; client and physics rail layouts agree on a steep-abutment fixture; bent group reported). Break each once.

Fence: `shared/src/physics.ts` (bridgeSpans/guarded/span helpers only), `tools/mapgen/validate.ts` (+test), `client/src/render/cityGeometry.ts` (`buildBridges` only), `client/src/render/cityView.ts` (surface sampler), their tests, `docs/architecture/City Pipeline.md` (validation rules), `docs/architecture/Terrain and Physics.md` (bridge decks). Do not regenerate data.
