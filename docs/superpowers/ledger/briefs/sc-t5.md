# T5 — daily events keep clear of shortcut entrances (Haiku)

Read `sc-common.md` and the spec (Rule 8). Then read `shared/src/cityEvents.ts` and `shared/src/cityEvents.test.ts` fully.

## Build

In `shared/src/cityEvents.ts`: a street closure or a roadworks event is never placed where any part of it lies within 30 m of the midpoint of an END gate (first or last entry of `gates`) of any shortcut in `city.shortcuts`. Implement it as one more rejection in the existing candidate filtering, next to the existing keep-outs, using the existing distance helpers; put the 30 in the events constants object the file already uses. A city without `shortcuts` behaves exactly as today (same picks for the same day: do not change the order of random draws when there are no shortcuts).

## Tests (in `shared/src/cityEvents.test.ts`, with its existing factories)

- with a shortcut whose end gate sits on a street that is otherwise picked for a closure on a given day: no closure and no roadworks within 30 m of that gate over 30 days;
- without shortcuts: the picks for a fixed day equal the picks before your change (pin by comparing against the same city with `shortcuts: []`, and keep every existing test green untouched);
- a checkpoint gate (middle of `gates`) does not create a keep-out.

## Fence

Edit: `shared/src/cityEvents.ts`, `shared/src/cityEvents.test.ts`. Nothing else.

## Done check

```sh
timeout 600 node_modules/.bin/tsc -p shared --noEmit
timeout 600 node_modules/.bin/eslint shared
timeout 600 node_modules/.bin/prettier --check shared
timeout 600 node_modules/.bin/vitest run shared/src/cityEvents.test.ts --maxWorkers=4
```
