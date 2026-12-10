---
title: London Startup and Frame Rate
date: 2026-12-08
tags:
  - architecture
  - performance
status: archived
---

# London startup and frame rate

For production-build driving measurements under Chromebook-class CPU and network constraints, see [[Chromebook Performance]].

**Fix the water-height calculation first.** A London Drive entry took **18.77 seconds** from click to loading-screen removal even though the game reported **40 ms**. During that entry the browser recorded a **15.55-second main-thread task**. An independent replay of one part of fauna setup took **15.66 seconds**. Returning the same cached height for birds on the same body of water reduced that calculation to **0.21 seconds**, with identical values for every bird.

This gives the team a first change with a measured cost and an exact correctness test. **100× faster loading and 10× higher displayed FPS remain unproven.** They also have different limiting factors. At the observed warm-entry baseline, 100× requires **188 ms** from Drive to reveal. After reveal, the same desktop already produced animation callbacks about every 16.7 ms. Optimizing water heights can address the freeze without increasing steady driving FPS.

## Water-height fix validation

Each `CityView` now caches the terrain-derived height by polygon identity. The scene's water lookup, landmarks, and fauna can reuse the same height. A new scene gets its own cache with its terrain and fallback. Each consumer still applies its own water lift.

The local Chrome A/B used production builds of `20bcb0b4` and the patch with identical temporary timing probes, a 13.05-second landing dwell, the baked London desktop pack, and a 1280 × 577 drawing buffer. The homelab was unreachable. The London event day was December 8, 2026. Each build used a separate local origin and the same running development backend, so live match state could differ.

| Browser measurement                               | Baseline | Patched |
| ------------------------------------------------- | -------: | ------: |
| Drive click to loading-screen removal             |  15.00 s |  0.65 s |
| Longest post-click main-thread task before reveal |  13.63 s |  0.23 s |
| Water-bird placement and height assignment        |  13.39 s |  5.7 ms |

Both pairs produced 222 birds across two bodies of water. The complete ordered placement records, including heights and motion parameters, produced the same SHA-256 digest in all four entries.

The second pair held W and A after reveal and captured the first rendered frame where the cab's yaw changed by more than 0.02 radians with steering input active. Drive click to that frame fell from **15.79 s to 3.56 s**. The second animation callback after that render arrived at 15.82 s and 4.14 s, respectively. This is a browser paint opportunity. The browser probe did not measure physical display presentation. Click to reveal in the second pair was 14.67 s and 2.54 s. The longest pre-reveal task fell from 14.12 s to 0.89 s. Sustained driving frame rate remains unmeasured.

## Evidence and limits

Source baseline was local main at `582d450a`. Browser observations used the existing local Vite development server, London desktop, 1280 × 577 drawing buffer, Chrome on Apple M3 Pro via ANGLE Metal. The shared checkout was live and advanced during research. Treat the runs as diagnostic observations. Release measurements need an isolated, pinned build. The configured remote GPU stack returned 75 during SSH host verification before startup.

| Measurement                                                      |                                                                                Result | Interpretation                                                                                                                                            |
| ---------------------------------------------------------------- | ------------------------------------------------------------------------------------: | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| First observed guest Drive, after about 17 s on the landing page |                                                    18,767 ms click to overlay removal | Both baked pack and standby scene hit. The number excludes time already spent prefetching. Actual first steering response was not timed.                  |
| Main thread in that entry                                        |          15,547 ms longest observed post-click task, 15,566 ms animation callback gap | The browser could not animate the loading screen or handle input throughout that task.                                                                    |
| Standby scene work reported by the game                          |                             454 ms city view, 1,720 ms compile, 1,800 ms first render | Pre-click work can freeze the menu too. The warm-up render timer measures wall time around submission.                                                    |
| Reload and second Drive                                          |                    14,298 ms main-thread task after click, 18 ms reported match total | Replicates the stall on a repeat visit. This run subsequently showed “Waiting for the dispatcher”. Exclude it from successful reveal and FPS statistics.  |
| First entry after reveal, stationary gameplay                    |  410 animation callbacks over about 6.8 s, median and p95 interval both 17 ms rounded | About 60 callbacks/s in this short stationary sample. Frame presentation, sustained driving, congested scenes and low-end devices still need measurement. |
| One post-reveal GPU sample                                       | 3.19 ms scene, 1.75 ms bloom, 1.67 ms output, 242 calls and 1.43M submitted triangles | Instantaneous dev counters. These cannot establish a typical GPU frame time or a driving bottleneck.                                                      |

### Why the birds stall entry

In `client/src/render/fauna/fauna.ts`, the constructor maps each result of `waterBirds` to a height by calling `options.waterLevel(city.areas[bird.water].polygon)`. In `terrainGeometry.ts`, `waterSurfaceLevel` visits terrain nodes inside that polygon and takes the minimum. The input is constant for every bird on that water body. The larger Thames polygon makes repetition expensive.

The standalone comparison used Node 24.22.2 on the same M3 Pro, the local London JSON with flat bridges demoted, the real collision tests, desktop fauna density and decoded terrain heights. It generated **222 birds on two polygons**. One pass calculated each height independently. The next pass kept a map keyed by water-area index for the same birds. All 222 results matched with `Object.is`. This was a single paired microbenchmark, about **74× for the height calculation alone**. Browser long-task timings and the microbenchmark agree in scale. A browser A/B with the fix will establish how much time it removes from actual entry.

**Recommended ownership.** Memoize the exact `waterSurfaceLevel` result per polygon on the `CityView` surface, scoped to that scene's terrain and fallback water level. Its consumers include `waterSurface.ts`, landmarks and fauna. The existing `LevelScene` water-surface construction already asks for water-area heights before fauna starts. Reusing these results could avoid even the two scans measured in the isolated comparison. Preserve the existing fallback, water lift, placement order, seeds, IDs, motions and number of animals. Test a river, two distinct water levels, a polygon with no interior grid node, and entering another city. Verify the same heights and paddler transforms through both standby and fresh scene entry.

### The next startup costs

Seven iterations in one Node process used fresh London objects and no daily events. Pack timing starts with the decompressed bytes in memory. Device differences, garbage collection, event overlays and warm caches affect these figures.

| Current operation                                      | Observed range | Next experiment                                                                                                                                                                        |
| ------------------------------------------------------ | -------------: | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Construct collision world and prime building lookup    |     327–419 ms | Profile the constructor by subsystem. Bake or reuse immutable spatial indexes at full precision where they dominate. Keep event-specific obstacles and per-match broken props correct. |
| Compute coin sites                                     |       32–41 ms | Reuse the existing city/world cache. Measure misses separately before changing placement.                                                                                              |
| Construct road graph with real collision/water queries |     126–134 ms | Reuse the graph and drop-offs only for an equivalent obstruction state. Compare graph connectivity, snapping and route outputs at closures and bridges.                                |
| Resolve drop-offs                                      |        6–10 ms | Prepare alongside the graph with identical lookup and tie ordering.                                                                                                                    |
| Unpack full desktop v6 geometry                        |       16–46 ms | Profile facade-palette expansion, placement allocation and batch assembly separately. The source comment's sub-millisecond estimate understates this sample.                           |

`Match.start` records `matchTotalMs` before draining socket messages, creating fauna, building the road graph, setting up drop-offs, waiting for a drivable cab and waiting for paint. Add marks at those boundaries and on the first presented response to a legal input. Measure navigation-to-drive and garage input latency alongside click-to-drive. Moving a long task into an idle callback can still block the menu for its entire duration. Split or move measured pure CPU work off the main thread if reuse and baking leave long tasks. Keep the existing reveal and connection gates. [Browser long-task scheduling](https://web.dev/articles/optimize-long-tasks)

### Cold loading has a bandwidth floor

These are measured local v6 full-London pack sizes in decimal MB. The files match the London JSON hash `Jhwv166zoo0KxnNh1HSi7c`. The desktop HTTP endpoint also returned the matching Brotli length. Cold transfer times below assume a sustained 25 Mbit/s and exclude latency, JSON, art, decompression and rendering.

| Existing profile |   Brotli |     Gzip |   Decoded | Brotli transfer floor |
| ---------------- | -------: | -------: | --------: | --------------------: |
| Desktop          | 21.95 MB | 29.52 MB | 112.26 MB |                7.03 s |
| Phone            | 19.11 MB | 25.80 MB |  96.12 MB |                6.11 s |
| Low              | 16.30 MB | 22.39 MB |  82.83 MB |                5.22 s |

A 188 ms cold-load budget on that link carries at most **0.59 MB total**, before latency. It cannot deliver today's full desktop pack. Use separate targets for cold navigation, immediate Drive and repeat Drive. London already has pre-baking, Brotli, versioned HTTP caching, IndexedDB, garage prefetch, parallel socket setup and real scene warm-up. The remaining delivery work is measurable:

1. At `play/packCache.ts`, trace network, persistent and memory hits. A successful unpack submits the full buffer to IndexedDB even on a cache hit. Skip redundant writes per validated version, retaining retry after failed writes and independent geometry ownership across scene disposal. Measure clone time, peak memory and next-visit load.
2. At `play/preloader.ts` and `play/levelScene.ts`, trace overlapping preload and immediate Drive. Share immutable preparation where both subscribers currently unpack or construct the same data. Prevent stale work from replacing an active city when the player changes mode, map or day.
3. If network dominates cold navigation, inspect bytes by pack layer and model dependency, then try reversible lossless encodings. Validate decoded attributes and indices exactly. Consider independently addressed sections only if every object, shadow caster, route and collision input required for the first frame and subsequent travel is guaranteed ready. Include rapid turns, camera switches and slow connections. If that guarantee fails, keep full readiness and report the bandwidth limit.

## Increasing sustained FPS

**Start with a slow driving trace.** At 60 Hz a 10× displayed-FPS gain is possible only from a baseline at or below 6 FPS. For example, 6→60 FPS requires frame intervals to fall from 167 ms to 16.7 ms. The stationary desktop sample was already near that refresh ceiling. For refresh-limited scenes, report CPU/GPU milliseconds of headroom and missed frames separately. A 10× reduction in one pass cannot establish 10× more presented frames. [Browser rendering cadence](https://developer.mozilla.org/en-US/docs/Web/API/Window/requestAnimationFrame)

| If the driving trace is dominated by…          | Experiment at the owning code                                                                                                                                                                                                                                                                                                                     | Correctness condition                                                                                                                                                                                                     |
| ---------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Main-thread batch traversal or draw submission | Profile `StreetLife` and Three r187 batch preparation for both the camera and shadow pass. Application-level grid reculling and disabled sorting already ship. Compare spatial batches with conservative bounds to the current large batches. Count extra draws and CPU time as well as saved instance visits.                                    | Exact same visible instances, animation state, transparent ordering, breakable props, ads and off-camera shadow casters.                                                                                                  |
| World updates, allocations or minimap          | Time `Match.render`, `WorldView.update`, fauna and the strip loop in `Minimap.drawGround`. Reuse temporary storage and cache identical terrain/map calculations before changing the drawing path.                                                                                                                                                 | Same actor transforms, minimap pixels, markers and update cadence. Keep simulation, prediction and input sampling intact.                                                                                                 |
| GPU scene or post passes                       | Use asynchronous per-pass GPU timings alongside CPU submission and presentation. Split the dominant pass for diagnosis. Try reducing identical state changes, redundant uploads or identical repeated calculations. Cache a shadow result only when every input affecting that result is identical, including light transform and moving casters. | Same resolution, sampling, materials, lighting, reflections, shadows, bloom and effects on every existing profile.                                                                                                        |
| First appearance of an effect or vehicle       | Trace first drive, boost, crash and pickup. `Stage.warm` and `LevelScene.warm` already prepare programs and render once. Identify missing variants or first GPU uploads, then warm those same resources within a measured scheduling budget.                                                                                                      | First-use visuals and feedback occur at the same gameplay instant. Check menu latency, initial memory pressure and warm-up duration. [Three.js renderer documentation](https://threejs.org/docs/pages/WebGLRenderer.html) |

The earlier [[Performance Report]] lists useful suspects, but multiplies estimated savings across overlapping work. Several proposed changes already shipped, including street-prop bucketing and bounded instance uploads. The project's historical crowd A/B dropped desktop calls from 241 to 205 while GPU time moved from 0.633 to 0.627 ms. Draw counts alone give a poor investment ranking. Exclude reduced draw distance, altered LOD, fewer objects, resolution scaling, substitute bloom, approximate shading and reduced update rates from this investigation. See [[Client]] and [[Instant Load]].

## Implementation order and release decision

1. **Instrument and fix water heights in one scoped iteration.** Pin the baseline commit and city day. Record a browser performance trace with the original code and the memoized surface. Compare click-to-reveal, first steering response, longest task and the complete ordered bird state. Retain the actual input-response and frame-presentation timestamps with the trace.
2. **Reprofile the remaining startup path.** On each device, run immediate Drive with empty browser storage, reload with warm disk caches, and Drive after a fixed landing dwell. Exercise same-session re-entry, party-map changes, school, stale/missing packs and reconnects. Verify the normal runs actually use a baked pack. The remote stack starts Vite directly, so bake packs inside a fresh stack before using it as a benchmark. Use a release build for acceptance. Record failed connections separately.
3. **Choose the FPS change from the slowest reproducible route.** Replay identical inputs, snapshots, seeds, day, traffic and camera through a dense junction, waterfront and crowded pickup, plus boost and crash effects. Compare each existing profile with itself at fixed resolution, refresh rate and power mode. Include a physical budget phone, integrated-GPU laptop and desktop. Collect presented FPS, p50/p95/p99 frame intervals, frames over budget, main-thread time, per-pass GPU time and peak memory. Repeat paired runs, record sample size and dispersion, and control for thermal throttling.
4. **Gate every change on fidelity and behavior.** Use same-renderer before/after captures and deterministic frame sequences, including shadows cast by objects outside the camera, rapid turns and every camera mode. Investigate every changed pixel against the same-build noise floor. Compare instance IDs, transforms, motion, collision contacts, fares, routes, scores, HUD, input response and authoritative replay state. The first actionable frame must already display the complete expected city. Check menu interaction and first-use hitches as well as loading.
5. **Publish ratios by scenario.** For the same workload and device, divide baseline duration by candidate duration for loading, and candidate presented FPS by baseline presented FPS for driving. Keep cold, warm and refresh-limited results distinct. Stop work on a proposed optimization when it fails parity or the measured critical path moves elsewhere.

The original investigation isolated the water-height calculation. The production-build browser follow-up is recorded above. A full driving benchmark, slow-device results and broader visual and gameplay parity checks remain outstanding. Those measurements determine which larger changes are justified.
