# T2 — PNG dimension check (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t2`, branch `ads-t2`, base `16ca3a069d42f71b689cd08285e87d33cb73bc3e`. Read `market-common.md` first.

## Build `server/src/ads/png.ts`

```ts
export function pngDimensions(bytes: Uint8Array): { width: number; height: number } | null;
```

Return null unless ALL hold, in this order:

1. `bytes.length >= 57` (8 signature + 25 IHDR chunk + 12 IEND chunk + at least 12 for one more chunk).
2. Bytes 0–7 equal `89 50 4E 47 0D 0A 1A 0A`.
3. Bytes 8–11 (big-endian uint32) equal 13, bytes 12–15 are ASCII `IHDR`.
4. Width = BE uint32 at 16, height = BE uint32 at 20; both between 1 and 16384 inclusive.
5. The last 12 bytes are `00 00 00 00 49 45 4E 44 AE 42 60 82` (an empty IEND chunk with its fixed CRC).
   Otherwise return `{ width, height }`. Read with `DataView` over the given view (respect `byteOffset`, Buffers are views into a pool).

## Tests `server/src/ads/png.test.ts`

Make real PNGs with `pngjs` (`PNG.sync.write(new PNG({ width, height }))`, already installed). Cases: real 2048×512 → dims; real 1×1; Buffer slice with non-zero byteOffset; empty; wrong signature; JPEG header bytes; IHDR length ≠ 13; chunk type not IHDR; width 0; width 16385; truncated (last 12 bytes not IEND); exactly 56 bytes. Then break each rule once and note the red test.

## Fence

`server/src/ads/png.ts`, `server/src/ads/png.test.ts` only.

## Done check

`timeout 600 npx vitest run --project server server/src/ads/png.test.ts`, `timeout 600 npx tsc -p server --noEmit`, `timeout 600 npx eslint server/src/ads` — exit 0.
