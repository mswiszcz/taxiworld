# ps-tests: behaviour tests for the persona contract

Read `ps-common.md` in this directory first.

## Task

Write `shared/src/persona.test.ts` for `shared/src/persona.ts`. Style reference: `shared/src/cabBuild.test.ts`.

## Cases

`sanitisePersona(input, owned)`:

1. A default persona (`defaultPersona("male")`, `defaultPersona("female")`) comes back equal.
2. A paid piece (`top_hoodie`) not in `owned` is replaced by the default top of that body; with `owned = new Set(["top_hoodie"])` it is kept.
3. A paid piece in an optional slot (`hat_beanie`) not owned is dropped, and the slot is left empty.
4. A piece stored under the wrong slot (`wear.top = { piece: "hat_flat_cap", color: 0 }`) is replaced by the default top.
5. An unknown piece id (cast a string) is treated as case 3 or 4 depending on the slot.
6. A missing required slot (no `shoes`) takes the default.
7. Out-of-range values (`skin: 99`, `eyes: -1`, `mouth: 1.5`, a cloth `color: 99`) fall back: traits to the default persona's value (`eyes`, `mouth`, `nose` to 0), wear colour to 0.
8. A hair piece always comes back with `color: 0`, whatever was given.
9. An unknown body (cast) becomes `"male"`.
10. `wear` undefined (cast) does not throw and yields the defaults for required slots.

`randomPersona(random)`:

11. For 200 seeds of `mulberry32` (from `shared/src/random.ts`), the result is unchanged by `sanitisePersona(result, new Set())` (so it uses free pieces and valid indices only).
12. The same seed gives the same persona.

`encodePersona` / `personaSchema`:

13. Round trip: for the 200 random personas and both defaults, `personaSchema.parse(encodePersona(p))` equals `p`.
14. The encoded form of `defaultPersona("male")` is a fixed string: compute it once, then pin it as a literal in the test (this guards the append-only wire format).
15. `personaSchema.safeParse` fails for: `""`, a string one character short, one character long, version `2…`, body letter `x`, an upper-case digit.
16. A well-formed string that names a piece position beyond the slot's list (digit `z` in a piece position) parses, and that slot comes back empty.

`ownsPiece`: free piece with an empty set is true; paid piece is true only when in the set.

## What not to test

Do not assert the catalogue's contents, palette values or preset names.

## Fence

`shared/src/persona.test.ts` only. If a test shows a real bug in `shared/src/persona.ts`, do NOT fix it: report the failing case and the expected value under Open questions and mark the test `it.fails` is NOT allowed either; leave the test failing and say so.

## Done check

```
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project shared shared/src/persona.test.ts
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx eslint shared/src/persona.test.ts
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check shared/src/persona.test.ts
```

If the vitest project name differs, find it in the root `vitest.config.ts` / `vitest.workspace.ts`.
