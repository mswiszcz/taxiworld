---
title: Instant Load
tags:
  - architecture
  - performance
---

# Instant Load Architecture

Taxiworld eliminates runtime procedural city generation stalls by pre-baking event-invariant city geometry into versioned binary packs (`.twcity`), caching them locally in IndexedDB, preloading them during Garage/lobby idle time, and removing serial boot, shader, font, and WebSocket waterfalls.

## Binary City Packs (`.twcity`)

- **Shared contract:** `shared/src/cityPack.ts` defines `CITY_PACK_MAGIC`, `CITY_PACK_VERSION`, `CITY_PACK_QUALITIES` (`desktop`, `phone`, `low`), and `cityPackFilename()`.
- **Offline baker & unpacker:** `client/src/render/cityPack.ts` (`bakeCityPack`, `unpackCityPack`, `buildBatchedLayer`, `riverMaskTexture`) runs the full `buildCityGeometry`, `placeStreetLife`, `waterfrontProps`, `buildTerrainGeometry`, `groundOcclusionGeometry`, `blocksGeometry`, `riverTerrainMask`, `riverPath`, `planLandmarks`, and `partitionByChunk` passes offline:
  - Building chunks are deduplicated/indexed and quantized (`Uint16` normalized position per uniform chunk AABB, `Int8` normalized normal, `Uint8` normalized color, `Uint8` `wallSurface`, facade palette index) — preserving full geometry and shading fidelity at ~3× smaller VRAM.
  - Ground layers are pre-partitioned into chunk geometries ready for direct `BatchedMesh` insertion (`buildBatchedLayer`).
  - Daily `CityEvents` (`protest`, `collapse`, `roadworks`) remain dynamic: `CityView` filters pre-baked `streetItems` via `ShutZones(events)` and renders closures/event dressing overlays on top.
- **CLI:** `npm run citybake` (`tools/citybake/index.ts`) generates `.br` and `.gz` packs under `shared/data/.baked/` for `PACK_LEVEL_IDS` (`london`, `school`, and `COMPACT_PACK_DISTRICTS`: `london-westminster`, cropped via `districtVisualCity()` with `DISTRICT_PACK_MARGIN = 150 m` into `4.15–5.91 MB` `.br` packs), keyed by the base city JSON's SHA-256 ETag hash. `packLevelId()` routes `london-westminster` to its dedicated compact pack while the other London districts (`london-covent-garden`, `london-soho`) reuse `london`'s `.twcity` pack.

## Server Delivery & HTTP Caching

- `CityStore.pack()` (`server/src/cities/cityStore.ts`) reads `.baked/*.twcity.{br,gz}`.
- `GET /api/cities/:id/pack/:quality` (`server/src/http/public.ts`) negotiates `br`/`gzip`, supports `If-None-Match` (`304`), and serves `Cache-Control: public, max-age=31536000, immutable` when `?v=<hash>` matches.
- `fastifyStatic` (`server/src/app.ts`) serves pre-compressed assets (`preCompressed: true`) with immutable caching on `/assets/` and `no-cache` on `index.html`.

## Client Caching, Speculative Preloading & Waterfall Removal

- **Music cache:** `client/src/audio/musicCache.ts` keeps the song and sting clips in IndexedDB (`poki_ignore_taxiworld_music`), excluded from Poki cloud sync like the city packs. Music loads in two stages: the stings and panic loop when the landing screen is shown, decoded after the first gesture, and the shift songs once a match or lesson has loaded its level. Nothing loads before the first frame ([[Client#Music]]).
- **IndexedDB pack cache:** `client/src/play/packCache.ts` caches `.twcity` `ArrayBuffer`s in IndexedDB (`taxiworld-city-packs`) + an in-memory LRU, unpacking fresh `BufferGeometry` views per match (`~0.5–3 ms`).
- **Garage & lobby preloading:** `client/src/play/preloader.ts` (`prefetchLevel`, `loadDayEvents`) silently warms city JSON, `.twcity` pack, daily events, KTX2 textures, models, and facade tiles while idle in the Garage (`client/src/main.ts`) or `PartySession`.
- **Single-car Garage preview:** `GaragePreview` (`client/src/render/garagePreview.ts`) loads only the selected car GLB via `loadModelFile()` (`client/src/render/models/library.ts`) instead of blocking on all 24 `MODEL_FILES`.
- **Non-blocking boot & parallel WebSocket:** `boot()` (`client/src/main.ts`) renders landing without waiting on `/api/me`; `Match.start()` (`client/src/play/match.ts`) opens the WebSocket as soon as `dayEvents` resolves and buffers incoming messages until `scene.warm()` finishes.
- **Fonts, KTX2 & shaders:** `client/index.html` preloads `lilita-one-latin.woff2`; `LevelScene.warm()` (`client/src/play/levelScene.ts`) prepares word/plate textures without blocking entry; `client/src/render/ktx2.ts` scales worker concurrency (up to 6) with idle teardown (`scheduleKtx2Release`); `facadeMaterial` (`client/src/render/facadeAtlas.ts`) folds `uHazeEnabled` into one shared shader program and custom `onBeforeCompile` materials define explicit `customProgramCacheKey`s.
- **Faster procedural fallback:** `SpatialGrid` and `FootprintIndex` (`client/src/render/cityMath.ts`) use packed integer keys and AABB pre-filtering for unbaked dev runs, `citybake`, and city tests.
