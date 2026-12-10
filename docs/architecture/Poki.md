---
tags:
  - architecture
  - poki
  - distribution
  - client
  - server
  - advertising
aliases:
  - Poki build
  - Poki upload checklist
---

# Poki

The Poki build is the same codebase as the web game, built in its own mode and uploaded to Poki for Developers (P4D) for the Player Fit and Web Fit tests. Poki is the only portal build. It runs in an iframe on Poki's domain and talks to **our** server over HTTPS and WebSocket, so the server is public and allows Poki's origins. Poki players are guests with generated names. Billboards show fictional parody brands ([[Parody Ads]]), never paid ads or our own promos.

> [!note] Not the advertiser portal
> The [[Portal]] is the web app advertisers use. On this page "portal build" means the Poki build, and "portal embed" means a WebSocket opened from a page on an origin listed in `CORS_ORIGINS`.

Design decisions: `docs/superpowers/specs/2026-12-03-poki-design.md`. The SDK digest: `docs/superpowers/specs/2026-12-03-poki-sdk-reference.md`.

## Build

```sh
VITE_SERVER_URL=https://play.example.com npm run build:poki
```

The root script (`package.json`) runs two steps:

1. `npm run build -w client -- --mode poki`: in mode `poki`, `client/vite.config.ts` sets `base: "./"` (relative paths only), `outDir: "dist-poki"`, and bakes in `VITE_PLATFORM=poki` and `VITE_SERVER_URL` (trailing slashes dropped). The build fails with a message when `VITE_SERVER_URL` is empty; the dev server does not check it. The default mode is the web build: `base: "/"`, `dist`, platform `web`.
2. `node tools/poki/package.ts`: copies static map data into `client/dist-poki/data/` (`shared/data/london.json`, `shared/data/school.json`, gzip-compressed `.twcity.gz` packs for `london-westminster` and `school` from `shared/data/.baked/`, and `data/manifest.json` mapping hashes and packs so `api.ts` fetches `./data/*` from Poki's CDN and decompresses `.twcity.gz` via `DecompressionStream("gzip")` in `client/src/app/gunzip.ts`, sniffing gzip magic `0x1f 0x8b`, before falling back to `VITE_ASSET_CDN_URL` / `VITE_SERVER_URL`), copies `parody-*.webp` billboards into `client/dist-poki/ads/` (`adAssetUrl` resolves local `./ads/*.webp` in Poki prod), zips `client/dist-poki` into `dist/taxiworld-poki.zip` with `index.html` at the zip root (uses the system `zip` command), then prints the file count, unpacked bytes, category breakdown (`ads` and `data` included) and zipped bytes. It takes no argument and checks no size limits; Poki publishes none.

The web build contains no Poki SDK code. The Poki adapter is a dynamic import behind `VITE_PLATFORM === "poki"`, and the SDK script is injected at runtime, never written into `index.html`.

> [!info] Size at the time of writing
> 40.93 MB zipped (40,934,432 bytes), 520 files, 55.6 MB unpacked (includes 37 bundled `ads/parody-*.webp` billboards, `data/london.json`, `data/school.json`, `data/manifest.json`, and gzip-compressed `v12` `london-westminster` + `school` `.twcity.gz` packs). Previous: 37.07 MB zipped, 474 files, 51.6 MB unpacked (`v11` packs, without bundled ads); 38.28 MB zipped, 470 files, 132.8 MB unpacked (uncompressed packs); baseline: 826 KB zipped, 47 files, 3.4 MB unpacked (2026-12-03).

## Settings

| Setting              | Where            | Meaning                                                                                                                                                                                                                               |
| -------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_SERVER_URL`    | client build env | Absolute origin of the game server. Required by `build:poki`.                                                                                                                                                                         |
| `VITE_ASSET_CDN_URL` | client build env | Optional external CDN base origin (e.g. Cloudflare R2) checked for `.twcity.gz` packs and non-bundled creative images before falling back to `VITE_SERVER_URL`.                                                                       |
| `CORS_ORIGINS`       | server env       | Add `https://*.poki-gdn.com,https://*.gdn.poki.com` (Poki's game hosts, taken from SDK code and not verified). Add `https://inspector-uploads.poki-user-content.com` to test in the Inspector. Pattern rules: [[Server#Environment]]. |
| `TRUST_PROXY`        | server env       | Set it behind a reverse proxy, or every rate limit keys on the proxy's address ([[Server#Environment]]).                                                                                                                              |
| `PUBLIC_URL`         | server env       | The server's own origin for the WebSocket origin check. Set it when `Host` can differ from it, so the server does not mistake its own origin for a portal ([[Server#WebSocket origins]]).                                             |

Poki needs no server key. Poki sign-in needs a team API key that only an account manager hands out, so it waits for a deal.

## Platform seam

The Poki build plugs into the `Platform` interface ([[Client#Platform]]), so no other module touches `window.PokiSDK`. `PlatformId` is `web` or `poki`. `index.ts` holds `platform` (it starts as `webPlatform`) and `initPlatform()`, which swaps it in the poki build only, through a dynamic import.

| File              | Role                                                                                                                                        |
| ----------------- | ------------------------------------------------------------------------------------------------------------------------------------------- |
| `poki.ts`         | Loads `https://game-cdn.poki.com/scripts/v2/poki-sdk.js`, awaits `PokiSDK.init()`, and builds the platform.                                 |
| `pokiPlatform.ts` | `pokiPlatform(sdk, fallback)`: maps the `Platform` calls onto the SDK, and holds `AD_TIMEOUT_MS`. A call that throws or rejects is ignored. |
| `pokiSdk.d.ts`    | Hand-written types for the SDK methods we call.                                                                                             |
| `portalBoot.ts`   | `injectScript` and `bootPortal`: the init timeout and the fallback to the offline portal.                                                   |
| `sdkCalls.ts`     | `attempt`, `attemptAsync` and `toggle`. `toggle` drops a repeated start or stop, so gameplay events alternate.                              |

Loading:

1. `main.ts` awaits `initPlatform()` before anything else.
2. The SDK script is injected, then `PokiSDK.init()` is awaited. The whole step has a 5 s timeout, because `init()` can hang under an ad blocker.
3. A load error, a missing `window.PokiSDK`, an init error or the timeout logs "Running without the Poki SDK". The game then runs as the offline portal with **parody** billboards (`offlinePortalPlatform` in `web.ts`): no ads, no accounts, no invite links, no fullscreen request, no path routing.

Behaviour on the `poki` platform:

| Concern             | Behaviour                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| ------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading             | `loadingStop` sends `gameLoadingFinished()` once per page load. Later matches (party rounds) do not send it again.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Gameplay            | `gameplayStart` / `gameplayStop`, each dropped when already in that state. The SDK ignores all events after about 10 rapid misfires, so they never fire twice in a row.                                                                                                                                                                                                                                                                                                                                                                                                                               |
| Midgame             | `midgameAt: "nextShift"`: `commercialBreak()` when the player starts the next shift (**Next round**, Enter or the start prompt) — skipped when the player just watched a Podium rewarded boost/test-drive ad at results, before `startShift` is sent; in a party, when the between-rounds interlude starts and when the player goes back to the room after results. Never during a round. The results card and the party podium show at once. No break before the first `gameplayStart` of the page (no preroll, so C2P is not hurt). No cooldown: Poki decides when an ad plays. See [[#Ad timing]]. |
| Rewarded            | `rewardedBreak()` resolves the reward boolean. No reward unless it resolves true.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| Ad mute and overlay | Poki has no mute setting of its own; only the player's toggle and a running ad mute the game. The ad mute starts **before** the request (Poki's `onStart` callback may never run) and ends when the promise settles. The ad blocker overlay blocks input for the same span.                                                                                                                                                                                                                                                                                                                           |
| Stuck ads           | A break that has not settled after 60 s (`AD_TIMEOUT_MS`) is given up. A second request while one runs resolves at once with no ad.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| `adsAvailable`      | True when the SDK initialised. `isAdBlocked()` is unreliable, so it is not used. An ad blocker shows up as rewarded resolving false ("No ad available right now").                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Accounts            | `allowsOwnAccounts` is false. Every player is a guest with a generated cab name, and there is no register, login or logout UI.                                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Invites             | `inviteLink(code)` is `shareableURL({ party: code })` (it also rewrites the poki.com address bar). `null` if it rejects: the room then shows only the code.                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Joining by invite   | At boot `getURLParam("party")` (Poki forwards `?gdparty=` from the poki.com URL) opens that party.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Touch               | `getDeviceInfo().category` is `mobile` or `tablet` → touch controls; `desktop` → keyboard. Falls back to the web detection if the call throws.                                                                                                                                                                                                                                                                                                                                                                                                                                                        |
| Fullscreen          | Never requested (`ownsFullscreen`). Poki's page has its own.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          |
| Billboards          | `billboards: "parody"`: every slot shows a parody creative of its kind ([[Advertising#Billboard modes]]). Nothing is reported as `adsLoaded`.                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Routing             | `pathRouting` is false: no `pushState` or `replaceState`. Poki passes its own query parameters, and the game must not rewrite them.                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Outbound links      | None. The client renders no `<a href>`, `window.open` or navigation to other origins. The OpenStreetMap attribution is plain text in the HUD and pause menu.                                                                                                                                                                                                                                                                                                                                                                                                                                          |

### Ad timing

The platform says when a midgame may run: `platform.midgameAt` is `nextShift` on Poki. The web platform's value is `shiftEnd`, which never shows an ad because web has none. `midgameDue(midgameAt, moment)` (`client/src/game/midgame.ts`) is the pure decision, and `midgameThen(moment, show)` (`client/src/ui/adBreak.ts`) asks it at five moments:

| Moment           | Where                                                                          | `shiftEnd` (web, no ad) | `nextShift` (Poki) |
| ---------------- | ------------------------------------------------------------------------------ | ----------------------- | ------------------ |
| `shiftEnd`       | `match.ts`, `shiftOver` before the results                                     | break                   | —                  |
| `nextShift`      | `match.ts` `startShift`, before `startShift`                                   | —                       | break              |
| `partyResults`   | `partySession.ts`, before the podium card                                      | break                   | —                  |
| `partyInterlude` | `partyFlow.ts`, when the phase turns to `interlude` (before round 2 and later) | —                       | break              |
| `partyRoom`      | `partyFlow.ts` `backToRoom`, leaving the podium for the room                   | —                       | break              |

While a break runs (`midgameThen`, `client/src/ui/adBreak.ts`), the ad blocker overlay (`.ad-blocker` in `client/src/styles.css`) covers the screen, `gameplayStop` runs, all key presses are swallowed, game commands are skipped and drive input is held at zero. `startShift` is ignored while a break runs, so a double press cannot queue two breaks.

The party moments are `midgame` effects from the pure `PartyFlow`, which `PartySession` hands to `midgameThen`. A break never delays a round: the round's clock is the server's, so if an interlude ad is still running when the next round starts, the round mounts and starts behind the overlay, and the overlay goes away when the ad ends.

### Rewarded placements

All rewarded buttons on Poki use the non-green `.btn-reward` amber-orange style with the `videoIcon`, keep the primary continue action equal/larger, show a neutral `"No ad available right now"` message when unfilled, and grant zero reward unless `rewardedBreak()` resolves `true`. The Results Card displays at most **one** rewarded CTA per shift so the player always sees a single clear call to action.

1. **Podium Boost — Double coins + Charged Start (Results Card, shown when doubling unlocks a cab or `payout.total >= 30`):** The server puts `shiftOver.bonus` on a `poki` cab's public shift with earnings, the results card offers `"Double coins (+N) + 2× Next Round & Rare Power"` (goal-anchored with `"+ Charged Start · Unlocks <Cab>!"` when doubling reaches the next unowned cab), and `rewardedBreak()` unlocks `POST /api/wallet/podium-boost` (legacy `POST /api/wallet/ad-bonus` still doubles coins alone using the same single-use `adBonus` token). Claiming Podium Boost pays shift double coins, arms `+1` 2× Coins shift, grants a single-use rare starting superpower (`PODIUM_BOOST.startingItems`: `juggernaut` or `tubeExpress`) consumed on next wave join (`welcome.chargedStart`), and skips a redundant back-to-back midgame ad on **Next round**. A cab plays as `poki` only when its `hello` says so and its socket is a portal embed ([[Server#WebSocket origins]]).
2. **Free 1-Shift Test Drive (Garage Cabs picker, or Results Card fallback when coin offer is low-value):** `rewardedBreak()` unlocks `POST /api/wallet/ad-test-drive` (Redis 10-minute permission for one unowned cab shift).
3. **2× Cab Coins Booster (Rewards & Goals hub):** `rewardedBreak()` unlocks `POST /api/wallet/ad-coin-boost` (+2 shifts of 2× coins; cosmetic currency only, zero pay-to-win).
4. **Daily Mystery Wheel extra spins (Rewards & Goals hub → Daily Wheel modal):** After the daily free spin (`GET /api/wheel`), up to 3 extra spins/day unlock via `rewardedBreak()` + `POST /api/wheel/spin` (`mode: "ad"`).

### Local progression and Poki Cloud Save

When `VITE_PLATFORM === "poki"`, `client/src/app/api.ts` routes profile, shop, garage, driving school, daily/weekly challenges, passport stamps, daily wheel, and rewarded ad perks through `LocalProfileStore` (`client/src/app/localProfile.ts`), persisting state in `localStorage` under `taxiworld.profile.v1` (with an in-memory fallback when storage is restricted). Logged-in Poki users get automatic cross-device sync via Poki Cloud Save without hitting our database.

On WebSocket connect (`hello`) and wave requeue (`startShift`), the client sends a compact `profile` payload (`pokiHelloProfileSchema` / `pokiShiftUpdateSchema`) checked statelessly by the server (`STORAGE_MODE=lean`). Shift outcomes still batch asynchronously to Postgres `shift_metrics` and Top-100 `leaderboard_scores`, and funnel/ad events fire non-blocking `POST /api/metrics/event`.

### Privacy

The home screen footer has a **Privacy** button in every build. It opens a modal `<dialog>` with a short notice of what Taxiworld stores. The text lives in `client/src/ui/privacy.ts` (`PRIVACY_NOTICE`). Esc or **Close** closes it.

> [!warning] Needs legal review
> The notice text was written from the code, not by a lawyer. It names no data controller or contact, and Poki also asks for a hosted policy URL when the game talks to an external server.

## Local testing

The SDK turns debug mode on by itself on `localhost`, `127.0.0.1` and `[::1]`, and on any host with `?pokiDebug=true` in the URL. `?pokiLogging=1` logs every SDK call. In debug mode ads are placeholders.

1. Start the server with the local static origin allowed:

   ```sh
   CORS_ORIGINS=http://localhost:8080 npm run dev -w server
   ```

2. Build with the local server URL: `VITE_SERVER_URL=http://localhost:3000 npm run build:poki`.
3. Unpack `dist/taxiworld-poki.zip` into a scratch folder and serve it on port 8080. Open `http://localhost:8080/?pokiLogging=1`.
4. The socket counts as a portal embed, so a finished public shift offers double coins.

`shareableURL` only works on Poki, in the Inspector or in a top-level window. On `localhost` as a top-level page it returns `http://localhost:8080/?party=<code>`, which `getURLParam("party")` reads back.

`npm run dev -w client -- --mode poki` runs the mode on `:5173` through the Vite proxy. The page and the server then share an origin, so there is no double coins.

## Test-upload checklist

### Server (before the first upload)

- [ ] The server is public on **HTTPS**, with `/ws` on the same host.
- [ ] `CORS_ORIGINS` includes `https://*.poki-gdn.com,https://*.gdn.poki.com` (and `https://inspector-uploads.poki-user-content.com` for the Inspector). Confirm the real `Origin` from the server logs on the first Inspector or Preview run.
- [ ] `TRUST_PROXY` is set when a reverse proxy is in front, and `PUBLIC_URL` is the server's own origin ([[#Settings]]).
- [ ] `/health` answers 200 and `GET /api/cities/london` returns the city.
- [ ] **External-request approval.** In P4D → the game → Settings → CSP, request our exact API origin (`https://<host>`) and WebSocket origin (`wss://<host>`), explaining: "multiplayer game server: game state over WebSocket, sessions, leaderboards, city data and billboard images over HTTPS". After approval, re-upload the build so the cache resets. The approval must be in place **before** Player Fit, or the 500 testers hit a blocked connection.

### Build and files

- [ ] `VITE_SERVER_URL=<server origin> npm run build:poki` finishes without errors.
- [ ] `index.html` is at the zip root, all paths are relative.
- [ ] Inspector (`https://inspector.poki.dev`, drag the unpacked folder in): no External Resources warning other than our approved host, the Event Log shows `gameLoadingFinished` → `gameplayStart` on the first drive, the results card at shift end with no ad, `commercialBreak` → `gameplayStart` on **Next shift**, and no double events.

### P4D

1. Upload the build (Versions → Upload New Version, or `npx @poki/cli versions upload` after a manual `auth login`).
2. Preview: check midgame, double coins, an invite link (`?gdparty=` on poki.com), mobile controls on a phone, and play with an ad blocker on.
3. Upload a thumbnail, wait for the 10 playtest recordings, then start Player Fit.

## Known limits

- **Poki players keep progression in Poki Cloud Save.** No Poki account sign-in until we have a team API key ([[#Settings]]). Coins, cabs, tuning, cosmetics, persona, school stars, passport stamps, challenges, and wheel state live in `localStorage` (`taxiworld.profile.v1`), synced automatically by Poki Cloud Save for logged-in Poki users; only funnel telemetry and Top-100 leaderboard entries hit Postgres on the `STORAGE_MODE=lean` server.
- **Cloud saves ignore prefixes.** If any browser caches ever use `localStorage`, prefix them with `poki_ignore*` so Poki does not sync them; `taxiworld.profile.v1` is intentionally synced.
- **Pointer lock and space-to-pause.** The game uses no pointer lock. The pause key is Esc or P, not Space.
- **The shareable URL path is untested end to end.** `?gdparty=` forwarding into the iframe is read from SDK code. Verify it in Preview.
- **Origins are unverified.** The Poki host wildcards come from SDK code.
- **Ad bonus abuse is bounded, not prevented.** The server cannot prove an ad was watched, and a non-browser client can forge the `Origin` header to look like a portal embed. The damage is one claim per shift and at most the shift's own earnings (`walletEarned + payout`), because the claim is single-use and keyed to the shift's ledger ref ([[Server#Ad bonus]]).

## Related

- [[Server]] for the ad bonus, WebSocket origins and CORS.
- [[Client]] for the platform seam.
- [[Advertising]] for billboard modes.
- [[Parody Ads]] for the creatives.
- [[Protocol]] for `hello.platform`.
