---
title: Test Suite
tags:
  - tooling
  - testing
---

# Test Suite

How the Vitest suite is split, how to run it locally, and what it costs. The full suite runs on the homelab box through the gate, see [[Remote Offload]].

## Projects

The root `vitest.config.ts` lists one project per workspace, plus `city`.

- `client` runs `client/src/**/*.test.ts` except `*.city.test.ts`. It never loads a whole city: tests use small synthetic cities, `shared/data/school.json`, or a London file only for a quick road pass (`roadSnap`, `junctionPatches`, `kerbside`, under 1 s each).
- `city` (`client/vitest.city.config.ts`) runs `client/src/**/*.city.test.ts`. These build whole real cities and take most of the suite's time:
  - `render/buildings/check.<city>.city.test.ts`, the building ratchets, one file per city. Each draws the streets once per profile and feeds both the defect check and the cross-profile check (I8). See [[City and Landmarks]].
  - `render/riverBank.city.test.ts` builds each river city's geometry once and shares it between its tests.
  - `render/roadSink.city.test.ts` builds London once. The build is about 94 % of that test.
  - `render/scatter.london.city.test.ts` scatters street life over the whole of London.

A new test that loads a whole city goes in a `*.city.test.ts` file.

## Running tests locally

- Outside CI, Vitest uses a quarter of the cores (`maxWorkers: "25%"`). With `CI` set, as in the gate, it uses its default.
- `npm run test:related -- <files>` runs only the test files that import the given source files (`vitest related --run`). Agents use it for local runs on the code they changed. The gate runs everything.
- A single city file: `npx vitest run --project city <file>`. London files take one to two minutes.

## Measurements

Full `vitest run` on the homelab box (12 cores, `CI=1`). Summed time is the sum of every file's duration.

| Run                          | Wall  | Summed | `client` | `city` |
| ---------------------------- | ----- | ------ | -------- | ------ |
| Before (`1898fd5e`)          | 138 s | 762 s  | 116 s    | 406 s  |
| Per-profile split (reverted) | 153 s | 884 s  | 64 s     | 581 s  |
| After                        | 133 s | 678 s  | 65 s     | 375 s  |

What changed:

- The whole-London scatter test moved out of `scatter.test.ts` into `scatter.london.city.test.ts`: 59 s → 9.6 s + 11.4 s.
- `riverBank.city.test.ts` built London twice; it builds each city once now: 100 s → 59 s.

Slowest files after:

| File                                                       | Time  |
| ---------------------------------------------------------- | ----- |
| `render/buildings/check.london.city.test.ts`               | 123 s |
| `render/buildings/check.london-soho.city.test.ts`          | 66 s  |
| `render/riverBank.city.test.ts`                            | 59 s  |
| `render/buildings/check.london-covent-garden.city.test.ts` | 50 s  |
| `render/roadSink.city.test.ts`                             | 36 s  |
| `server/src/http/gameSocket.test.ts`                       | 35 s  |
| `render/buildings/check.london-westminster.city.test.ts`   | 29 s  |
| `server/src/http/api.test.ts`                              | 21 s  |

The London building ratchet bounds the wall time.

> [!warning] Per-profile split
> Splitting each building ratchet into one file per profile plus a cross-profile file was tried and reverted. The cross-profile file has to draw all three profiles again, because files run in separate workers and share nothing: London alone spent 72 s on duplicate drawings. The extra files also loaded the scene again each and filled the workers, so the London desktop file started late. It pays only with a drawing cache shared between files.
