# T6 — passport: garage tab

Read `docs/superpowers/ledger/briefs/pp-common.md` first: its rules, pitfalls, contract summary and report template all apply.

## Read first

- `docs/superpowers/specs/2026-12-06-passport-design.md` — Client: "Garage" (with the text sketch).
- `shared/src/passportApi.ts` (`PassportResponse`, `PassportStamp`) and `PASSPORT` in `shared/src/passport.ts`.
- `client/src/ui/garage.ts`: `GarageOptions`, `TABS`, `TAB_LABELS`, `renderChallenges` (the fetch / stale-response / error pattern to copy exactly), `render`, `select`, and the line that re-renders unless the tab is `challenges`.
- `client/src/game/garage.ts` (`challengeRow`, `formatCoins`) and `client/src/game/garage.test.ts`.
- `client/src/app/api.ts` `fetchChallenges`, and how other calls put a `city` in the query (`/api/leaderboard?city=...`).
- `client/src/ui/landingScreen.ts` around the `garage({...})` call: which city id the landing screen uses for its leaderboard / Drive.
- `client/src/ui/garage.css` `.garage-challenge*` rules (colours, borders, radii to reuse).

## What to build

### 1. API (`client/src/app/api.ts`)

```ts
export function fetchPassport(token: string, city: CityId): Promise<PassportResponse>;
// GET /api/passport?city=<city>, with the token, like fetchChallenges
```

### 2. Pure view model — add to `client/src/game/garage.ts`

```ts
export type StampState = "empty" | "stamped" | "gold";

export interface PassportTile {
  landmark: string; // id, the list key
  name: string;
  state: StampState;
  /** Screen-reader and tooltip text: "Big Ben: not stamped" | "Big Ben: stamped" | "Big Ben: gold stamp" */
  label: string;
}

export interface PassportPage {
  stamped: number; // stamps with gold !== null
  gold: number; // stamps with gold === true
  total: number; // response.total
  /** "12 / 50" */
  progress: string;
  /** "Stamp +10 · Gold +10 · Full page +150 · All gold +300", numbers read from PASSPORT */
  rewards: string;
  tiles: PassportTile[]; // response order
}

export function passportPage(response: PassportResponse): PassportPage;
```

`gold: null` → `empty`, `false` → `stamped`, `true` → `gold`. Name the client function `passportPage` only if it does not clash with the shared `passportPage` import in that file; if `client/src/game/garage.ts` would import the shared one, call the client one `passportView` instead (and say which in the report).

### 3. Tab (`client/src/ui/garage.ts`)

- `TABS` becomes `["tuning", "style", "challenges", "passport"]`, label `Passport`.
- `GarageOptions` gains `city: CityId`; `client/src/ui/landingScreen.ts` passes the city id it already uses for the leaderboard / Drive at the `garage({...})` call.
- `renderPassport()` mirrors `renderChallenges()` exactly: no token → `Drive a shift to start your passport.`; otherwise fetch once (`passport ??= fetchPassport(token, city)`), show `Loading passport…`, replace the panel when the response arrives only if the tab is still `passport` and the promise is still the current one, on error clear the cached promise and show `errorMessage(error)`.
- Wherever the code special-cases the `challenges` tab (the re-render guard `tab !== "challenges"`, the stale checks, the `render()` ternary), give `passport` the same treatment. Replace the nested ternary in `render()` with a lookup keyed by tab.
- If the garage already refreshes the challenges after the player returns from a shift (look for where `challenges` is reset to `undefined`), reset the passport promise at the same places so the tab shows new stamps.
- Markup for a loaded page:

```
<p class="muted garage-note">{rewards}</p>
<section class="garage-group">
  <h3>London<span class="garage-ends"> · {progress} · {gold} gold</span></h3>
  <ol class="garage-passport">
    <li class="garage-stamp is-{state}" title="{label}">
      <span class="garage-stamp-mark" aria-hidden="true">{mark}</span>
      <span class="garage-stamp-name">{name}</span>
      <span class="sr-only">{state text}</span>
    </li>
    ...
  </ol>
</section>
```

- The heading uses the city's display name: `London` for now; if a city-name lookup already exists in the client (see how the landing screen titles its leaderboard) use it instead of a literal.
- `{mark}`: empty → `○`, stamped → `●`, gold → `★`. `{state text}` → `: not stamped` / `: stamped` / `: gold stamp` (so the item reads "Big Ben: gold stamp"). State is carried by the mark's shape and the text, never by colour alone.
- The `<ol>` key is the landmark id (unique per page).

### 4. CSS (`client/src/ui/garage.css`, after the `.garage-challenge*` rules)

- `.garage-passport`: `display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 8px; list-style: none; margin: 0; padding: 0;`
- `.garage-stamp`: `align-items: center; background: #241670; border: 3px solid var(--outline); border-radius: 12px; display: flex; gap: 8px; min-height: 44px; padding: 8px 10px;` — `min-height`, never a fixed height: long names wrap.
- `.garage-stamp-name`: `font-weight: 700; overflow-wrap: anywhere;`
- `.garage-stamp-mark`: `flex: none; font-size: 18px; width: 20px; text-align: center;`
- `.garage-stamp.is-empty`: `opacity: 0.6;` and `border-style: dashed;`
- `.garage-stamp.is-stamped .garage-stamp-mark`: `color: #ff5a5a;`
- `.garage-stamp.is-gold`: `border-color: var(--taxi);` and its mark `color: var(--taxi);`
- Before adding, `rg -n "garage-passport|garage-stamp" client/src` must return nothing (no clash). Longest landmark name to check against the 150 px tile: `Guinness Open Gate Brewery London` — it must wrap inside the tile at a 360 px wide dialog.

## Edge cases

- Empty passport (all `gold: null`) → `0 / 50`, `0 gold`, every tile empty.
- A response with `total: 0` → progress `0 / 0`, an empty list, no crash.
- Switching tabs while the request is in flight → the late response does not overwrite another tab.
- A failed request → error text, and opening the tab again retries.

## Tests

- `client/src/game/garage.test.ts`: `passportPage` (or `passportView`) — counts, progress text, rewards text built from `PASSPORT` (assert the full string once), the three states and labels, order kept, `total: 0`.
- Do not test DOM rendering or CSS.
- After the tests pass, break each mapping rule once and list which test went red.

## Fence

Edit: `client/src/app/api.ts`, `client/src/game/garage.ts`, `client/src/game/garage.test.ts`, `client/src/ui/garage.ts`, `client/src/ui/garage.css`, `client/src/ui/landingScreen.ts` (the `garage({...})` call only), and any other caller of `garage(` that needs the new `city` option.
Do NOT touch `client/src/play/*`, `client/src/render/*`, `client/src/ui/resultsCard.ts`, `client/src/ui/callouts.ts`, `client/src/styles.css`, `client/src/game/passport.ts`, `shared/`, `server/` or docs.

## Done check

```sh
timeout 600 npx tsc -p shared --noEmit && timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client
timeout 600 npx prettier --check client
timeout 600 npx vitest run --project client
```

(If `--project client` is not a valid project name, run `npx vitest run client/src`.)
