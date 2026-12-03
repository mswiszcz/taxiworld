# Poki SDK: implementation reference for Taxiworld

Researched 2026-12-03. Builds on `docs/distribution/research/Poki.md` (process, exclusivity, revenue, policy conflicts). This file is about the API only.

Tags:

- **[DOC]**: stated in an official Poki doc page (URL given per section).
- **[SRC]**: read from Poki's own published code: the loader `https://game-cdn.poki.com/scripts/v2/poki-sdk.js` (6.6 KB), the core it loads `https://game-cdn.poki.com/scripts/75dbdbca9714645db340de3ded756416151db286/poki-sdk-core-75dbdbca9714645db340de3ded756416151db286.js` (fetched 2026-12-03), or the official typed wrapper `github.com/poki/npm-sdk` (`@poki/sdk` 0.0.5 on npm, published 2026-09-08). Behaviour, not a contract. It can change with any SDK release.
- **UNVERIFIED**: not found in any official source I could read.

Source note: every old `sdk.poki.com/*` URL now redirects to `developers.poki.com/guide/*`. `sdk.poki.com/debug` returns 522. There is no separate "advanced" or "debug" page any more. The pages read were: sdk-html5, sdk-overview, accounts, requirements-quality, external-resources-policy, working-with-poki, inspector, game-events, adding-your-game, player-fit-test, web-fit-test, how-testing-works, playtesting, easy-access, monetization, how-monetization-works, p4d-platform, netlib, plus the `poki/poki-cli` and `poki/npm-sdk` READMEs.

---

## 0. Method inventory

The loader script defines this stub surface. It queues calls until the core loads, then replays them [SRC loader]:

```
init, initWithVideoHB, commercialBreak, rewardedBreak, displayAd, destroyAd, getLeaderboard,
shareableURL, getURLParam, getLanguage, getDeviceInfo, isAdBlocked, getUser, getToken, login,
generateScreenshot, measure,
captureError, customEvent, gameInteractive, gameLoadingFinished, gameLoadingProgress,
gameLoadingStart, gameplayStart, gameplayStop, happyTime, logError, muteAd, roundEnd, roundStart,
sendHighscore, setDebug, setDebugTouchOverlayController, setLogging, setPlayerAge,
setPlaytestCanvas, enableEventTracking, openExternalLink, updateGameAndReload, playtestSetCanvas,
playtestCaptureHtml{Once,Force,On,Off}, movePill, showLeaderboard
```

Documented in the current guide [DOC]: `init`, `gameLoadingFinished`, `gameplayStart`, `gameplayStop`, `commercialBreak`, `rewardedBreak`, `shareableURL`, `getURLParam`, `movePill`, `measure`, `login`, `getUser`, `getToken`, `openExternalLink`.

Typed in the official wrapper but not in the guide [SRC npm-sdk]: `setDebug`, `setLogging`, `displayAd`, `destroyAd`, `getLanguage`, `getDeviceInfo`, `showLeaderboard`, `captureError`, `enableEventTracking`, `playtest*`.

Taxiworld needs: `init`, `gameLoadingFinished`, `gameplayStart`, `gameplayStop`, `commercialBreak`, `rewardedBreak`, `shareableURL`, `getURLParam`, `getUser`, `getToken`, `login`, `openExternalLink`, `getDeviceInfo`, `getLanguage`, `measure`, and maybe `movePill`.

Option: `@poki/sdk` (npm) is an official typed wrapper. It does **not** bundle the SDK. It forwards to `window.PokiSDK` and throws `PokiSDK not loaded` when the global is missing. It adds a dependency for about 200 lines of types, so the hand-written declaration in section 9 is the leaner choice.

---

## 1. Loading

Source: https://developers.poki.com/guide/sdk-html5 , https://developers.poki.com/guide/sdk-overview

### Script [DOC]

```html
<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js"></script>
```

"Add the following HTML within the `<head>` tags of your game HTML." This is a CDN script, but it is Poki's own, so the external-resources ban does not apply to it.

How the loader works [SRC]:

- It picks a core version (`window.pokiSDKVersion` || `?ab=` || a hard-coded hash), then injects `https://game-cdn.poki.com/scripts/<ver>/poki-sdk-core-<ver>.js` with `crossOrigin="anonymous"`.
- The stub `shareableURL` **rejects** until the core has loaded. Call it only after `init()` resolves.
- The loader has **no `onerror` handler**. If an ad blocker blocks the core file, queued promises (`init`, `getUser`, and so on) **never settle**. If the loader itself is blocked, `window.PokiSDK` is `undefined`.

### init() [DOC]

```js
PokiSDK.init()
  .then(() => {
    console.log("Poki SDK successfully initialized");
    // fire your function to continue to game
  })
  .catch(() => {
    console.log("Initialized, something went wrong, load your game anyway");
    // fire your function to continue to game
  });
```

Signature [SRC npm-sdk]: `init(options?: { debug?: boolean; logging?: boolean; submitScore?: ... }): Promise<void>`.

Promise semantics:

- [DOC] Continue into the game in **both** `then` and `catch`. The docs never say _when_ it rejects.
- [SRC core] In this core build, `init` only ever resolves. It resolves when the ad stack fires its ready event, or after 10 ms in no-ads mode. A second call logs `PokiSDK.init() called more than once` and returns the same promise.
- **UNVERIFIED:** "rejects on adblock". The code shows an ad-stack failure path that never calls `onReady`, so with a blocker `init()` may **hang** rather than reject.
- **Implementation consequence:** guard against a missing `window.PokiSDK`, and race `init()` against a timeout (for example 5 s). Treat timeout or rejection as "no ads". The game must stay playable with an ad blocker (hard requirement).

### gameLoadingFinished() [DOC]

```js
// fire loading function here
PokiSDK.gameLoadingFinished();
```

- Fire it once, when loading is done. It drives the "conversion to play" (C2P) metric.
- [SRC] It also triggers an automatic screenshot in the Inspector.
- `gameLoadingStart` and `gameLoadingProgress` exist as stubs but are undocumented. Skip them.

### Debug mode and local testing [SRC core unless marked]

Debug mode is resolved in `init` as follows:

- **On by default** when the hostname is `localhost`, `127.0.0.1` or `[::1]`.
- **Forced on** inside the Inspector (host `inspector-uploads.poki-user-content.com`, referrer containing `inspector.poki.dev`, or `?inspector=1`).
- **Forced off** on production hosts ending in `.poki-gdn.com` or `.gdn.poki.com`. Calling `setDebug(true)` there only sends a "debugTrueInProduction" tracking event.
- `?pokiDebug=true` turns debug on. `?pokiLogging=<anything>` turns logging on.
- `PokiSDK.setDebug(true|false)` and `init({ debug, logging })` set it in code.

In debug mode:

- Ads render as placeholder or test ads.
- `getUser()` returns the mock `{ username: 'TestUser', avatarUrl: 'https://a.poki-cdn.com/img/placeholder_gradient.png', optedIn: true }`, as documented in the [DOC accounts] debug-mode section (`optedIn` comes from SRC).
- `login()` resolves immediately.
- `getToken()` returns a long-lived JWT (see section 5).

`?pokiDebug=true` itself is not mentioned anywhere in the current docs. It is SRC-only.

### Poki Inspector [DOC https://developers.poki.com/guide/inspector]

- URL: `https://inspector.poki.dev`. "open your game's folder to upload it". The overview page adds: "drag in your game folder (with an `index.html`)".
- If the game is already uploaded to Poki for Developers (P4D), open it from **Versions → Actions → Inspector**. **Preview** mode in the same place "shows the game as it will appear live on Poki" [DOC p4d-platform].
- It has QA module checklists, an **Event Log** of every SDK call, game details (loading time and file size), a Desktop/Mobile toggle (mobile mode shows a QR code, and events still stream to the log), Scaling Tests (preset sizes and devices), and Warnings: External Resources, Image Optimization, and Unexpected Behavior Detected.
- [SRC] The Inspector serves the build from `https://inspector-uploads.poki-user-content.com`. It also emits warnings such as `pointer-lock-during-ad` and `bad-behavior: rewrite_query_params`. **Do not strip the query string** with `history.replaceState`, because Poki passes its parameters there.

### CLI upload [DOC sdk-overview, https://github.com/poki/poki-cli]

```sh
npx @poki/cli init --game GAME_ID --build-dir dist   # writes poki.json {game_id, build_dir}
npx @poki/cli auth login                             # developer runs this once, by hand — never an agent
npx @poki/cli versions upload --wait --format json   # modern; legacy `poki upload` is deprecated
```

- Requires Node ≥ 20.7.
- The README says an agent must **never** run `auth login` itself.
- Run `npx @poki/cli` with no arguments for its structured help. Pin an exact `@poki/cli@VERSION` in CI, because only `init`, `auth *` and the legacy `upload` carry a compatibility guarantee.

---

## 2. Gameplay events

Source: https://developers.poki.com/guide/requirements-quality , https://developers.poki.com/guide/sdk-overview

[DOC] Rules:

- "SDK events should not fire twice in succession": no `gameplayStart` → `gameplayStart`, and no `gameplayStop` → `gameplayStop`.
- "`gameplayStart()` must fire on the player's first input (not on load)."
- "`gameplayStop()` must fire on any gameplay interruption (pause, menu open, level end, cutscene)."
- "It should not be possible to fire any SDK events during midrolls or rewarded videos."
- Keyboard games: "implement ESC or spacebar for pause/resume", and fire the matching events.

[DOC] Order of events:

| Moment            | Sequence                                                   |
| ----------------- | ---------------------------------------------------------- |
| Startup           | `gameLoadingFinished()` → `gameplayStart()`                |
| Death and restart | `gameplayStop()` → `commercialBreak()` → `gameplayStart()` |
| Death and revive  | `gameplayStop()` → `rewardedBreak()` → `gameplayStart()`   |
| Next level        | `gameplayStop()` → `commercialBreak()` → `gameplayStart()` |
| Pause / unpause   | `gameplayStop()` → `commercialBreak()` → `gameplayStart()` |

"If an ad fires without interrupting gameplay (say, watching an ad to unlock a skin from a menu), no `gameplayStop()` or `gameplayStart()` is needed around it."

[SRC core] Behaviour behind the rules:

- A `gameplayStart` within 50 ms of a `gameplayStop` counts as a "bad event". After 10 of them, `gameplayStart`, `gameplayStop` **and** `commercialBreak` are silently ignored ("ignored because of too many events").
- `gameplayStart` holds a screen wake lock and `gameplayStop` releases it.
- The first `gameplayStart` starts the ads-after-timer, so a `commercialBreak` before the first start counts as a preroll.

Taxiworld mapping:

- Start: first input after spawning in a match.
- Stop: match end/results, pause menu, garage/menus, disconnect.
- Keep a boolean in the adapter so start and stop always alternate.
- Multiplayer note: a "pause" on our side does not freeze the server world, but the SDK only cares about whether the player is playing.

---

## 3. Ads

Source: https://developers.poki.com/guide/sdk-html5 , https://developers.poki.com/guide/requirements-quality , https://developers.poki.com/guide/how-monetization-works

### commercialBreak [DOC]

```js
// pause your game here if it isn't already
PokiSDK.commercialBreak(() => {
  // you can pause any background music or other audio here
}).then(() => {
  console.log("Commercial break finished, proceeding to game");
  // if the audio was paused you can resume it here (keep in mind that the function above to pause it might not always get called)
  // continue your game here
});
```

```js
// gameplay stops (don't forget to fire gameplayStop)
// fire your mute audio function
// fire your disable keyboard input function
PokiSDK.commercialBreak().then(() => {
  console.log("Commercial break finished, proceeding to game");
  // fire your unmute audio function
  // fire your enable keyboard input function
  PokiSDK.gameplayStart();
  // fire your function to continue to game
});
```

- Signature: `commercialBreak(onStart?: () => void): Promise<void>`.
- **The callback runs only when an ad actually starts.** It may never be called. The promise always resolves and never rejects [SRC].
- "Not every `commercialBreak()` triggers an ad. Poki's system decides when a player is ready for another ad."
- Requirement: "`commercialBreak()` must fire only when exiting a pause and heading back into gameplay" (closing pause and returning to play is correct; leaving gameplay for level select is wrong).
- Mute audio and disable keyboard input during the break.
- "do not implement internal ad timers". Poki owns frequency, so remove the CrazyGames-style cooldown in the Poki adapter.
- [SRC] Pointer lock held during an ad is flagged by the Inspector, so release pointer lock before the break.

### rewardedBreak [DOC + SRC]

```js
// pause your game here if it isn't already
PokiSDK.rewardedBreak(() => {
  // you can pause any background music or other audio here
}).then((success) => {
  if (success) {
    // video was displayed, give reward
  } else {
    // video not displayed, should not give reward
  }
  // if the audio was paused you can resume it here (keep in mind that the function above to pause it might not always get called)
  console.log("Rewarded break finished, proceeding to game");
  // continue your game here
});
```

- Signature [SRC npm-sdk]: `rewardedBreak(onStartOrArgs?: (() => void) | { onStart?: () => void; size?: 'small' | 'medium' | 'large' }): Promise<boolean>`.
- `size` maps to 1, 2 or 3 ads in the core. The `size` option is **not in the guide**, and the requirements say "don't require players to watch multiple consecutive videos for a single reward". Use the default (`small`).
- It resolves `true` or `false` and never rejects.
- A rewarded break resets the commercial-break timer.
- UI rules [DOC requirements] (full list in Poki.md):
  - Rewarded buttons show a 🎬 icon and are not green.
  - An equal-or-larger standard continue button sits next to or above the reward button.
  - No reward on an ad blocker, and no custom ad-blocked message.

### Banners and display ads

- [DOC how-monetization-works / easy-access] The only display format in the docs is **Gamebar Display ads**: "a mobile format in the title bar that earns extra without any work from you", for portrait-capable games.
- [SRC] `displayAd(container, size, onCanDestroy?, onDisplayRendered?)` and `destroyAd(container?)` exist in the SDK and in `@poki/sdk` types. The loader stub immediately calls `onCanDestroy`.
- **UNVERIFIED:** whether `displayAd` is allowed or served for web games. It is not documented, the size strings are not documented, and the policy says the Poki SDK handles ads. Treat the banner as a no-op on Poki.

### Other ad helpers [SRC]

- `isAdBlocked()` returns `false` / `undefined` in this build. It is useless, so do not build on it.
- `muteAd()` and `setVolume()` exist but are undocumented.

---

## 4. Shareable URLs (party invites)

Source: https://developers.poki.com/guide/sdk-html5#shareable-urls--url-manipulation

```js
PokiSDK.shareableURL({}).then((url) => {});

// example
const params = {
  id: "myid",
  type: "mytype",
  // ... any other param
};

PokiSDK.shareableURL(params).then((url) => {
  console.log(url);
  // if run on e.g. https://poki.com/en/g/my-awesome-game it will return https://poki.com/en/g/my-awesome-game?gdid=myid&gdtype=mytype
});
```

```js
PokiSDK.getURLParam("<param name>");

// example
const id = PokiSDK.getURLParam("id");
// this will return either the gdid param set on poki.com or the id param on the current url
```

Signatures [SRC npm-sdk]: `shareableURL(params?: Record<string, any>): Promise<string>`, `getURLParam(key: string): string`. `getURLParam` returns `""` when the parameter is missing.

Behaviour [SRC core]:

- **On Poki or in the Inspector:** it reads `poki_url` from the iframe query, prefixes every non-null param with `gd`, resolves `${poki_url}?gd...`, and posts `setPokiURLParams` to the parent. That means it **also rewrites the poki.com address bar**.
- **Top-level window (our own site):** it resolves `${origin}${pathname}?<params unprefixed>`.
- **Any other iframe:** it **rejects** with `Error("shareableURL only works on Poki or a top level frame")`.
- `getURLParam(name)` reads `gd<name>` first, then `<name>`, from the **iframe's own `location.search`**. Poki therefore forwards `gd*` params from the poki.com URL into the game iframe URL.

How a joined player arrives:

- They open `https://poki.com/<lang>/g/<slug>?gdparty=ABC`, and the game reads `PokiSDK.getURLParam('party') === 'ABC'`.
- The forwarding is inferred from the code and the doc comment. It has **not** been tested end to end. Verify it in P4D Preview or the Inspector.

Constraints:

- Call only after `init()` resolves.
- Values are strings.
- Keep param names short and alphanumeric.

---

## 5. User accounts and login

Source: https://developers.poki.com/guide/accounts

```ts
interface User {
  username: string;
  avatarUrl: string;
}
login(): Promise<void>
getUser(): Promise<User | null>
getToken(): Promise<string | null>
```

`login()` [DOC]:

- "Only call it in response to a user interaction that requires an account; avoid calling it automatically on game load."
- If the user is already logged in, it resolves immediately.
- A successful login causes a **full page refresh**, so the promise effectively never resolves in that case.
- It rejects when the panel is closed or after 45 s. The error messages [SRC] are `"User closed the auth panel without signing in."` and `"Login timeout. User took too long to complete the action."`

```js
try {
  await PokiSDK.login();
  // The page will reload if the user logs in.
  // In case the user is already logged in, the promise resolves instantly and you can continue from here.
  const user = await PokiSDK.getUser();
  console.log("User logged in:", user.username);
} catch (error) {
  console.log("Login failed:", error.message);
  // User closed auth panel or login timed out
}
```

`getUser()` [DOC]:

- Returns `null` when the user is logged out.
- "Throws an exception if User Accounts is not enabled, or if the user has opted out."
- Call it after load to cover every user state.
- [SRC] The real object also has `optedIn: boolean`.

```js
try {
  const user = await PokiSDK.getUser();
  if (user) {
    console.log(`Welcome ${user.username}!`);
  } else {
    // User is not logged in, you can call PokiSDK.login() to prompt it
    console.log("User not logged in");
  }
} catch (error) {
  // user accounts is not available or user opted out of the feature
}
```

`getToken()` [DOC]:

- Returns a game-specific **JWT** for the user, or `null`.
- It throws under the same conditions as `getUser()`.
- "The token expires after 1 minute for security. Do not store it or use it for anything other than verifying with the Poki endpoint to obtain the persistent `user_id`. Generate a new token each time you need to verify a user."

```js
try {
  const token = await PokiSDK.getToken();
  if (token) {
    // Send the token to your backend and verify it to obtain the user_id
    fetch("/your/backend/service", ...);
  } else {
    console.log("No authentication token available");
  }
} catch (error) {
  // user accounts is not available or user opted out of the feature
}
```

### Server verification [DOC]

```js
// Backend verification example
async function verifyPokiToken(token, teamApiKey) {
  const response = await fetch("https://user-vault.poki.com/auth/verify-token", {
    method: "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "X-Poki-Team-Api-Key": teamApiKey,
    },
  });

  if (response.ok) {
    const verificationResult = await response.json();
    console.log("Token is valid:", verificationResult); // { user_id: "unique-user-identifier" }
    return verificationResult.user_id;
  } else {
    console.log("Token verification failed");
    return null;
  }
}
```

- Endpoint: `GET https://user-vault.poki.com/auth/verify-token`.
- Headers: `Authorization: Bearer <jwt>` and `X-Poki-Team-Api-Key: <key>`.
- "You'll need to obtain your `X-Poki-Team-Api-Key` from your account manager." There is no self-serve key, so this is gated on having an account manager, which means a signed deal.
- The response is `{ user_id }`. The `user_id` is "immutable and unique per game", so use it as the primary key.
- **The response carries no username.** Take the display name from the client's `getUser().username`, or from our own name field. Any other response fields are UNVERIFIED.
- Probe on 2026-12-03 [SRC]: an unauthenticated GET returns `401 text/plain "Invalid token"` from Cloudflare. Treat any non-2xx response as "not verified".

### JWT format [SRC]

- In debug mode, `getToken()` returns a fixed HS256 JWT whose payload is `{"userID":"lUSFh+ER6Hio7TxcEoOsGuRrZ5M04WPJZdCPAgOVrJ8fnPA4f+vhoQ8=","iss":"Poki","exp":2392275447}`.
- [DOC] That debug token "works with the Poki verification endpoint" and resolves to `user_id` `"debug-user-id"`.
- **The claim is `userID`, not `user_id`, and is opaque or encrypted. Do not decode it.** Always call the endpoint, because there is no public signing key (HS256).

### Other account behaviour

- Cloud saves sync `localStorage` and IndexedDB automatically, with a 1 MB gzip cap. Prefix keys with `poki_ignore` to exclude them.
- Taxiworld session tokens and caches must be named `poki_ignore*`, or they will roam across devices.
- **UNVERIFIED:** how "Accounts must be enabled for the game" is switched on (by P4D setting or by request). The docs only imply it through the throw condition.
- **UNVERIFIED:** whether usernames are pre-moderated by Poki. Our profanity filter still applies to any name _we_ let players type (section 6).

---

## 6. Requirements that affect code

Sources: https://developers.poki.com/guide/requirements-quality , https://developers.poki.com/guide/external-resources-policy , https://developers.poki.com/guide/easy-access

### External requests and CSP [DOC]

- "Poki blocks all external requests by default." It is enforced with a Content Security Policy (CSP).
- Request approval in **P4D → your game → Settings → CSP**: "the exact link(s) and a short explanation of how they're used".
- "Multiplayer servers: externally hosted game servers are fine once approved." Leaderboards and analytics are reviewed case by case. Google products are never approved.
- After approval: "please re-upload your latest version. This makes sure the cache resets".
- **UNVERIFIED:** CSP syntax. It is unclear whether `wss://` must be listed separately from `https://`, whether wildcards are accepted, and whether ports matter. List both `https://api.<host>` and `wss://<ws-host>` explicitly with full origins.
- Not allowed: Google Fonts, externally hosted images or audio, CDN libraries, chat, and email/Google/Facebook login.

### Game origin (for CORS and WebSocket `Origin` checks) [SRC]

- Production game iframe hosts end in **`.poki-gdn.com`** or **`.gdn.poki.com`**. The full subdomain format is **UNVERIFIED**.
- Inspector: `https://inspector-uploads.poki-user-content.com`.
- Allowlist pattern: `https://*.poki-gdn.com`, `https://*.gdn.poki.com`, and `https://inspector-uploads.poki-user-content.com`. These suit the existing `originMatcher` patterns in `server/src/http/origins.ts`.
- Confirm the real `Origin` header from server logs during the first Inspector or Preview run.
- The iframe sits on poki.com, so cookies are third-party. Do not rely on cookies, and keep the bearer-token auth.

### Privacy policy [DOC]

- requirements-quality: "if your game links externally (even for analytics exemptions), include an in-game, accessible Privacy Policy UI and provide us a hosted policy URL (no Google Doc links)."
- external-resources-policy: "Provide an up-to-date privacy policy: hosted on a live webpage accessible to all players, linked inside the game, and clearly describing how the external service handles user data."
- Poki will not review it or provide a template.

### Usernames and chat [DOC]

- "Profanity filtering: for multiplayer games with username input, implement strict profanity filtering using the provided bad words list (https://github.com/MauriceButler/badwords/blob/master/array.js) (expand it further for your games)."
- No chat. Use emotes instead.

### External links [DOC]

- "Any buttons that open external links when clicked … are required to fire the following SDK rather than directly leading to the URL. `PokiSDK.openExternalLink('URL');`"
- The hard requirements also say to "Remove … outgoing links". Keep only the privacy policy link.
- [SRC] `openExternalLink(url: string): void` posts to the parent, and Poki opens the link.

### Audio and mute [DOC]

- "automatically mute game audio during advertisement playback". Mute in `onStart` **and** before the call, because `onStart` may not fire.
- No mute or settings UI rule is documented. **UNVERIFIED** whether Poki's page offers its own mute.

### Mobile and touch [DOC + SRC]

- [DOC] Desktop, mobile and tablet support is a hard requirement. "Force mobile control schemes on tablets."
- [DOC] Cover the full screen on mobile. Portrait is strongly advised: more C2P, plus Gamebar ads.
- [DOC] Proportional 16:9 at 640×360, 836×470 and 1031×580 on desktop.
- [SRC] `PokiSDK.getDeviceInfo().category` is `'mobile' | 'tablet' | 'desktop'`. It honours a `?device=` override and detects iPadOS (MacIntel with touch). **Use it to choose the control scheme** on Poki. It is not in the guide.
- `movePill(topPercent 0..50, topPx)` moves the mobile Poki pill. The default is `(0, 24)`. The pill is 46×62 px below 1211 px width.

### Keyboard [DOC]

- ESC or Space toggles pause, firing `gameplayStop`/`gameplayStart` and `commercialBreak` on resume.
- Prevent page scroll with this snippet:

```js
window.addEventListener("keydown", (ev) => {
  if (["ArrowDown", "ArrowUp", " "].includes(ev.key)) {
    ev.preventDefault();
  }
});
window.addEventListener("wheel", (ev) => ev.preventDefault(), { passive: false });
```

### Fullscreen

**UNVERIFIED.** No current page or SDK method covers fullscreen requests or a fullscreen button. Ask Developer Support before shipping our own fullscreen button.

### Incognito [DOC]

"wrap localStorage operations in a try/catch. Your game must stay playable."

### Loading time [DOC]

- "Players tend to move to another game if loading takes more than 10 seconds"
- Progressive loading: "download only the essentials first … fetch the rest in the background".
- There is **no MB limit published** (UNVERIFIED). A third-party guide's "< 8 MB" figure is not official.

### No in-app purchases or other ads [DOC]

Hide every purchase UI and every non-Poki ad. Our billboard ad portal must be off on Poki.

### Clean build [DOC]

"remove all development tools, debug code, and testing artifacts before publication."

---

## 7. Test uploads (Player Fit, Web Fit) and submission

Sources: https://developers.poki.com/guide/adding-your-game , https://developers.poki.com/guide/how-testing-works , https://developers.poki.com/guide/player-fit-test , https://developers.poki.com/guide/web-fit-test , https://developers.poki.com/guide/p4d-platform

### Build format

- [DOC] The Inspector takes a **folder containing `index.html`** (drag and drop). P4D takes "a web build" through **Versions → Upload New Version**, or through the CLI pointed at `build_dir`.
- **UNVERIFIED:** whether the P4D web upload is a zip or a folder, the size limits, and the file-count limits. The CLI archives the build directory itself.
- **UNVERIFIED but required in practice:** relative asset paths. The game is served from a CDN path Poki chooses. Set Vite `base: './'` and avoid absolute `/assets/...` URLs and root-relative fetches of `shared/data/<city>.json`.
- Poki's CSP blocks our CDN and hosts until approved, so city JSON and models must be bundled in the build or served from an approved host.

### Flow [DOC]

1. Upload.
2. Content moderation, for games not yet in QA, soft or global release.
3. Playtests: 10 recordings each.
4. After 10 watched recordings and an uploaded **thumbnail**, the Player Fit test unlocks:
   - 500 players, about 5 h per test, up to 2 per day.
   - It measures playtime only.
   - Healthy result: an average above 3 min and at least 25 % of plays over 3 min.
5. Web Fit test:
   - About 10 k players on category pages, about 3 to 7 days, and it cannot be stopped.
   - It scores CTR, time on page and **C2P (visitors reaching the first `gameplayStart()`)**, so `gameplayStart` must be implemented before the test.
   - Ads are optional at this stage. If implemented, placeholder ads show and earn nothing.
   - Multiplayer: "Connect to your existing servers if you have a player base, or add bots."
6. Pass Web Fit, and the game is automatically submitted for final review (1 to 2 weeks). Release follows in 2 to 3 months.

### Implications

- Our WebSocket and API hosts need CSP approval **before** Player Fit. Otherwise those 500 players hit a blocked connection.
- Suggest up to 4 categories under **Settings → Suggested categories**.

---

## 8. Implementation checklist (derived)

1. Add `<script src="https://game-cdn.poki.com/scripts/v2/poki-sdk.js">` to `<head>`, only in the `VITE_PLATFORM=poki` build.
2. Run `init()` with a timeout and a missing-global guard. Continue in every case.
3. Call `gameLoadingFinished()` once the city and assets are ready.
4. Call `gameplayStart()` on the first input in a match. The adapter keeps start and stop alternating.
5. `commercialBreak` runs only on pause → resume and between matches when heading back into play. Release pointer lock, mute and block input first. No cooldowns.
6. `rewardedBreak()` resolves a boolean, and the reward is granted only on `true`.
7. Invites: `shareableURL({ party })` after init. Joining uses `getURLParam('party')`.
8. Identity: `getUser()` on boot, wrapped in try/catch. `login()` only from a button. `getToken()` → POST to our server → server calls `user-vault.poki.com` with the team key → maps `user_id` to an internal account.
9. Rename local caches to `poki_ignore*`.
10. Server allowlist for the Poki origins.
11. Request CSP approval for the API and WSS hosts.
12. In-game privacy policy link via `openExternalLink`.
13. Profanity filter on name input.
14. Use `getDeviceInfo()` to pick the control scheme.
15. Prevent page scroll on space and arrow keys.

---

## 9. TypeScript declaration (the parts we use)

Derived from the guide and `poki/npm-sdk/lib/index.ts`.

```ts
// client/src/platform/poki-sdk.d.ts
export {};

declare global {
  interface PokiUser {
    username: string;
    avatarUrl: string;
    /** present at runtime, not in the guide's interface */
    optedIn?: boolean;
  }

  type PokiRewardedBreakSize = "small" | "medium" | "large";

  interface PokiRewardedBreakOptions {
    onStart?: () => void;
    size?: PokiRewardedBreakSize;
  }

  interface PokiDeviceInfo {
    category: "mobile" | "tablet" | "desktop";
  }

  interface PokiSDKGlobal {
    init(options?: { debug?: boolean; logging?: boolean }): Promise<void>;
    setDebug(toggle?: boolean): void;

    gameLoadingFinished(): void;
    gameplayStart(): void;
    gameplayStop(): void;

    /** onStart runs only if an ad actually plays; always resolves */
    commercialBreak(onStart?: () => void): Promise<void>;
    /** resolves true only when the reward should be granted */
    rewardedBreak(onStartOrOptions?: (() => void) | PokiRewardedBreakOptions): Promise<boolean>;

    /** rejects before init resolves and in non-Poki iframes */
    shareableURL(params?: Record<string, string | number | boolean>): Promise<string>;
    /** reads `gd<key>` then `<key>`; "" when absent */
    getURLParam(key: string): string;

    /** throws if accounts are disabled or the user opted out */
    getUser(): Promise<PokiUser | null>;
    /** JWT valid ~60 s; verify server-side only */
    getToken(): Promise<string | null>;
    /** call from a user gesture; full page reload on success; rejects on close or after 45 s */
    login(): Promise<void>;

    openExternalLink(url: string): void;
    getDeviceInfo(): PokiDeviceInfo;
    getLanguage(): string;
    movePill(topPercent: number, topPx: number): void;
    measure(category: string, what: string, action: string): void;
  }

  interface Window {
    PokiSDK?: PokiSDKGlobal;
  }
}
```

Server side:

```ts
// GET https://user-vault.poki.com/auth/verify-token
// headers: Authorization: Bearer <jwt>, X-Poki-Team-Api-Key: <POKI_TEAM_API_KEY>
interface PokiVerifyTokenResponse {
  user_id: string; // immutable, unique per game
}
```

`measure` rules [SRC loader]:

- `category` and `what` are required.
- Characters are limited to `A-Z a-z 0-9 space - _ : . + |`. The doc also forbids `/` and `^`.
- At most 2 numeric values across the three arguments.
