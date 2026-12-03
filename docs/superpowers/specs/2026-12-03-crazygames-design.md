---
tags:
  - spec
  - crazygames
  - distribution
---

# CrazyGames portal build — design

Ship Taxiworld on [CrazyGames](https://www.crazygames.com) at **Full Launch** level: SDK ads, CrazyGames accounts, saved progress, multiplayer rooms. One codebase on `main`; a build mode produces the portal build. SDK reference digest (verbatim samples, checklist): `crazygames-sdk.md`, copied to `docs/superpowers/specs/2026-12-03-crazygames-sdk-reference.md`.

## Decisions (user, 2026-12-03)

- Build flag on `main`, not a long-lived branch.
- CrazyGames users get an auto-created Taxiworld account linked to their CrazyGames `userId`. Guests stay guests.
- Ads: midgame video at shift end, rewarded video "double this shift's Cab Coins", banners on menu screens.
- Billboards in the portal build show **house ads only**; portal players never count as impressions.
- Server URL is a build setting; allowed origins are a server setting. No production host yet.
- Scope: everything for Full Launch, plus `npm run build:crazygames` → upload-ready zip and an upload checklist doc.

## Decisions (orchestrator, within the above)

- No in-game purchases (invite-only programme; not applied). No Data module; progress lives on our backend.
- No chat exists, so `disableChat` needs nothing.
- Rewarded "double coins" has no coin-priced alternative (doubling coins with coins is meaningless); the decline path is the existing "Next shift" button of the same size.
- No `happytime`, no `reportGameCompletedPercentage` (optional, YAGNI).
- Privacy notice: not added in this round (flagged to user).

## Build and configuration

| Setting                        | Where                               | Meaning                                                                                                                                                                                                               |
| ------------------------------ | ----------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `vite build --mode crazygames` | `client/vite.config.ts`             | `base: "./"`, `outDir: "dist-crazygames"`, defines the platform as `crazygames`. The default mode is unchanged (`web`).                                                                                               |
| `VITE_SERVER_URL`              | client build env                    | Absolute origin of the game server, e.g. `https://play.example.com`. Empty → same origin (web build). Required in `crazygames` mode except when building for localhost, where it defaults to `http://localhost:3000`. |
| `CORS_ORIGINS`                 | server env (`server/src/config.ts`) | Comma-separated allowed origins. An entry may use a leading `*.` subdomain wildcard after the scheme: `https://*.crazygames.com`. Empty → no CORS headers (today's behaviour).                                        |
| `CRAZYGAMES_GAME_ID`           | server env                          | Game id from the CrazyGames Developer Portal. Unset → the CrazyGames auth route answers `404` and no ad-bonus tokens are issued.                                                                                      |
| `TRUST_PROXY`                  | server env                          | Fastify `trustProxy`: `true`, `false`, or comma-separated proxy IPs/CIDRs (`127.0.0.1,10.0.0.0/8`). Hop counts are refused (Fastify ignores them). Unset → no proxy trusted; rate limits key on the socket address.   |

- `npm run build:crazygames` (root): builds the client in `crazygames` mode, then packages `client/dist-crazygames` into `dist/taxiworld-crazygames.zip` with `index.html` at the zip root. It prints total size and file count, fails above 250 MB or 1500 files, and warns above 20 MB (mobile homepage limit) and fails above 50 MB.
- All client URLs to the server go through one helper (`serverUrl(path)` / socket URL builder) that prefixes `VITE_SERVER_URL`. Covers `client/src/app/api.ts`, `client/src/net/socket.ts`, party `ws` paths, ad creative PNGs (`adCreativeUrl`). Asset URLs (models, fonts) become base-relative so they work under `./`.
- Server: `@fastify/cors` (new dependency; preflight for `Authorization` header across origins, maintained by Fastify) registered only when `CORS_ORIGINS` is non-empty, covering `/api/*` including creative PNGs (WebGL textures load with `crossOrigin=anonymous`). The WebSocket upgrade checks `Origin` against the same list when the list is non-empty and the request carries an `Origin` other than the server's own. The server's own origin is `PUBLIC_URL`'s origin when set, otherwise the `Host` header. An allowed `Origin` that is not the server's own marks the socket as a portal embed. The CrazyGames JWKS being unreachable (timeout, non-200, network error) answers `503`; bad signatures and claims, including a missing `exp`, answer `401`.

## Platform seam (client)

`client/src/platform/` exposes one `Platform` object chosen at build time. The web platform is a no-op. The CrazyGames platform loads `https://sdk.crazygames.com/crazygames-sdk-v3.js` at boot, awaits `SDK.init()`, and wraps every SDK call; when `SDK.environment === "disabled"` or loading or init fails (10 s timeout) it runs as an **offline portal**: web no-ops for SDK calls (`id` `web`, no ads, no banners, no accounts), but `allowsOwnAccounts` false, `ownsFullscreen` true, `houseAdsOnly` true, and `inviteLink` returns `null` (the party room hides "Copy link" and shows only the code). Callers never touch `window.CrazyGames`.

Interface (names indicative; the implementer keeps it minimal and only what callers below need):

- lifecycle: `loadingStart/Stop`, `gameplayStart/Stop` (idempotent: repeated calls in the same state are dropped)
- audio: `muted` + change listener (SDK `settings.muteAudio`)
- ads: `midgame(): Promise<void>` (resolves on finish or error; never rejects), `rewarded(): Promise<boolean>` (true only on `adFinished`), `adPlaying` listener for mute/UI block. A request that has not reached `adStarted` within 60 s settles as an error; a started ad is never timed out. `adsAvailable`: false on web and the offline portal, and on CrazyGames after `ad.hasAdblock()` answers true or an ad fails with `adsDisabled` or `adblock`.
- banners: `showBanner(containerId): Promise<boolean>` (false when the request rejects; the slot then collapses), `clearBanner(containerId)`. Requests for the same container are kept 20 s apart (SDK `bannerCooldown`): an early request waits, and a `clearBanner` while waiting drops it.
- accounts: `accountToken(): Promise<string | null>`, `accountsAvailable`, `promptLogin()`, `onLogin(listener)`, `allowsOwnAccounts` (false on CrazyGames)
- rooms: `inviteLink(code): string | null`, `startParty`/`joinParty` params (`inviteParams.party`), `onJoinRoom(listener)`, `instantMultiplayer`, `updateRoom({code, joinable})`, `leftRoom()`
- device: `touchDevice` (from `systemInfo.device.type` on CrazyGames; existing detection on web), `ownsFullscreen` (true on CrazyGames → never request fullscreen ourselves)
- `houseAdsOnly` (true on CrazyGames)

## Accounts

### Server

- Migration `006_identities.sql`: `user_identities(provider text, external_id text, user_id uuid REFERENCES users ON DELETE CASCADE, created_at, PRIMARY KEY(provider, external_id))`; `users.password_hash` becomes nullable. Password login treats a null hash like an unknown user (decoy verify, `401`).
- `POST /api/auth/crazygames` `{ token }`, optional guest Bearer. Rate-limited like login. Verifies the JWT with `jose` (new dependency, the library CrazyGames documents) against `https://userportal.crazygames.com/.well-known/jwks.json`, `RS256`, and `payload.gameId === CRAZYGAMES_GAME_ID`. Bad or expired token → `401`.
  - Known `userId` → that user; if the sanitized CrazyGames username differs and is free, rename the user.
  - Unknown `userId` → create a user with no password and the identity row, in one transaction, absorbing the guest Bearer's wallet and challenges exactly like register's guest handover.
  - Username: CrazyGames usernames are 6–20 chars of letters, digits, `.` and `_`. Replace `.` with `_`, drop anything outside `[A-Za-z0-9_]`, clamp to 20. On a case-insensitive clash append `_` + digits, staying within 20.
  - Response: the usual `AuthResponse`, session TTL as accounts.
- Accounts created this way have no password; `/api/auth/login` never succeeds for them.

### Client (CrazyGames build)

- Boot: `accountToken()` → `POST /api/auth/crazygames` (with the stored guest token if any) → store the session. No token (`userNotAuthenticated`) → guest.
- No register, login, logout or password UI. A small **Log in** button (top right of the garage, not the main call to action) calls `promptLogin()`; shown only when accounts are available and the player is a guest. The login listener re-runs the boot sign-in and re-renders the garage.
- Guests get an auto-generated cab name (no name field); signed-in players use their account username.
- A new player reaches driving in one click (Drive).
- While a sign-in refresh (after `onLogin`) is running, Drive and Play with friends wait for it before resolving the session, then use the account if one is stored. The exchange absorbs the guest, so starting with the old guest token would fail.
- The results card's guest lines ("Log in with CrazyGames to keep your Cab Coins", "Playing as a guest. Log in from the garage to keep scores.") show only when accounts are available.

## Gameplay events, pause and audio

- `loadingStart` when `Match.start` shows loading; `loadingStop` when the scene is ready.
- `gameplayStart` when a shift begins (presentation `begin`) and when the pause menu or results modal closes into an active shift; also at party round start.
- `gameplayStop` on `shiftOver`, when the pause menu opens, on leaving a match, at party round end, and while the game socket is not open (connecting, reconnecting, closed).
- Effective mute = player toggle OR platform `muted` OR an ad is playing. The player toggle cannot unmute while the platform says mute. One place in `Match` computes it.

## Ads

- **Midgame:** public shift end: `shiftOver` → `gameplayStop` → `midgame()` → then the results card. Party: before showing party results. While an ad runs, a full-screen blocker covers the UI. Never on navigation buttons.
- **Rewarded double coins:**
  - Server: a cab plays as `crazygames` only when its hello says `platform: "crazygames"` and its socket is a portal embed (allowed cross-origin `Origin`); otherwise as `web`. When a public shift banks for a `crazygames` cab and `walletEarned + payout > 0` and `CRAZYGAMES_GAME_ID` is set, it stores a one-time claim in Redis `adbonus:<token>` `{ owner, amount: walletEarned + payout, ref }` (TTL 10 min, `ref` = the shift's wallet ref) and adds `bonus: <token>` to `shiftOver`.
  - `POST /api/wallet/ad-bonus` `{ bonus }` with Bearer: checks the claim's owner matches the session owner (resolving guest→account aliases) before atomically taking it (`GETDEL`), so a foreign claim stays for its owner; credits `amount` with reason `adBonus` and the same `ref` (ledger uniqueness makes it single-use), returns `{ wallet }`. If crediting throws, the claim is put back (full TTL) before the error. Missing/used/foreign claim → `404`.
  - Client: results card shows "▶ Double coins (+N)" next to "Next shift", same size, with a video icon, only when `bonus` is present and `platform.adsAvailable`. On `adFinished` → claim → update the shown total and wallet. On ad error → no reward, button hidden, short notice "No ad available right now". Ad finished but the claim failed → button hidden, notice "Couldn't add your bonus. Try again later." (no retry).
  - The server cannot prove an ad was watched, and a non-browser client can forge the `Origin` header to look like a portal. Both are bounded to one claim per shift and to the shift's own earnings.
- **Banners:** responsive banner in the garage (landing) screen in its own layout area, and one on the results card below the buttons. Never during driving or the pause menu. Cleared when the screen hides. Max one per screen.
- Adblock / `adsDisabled` / `unfilled`: the game continues; no dead buttons.

## Billboards

`HOUSE_CREATIVES` moves to `shared/`. With `houseAdsOnly`, the client replaces any assigned creative that is not a house creative, and any `house-advertise-*` (sell-your-ad promos are cross-promotion on CrazyGames), with a house creative of the same slot kind (deterministic per slot id, never a `house-advertise-*`). It never sends `adsLoaded`: house creatives never count as impressions, so portal players never count. Paid PNGs are never downloaded by portal clients. No server change.

`adsLoaded` reports are packed greedily by serialized size so every message fits the socket limit `MAX_MESSAGE_BYTES` (1 KiB, in `shared/`); London's 274 slots fit in 8 messages. The server's array cap `AD_LOADED_MAX` (124) is the most entries that fit in 1 KiB with the shortest possible entry (`[0,"a"]`), so it never rejects a message within the byte limit.

## Multiplayer rooms

- Invite links: on CrazyGames the party invite is `platform.inviteLink(code)` (`SDK.game.inviteLink({ party: code })`) instead of `/p/<code>`.
- Room status: on joining a party `updateRoom({ roomId: code, isJoinable, inviteParams: { party: code } })`; `isJoinable` = not locked and below max humans, refreshed on `partyState`. `leftRoom()` on leaving.
- Start from invite: at boot, `inviteParams.party` → open that party (skip the garage). The join-room listener does the same while running.
- Instant multiplayer: when `isInstantMultiplayer`, boot creates a party immediately and opens its room (the room screen is the allowed configuration screen), joinable.
- No path routing on CrazyGames (the page is an iframe on their host): no `pushState`, no `/p/<code>` parsing.
- Party rounds already keep the group together after results (`backToRoom`).
- CrazyGames usernames show in-game because the account username is the CrazyGames username.

## Device

- Touch controls are chosen from `systemInfo.device.type` on CrazyGames.
- No fullscreen request or custom fullscreen button on CrazyGames.

## Out of scope

In-game purchases, Data module, chat, localisation, a privacy notice, submission itself (covers, video, portal form — listed in the upload checklist).

## Docs

New `docs/architecture/CrazyGames.md` (how the build works, settings, SDK touch points, local testing with `?useLocalSdk=true` and the query flags, upload checklist incl. covers/videos/lobby size). Updates: [[Client]], [[Server]], [[Protocol]] (`hello.platform`, `shiftOver.bonus`), [[Advertising]] (house-only portal clients), [[Game Rules]] (ad bonus), [[Local Setup]] (new env keys), `docs/index.md`.
