# Brief T3: passenger types — world emblems (client)

## Workspace

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/pt-t3`, branch `pt-t3`, base SHA given in your prompt.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead. Use absolute paths.
- First confirm `git log -1 --format=%H` shows the base SHA.

## Read first

- `docs/superpowers/specs/2026-12-06-passenger-types-design.md`: "Roster", "Protocol", and "Client → World (T3)".
- `shared/src/passengers.ts` (`PASSENGERS`, `PassengerKind`, `PASSENGER_KINDS`).
- `client/src/render/worldView.ts`: the constructor block that creates `customerRings` and `customerMarkers` with `this.layer(...)` (~lines 277–290, including the `parcelTexture()` layer right after it, which is your reference for a textured instanced layer), `drawCustomers` (~640–700), the code that draws rival cabs, `WorldViewFrame`, and `drawnCustomerCues` (~417).
- `client/src/render/models/people.ts` lines 1–15 (`CUSTOMER_HEX`) and 125–135 (ring and cone geometry).
- The function `parcelTexture` (find it with `rg -n "parcelTexture" client/src`): your reference for drawing a `CanvasTexture`.
- `client/src/render/worldView.test.ts` for how frames are built in tests.

## What to build

A waiting customer whose `passenger` is not `"regular"` shows an **emblem** above the existing cone marker. A rival cab whose `CarView.vip` is true shows the VIP emblem above its roof.

### New file `client/src/render/passengerEmblems.ts`

```ts
import type { PassengerKind } from "@taxiworld/shared";

export type EmblemKind = Exclude<PassengerKind, "regular">;
export const EMBLEM_KINDS: readonly EmblemKind[]; // PASSENGER_KINDS without "regular", same order

export const EMBLEM_HEX: Record<EmblemKind, number> = {
  impatient: 0xff5a36,
  thrill: 0xb04cff,
  nervous: 0x3fb6ff,
  group: 0xffb300,
  tourist: 0x19c37d,
  vip: 0xffd700,
};

/** undefined for "regular". */
export function emblemFor(passenger: PassengerKind): EmblemKind | undefined;

/** One square CanvasTexture per kind: a filled disc in EMBLEM_HEX with a 6 % dark (#1b1b1b) rim and a white glyph. 128 × 128 px, transparent outside the disc. */
export function emblemTexture(kind: EmblemKind): CanvasTexture;

/** A flat 1.5 m × 1.5 m plane standing upright (normal along +Z before rotation), double-sided. */
export function emblemGeometry(): BufferGeometry;
```

Glyphs, drawn with canvas 2D paths (no emoji, no text fonts), white fill, centred, about 60 % of the disc:

| Kind      | Glyph                                                           |
| --------- | --------------------------------------------------------------- |
| impatient | stopwatch: a ring, a top button, one hand pointing to 2 o'clock |
| thrill    | lightning bolt                                                  |
| nervous   | heart                                                           |
| group     | three head-and-shoulder silhouettes, middle one in front        |
| tourist   | camera: rounded body, lens ring, small viewfinder bump          |
| vip       | crown with three points on a base band                          |

### `worldView.ts`

- Create one instanced layer per emblem kind (six layers) with `this.layer(emblemGeometry(), material, …)` in the same way the parcel layer is created: `MeshBasicMaterial({ map, transparent: true, alphaTest: 0.5, side: DoubleSide })`, texture and material registered for disposal exactly as the parcel texture and the other owned materials are. Not colour-tinted per instance (the texture carries the colour).
- In `drawCustomers`: when `cue.marker` is true and `emblemFor(waiting.passenger)` is defined, push one instance at `(x, z + 4.6 + bob, -y)` (the cone sits at `z + 3 + bob`; reuse the same `bob`).
- Rival cabs: for every drawn car with `vip === true` that is not the player's own cab, push the `vip` emblem at the cab's position, 3.4 m above the cab's ground height, with a scale of 1.2.
- Facing: if the frame (or the view) exposes the camera position or yaw at draw time, rotate each emblem about the vertical axis so it faces the camera. If it does not, spin it about the vertical axis at `frame.time * 1.5` rad. State in the report which one you used and why.
- Hidden customers (`frame.hiddenCustomers`) and customers with no cone marker get no emblem.
- If `drawnCustomerCues` (or a similar test seam) reports rings/markers, extend it to report emblems the same way.

## Edge cases

- `regular` customers: nothing new is drawn, and no layer instance is pushed.
- A customer whose `passenger` value is not in `EMBLEM_HEX` at runtime (a newer server): draw nothing, do not throw.
- The own cab carrying a VIP: no emblem over the own cab.
- A rival cab that is parked or not on shift cannot carry a fare; no special handling needed, just follow the `vip` flag.
- Layer capacity: check how `this.layer` sizes its instance buffer; customers can number 120 and cars 120. Use the same capacity the customer marker layer uses.

## Tests

In `client/src/render/passengerEmblems.test.ts`:

- `emblemFor` returns undefined for `"regular"` and for an unknown string cast to `PassengerKind`, and the kind itself for each of the six.
- `EMBLEM_KINDS` is `PASSENGER_KINDS` without `"regular"` in the same order (this guards the wire order, it is not a constant test).

In `client/src/render/worldView.test.ts`, following the existing frame-building style:

- a frame with a `thrill` customer and a `regular` customer draws exactly one emblem, of kind thrill, when the cone marker is shown;
- the same frame while carrying (no cone marker) draws no emblem;
- a hidden customer draws no emblem;
- a rival car with `vip: true` draws one vip emblem; the own car with `vip: true` draws none.

If the existing tests cannot observe instance counts, extend the existing test seam rather than adding a new public method. Do NOT test canvas drawing or three.js.

After the tests pass, break each rule once (regular gets an emblem; emblem shown without cone marker; own cab gets the crown) and note which test went red.

## Pitfalls

- Never symlink `node_modules`; it is already cloned into the worktree.
- Prefix npm/npx with `npm_config_cache=$TMPDIR/npm-cache`.
- No code comments explaining why (the JSDoc lines in this brief are for you, not for the code). Never put `.env` in a command.
- World mapping: world `(x, y, height)` → three.js `Vector3(x, height, -y)`.
- Do not allocate per frame in `drawCustomers` (no `new` objects, arrays or closures per customer); follow how the cone marker is pushed.
- Dispose every texture, geometry and material you create, the same way the surrounding code does.
- No new dependencies.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run.
- Do not start a dev server or a browser; a later task does the visual check.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report. Never read or print secret files or env output.
- Stay in the fence. If you need a change outside it, stop and ask the lead.
- Every search, loop and retry has an explicit bound.
- Use your own session's Co-Authored-By line.

## Fence

`client/src/render/passengerEmblems.ts`, `client/src/render/passengerEmblems.test.ts`, `client/src/render/worldView.ts`, `client/src/render/worldView.test.ts`. Read-only everywhere else. In particular do not touch `client/src/play/**`, `client/src/ui/**`, `client/src/game/**`, `client/src/styles.css`: another worker owns them right now. If `WorldViewFrame` lacks data you need (for example the own cab's net id), stop and ask the lead.

Commit on `pt-t3` with an imperative subject of at most 72 characters. Do not push.

## Done check

From the worktree root, foreground:

```
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/render
timeout 600 npx prettier --check client/src/render
timeout 600 npx vitest run --project client client/src/render
```

Zero errors and zero warnings. Fix until it passes, at most 3 attempts per failure; then report what is still red with its output.

## Report

Your final reply is the report, under 3,000 characters. Commit BEFORE reporting.

```
SHA: <full sha>
Scoped tests: <command> → <result>
Break checks: <rule → test that went red>
Facing: <camera-facing | spin> because <reason>
Pitfalls: <each pitfall line: ok / n/a / fixed>
Open questions: <none | list>
```
