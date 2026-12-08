# T3 — music cache (IndexedDB)

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

## Goal

Replace the stub bodies in `client/src/audio/musicCache.ts` and add `client/src/audio/musicCache.test.ts`. Keep the exported names and signatures exactly as in the stub:

```ts
export const MUSIC_DB_NAME = "poki_ignore_taxiworld_music";
export function cachedMusic(url: string, fetcher: typeof fetch = fetch): Promise<Blob | undefined>;
export function pruneMusicCache(keep: readonly string[]): Promise<void>;
```

Reference implementation for the IndexedDB parts: `client/src/play/packCache.ts` (`openDatabase`, `readIdb`, `writeIdb`) and its test harness `client/src/play/packCache.test.ts` (`createFakeIndexedDb`). Write the same patterns in `musicCache.ts`; do not import from or change `packCache.ts`. No dependencies (no `fake-indexeddb`).

## Rules

- Database `MUSIC_DB_NAME`, version 1, one object store `"clips"`, keyed by the URL string exactly as passed, values are `Blob`.
- `cachedMusic(url)`:
  1. In-flight dedupe: a second call for the same URL while the first is pending returns the same promise. Once settled, the entry is removed (a later call reads IndexedDB again).
  2. Read the store. A `Blob` hit → return it; never call `fetcher`.
  3. Miss (or a read error, or a stored value that is not a `Blob`) → `await fetcher(url)`. `response.ok` → `await response.blob()`, write it to the store best-effort (do not await the write before returning; a write failure is swallowed), return the blob. Not ok, or `fetcher` throws, or `blob()` throws → return `undefined`. Never throw.
  4. `indexedDB` undefined, or `open` errors or throws → behave as an always-miss: fetch every time, no writes, no throw.
- `pruneMusicCache(keep)`: delete every key in the store that is not in `keep`. Database unavailable → resolve without throwing. Errors inside are swallowed.
- The database handle is opened once and reused; on `onversionchange` close it and forget it (as `packCache.ts` does).

## Tests (`musicCache.test.ts`)

Use a fake IndexedDB in the style of `createFakeIndexedDb` in `packCache.test.ts`, stubbed with `vi.stubGlobal`, and a fake `fetcher`. Reset module state between tests with `vi.resetModules()` and a dynamic import (the handle is module-level). Cases:

- hit returns the stored blob without fetching;
- miss fetches, returns the blob, and a later call hits the store;
- two concurrent calls fetch once;
- fetch not ok → `undefined`, nothing stored;
- fetch throws → `undefined`;
- without `indexedDB` → fetches each time, no throw;
- `open` error → fetches, no throw;
- prune deletes keys not kept, keeps the rest;
- prune without `indexedDB` resolves.

## Fence

`client/src/audio/musicCache.ts`, `client/src/audio/musicCache.test.ts`. Nothing else.

## Done check

```sh
cd <worktree>
timeout 600 npx vitest run --project client client/src/audio/musicCache.test.ts
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/audio/musicCache.ts client/src/audio/musicCache.test.ts
npx prettier --check client/src/audio/musicCache.ts client/src/audio/musicCache.test.ts
```

Fix until all pass, at most 3 attempts per failure.
