# CrazyGames HTML5 SDK v3: implementation reference

Fetched 2026-12-03 from docs.crazygames.com (static MkDocs site, read with `curl`). The pages have tabs for each engine. Only the **HTML5** tab is reproduced here. Code blocks marked "verbatim" are copied from the docs. Anything not stated in the docs is marked **UNVERIFIED**.

Also checked directly:

- `https://sdk.crazygames.com/crazygames-sdk-v3.js`: HTTP 200, `text/javascript`, about 107 KB. It contains the `useLocalSdk` string.
- `https://userportal.crazygames.com/.well-known/jwks.json`: two RSA keys, `kid: ingame-auth` and `kid: ingame-auth-legacy`, both `alg: RS256`, `use: sig`.
- `https://sdk.crazygames.com/publicKey.json`: `{"publicKey": "-----BEGIN RSA PUBLIC KEY-----..."}`.

---

## 1. Installation and initialisation

Source: https://docs.crazygames.com/sdk/intro/

### Script tag (verbatim)

```html
<!-- Load the SDK before your game code -->
<script src="https://sdk.crazygames.com/crazygames-sdk-v3.js"></script>
```

The script goes in the `<head>` of the game's `index.html`. There is no npm package. The global is `window.CrazyGames.SDK`.

### Init (verbatim)

```js
await window.CrazyGames.SDK.init();
```

> It is important to `await` for the initialization since it happens asynchronously, and the SDK is unusable until initialized. We recommend that you do this before the game starts, for example on the loading screen.

The SDK uses promises only and takes no callback parameters. Async methods can also be called with `.then().catch()` (verbatim):

```js
// await example
try {
  const user = await window.CrazyGames.SDK.user.getUser();
  console.log(user);
} catch (e) {
  console.log("Get user error: ", e);
}

// .then .catch example
window.CrazyGames.SDK.user
  .getUser()
  .then((user) => console.log(user))
  .catch((e) => console.log("Get user error: ", e));
```

### Error format (verbatim)

```js
// there is always a "code" and a "message" containing more information
{code: 'userAlreadySignedIn', message: 'The user is already signed in'}
```

### Changes from v2 to v3 that matter here

- `init()` must now be called manually.
- These are plain properties now, not async getters: `SDK.environment`, `SDK.user.isUserAccountAvailable`, `SDK.user.systemInfo`.
- `sdkGameLoadingStart/Stop` was renamed to `loadingStart()` / `loadingStop()`.

### Environment

```js
window.CrazyGames.SDK.environment; // "local" | "crazygames" | "disabled"
```

| Value        | When it applies                                                              | Behaviour                                                                                                                                             |
| ------------ | ---------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| `local`      | `localhost` and `127.0.0.1`, or any host with `?useLocalSdk=true` in the URL | Ads are replaced by an overlay text. Other events (happytime, gameplayStart, and so on) are logged to the console. The user module returns demo data. |
| `crazygames` | CrazyGames domains                                                           | Works normally.                                                                                                                                       |
| `disabled`   | Any other domain, including your own                                         | **Every SDK call throws.** Check the environment and skip SDK calls outside `local` and `crazygames`.                                                 |

### TypeScript types

**UNVERIFIED / none found.** The docs do not mention a types package, and npm has no `@crazygames/sdk`, `@crazygames/sdk-types` or `crazygames-sdk` package; only third-party wrappers exist. A hand-written `.d.ts` built from the doc samples is in section 10.

### Local testing and the QA tool

- **Localhost:** works with demo ads and banners, and simulates the user module (see the query parameters in section 5).
- **Preview tool / QA tool:** sources are https://docs.crazygames.com/sdk/intro/ and https://docs.crazygames.com/requirements/intro/
  - Create a game on the Developer Portal (https://developer.crazygames.com/), upload the files, then preview it at `crazygames.com/preview`.
  - The preview is "the most realistic version of CrazyGames.com".
  - The QA tool lets you "run your game as it would on CrazyGames", "check if your game meets our requirements", and "test all the SDK features that you implemented and get feedback about it".
  - A working Xsolla token can only be obtained in the preview.
- **Local query parameters** (append to the local URL):
  - `?useLocalSdk=true` and `?muteAudio=true`
  - `?disableChat=true`
  - `?user_account_available=false`
  - `?show_auth_prompt_response=user1|user2|user_cancelled`
  - `?link_account_response=yes|no|logged_out`
  - `?user_response=user1|user2|logged_out`
  - `?token_response=user1|user2|expired_token|logged_out`

---

## 2. Game module

Source: https://docs.crazygames.com/sdk/game/

```js
window.CrazyGames.SDK.game;
```

### Settings: muteAudio and disableChat

Full Implementation requires the game to respect `muteAudio`.

```js
window.CrazyGames.SDK.game.settings;
```

- `disableChat`: when `true`, the game should disable chat. Use `?disableChat=true` to force it locally.
- `muteAudio`: when `true`, disable game audio. Use `?muteAudio=true` to force it locally. This setting overrides the game's own audio toggle: an in-game "Audio On" toggle must not turn sound back on while the SDK says mute.

Settings change listener (verbatim):

```js
function listener(newSettings) {
  console.log("Settings updated", newSettings);
}

// to add a listener
window.CrazyGames.SDK.game.addSettingsChangeListener(listener);

// to remove a listener
window.CrazyGames.SDK.game.removeSettingsChangeListener(listener);
```

### Gameplay start and stop (verbatim)

```js
window.CrazyGames.SDK.game.gameplayStart();
window.CrazyGames.SDK.game.gameplayStop();
```

- Call `gameplayStart` whenever the player starts or resumes playing: game start, resume, revive, next level.
- **The first `gameplayStart` determines the game's measured initial download size.**
- Call `gameplayStop` on every game break: menu, end of level, pause.
- Do not call `gameplayStop` when the tab loses focus or the player leaves the game area. CrazyGames handles that.

### Loading start and stop (verbatim)

```js
window.CrazyGames.SDK.game.loadingStart();
window.CrazyGames.SDK.game.loadingStop();
```

Call `loadingStart` when loading begins and `loadingStop` when loading is complete.

### Happy time (verbatim)

```js
window.CrazyGames.SDK.game.happytime();
```

Use it for real achievements such as beating a boss or setting a high score. Do not use it for ordinary level completion or item pickups. Use it sparingly.

### Game completion percentage (verbatim)

```js
window.CrazyGames.SDK.game.reportGameCompletedPercentage(50); // player completed 50% of the game
```

- The value is between 0 and 100.
- Endless or sandbox games define their own meaning of 100% and must apply it consistently.
- After a content update, report the corrected value when the game starts.

### Offline mode

```js
window.CrazyGames.SDK.game.isOfflineMode; // true or false
```

- `true` when the game runs as a download in the CrazyGames app, possibly offline.
- Hide multiplayer, leaderboards and purchases in offline mode.
- The value is available after `init()` resolves and does not change during the session.
- Source: https://docs.crazygames.com/resources/crazygames-app/

### Game context, attached to player feedback (verbatim)

```js
// this can be called at the start of the level
window.CrazyGames.SDK.game.setGameContext({
  level: 12,
});

// don't forget to clear the context when not relevant anymore, for example if the user exists the level
window.CrazyGames.SDK.game.clearGameContext();
```

### Multiplayer features

Demo source code: https://sdk.crazygames.com/MultiplayerDemoGame.zip

#### Instant multiplayer (verbatim)

```js
// this field was previously called isInstantJoin which is now deprecated,
// please use isInstantMultiplayer
window.CrazyGames.SDK.game.isInstantMultiplayer;
```

#### Room data

A room has these fields:

- `roomId`: unique across regions. Combine the room id with the region if needed.
- `isJoinable`: whether the player can invite others or be joined.
- `inviteParams`: passed to players who join or accept an invite.

Verbatim:

```js
// the player joins a room
window.CrazyGames.SDK.game.updateRoom({ roomId: "123eu" });

// the room is now open, the current player can invite other players or be joined by other players
// the inviteParams are just an example, you may have other parameters required to join a specific room
window.CrazyGames.SDK.game.updateRoom({
  isJoinable: true,
  inviteParams: { roomName: "123", region: "eu" },
});

// the room is full and no more players can join
window.CrazyGames.SDK.game.updateRoom({ isJoinable: false });

// the player left the room
window.CrazyGames.SDK.game.leftRoom();

// you can always mix more parameters, for example if the player joins a room and the room is already joinable
window.CrazyGames.SDK.game.updateRoom({
  roomId: "123eu",
  isJoinable: true,
  inviteParams: { roomName: "123", region: "eu" },
});
```

`updateRoom` takes partial updates and the fields merge, as the examples show. The docs give no return value. Whether it is synchronous is **UNVERIFIED**.

#### Room join listener (verbatim)

When a player joins a friend through an invite notification, an invite link or the friends drawer:

- If the player is already in the game, the listener fires.
- Otherwise the page loads, and `inviteParams` is set when the game starts.

```js
// don't forget to check window.CrazyGames.SDK.game.inviteParams on game start
// if it is not null, your game was already started from an invite link, and you should send the player to the correct room

function listener(inviteParams) {
  // send the user to the multiplayer room
}

// to add a listener
window.CrazyGames.SDK.game.addJoinRoomListener(listener);

// to remove a listener
window.CrazyGames.SDK.game.removeJoinRoomListener(listener);
```

#### Invite link (verbatim)

```js
const link = window.CrazyGames.SDK.game.inviteLink({
  roomName: 12345,
  param2: "value",
  param3: "value",
});
console.log("Invite link", link);
```

```js
// returns either a string or null if the parameter is missing
window.CrazyGames.SDK.game.getInviteParam("roomName");
```

```js
window.CrazyGames.SDK.game.inviteParams;
```

- `inviteParams` is `null` when the game was not started from an invite link.
- Add `region` to the link if rooms are region-bound.
- `inviteLink` returns synchronously, so the return value is a string.

#### Invite button (DEPRECATED, replaced by room data; verbatim)

```js
const link = window.CrazyGames.SDK.game.showInviteButton({
  roomName: 12345,
  param2: "value",
  param3: "value",
});
// the returned link looks the same as the link
// returned by the inviteLink method
console.log("Invite button link", link);
```

```js
window.CrazyGames.SDK.game.hideInviteButton();
```

Use `updateRoom` / `leftRoom` in new code.

---

## 3. Video ads

Source: https://docs.crazygames.com/sdk/video-ads/

```js
window.CrazyGames.SDK.ad;
```

### requestAd (verbatim)

```js
const callbacks = {
  adFinished: () => console.log("End midgame ad"),
  adError: (error) => console.log("Error midgame ad", error),
  adStarted: () => console.log("Start midgame ad"),
};
window.CrazyGames.SDK.ad.requestAd("midgame", callbacks);
// or
window.CrazyGames.SDK.ad.requestAd("rewarded", callbacks);
```

- The type is `"midgame" | "rewarded"`.
- Callbacks are `{ adStarted(): void; adFinished(): void; adError(error: {code, message}): void }`.
- The return value of `requestAd` is not documented: **UNVERIFIED**. Use the callbacks and do not await it.

> Make sure to mute the audio and pause the game when the ad starts (`adStarted` callback), and to unmute the audio and continue the game when the ad finishes/fails to load (`adError` and `adFinished` callbacks)

### Error data (verbatim)

```js
{
    "code": "unfilled",
    "message": "No ad available"
}
```

Error codes:

- `adsDisabled`: no ads in this session, for example during Basic Launch, in Kids mode, or offline. This replaced the old `adsDisabledBasicLaunch` code.
- `unfilled`
- `adblock`
- `adCooldown`: requested too soon. The usual midgame interval is 3 minutes, counting rewarded and preroll ads.
- `other`

### Adblock detection (verbatim)

```js
const result = await window.CrazyGames.SDK.ad.hasAdblock();
console.log("Adblock usage fetched", result);
```

- The game must still work with an adblocker. Detection is not foolproof.
- You may lock extras such as skins or some levels behind turning the adblocker off, with a notice.
- Turning the adblocker off usually needs a page refresh, so save progress first.

---

## 4. Banners

Source: https://docs.crazygames.com/sdk/banners/

```js
window.CrazyGames.SDK.banner;
```

### Static banner

Available sizes:

- 728x90 Leaderboard
- 300x250 Medium
- 320x50 Mobile
- 468x60 Main
- 320x100 Large Mobile

Verbatim:

```html
<div id="banner-container" style="width: 300px; height: 250px"></div>
```

```js
try {
  // await is not mandatory when requesting banners,
  // but it will allow you to catch errors
  await window.CrazyGames.SDK.banner.requestBanner({
    id: "banner-container",
    width: 300,
    height: 250,
  });
} catch (e) {
  console.log("Banner request error", e);
}
```

### Responsive banner

- The SDK picks a size that fits the container from: 970x90, 320x50, 160x600, 336x280, 728x90, 300x600, 468x60, 970x250, 300x250, 250x250, 120x600.
- The banner is centred in the container.
- If no size fits, nothing renders.

Verbatim:

```html
<div id="responsive-banner-container" style="width: 500px; height: 500px"></div>
```

```js
try {
  // await is not mandatory when requesting banners, but it will allow you to catch errors
  await window.CrazyGames.SDK.banner.requestResponsiveBanner("responsive-banner-container");
} catch (e) {
  console.log("Error on request responsive banner", e);
}
```

### Errors (verbatim example)

```js
{
    "code": "bannerCooldown",
    "message": "A banner has already been requested for container banner-container-crazygames-inner less than 20 seconds ago, please wait.",
    "containerId": "banner-container-crazygames-inner"
}
```

Error codes:

- `bannersDisabled`: during Basic Launch, in Kids mode, or in the mobile app. This replaced `bannersDisabledBasicLaunch` and `bannersDisabledMobileApp`.
- `unfilled`
- `missingId`
- `notVisible`: the container is not fully on the page.
- `noAvailableSizes`
- `notCreated`: the container is not in the DOM.
- `videoAdPlaying`
- `invalidSize`
- `bannerCooldown`
- `maxRefreshReached`: the per-session refresh limit was reached. **The limit value is UNVERIFIED.**
- `other`

### Refreshing and clearing

- To refresh, call `requestBanner` or `requestResponsiveBanner` again with the same container id.
- **Refreshes must be at least 20 seconds apart** for the same container.
- The container must be fully inside the game window.

Verbatim:

```js
window.CrazyGames.SDK.banner.clearBanner("banner-container");
// or
window.CrazyGames.SDK.banner.clearAllBanners();
```

Clear banners after hiding them. Otherwise the old banner flashes when the next one is requested.

---

## 5. User module

Source: https://docs.crazygames.com/sdk/user/

```js
window.CrazyGames.SDK.user;
```

### Availability (verbatim)

```js
const available = window.CrazyGames.SDK.user.isUserAccountAvailable;
console.log("User account system available", available);
```

This is `false` on other domains that embed the CrazyGames game. Always check it before using account features.

### getUser (verbatim)

```js
const user = await window.CrazyGames.SDK.user.getUser();
console.log("Get user result", user);
```

Returns `null` when the player is not logged in. The returned shape (verbatim):

```js
{
    "__dangerousUserId": "GAR5irLOPebfbol3QXww2WL1Ja61",
    "username": "SingingCheese.TLNU", // 6-20 chars (alfanumeric, period, underscores)
    "profilePictureUrl": "https://images.crazygames.com/userportal/avatars/4.png"
}
```

**Never use `__dangerousUserId` for authentication.** Use the token.

### System info (verbatim)

```js
const systemInfo = window.CrazyGames.SDK.user.systemInfo;
```

```js
{
    "countryCode": "US",
    "locale": "en-US",
    "device": {
        // possible values: "desktop", "tablet", "mobile"
        "type": "desktop"
    },
    "os": {
        //Format cfr. [ua-parser-js](https://github.com/faisalman/ua-parser-js){target=\_blank}
        "name": "Windows",
        "version": "10"
    },
    "browser": {
        //Format cfr. [ua-parser-js](https://github.com/faisalman/ua-parser-js){target=\_blank}
        "name": "Chrome",
        "version": "107.0.0.0"
    },
    "applicationType": "web" // possible values: "google_play_store", "apple_store", "pwa", "web"
}
```

- Use `locale` for the game language.
- Use `device.type` to choose mobile controls. Do not use touch detection.
- `applicationType` of `google_play_store` or `apple_store` means the game runs in the CrazyGames app.

### listFriends (verbatim)

```js
try {
  const friendsPage = await window.CrazyGames.SDK.user.listFriends({ page: 1, size: 10 }); // page starts at 1, max size is 50
  console.log("List friends result", friendsPage);
} catch (e) {
  console.log("Error:", e);
}
```

```js
{
    "friends": [
        {
            "id": "Uvqz2K6p7qOG9BMW0gW3Lso6lC02",
            "username": "SunMedusa.cWV0",
            "profilePictureUrl": "https://images.crazygames.com/userportal/avatars/16.png",
        }
    ],
    "page": 1,
    "size": 10,
    "hasMore": false,
    "total": 1
}
```

Error codes:

- `userNotAuthenticated`
- `rateLimited`: calls are limited to one every 250 ms.
- `requestInProgress`
- `unexpectedError`

### getUserToken (verbatim)

```js
try {
  const token = await window.CrazyGames.SDK.user.getUserToken({ signingKeyType: "IN_GAME_AUTH" });
  console.log("Get token result", token);
} catch (e) {
  console.log("Error:", e);
}
```

- `signingKeyType`:
  - `"IN_GAME_AUTH"` is recommended.
  - `"IN_GAME_AUTH_LEGACY"` is the default when the argument is omitted.
- Use the same key type for every call, because the SDK caches the token.
- The token lives for **1 hour**. The SDK refreshes it. Do not store it; call `getUserToken` each time you need it.
- Error codes: `userNotAuthenticated`, `unexpectedError`.

### showAuthPrompt (verbatim)

```js
try {
  const user = await window.CrazyGames.SDK.user.showAuthPrompt();
  console.log("Auth prompt result", user);
} catch (e) {
  console.log("Error:", e);
}
```

Error codes: `showAuthPromptInProgress`, `userAlreadySignedIn`, `userCancelled`.

Do not open the prompt automatically. Trigger it only from a Login button, which must not be the main call to action.

### Auth listener (verbatim)

```js
const listener = (user) => console.log("User changed", user);

// to add a listener
window.CrazyGames.SDK.user.addAuthListener(listener);

// to remove a listener
window.CrazyGames.SDK.user.removeAuthListener(listener);
```

- The listener fires on **login only**.
- Logout reloads the whole page.
- After a login, fetch the player's progress from your backend.

### Account link prompt, optional (verbatim)

```js
try {
  const response = await window.CrazyGames.SDK.user.showAccountLinkPrompt();
  console.log("Link account response", response);
} catch (e) {
  console.log("Error:", e);
}
```

- The response is `{ "response": "yes" }` or `{ "response": "no" }`.
- Error codes: `showAccountLinkPromptInProgress`, `userNotAuthenticated`.
- Full linking guide: https://docs.crazygames.com/sdk/user-linking/user-linking-html5-v3/ (fetched but not summarised here; only relevant if we keep separate in-game accounts for guests).

---

## 6. Server-side JWT verification

Sources: https://docs.crazygames.com/sdk/user/#verify-the-token, plus the live JWKS fetch described at the top.

| Item                        | Value                                                                                                                                                                               |
| --------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| JWKS URL (recommended)      | `https://userportal.crazygames.com/.well-known/jwks.json`                                                                                                                           |
| Key ids in the token header | `ingame-auth` for `IN_GAME_AUTH`, `ingame-auth-legacy` for `IN_GAME_AUTH_LEGACY`                                                                                                    |
| Legacy PEM key              | `https://sdk.crazygames.com/publicKey.json` returns `{ "publicKey": "-----BEGIN RSA PUBLIC KEY-----..." }`. Re-fetch it or cache it and re-fetch on failure, because it may change. |
| Algorithm                   | **RS256**                                                                                                                                                                           |
| Lifetime                    | 1 hour (`exp - iat = 3600` in the sample)                                                                                                                                           |
| Mandatory extra check       | **`payload.gameId` must equal our game ID**, shown on the Developer Portal under the game name. Without this check, a token from another game could log a user into ours.           |
| `iss` / `aud` claims        | Not documented and not in the sample payload: **UNVERIFIED**. Do not rely on them.                                                                                                  |

Payload (verbatim):

```js
{
    "userId": "UOuZBKgjwpY9k4TSBB2NPugbsHD3",
    "gameId": "20267",
    "username": "RustyCake.ZU9H", // 6-20 chars (alfanumeric, period, underscores)
    "profilePictureUrl": "https://images.crazygames.com/userportal/avatars/16.png",
    "iat": 1670328680,
    "exp": 1670332280
}
```

Recommended verifier using `jose` (verbatim):

```ts
import { createRemoteJWKSet, jwtVerify } from "jose";

export interface CrazyTokenPayload {
  userId: string;
  gameId: string;
  username: string; // 6-20 chars (alfanumeric, period, underscores)
  profilePictureUrl: string;
}

// Your game ID, available on the Developer Portal below the game name
const MY_GAME_ID = "YOUR_GAME_ID";

const crazyGamesJWKS = createRemoteJWKSet(
  new URL("https://userportal.crazygames.com/.well-known/jwks.json"),
);

export const DecodeCGToken = async (token: string): Promise<CrazyTokenPayload> => {
  const { payload } = await jwtVerify(token, crazyGamesJWKS, {
    algorithms: ["RS256"],
  });
  const crazyPayload = payload as unknown as CrazyTokenPayload;
  if (crazyPayload.gameId !== MY_GAME_ID) {
    throw new Error("The CrazyGames token belongs to another game");
  }
  return crazyPayload;
};
```

A legacy variant using `jsonwebtoken` and `axios` against `publicKey.json` with `RS256` also exists in the docs. Skip it: request `IN_GAME_AUTH` on the client and verify only against the JWKS.

Rules from the account-integration requirements:

- Link players by **`userId`**, never by `username`; usernames change.
- When a known user logs in, update the stored username and avatar from the token or `getUser`.
- Do not decode the token on the client. Use `getUser` for display data.

---

## 7. Data module (brief; we use our own backend)

Source: https://docs.crazygames.com/sdk/data/

- It has the same API as `localStorage` (verbatim): `clear(): void; getItem(key: string): string | null; removeItem(key: string): void; setItem(key: string, value: string): void;`, called as `window.CrazyGames.SDK.data.setItem("gold", 100);`.
- It only works if "Progress Save → Yes, using the Data Module" is selected when submitting. Otherwise it throws `dataModuleDisabled`.
- Limit is 1 MB (`dataLimitExcedeed`). Saves are debounced for 1 s, up to 30 s.
- Guest data stays in `localStorage` and is synced to the account on login.
- **For us:** progress save is satisfied by "use the User module to link back-end data to the user's CrazyGames account" (see the progress-save requirement). Do not select the Data Module toggle.
- Automatic Progress Save is the alternative. It is not allowed for games with in-game purchases.

---

## 8. Upload, packaging and hosting

Sources: https://docs.crazygames.com/requirements/technical/, https://docs.crazygames.com/faq/, https://docs.crazygames.com/resources/html5/sitelock/, https://docs.crazygames.com/sdk/intro/

What the docs state:

- **Uploads go through the Developer Portal** (https://developer.crazygames.com/), then "Submit a game". The upload area accepts dragged folders; the FAQ says Unity builds are uploaded by dragging the Build and StreamingAssets folders.
- **Hosting:** files are served from a CDN with cache handling done by CrazyGames, so no cache-busting is needed. Example served URL: `https://cubes-2048-io.game-files.crazygames.com/cubes-2048-io/13/index.html`. The pattern is `<slug>.game-files.crazygames.com/<slug>/<version>/index.html`, so the game is **not served at the domain root**.
- **Relative paths only.** "Never use absolute paths, as they will fail to load." For Vite this means `base: './'` (our inference).
- **Limits (Basic and Full):**
  - Total size ≤ 250 MB.
  - ≤ 1500 files.
  - Initial download ≤ 50 MB, measured up to the first `gameplayStart`.
  - ≤ 20 MB initial download to be eligible for the mobile homepage.
  - Without the SDK, total size must be ≤ 50 MB.
  - Externally loaded files are judged by time to gameplay, which must be ≤ 20 s.
- **Multiplayer servers are not provided**; we host our own backend. The game is on `*.game-files.crazygames.com`, so our API and WebSocket server must allow that origin for CORS and WebSocket `Origin` checks. This is our inference.
- **Iframe submission** of a game hosted on our own domain is possible. It earns revenue only with the SDK integrated, and CrazyGames recommends hosting on their side. For that case, CSP `frame-ancestors 'self' *.crazygames.com capacitor://*.crazygames.com;` is needed so the iOS app works.
- **Own sitelock**, if we add one, must allow `crazygames.com` and `*.crazygames.com`. Verbatim check:

```js
function isCrazyGames() {
  const hostname = window.location.hostname;
  return hostname === "crazygames.com" || hostname.endsWith(".crazygames.com");
}
```

- **Compression:** the docs say "CrazyGames supports only compressed builds (either Brotli or Gzip)" only on the **Unity** tab, about the Unity loader. Whether HTML5 uploads should be pre-compressed is **UNVERIFIED**. Upload plain files.
- **UNVERIFIED (not documented in the pages read):**
  - Whether an HTML5 upload is a zip or a folder drag.
  - Whether `index.html` must be at the root of the upload.
  - Exact allowed file types.

  The served-URL pattern implies `index.html` at the root of the upload; confirm this in the Developer Portal upload form.

---

## 9. Full Launch MUST checklist

Source pages: https://docs.crazygames.com/requirements/intro/, /requirements/technical/, /requirements/gameplay/, /requirements/ads/, /requirements/account-integration/, /requirements/multiplayer/, /requirements/game-covers/. /requirements/quality/ contains guidelines only and no MUSTs.

Full Implementation includes everything in Basic Implementation.

### Technical (/requirements/technical/)

- [ ] Total size ≤ 250 MB, ≤ 1500 files, relative paths only.
- [ ] Initial download (up to the first `gameplayStart`) ≤ 50 MB. Target ≤ 20 MB for the mobile homepage.
- [ ] Externally loaded content reaches gameplay in ≤ 20 s.
- [ ] Works in Chrome and Edge. Games that run badly in Safari get disabled there; games that run badly on 4 GB-RAM Chromebooks get disabled on ChromeOS.
- [ ] Supports mouse and keyboard, plus touch if mobile is supported.
- [ ] Playable in landscape on desktop.
- [ ] Mobile controls are chosen from `systemInfo.device.type`, not touch detection (strongly recommended).
- [ ] Mobile: `user-select: none` on `body`. Resume the iOS AudioContext after an interruption, on a user gesture.
- [ ] Mobile in the app: respect safe areas with the `--safe-area-inset-*` CSS variables. Source: /resources/crazygames-app/
- [ ] SDK integrated and `gameplayStart` fires when the player reaches gameplay.
- [ ] **`gameplayStart` / `gameplayStop`** are called correctly throughout.
- [ ] **The `muteAudio` setting is respected**, and it overrides the in-game audio toggle.
- [ ] User module used for the account integration (applies to us). Data module only if used.
- [ ] Optional: `loadingStart` / `loadingStop`.
- [ ] Any sitelock allows all CrazyGames origins, including the app origins.
- [ ] If the game collects personal data beyond SDK events, show a Terms or Privacy notice to new players. Prefer a non-blocking notice.

### Gameplay (/requirements/gameplay/)

- [ ] Readable at DPR 1 and at these iframe sizes:
  - 907x510, 1216x684, 1077x606, 821x462
  - 1366x768, 1920x1080, 1536x864, 1280x720
  - 800x450 (mobile), 1080x607 (tablet)
- [ ] **Physics are consistent across refresh rates** (144 Hz, 165 Hz).
- [ ] English localization. Any translations are accurate, chosen from `systemInfo.locale`, with English as the fallback.
- [ ] Intuitive controls. Avoid `Escape` (exits fullscreen) and `Ctrl/Cmd+W`. Support AZERTY (ZQSD).
- [ ] Loads fast, with no errors or crashes. Content is original.
- [ ] **No custom fullscreen button.**
- [ ] No cross-promotion. Limited exceptions apply (community links, store links on desktop, same-series links). **App Store links are never allowed.**
- [ ] PEGI 12 compliant.
- [ ] **New users land in gameplay immediately, with at most 1 click.**

### Ads (/requirements/ads/)

- [ ] Only ads requested through the CrazyGames SDK.
- [ ] Ads never interrupt gameplay, never trigger deceptively, and are never chained.
- [ ] No midgame ad on navigation buttons (menu, settings, shop).
- [ ] Pause the game and block the UI from the moment an ad is requested until `adFinished` or `adError`.
- [ ] Mute on `adStarted`, not on request. Unmute on `adFinished` or `adError`.
- [ ] Handle `adError`/unfilled: the game continues.
- [ ] Midgame frequency is handled by the SDK, so request at every natural break. Do not add our own cooldown.
- [ ] Rewarded ads:
  - Not offered too often; use a timer or hide the button.
  - No chaining.
  - Not pushed aggressively.
  - **No rewarded-ad button during active gameplay** (for a racer: not during the race).
  - Button in a consistent spot and not misleading. The decline option has the same size, font and colour.
  - The reward is clearly optional; do not delay or hide the skip button.
  - Show a video icon so players know an ad is involved.
  - Offer an alternative, such as buying the reward with coins.
  - Make the reward visible on `adFinished`. **Give no reward on `adError`.**
- [ ] Banners:
  - Only on useful screens that stay open ≥ 5 s on average.
  - Never cover game UI, at any size including mobile.
  - **Never during gameplay.**
  - Clearly distinct from game content.
  - At most 2 per screen.
  - No "Advertisement" label or background container is required.
- [ ] Adblock:
  - The game stays fully playable with no penalties.
  - Features may be locked, but only with a notice saying why.
  - No popups.
  - No rewarded buttons that do nothing.
- [ ] Basic Launch with the ads SDK integrated: the game must run smoothly while ads are disabled (`adsDisabled`). No frozen transitions and no dead rewarded buttons.

### Account integration (/requirements/account-integration/): in-game account with our own backend, full

- [ ] Progress is saved to the cloud. For us that means our backend, linked to the CrazyGames `userId`.
- [ ] New logged-in CrazyGames users are **registered and logged in automatically**. Returning users are logged in automatically.
- [ ] Guests can always play. Do not auto-trigger the auth prompt. Do not rely on local data alone to identify guests.
- [ ] On every game start, call `getUserToken` and verify it on the server, including the `gameId` check. Handle `userNotAuthenticated` by playing as a guest.
- [ ] Link by `userId`. Refresh the stored username and avatar on each login.
- [ ] Use the CrazyGames username and avatar. No separate in-game username or avatar.
- [ ] Detect a guest logging in during play with `addAuthListener`, then follow the logged-in flow, refreshing if needed.
- [ ] An optional Login button triggers `showAuthPrompt`. It is not the main CTA; top-right is suggested.
- [ ] **No in-game logout, and no external login options** (Google, Facebook, email).
- [ ] Handle multiple devices per user and multiple users per device.
- [ ] Recommended: if we create accounts for guests, use `showAccountLinkPrompt`.

### Multiplayer (/requirements/multiplayer/)

These must be met to be eligible for the Multiplayer landing page.

- [ ] `updateRoom` with `roomId` (unique, including region), `isJoinable` and `inviteParams`, plus `leftRoom`. Joiners skip onboarding, or onboarding is skippable.
- [ ] `inviteLink` if the game offers copyable in-game invite links.
- [ ] **Instant multiplayer:** when `isInstantMultiplayer` is true, launch straight into a new private room with default settings and make it joinable immediately.
  - An intermediate configuration screen is OK.
  - Games with 20+ players may drop the player into public play instead.
- [ ] Round-based games: the group keeps playing together after a match, in the same room or by all moving to one new room.
- [ ] Submit lobby sizes with the build.
- [ ] Show CrazyGames usernames in-game.
- [ ] If there is chat:
  - Respect `settings.disableChat`.
  - Moderation (at least a profanity filter) is required.
  - User-generated content also needs moderation.
- [ ] Guidelines, not MUSTs:
  - Room join listener for joining without a reload.
  - Join or spectate an ongoing room.
  - Use `listFriends`.
- Multiplayer games that need a large audience may skip Basic Launch. They then need the full integration from day one.

### Submission assets (/requirements/game-covers/)

- [ ] 3 covers:
  - Landscape 1920x1080 (16:9)
  - Portrait 800x1200 (2:3)
  - Square 800x800
- [ ] Covers have consistent visuals and no borders. The only text is the title; no "New" or "Play". No icons or store logos, no unlicensed art, no blurry images.
- [ ] Preview videos are mandatory, in landscape 1080p 16:9 and portrait 1080p 2:3.
- [ ] Video rules:
  - 15–20 s.
  - ≤ 50 MB.
  - No sound.
  - No black bars or logo intros, no default cursor, no promotional text or icons, no fast-forward.
  - The first frame is the static cover.
- [ ] Metadata: description and controls. Source: /requirements/intro/

---

## 10. Hand-written TypeScript declaration

Derived from the doc samples above. **Not official**: no types package exists. Fields not shown in the docs are left out.

```ts
type CGEnvironment = "local" | "crazygames" | "disabled";
interface CGError {
  code: string;
  message: string;
  containerId?: string;
}
interface CGSettings {
  muteAudio: boolean;
  disableChat: boolean;
}
type CGInviteParams = Record<string, string>; // UNVERIFIED value type; inviteLink accepts numbers too
interface CGUser {
  __dangerousUserId: string;
  username: string;
  profilePictureUrl: string;
}
interface CGSystemInfo {
  countryCode: string;
  locale: string;
  device: { type: "desktop" | "tablet" | "mobile" };
  os: { name: string; version: string };
  browser: { name: string; version: string };
  applicationType: "google_play_store" | "apple_store" | "pwa" | "web";
}
interface CGAdCallbacks {
  adStarted?: () => void;
  adFinished?: () => void;
  adError?: (e: CGError) => void;
}

interface CrazyGamesSDK {
  init(): Promise<void>;
  environment: CGEnvironment;
  game: {
    settings: CGSettings;
    addSettingsChangeListener(l: (s: CGSettings) => void): void;
    removeSettingsChangeListener(l: (s: CGSettings) => void): void;
    gameplayStart(): void;
    gameplayStop(): void;
    loadingStart(): void;
    loadingStop(): void;
    happytime(): void;
    reportGameCompletedPercentage(percent: number): void;
    isOfflineMode: boolean;
    setGameContext(ctx: Record<string, unknown>): void;
    clearGameContext(): void;
    isInstantMultiplayer: boolean;
    updateRoom(room: {
      roomId?: string;
      isJoinable?: boolean;
      inviteParams?: Record<string, unknown>;
    }): void;
    leftRoom(): void;
    addJoinRoomListener(l: (p: CGInviteParams) => void): void;
    removeJoinRoomListener(l: (p: CGInviteParams) => void): void;
    inviteLink(params: Record<string, string | number>): string;
    getInviteParam(key: string): string | null;
    inviteParams: CGInviteParams | null;
  };
  ad: {
    requestAd(type: "midgame" | "rewarded", callbacks: CGAdCallbacks): void; // return value UNVERIFIED
    hasAdblock(): Promise<boolean>;
  };
  banner: {
    requestBanner(o: { id: string; width: number; height: number }): Promise<void>;
    requestResponsiveBanner(containerId: string): Promise<void>;
    clearBanner(containerId: string): void;
    clearAllBanners(): void;
  };
  user: {
    isUserAccountAvailable: boolean;
    systemInfo: CGSystemInfo;
    getUser(): Promise<CGUser | null>;
    getUserToken(o?: { signingKeyType: "IN_GAME_AUTH" | "IN_GAME_AUTH_LEGACY" }): Promise<string>;
    showAuthPrompt(): Promise<CGUser>;
    addAuthListener(l: (u: CGUser | null) => void): void;
    removeAuthListener(l: (u: CGUser | null) => void): void;
    showAccountLinkPrompt(): Promise<{ response: "yes" | "no" }>;
    listFriends(o: { page: number; size: number }): Promise<{
      friends: { id: string; username: string; profilePictureUrl: string }[];
      page: number;
      size: number;
      hasMore: boolean;
      total: number;
    }>;
  };
  data: {
    clear(): void;
    getItem(k: string): string | null;
    removeItem(k: string): void;
    setItem(k: string, v: string): void;
  };
}
declare global {
  interface Window {
    CrazyGames?: { SDK: CrazyGamesSDK };
  }
}
```

The following types are inferred from the samples and are **UNVERIFIED**:

- `hasAdblock` resolving to a `boolean`
- `banner.*` resolving to `void`
- the argument passed to the auth listener
- the `inviteParams` value types

---

## 11. Gotchas specific to Taxiworld

These are inferences from the docs, not doc text.

- The production host is not CrazyGames, so the environment is `disabled` and every SDK call throws. Wrap all SDK calls behind an `environment !== "disabled"` guard, or load the script only on the CrazyGames build.
- `localhost:5173` (Vite) counts as `local`. A LAN IP needs `?useLocalSdk=true`.
- Fire the first `gameplayStart` only when the cab is drivable. Everything loaded before it, including city JSON and three.js assets, counts toward the 50 MB limit (20 MB for mobile).
- Physics must not depend on refresh rate. The shared physics should run on a fixed timestep.
- No rewarded-ad buttons or banners while driving a fare. Midgame ads only at shift end, results screens and similar breaks.
- The account model requires automatic login by `userId` from the verified JWT, and no external login in the CrazyGames build.
