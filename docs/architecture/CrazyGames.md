---
tags:
  - architecture
  - crazygames
  - distribution
  - client
  - server
  - advertising
aliases:
  - CrazyGames build
  - Portal build
  - CrazyGames upload checklist
---

# CrazyGames

The CrazyGames build is the same codebase as the web game, built in a different mode and uploaded to the [CrazyGames](https://www.crazygames.com) Developer Portal as a zip. The game runs in an iframe on their domain and talks to **our** server over HTTPS and WebSocket, so the server is public and allows the portal's origins. The target is Full Launch: SDK ads, CrazyGames accounts, saved progress and multiplayer rooms.

> [!note] Not the advertiser portal
> The [[Portal]] is the web app advertisers use. This page is about the game portal CrazyGames. In this page "portal build" means the CrazyGames build, and "portal embed" means a WebSocket opened from a CrazyGames page.

Design intent and the SDK digest: `docs/superpowers/specs/2026-12-03-crazygames-design.md`, `docs/superpowers/specs/2026-12-03-crazygames-sdk-reference.md`. Task ledger: `docs/superpowers/ledger/crazygames.md`.

## Build

```sh
VITE_SERVER_URL=https://play.example.com npm run build:crazygames
```

The root script (`package.json`) runs two steps:

1. `npm run build -w client -- --mode crazygames`: `client/vite.config.ts` sets `base: "./"` (relative paths only, as CrazyGames requires), `outDir: "dist-crazygames"`, and bakes in `VITE_PLATFORM=crazygames` and `VITE_SERVER_URL`. The default mode is unchanged: `base: "/"`, `dist`, platform `web`.
2. `node tools/crazygames/package.ts crazygames`: zips `client/dist-crazygames` into `dist/taxiworld-crazygames.zip` with `index.html` at the zip root (uses the system `zip` command), then prints the file count, unpacked bytes and zipped bytes.

The build fails with a message when `VITE_SERVER_URL` is empty. The dev server (`npm run dev`) does not check it.

Upload limits (`tools/crazygames/limits.ts`), checked against the **unpacked** size and file count of `dist-crazygames`, not the zip size:

| Check            | Limit  | Verdict                                                                |
| ---------------- | ------ | ---------------------------------------------------------------------- |
| Total size       | 250 MB | Error                                                                  |
| Initial download | 50 MB  | Error (the whole build counts, not only what loads before the 1st hit) |
| Mobile homepage  | 20 MB  | Warning: not eligible for the mobile homepage                          |
| File count       | 1500   | Error                                                                  |

Any error makes the script exit with status 1. The zip is still written. MB means 1,000,000 bytes.

> [!info] Size at the time of writing
> The web build was measured at 3.6 MB before the portal work; the city JSON (about 1 MB) is fetched at runtime from the server, not shipped in the zip. The first portal zip measured 820 KB in 47 files (ledger, worker run 2).

## Settings

| Setting              | Where                 | Meaning                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| -------------------- | --------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `VITE_SERVER_URL`    | client build env      | Absolute origin of the game server, e.g. `https://play.example.com`. Baked in at build time. Trailing slashes are dropped. Empty means same origin (the web build). Required by `build:crazygames`.                                                                                                                                                                                                                                           |
| `CORS_ORIGINS`       | server env            | Comma-separated allowed origins. Each entry is a bare origin (`https://play.example.com`, `http://localhost:8080`), or `scheme://*.domain` for any subdomain at any depth (`https://*.crazygames.com`). The apex does not match a wildcard, ports must match, and a wildcard needs a dot after it (`https://*.com` is refused). A bad entry stops the server at startup. Empty (default) means no CORS headers and no WebSocket origin check. |
| `CRAZYGAMES_GAME_ID` | server env            | Game id from the Developer Portal. Trimmed, and empty counts as unset. Set: `POST /api/auth/crazygames` exists and accepts only tokens for this game. Unset: the route does not exist (`404`). Ad-bonus tokens do not depend on it: any portal cab gets them ([[#Double coins]]).                                                                                                                                                             |
| `TRUST_PROXY`        | server env            | Fastify `trustProxy`: `true`, `false`, or comma-separated proxy IPs or CIDRs (`127.0.0.1,10.0.0.0/8`). Hop counts are refused at startup because Fastify ignores them. Unset means no proxy is trusted. Set it behind a reverse proxy, or every rate limit keys on the proxy's address.                                                                                                                                                       |
| `PUBLIC_URL`         | server env (existing) | When set, its origin is the server's own origin for the WebSocket check. Otherwise the request `Host` header is used. See [[Server#WebSocket origins]].                                                                                                                                                                                                                                                                                       |

Parsing is in `server/src/config.ts`; origin patterns in `server/src/http/origins.ts`.

## Platform seam

`client/src/platform/` exposes one `Platform` object, so no other module touches `window.CrazyGames`.

| File                 | Role                                                                                                                                                                                                                                                                                                     |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `platform.ts`        | The `Platform` interface (ids `web`, `crazygames` and `poki`, see [[Poki]]).                                                                                                                                                                                                                             |
| `web.ts`             | `webPlatform`: no-ops for the SDK, `allowsOwnAccounts: true`, party links are `/p/<code>`, touch from the existing detection. `offlinePortalPlatform`: the same no-ops with `id` `web`, but `allowsOwnAccounts: false`, `ownsFullscreen: true`, `billboards: "house"` and `inviteLink` returning `null`. |
| `sdkPlatform.ts`     | `sdkPlatform(sdk, fallback)`: wraps every SDK call. A call that throws is logged with `console.warn` and ignored.                                                                                                                                                                                        |
| `crazygames.ts`      | Loads the SDK script and builds the platform.                                                                                                                                                                                                                                                            |
| `crazygamesSdk.d.ts` | Hand-written types (CrazyGames ships none).                                                                                                                                                                                                                                                              |
| `index.ts`           | `platform` (starts as `webPlatform`) and `initPlatform()`, which swaps it in the crazygames build only. The loader is a dynamic import, so web builds never load it.                                                                                                                                     |

Loading (`crazygames.ts`):

1. `main.ts` awaits `initPlatform()` before anything else.
2. The script `https://sdk.crazygames.com/crazygames-sdk-v3.js` is injected as a `<script>` element, then `SDK.init()` is awaited. The whole step has a 10 s timeout (`INIT_TIMEOUT_MS`).
3. A load error, a missing `window.CrazyGames.SDK`, an init error or the timeout logs "Running without the CrazyGames SDK" and returns `offlinePortalPlatform`.
4. `SDK.environment === "disabled"` (any host that is neither CrazyGames nor local) also returns `offlinePortalPlatform`. This **offline portal** keeps the portal build's fixed choices: no ads, banners or accounts (the platform `id` is `web`, so every ad and sign-in path is off), no own-account UI, house billboards only, no fullscreen request, and no path routing. A party room has no link to copy: it shows only the code.

Behaviour per platform:

| Concern                                   | `web`                            | `crazygames`                                                                                                                                 |
| ----------------------------------------- | -------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| Gameplay and loading                      | no-op                            | SDK events, each dropped when already in that state (`toggle` in `sdkPlatform.ts`)                                                           |
| Mute                                      | `muted` false                    | `sdk.game.settings.muteAudio` plus a change listener                                                                                         |
| Ads                                       | none, results appear at once     | midgame, rewarded, responsive banners                                                                                                        |
| Accounts                                  | own register, login, logout      | CrazyGames token exchange, no password UI, no logout                                                                                         |
| Routing                                   | `pushState` and `/p/<code>`      | none (`pathRouting` is false in the build)                                                                                                   |
| Party link                                | `/p/<code>`                      | `sdk.game.inviteLink({ party })`; `null` if the call fails                                                                                   |
| Offline portal (SDK failed or `disabled`) | see the rows above               | Behaves as `web` for SDK calls, but own accounts are off, fullscreen is not requested, billboards are house-only and party links are `null`. |
| Touch controls                            | `pointer: coarse` or first touch | `systemInfo.device.type !== "desktop"`, falling back to web detection if the call fails                                                      |
| Fullscreen on Drive                       | requested                        | never requested (`ownsFullscreen`)                                                                                                           |
| Billboards                                | assigned creatives               | house creatives only (`billboards: "house"`)                                                                                                 |

## SDK touch points

| Feature                    | Where                                                                                        | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| -------------------------- | -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Loading events             | `client/src/play/match.ts` `start`, `dispose`                                                | `loadingStart` when a match begins loading, `loadingStop` when the scene is ready, when loading fails, and on dispose. A party starts a match per round, so it fires per round.                                                                                                                                                                                                                                                                                |
| Gameplay events            | `match.ts` `syncGameplay`, `client/src/game/gameplay.ts`                                     | Every frame: `gameplayStart` only while the cab is drivable, on shift, no pause menu or results modal is open, the party has not covered the match, and no ad break runs. The socket must be open too. Otherwise `gameplayStop`, including while it is connecting, reconnecting or closed. `dispose` also stops it. Repeated calls in the same state are dropped.                                                                                              |
| Mute                       | `match.ts` `updateMute`, `client/src/audio/mute.ts`                                          | Sound is muted when the player toggle, the SDK `muteAudio` setting or a running ad says so. The M key cannot unmute while the platform mutes, and the toast then reads "Sound is muted by the game site". The player's own choice is still the one saved to `localStorage`.                                                                                                                                                                                    |
| Midgame ad                 | `client/src/ui/adBreak.ts` `midgameThen`; `match.ts` (`shiftOver`); `partySession.ts`        | After a public shift ends the results card waits for `midgame`. In a party the ad runs once per results screen, before the podium card. Skipped on the web platform. Never on a navigation button. The moments come from `platform.midgameAt` (`shiftEnd` here); Poki breaks on the next shift instead ([[Poki#Ad timing]]).                                                                                                                                   |
| Ad blocker overlay         | `adBreak.ts`, `.ad-blocker` in `client/src/styles.css`                                       | From the request until the ad settles: `gameplayStop`, a full-screen overlay, all key presses swallowed, game commands skipped and drive input held at zero.                                                                                                                                                                                                                                                                                                   |
| Ad requests                | `sdkPlatform.ts` `requestAd`                                                                 | One ad at a time (a second request resolves false at once). The platform mute begins on `adStarted`, not on the request, and ends when the ad settles. `adError` and unfilled resolve false and the game continues. An ad that has not reached `adStarted` within 60 s (`AD_TIMEOUT_MS`) is given up as an error. A started ad is never timed out. `adsAvailable` turns false when `hasAdblock()` answers true or an ad fails with `adsDisabled` or `adblock`. |
| Rewarded: double coins     | `match.ts` `resultsExtras`, `client/src/game/doubleCoins.ts`, `client/src/ui/resultsCard.ts` | See [[#Double coins]].                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| Banners                    | `client/src/ui/bannerSlot.ts`, `landingScreen.ts`, `resultsCard.ts`                          | `garage-banner` on the garage and the party invite screen, `results-banner` at the bottom of the results card. Never while driving or in the pause menu. A rejected request collapses the slot. See [[#Banners]].                                                                                                                                                                                                                                              |
| House-only billboards      | `client/src/game/houseAds.ts`, `render/adView.ts`, `render/cityView.ts`                      | See [[#Billboards]].                                                                                                                                                                                                                                                                                                                                                                                                                                           |
| Accounts and sign-in       | `client/src/main.ts`, `client/src/app/portalFlow.ts`, `landingScreen.ts`, `garage.ts`        | See [[#Accounts]].                                                                                                                                                                                                                                                                                                                                                                                                                                             |
| Rooms, invites, instant MP | `main.ts` (`joinParty`, `boot`, `startInstantParty`), `portalFlow.ts`                        | See [[#Multiplayer rooms]].                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Device and fullscreen      | `main.ts` `boot`, `landingScreen.ts`                                                         | Touch mode from `systemInfo.device.type` (set once at boot). `enterPlayMode()` (fullscreen and landscape lock on Drive) is skipped. There is no custom fullscreen button.                                                                                                                                                                                                                                                                                      |
| Menu key                   | `client/src/input/mapping.ts`                                                                | `KeyP` opens the menu like `Escape`, in every build. CrazyGames asks games to avoid Esc, which exits fullscreen. Key codes are physical, so AZERTY works. The controls table in the pause menu reads "Esc / P".                                                                                                                                                                                                                                                |

Not used: `happytime`, `reportGameCompletedPercentage`, `disableChat` (there is no chat), the SDK Data module, in-game purchases.

### Double coins

1. The server decides who can be offered it. A cab counts as `crazygames` only when its `hello` says so **and** its socket is a portal embed ([[Server#WebSocket origins]]). When a public shift banks for such a cab with `walletEarned + payout > 0`, the server stores a one-time claim in Redis and puts `bonus: <token>` on that cab's `shiftOver`. Party shifts never get one. See [[Protocol#Events]].
2. The results card (`resultsCard.ts`) shows "Double coins (+N)" with a video icon, only when `bonus` is present and `platform.adsAvailable` is true (`claimableBonus`). `N` is the shift's total (`walletEarned + payout`). It sits below **Next shift**, which is the decline path: same size, same style.
3. Click: the button disables, an ad break runs `rewarded`, which resolves true only on `adFinished`.
4. Then `POST /api/wallet/ad-bonus` with the token ([[Server#HTTP API]]). On success the wallet lines gain an "ad bonus" line, the total updates, and the notice reads "Coins doubled! Total X. Balance Y."
5. No `adFinished` or an ad error: no reward, the button is hidden and the notice reads "No ad available right now". The ad finished but the claim failed: no retry, the button is hidden and the notice reads "Couldn't add your bonus. Try again later." Focus returns to **Next shift**.

The claim is single-use, owned by the player who earned it, expires after 10 minutes and credits the same ledger ref as the shift under reason `adBonus` ([[Game Rules#Wallet]]).

### Banners

`bannerSlot(id)` returns nothing outside the crazygames platform. Otherwise it builds a `div.banner-slot` and watches it with an `IntersectionObserver`: when the slot is fully visible (ratio of at least 0.99) it calls `showBanner(id)`, and when it leaves the view or the screen is disposed it calls `clearBanner(id)`. Requests for the same container are kept 20 s apart (`BANNER_COOLDOWN_MS`): an early request waits, and a `clearBanner` while waiting drops it. A request that rejects (no fill) collapses the slot: it is hidden, and on the garage the `has-banner` layout class and the banner area are removed. The garage layout gets a `has-banner` class and its own area, so the banner never covers game UI. There is one banner per screen.

### Billboards

The portal build shows house ads only and never counts as an impression ([[Advertising#Billboard modes]]).

- `HOUSE_CREATIVES` and `houseCreativeFor` live in `shared/src/ads.ts`. `houseCreativeFor` picks `list[slotId mod n]` from the house list of the slot kind, leaving out the `house-advertise-*` promos (`isSellYourAd`).
- `drawnCreative` (`client/src/game/houseAds.ts`) replaces any assigned creative that is not on the house list, and any `house-advertise-*` promo (cross-promotion is not allowed on CrazyGames), with `houseCreativeFor(kind, slotId)`. An assigned plain house creative is drawn as it is. An empty assignment stays empty.
- `AdView` only loads and draws the drawn ids, so paid PNGs are never downloaded. With `billboards: "house"` it never sends `adsLoaded` at all: house creatives never count as impressions, so portal players never do.
- The creative URL is `serverUrl("/api/ads/creatives/<id>.png")`, so textures load cross-origin. That is why the server answers CORS for `/api/*`.

### Accounts

Boot (`main.ts` `boot`):

1. `platform.accountToken()` calls `sdk.user.getUserToken({ signingKeyType: "IN_GAME_AUTH" })`. It returns null when accounts are unavailable (`isUserAccountAvailable` false) or the call fails, which is the signed-out case.
2. With a token, `POST /api/auth/crazygames { token }` goes out with the stored guest token as Bearer, if there is one ([[Server#CrazyGames sign-in]]). The response is stored like any session. Without a token, or if the exchange fails for any reason, the stored guest session (or none) is kept and the player plays as a guest.
3. Guests are never blocked. A guest cab name is generated on first run (no name field): the stored guest's name, else the saved name if it is valid, else `randomCabName()`. The landing screen says "Driving as <name>". A new player reaches driving with one click on Drive.

While running:

- The garage shows a **Log in** button (top right area, not the main action) only when accounts are available and the player is a guest. It calls `sdk.user.showAuthPrompt()`. There is no register, login, logout or password UI, and no account form. While a sign-in refresh from `onLogin` runs, Drive and Play with friends wait for it (`pendingGate`, `sessionFor` in `main.ts`) and then use the stored account, because the exchange absorbs the guest token. The results card's guest lines ("Log in with CrazyGames to keep your Cab Coins" and "Playing as a guest. Log in from the garage to keep scores.") show only when accounts are available, so they are hidden in the offline portal.
- `addAuthListener` fires `onLogin` for a non-null user. The next time the landing or party invite screen is shown (or at once if one is open) the sign-in runs again and the screen re-renders.
- A `401` on a saved account session clears it and schedules a new sign-in. A guest session that expires is renewed as in the web build, unless an account is signed in.
- The account username is the CrazyGames username, so it is the name shown in game.

### Multiplayer rooms

- **Invite link.** `platform.inviteLink(code)`. Used for the link in the party room. It returns `null` when there is no SDK link (offline portal, or the call failed): the room then hides **Copy link** and shows only the code.
- **Room status.** On every `partyState` the client computes `joinable = !locked && members < PARTY.maxHumans` and calls `updateRoom({ roomId: code, isJoinable, inviteParams: { party: code } })` when the value changed (and for the first state). `leftRoom()` runs when the party is torn down. The room id is the party code.
- **Start from an invite.** At boot `inviteParams.party` opens that party, skipping the garage (`bootDestination`). Joining by invite creates the session automatically (an account, or a guest with a generated name), with no name form.
- **While running.** The join-room listener opens the party unless it is the one already open.
- **Instant multiplayer.** When `isInstantMultiplayer` is true, boot creates a party (`POST /api/parties`) and enters its room. The room screen is the allowed configuration screen, and the room is joinable straight away.
- **After a round.** Parties keep the group together through `backToRoom` ([[Game Rules#Parties]]).
- No path routing: no `pushState`, `replaceState`, `/p/<code>` parsing or `popstate` listener in this build.

## Local testing

The SDK decides its environment from the host ([[#Platform seam]]):

| `SDK.environment` | When                                                                      | Behaviour                                                                                                 |
| ----------------- | ------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------- |
| `local`           | `localhost`, `127.0.0.1`, or any host with `?useLocalSdk=true` in the URL | Ads are replaced by an overlay text, events are logged to the console, the user module returns demo data. |
| `crazygames`      | CrazyGames domains                                                        | Everything works.                                                                                         |
| `disabled`        | any other host                                                            | The game runs as the offline portal ([[#Platform seam]]).                                                 |

Query flags for the local SDK (append to the page URL, from the SDK reference):

| Flag                                                      | Effect                                              |
| --------------------------------------------------------- | --------------------------------------------------- |
| `?useLocalSdk=true`                                       | Use the local SDK on a non-localhost host (LAN IP). |
| `?muteAudio=true`                                         | The `muteAudio` setting is on.                      |
| `?disableChat=true`                                       | The `disableChat` setting is on (unused here).      |
| `?user_account_available=false`                           | Accounts unavailable: the game plays as a guest.    |
| `?user_response=user1\|user2\|logged_out`                 | Which user `getUser` returns.                       |
| `?token_response=user1\|user2\|expired_token\|logged_out` | What `getUserToken` returns.                        |
| `?show_auth_prompt_response=user1\|user2\|user_cancelled` | What the Log in button's prompt returns.            |
| `?link_account_response=yes\|no\|logged_out`              | Account link prompt (unused here).                  |

> [!note] Local sign-in ends as a guest
> Verified in a smoke test (2026-12-03): the local SDK's demo token is not signed by CrazyGames, so `/api/auth/crazygames` answers `401` and the player continues as a guest. Test real sign-in in the Developer Portal preview.

### Dev server

`npm run dev -w client -- --mode crazygames` runs the portal build mode on `http://localhost:5173` with the usual proxy to the local server (`VITE_SERVER_URL` is only enforced by the build). The SDK sees `localhost` and runs in `local`. Because the page and the server share an origin, the socket is not a portal embed, so the double-coins button does not appear. Use the zip for that.

### The zip against a local server

1. Start the server with the portal origin allowed and a game id set (`CORS_ORIGINS` and `CRAZYGAMES_GAME_ID` in the root `.env`, see [[Local Setup]]):

   ```sh
   CORS_ORIGINS=http://localhost:8080 CRAZYGAMES_GAME_ID=local-test npm run dev -w server
   ```

2. Build with the local server URL: `VITE_SERVER_URL=http://localhost:3000 npm run build:crazygames`.
3. Unpack `dist/taxiworld-crazygames.zip` into a scratch folder and serve it from any static file server on port 8080 (paths are relative, so the folder can be served at the root). Open `http://localhost:8080/`.
4. The page's origin differs from the server's and is listed in `CORS_ORIGINS`, so the socket counts as a portal embed and a finished public shift offers double coins.

Add `?useLocalSdk=true` and the flags above as needed. Midgame and rewarded ads show the SDK's overlay text in `local`.

## Upload checklist

Source of the requirements: `docs/superpowers/specs/2026-12-03-crazygames-sdk-reference.md`, section 9.

### Server (before the first upload)

- [ ] The server is public on **HTTPS**, with a WebSocket route at `/ws` on the same host.
- [ ] `CORS_ORIGINS=https://*.crazygames.com`. It matches `https://<slug>.game-files.crazygames.com` too, because a wildcard matches any depth. Entries must be `http` or `https` origins.
- [ ] `CRAZYGAMES_GAME_ID` is the id from the Developer Portal.
- [ ] `TRUST_PROXY` is set when a reverse proxy is in front.
- [ ] `PUBLIC_URL` is set to the server's own origin when `Host` can differ from it (behind a proxy), so the server does not mistake its own origin for a portal.
- [ ] `/health` answers 200 and `GET /api/cities/london` returns the city.

### Build and files

- [ ] `VITE_SERVER_URL=<server origin> npm run build:crazygames` finishes without errors. Warnings about 20 MB mean the build is not eligible for the mobile homepage.
- [ ] Open the zip: `index.html` is at its root, no absolute paths.
- [ ] Total at most 250 MB, at most 1500 files, initial download at most 50 MB.
- [ ] Not verified in the SDK docs: whether the Developer Portal takes a zip or a folder. The served URL pattern implies `index.html` at the root of the upload. Check the upload form.

### Developer Portal

1. Create the game on https://developer.crazygames.com/ and note the game id for `CRAZYGAMES_GAME_ID`.
2. Upload the build and use the preview (`crazygames.com/preview`) and the QA tool: it runs the game like the site and checks the requirements and the SDK features.
3. Check in the preview: sign-in with a real CrazyGames account (a new and a returning user, and a guest who logs in mid-game), midgame ad after a shift, double coins, banners on the garage and results screens, an invite link, instant multiplayer, mute from the site, mobile controls.
4. Submit the game.

### Metadata

- [ ] **Description** and **controls** text. Controls: drive with WASD or arrow keys, handbrake for drifts, Hop and Dash, Q to use an item, Enter for the next shift, **P** (or Esc) for the menu, M to mute, C for the camera, G for the guide arrow. The full list is the pause menu's controls table (`CONTROLS` in `client/src/ui/hud.ts`).
- [ ] **Lobby size** to submit with the build: private parties hold up to **8 humans** (`PARTY.maxHumans`, `shared/src/party.ts`); public play is up to 100 players per world (`MAX_PLAYERS_PER_WORLD`).
- [ ] **Progress saving.** Choose the option that you link to your **own backend through the User module**. Do not choose the Data module: progress lives in our Postgres, tied to the CrazyGames `userId` (`user_identities`).
- [ ] The game is PEGI 12 compliant and has no cross-promotion links.

### Covers (`/requirements/game-covers/`)

- [ ] Landscape **1920x1080** (16:9).
- [ ] Portrait **800x1200** (2:3).
- [ ] Square **800x800**.
- [ ] Consistent visuals across the three, no borders. The only text is the game title (no "New", "Play"). No icons, store logos, unlicensed art or blurry images.

### Preview videos

- [ ] Landscape 1080p 16:9 and portrait 1080p 2:3, both mandatory.
- [ ] 15 to 20 seconds, at most 50 MB, **no sound**.
- [ ] No black bars, no logo intro, no default cursor, no promotional text or icons, no fast-forward.
- [ ] The first frame is the static cover.

### Basic then Full launch

The SDK docs describe two levels. Basic Launch ships the game with the SDK and ads integrated, and it must run smoothly with ads disabled. Full Launch needs everything in Basic plus the account integration and, to be listed on the multiplayer landing page, the multiplayer requirements. This build implements the Full set, so the first submission can go for Full Launch directly. Multiplayer games that need a large audience may skip Basic.

Full Launch requirements and where this build meets them:

| Requirement                                         | Where                                                            |
| --------------------------------------------------- | ---------------------------------------------------------------- |
| `gameplayStart` and `gameplayStop` called correctly | [[#SDK touch points]], gameplay events                           |
| `muteAudio` overrides the in-game toggle            | mute row                                                         |
| No midgame on navigation, UI blocked during ads     | midgame ad, ad blocker overlay                                   |
| No reward on `adError`, no dead rewarded buttons    | [[#Double coins]]                                                |
| Banners only on idle screens, never while driving   | [[#Banners]]                                                     |
| Accounts: auto login, guests allowed, no logout     | [[#Accounts]]                                                    |
| Multiplayer: `updateRoom`, `leftRoom`, instant MP   | [[#Multiplayer rooms]]                                           |
| No custom fullscreen, avoid Esc, AZERTY             | device row, menu key row                                         |
| Physics independent of refresh rate                 | client physics run on a fixed `TICK_DT` accumulator (`match.ts`) |
| New users play within one click                     | [[#Accounts]]                                                    |

## Known limits

- **Ad bonus abuse is bounded, not prevented.** The server cannot prove an ad was watched, and a non-browser client can forge the `Origin` header to look like a portal embed. Either way the damage is one claim per shift and at most the shift's own earnings (`walletEarned + payout`), because the claim is single-use and keyed to the shift's ledger ref.
- **Privacy notice awaits legal review.** CrazyGames requires a Terms or Privacy notice for games that collect personal data beyond SDK events. The garage footer's **Privacy** dialog ([[Poki#Privacy]]) describes what the game stores, but its text has not been reviewed.
- **No in-game purchases.** The programme is invite-only and not applied for.
- **No chat, no localisation.** English only, and nothing for `disableChat` to disable.
- **Sign-in failures fall back to guest.** A `503` while the CrazyGames keys cannot be fetched, a rejected token or a network error all end as a guest session. A login event from the SDK retries it.
- **Local sign-in is always guest.** The local SDK's demo token gets `401` from the server. See [[#Local testing]].
- **A portal build opened on an unknown host** (SDK `disabled`) or without the SDK (blocked or failed to load) runs as the offline portal: no ads, no accounts, house billboards, no fullscreen request, no path routing. Web `/p/<code>` links do not open parties there, and the party room shows no link to copy.
- **`.env.example` keys to add.** `CORS_ORIGINS=`, `CRAZYGAMES_GAME_ID=` and `TRUST_PROXY=` for the server, and `VITE_SERVER_URL=` for the portal build.

## Related

- [[Client]] for the platform seam and screens.
- [[Server]] for the routes, origins and schema.
- [[Protocol]] for `hello.platform` and `shiftOver.bonus`.
- [[Advertising]] for house ads and why portal players are never impressions.
- [[Local Setup]] for running the stack.
