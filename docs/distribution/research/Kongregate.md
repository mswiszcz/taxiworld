---
title: Kongregate
tags:
  - distribution
  - research
date: 2026-12-03
status: historical-research
---

# Kongregate distribution: research for Taxiworld

Researched 2026-12-03. Primary sources only:

- Kongregate developer docs (ReadMe): `docs.kongregate.com`. The docs index is at https://docs.kongregate.com/llms.txt and every page is available as `.md`.
- Developer help center (Zendesk). It is served at `blog.kongregate.com/hc/...`, which returns 403 to curl, so I read it through the Zendesk API at `kongregatedevelopers.zendesk.com/api/v2/help_center/en-us/articles.json` (142 articles, last updated 2026-11-15). The URLs below are the public `html_url` of each article.
- The live client SDK, https://cdn1.kongregate.com/javascripts/kongregate_api.js (72 KB), and live game pages on kongregate.com.

Labels used below:

- **[VERIFIED]**: stated in an official page or seen in live code or HTML.
- **[INFERRED]**: my reading of official text.
- **[UNVERIFIED]**: no primary source found. Ask `developers@kongregate.com`.

---

## 1. State of Kongregate for HTML5 in 2026

### Open to new games

- **Kongregate reopened to new games in April 2026.** [VERIFIED] The Welcome Back program calls itself "a special, time-limited Program created to celebrate the re-opening of Kongregate to new games in 2026". Source: https://blog.kongregate.com/hc/en-us/articles/44770578988429-2026-Welcome-Back-Revenue-Share-Program
- **Upload is self-serve, but you must apply first.** [VERIFIED] The flow has 7 steps:
  1. Apply to become a developer. You need a Kongregate account and a gameplay video or link. Use "Become a Developer" in the site footer.
  2. Prepare the game.
  3. Upload the Alpha in the Developer Portal.
  4. Integrate the APIs.
  5. Beta.
  6. Kongregate approves the game, then you click Publish.
  7. Update.

  Kongregate says: "We're a small team and it may take us a while to process your application." Sources:
  - https://blog.kongregate.com/hc/en-us/articles/44205164389005-SUBMISSION-How-do-I-submit-a-game-to-Kongregate-It-s-Easy
  - https://blog.kongregate.com/hc/en-us/articles/44378696907661-REGISTRATION-How-to-complete-the-Developer-Application-Form

- **The application form asks for:** account email, a separate bug-report email, game name, developer name, monetization model, whether the game runs in a browser, existing store links, a preview link, and AI usage. [VERIFIED] Source: the same Developer Application Form article.
- **A human reviews every game.** [VERIFIED]
  - "We have an approval process for all games submitted."
  - "review may take a while, but we won't forget."
  - Rejection comes with reasons, and you can resubmit.
  - Testers (up to 20) and collaborators (up to 3) can play Preview builds.

  Source: https://blog.kongregate.com/hc/en-us/articles/44404778564109-UPLOAD-How-to-complete-the-game-information-Step-3-Alpha

- **No review SLA is published.** [UNVERIFIED]

### Hosting: upload or iframe

The upload form offers three game types: HTML5/WebGL, Unity Web Player, and Iframe. [VERIFIED] Source: the Step 3 Alpha article above.

- **HTML5/WebGL upload:** [VERIFIED]
  - One `index.html`, or one zip with `index.html` at the root, up to 1 GB.
  - An optional "Additional Files" zip, also up to 1 GB.
  - Our 824 KB zip is trivially within the limit.
  - Sources: the Alpha article, and https://blog.kongregate.com/hc/en-us/articles/44514810779661-UPLOAD-What-is-the-maximum-game-size-I-can-upload ("Up to 1GB.")
- **Iframe:** you give Kongregate an Iframe URL, and "This URL is used to embed the Iframe instead of uploading a build". [VERIFIED]
  - The URL must use HTTPS.
  - It must not send `X-Frame-Options: DENY/SAMEORIGIN` or a restrictive CSP `frame-ancestors`.
  - Sources: https://docs.kongregate.com/docs/hosting-your-game-securely.md and https://blog.kongregate.com/hc/en-us/articles/46864133398029-iFrame-Game-doesn-t-work-in-iFrame-on-Kongregate
- **Where uploaded builds run.** [VERIFIED from live HTML] I checked `https://www.kongregate.com/games/auraGame/skyline-sentinel-web-slinging-city`:
  - The page embeds `/games/<dev>/<slug>/embed`.
  - That embed page iframes `https://game325551.konggames.com/gamez/0032/5551/live/index.html?kongregate_game_version=…&kongregate_host=www.kongregate.com`.
  - So the game's origin is `https://game<GAME_ID>.konggames.com`. It is unique per game and known only after the first upload.
  - The outer iframe has `allow="camera *; microphone *; fullscreen *; autoplay *"` and `allowfullscreen`.
- **Recommendation for us:** use the HTML5 upload, which is the same shape as our CrazyGames zip. [INFERRED] The iframe option is a fallback: it would load our own hosted build, its origin would be our domain, and there would be no upload step per release. Both options embed the Kongregate SDK the same way.

### Audience and traffic

- **Kongregate publishes no official audience or MAU figures.** [UNVERIFIED] I found none in the docs, the help center, or kongregate.com/about.
- **Per-game data exists.** [VERIFIED] Each game exposes `/<game-url>/metrics.json` with gameplays, favorites and rating (https://docs.kongregate.com/docs/useful-urls-resources.md). Two samples on 2026-12-03:
  - `A10_com/downtown-drift-3d`: 105,688 gameplays, 2,788 ratings. This is an established 3D driving game.
  - `auraGame/skyline-sentinel-web-slinging-city`: 74 gameplays. This is a recently uploaded HTML5 game.
  - This is anecdotal: it suggests long-tail traffic for new games without featuring.
- **How games get surfaced on the home page:** [VERIFIED] a per-user recommendation engine plus badges:
  - "Hot"
  - "Top": at least 15 ratings and an average of 3.3 or more
  - "New": published within 30 days
  - "Updated": updated within 14 days, with a cooldown

  Tags add more placements. Games marked "exclusive to Kongregate" get "greater visibility". Sources:
  - https://blog.kongregate.com/hc/en-us/articles/46027037958285-PROMOTION-How-do-I-get-my-game-featured-on-Kongregate-home-page
  - the Alpha article

- **The developer dashboard tracks:** Lifetime Users (registered plus guests), DAU, New Users (registered only), D1/D7/D30 retention (registered only), ARPDAU, and ratings. [VERIFIED] Source: https://blog.kongregate.com/hc/en-us/articles/45163064122381-GAME-DASHBOARD-Understanding-the-performance-metrics

---

## 2. Monetization

### Revenue share

- **2026 Welcome Back program: 70% of Net Revenue.** [VERIFIED]
  - It applies automatically, with no opt-in, to games approved for publication after 2026-04-06 and "before the applicable time period ends".
  - Eligible revenue: banner, interstitial and pre-roll ads, "other ad formats delivered through Kongregate systems", and virtual goods (if the API is integrated).
  - Conditions: comply with the Content Standards, and do "not interfere with ad delivery, measurement, or reporting".
  - Ad deductions: network shares, mediation fees, invalid traffic, clawbacks, agency fees.
  - Source: https://blog.kongregate.com/hc/en-us/articles/44770578988429-2026-Welcome-Back-Revenue-Share-Program
- **End date: none published.** [VERIFIED]
  - The program table says "Apr 26 until further notice".
  - The text says it "is targeted to end later in 2026 when other Revenue Share Programs are introduced".
  - Both pages were last edited 2026-04-07. As of 2026-12-03 the "List of Revenue Share Programs" still shows Welcome Back as the only active program (https://blog.kongregate.com/hc/en-us/articles/44780064060429-List-of-Revenue-Share-Programs).
  - **[UNVERIFIED]** Whether a game approved now still gets 70%, and whether that rate stays locked after the program ends. The list says "Games approved prior to April 2026 remain at the revenue share percentages in force at the time of their publication", which suggests rates are locked at approval. But Agreement §3(f)/(g) allows prospective changes "upon reasonable notice". Get this in writing before submitting.
- **What comes after: separate opt-in programs that add up to a maximum of 70%.** [VERIFIED] The examples given are:
  - an Advertising program (integrate Kongregate-supported ad networks)
  - a Platform API program (authentication, cloud saves, player identity, achievements, matchmaking)
  - a Marketplace program (Kreds and virtual goods)

  You opt in or out per game on the "Royalty Revenue Share" link of the game dashboard. No successor program has published percentages yet. [UNVERIFIED] Sources:
  - https://blog.kongregate.com/hc/en-us/articles/44216859526797-ROYALTY-How-do-the-Revenue-Share-Programs-work
  - https://blog.kongregate.com/hc/en-us/articles/44779541047181-REVENUE-SHARE-PROGRAMS-General-Terms
  - https://blog.kongregate.com/hc/en-us/articles/44211447002509-EARNINGS-How-much-do-developers-earn-in-royalties

- **Net Revenue definition:** Agreement Definitions and §3. [VERIFIED] https://blog.kongregate.com/hc/en-us/articles/44438112016397-Game-License-Upload-Agreement
- **Kongregate pays nothing until it designates the game eligible for a program in writing.** [VERIFIED] Agreement §3(e).

### Ad formats and how ads are requested

- **Kongregate serves ads around the game, not from it.** [VERIFIED] "advertising is provided around your game on the site, and for which revenue is shared. Incentivized ads should be available Q3 2026." (Construct 3 article, updated 2026-08-19: https://blog.kongregate.com/hc/en-us/articles/46246580620045-Construct-3-How-to-integrate-with-Kongregate)
  - The live game page loads Google IMA (`imasdk.googleapis.com/js/sdkloader/ima3.js`, videojs-ima) with a VAST tag `iu=/1019038/kong_ima_bumper_preroll_600x400`. This is a **pre-roll that Kongregate plays before the game**.
  - The page also loads GPT (`securepubads.g.doubleclick.net/tag/js/gpt.js`) for page banners.
  - Seen on the live HTML of the skyline-sentinel game page.
  - **The game does nothing for pre-roll or page banners.**
- **Interstitial and rewarded ads exist in the live SDK but are not documented.** [VERIFIED code, UNVERIFIED availability] `kongregate_api.js` defines these on `kongregate.mtx`:
  - `initializeIncentivizedAds()` sends `ads.initialize`
  - `showIncentivizedAd()` sends `ads.show_incentivized`
  - `showInterstitialAd()` sends `ads.show_interstitial`
  - `addEventListener(name, cb)`, where `name` is one of: `adsAvailable`, `adsUnavailable`, `adOpened`, `adCompleted`, `adAbandoned`, `interstitialOpened`, `interstitialClosed`

  These are switched on per game. The embed page's game feature flags include `"sdk_incentivized_ads":false,"sdk_interstitial_ads":false,"sdk_ads_blocked":false,"incentivized_web_ads":null` (seen on the live `/embed` page). The docs never mention these methods, and the docs index has no ads page.

  The Quick Reference lists a portal report, "Game Incentivized Ad Revenue", footnoted "some reports may not be available in the Developer Portal until later in 2026" (https://blog.kongregate.com/hc/en-us/articles/45133817059853-Quick-Reference-Guide-Where-To-Find-What-You-re-Looking-For). Ask Kongregate to enable the flags for our game. Do not ship an integration you cannot test.

  Expected usage, inferred from the code:

  ```js
  kongregate.mtx.addEventListener("adsAvailable", () => {
    /* enable reward button */
  });
  kongregate.mtx.addEventListener("adsUnavailable", () => {
    /* disable */
  });
  kongregate.mtx.addEventListener("adCompleted", () => {
    /* grant reward */
  });
  kongregate.mtx.addEventListener("adAbandoned", () => {
    /* no reward */
  });
  kongregate.mtx.initializeIncentivizedAds();
  kongregate.mtx.showIncentivizedAd();
  kongregate.mtx.showInterstitialAd(); // then wait for "interstitialClosed"
  ```

- **No in-game banner API exists.** [VERIFIED by absence in docs and SDK] Banners belong to the page.
- **Third-party ads are forbidden**, and Kongregate controls ad networks, formats and placements. [VERIFIED]
  - Submission rules: "Your game cannot include any third-party advertising or sponsorships".
  - Upload checkbox: "This game does not contain any third-party ad system".
  - Welcome Back §6/§7: "developers may not integrate unauthorized ad providers".
  - Sources: the Submission article, the Alpha article, the Welcome Back article.
  - **[INFERRED]** Our house-only billboards (our own cars and content, no network) are not "third-party ads". Billboards that cross-promote other platforms or external URLs would hit the outbound-link rule below.

### Kreds (in-app purchases)

- **Kreds is the only payment system allowed.** "Any non-kreds payment methods will need to be removed." [VERIFIED] https://docs.kongregate.com/docs/integration-overview.md
- **Email `developers@kongregate.com` _before_ integrating** to get payment permission. Tick "I would like to access Kongregate's Virtual Goods API" at upload. [VERIFIED] Sources: same page and the Alpha article.
- **API:** [VERIFIED] https://docs.kongregate.com/docs/concepts-virtual-goods.md
  - Client calls: `kongregate.mtx.purchaseItems(items, cb)`, `purchaseItemsRemote(orderInfo, cb)` (dynamic pricing, server-signed), `requestItemList(tags, cb)`, `requestUserItemList(username, cb)`, `useItemInstance(id, cb)`, `showKredPurchaseDialog(type)`.
  - Server calls: `user_items`, `use_item`, `item_list`.
  - Callback `invalidate_user_inventory`, delivered as a signed request (HMAC-SHA256 with the API key, Facebook-style). See https://docs.kongregate.com/docs/server-side-http.md and https://docs.kongregate.com/docs/concepts-signed-requests.md
  - Items are defined at `/items`.
  - Show prices in Kreds, not dollars.
  - On every load, check for purchases that were never credited.
  - Mention IAP in the game description.
- **Share:** Kreds are part of Net Revenue under Welcome Back (70%). [VERIFIED] A future "Marketplace" program will set its own rate. [UNVERIFIED]

### Payouts

All [VERIFIED], from https://blog.kongregate.com/hc/en-us/articles/44203946902285-PAYMENT-How-and-when-are-developers-paid and Agreement §3(i)-(j):

- Monthly, within 45 days after month end, following a 30-day verification and reconciliation period.
- US$500 minimum. Smaller balances carry forward.
- Paid by PayPal, or EFT (US only).
- You need a W-9 or W-8BEN.
- You have 10 business days to dispute a monthly reconciliation.
- Ad revenue reports lag about 30 days.

### Links, cross-promotion and accounts

All [VERIFIED]:

- **No outbound links.** Agreement §4(f): "the Game will not include any outbound links, external payment mechanisms, or external marketplaces without prior written consent of Kongregate". The checklist lists "Game includes links that take players outside of Kongregate" as a common rejection reason. Referral links must point back to Kongregate. URL params prefixed `kv_` are passed into the game iframe. Sources: https://blog.kongregate.com/hc/en-us/articles/44215514279693-SUBMISSION-Checklist-review-before-uploading-a-game and https://docs.kongregate.com/docs/submission-checklist-1.md
- **No outside login.** "We don't allow account systems in new games." Upload checkbox: "This game does not contain any outside login or microtransaction systems". Docs: "Games are not permitted to require users to create an account, submit an email address, connect through Facebook…".
  - One exception: a small "Use your existing … account" link that connects a pre-existing account. Sources: https://docs.kongregate.com/docs/concepts-authentication.md and the Submission article.
- **Same game under two Kongregate accounts:** not allowed. You must unpublish one first. Source: the Checklist article.
- **Exclusivity is optional.** The license is non-exclusive (Agreement §2(a)). Exclusive games may get more visibility.

---

## 3. The JavaScript API

Source: https://docs.kongregate.com/docs/javascript-api.md. The API "is only accessible on kongregate.com" (https://docs.kongregate.com/docs/client-api-introduction.md). Test in Preview, not locally. [VERIFIED]

### Load and initialize

```html
<script src="https://cdn1.kongregate.com/javascripts/kongregate_api.js"></script>
```

```js
kongregateAPI.loadAPI(() => {
  window.kongregate = kongregateAPI.getAPI(); // call loadAPI only once per page load
  const s = kongregate.services;
  s.isGuest(); // boolean (implemented as getUserId() === 0)
  s.getUserId(); // number, 0 for guests. Not secure on its own.
  s.getUsername(); // string, can change. Key your DB on user id.
  s.getGameAuthToken(); // string, per game. Same value for all guests. Changes when the password changes.
  s.addEventListener("login", () => {
    /* guest → registered, no reload; re-read id, name, token */
  });
  s.showRegistrationBox(); // sign-in/register lightbox (guests only)
  s.resizeGame(w, h); // cannot shrink below the initial size
  kongregate.stats.submit("initialized", 1);
});
```

Method references:

- https://docs.kongregate.com/reference/client-api-services-getuserid.md
- https://docs.kongregate.com/reference/client-api-services-getgameauthtoken.md
- https://docs.kongregate.com/reference/client-api-services-isguest.md
- https://docs.kongregate.com/reference/client-api-services-addeventlistener.md
- https://docs.kongregate.com/reference/client-api-services-resizegame.md
- https://docs.kongregate.com/docs/concepts-handling-guests.md

### Server-side verification

Source: https://docs.kongregate.com/reference/server-api-authenticate.md [VERIFIED]

```
GET https://api.kongregate.com/api/authenticate.json?user_id=<id>&game_auth_token=<token>&api_key=<PRIVATE_KEY>
→ {"success":true,"username":"LordSmatchington","user_id":1480702}
→ {"success":false,"error":403,"error_description":"Invalid credentials"}
```

- The API key is on `/<game-url>/api`. Never put it in the client. A CORS error from the client means you exposed it. (https://docs.kongregate.com/docs/server-side-http.md)
- Guests share one token and "do not need to be authenticated by your server", so treat them as our own guests.
- The submission checklist tests both of these:
  - switching users (log out, then log in as someone else)
  - tampering with the auth URL params

### Stats, highscores and badges

[VERIFIED] https://docs.kongregate.com/docs/concepts-statistics.md

- Client: `kongregate.stats.submit(name, nonNegativeInt)`.
- Server: `POST https://api.kongregate.com/api/submit_statistics.json` with `{api_key, user_id, <StatName>: int …}` (https://docs.kongregate.com/reference/server-api-statistics.md).
- Read: `GET /api/high_scores/{daily|weekly|lifetime}/{statistic_id}.json` and `server-api-friends-high-scores`.
- Stat types: Max, Min, Add, Replace. Define stats at `/statistics`.
- Resubmit every stat on each load.
- Badges are created by Kongregate from stats, on highly-rated games only, with at most 4 per game.
- Debug with `?debug_level=4`.

### User info and friends

[VERIFIED] `GET https://api.kongregate.com/api/user_info.json?user_id=…&friends=true`, up to 50 ids per call (https://docs.kongregate.com/reference/server-api-user-info.md). "Friends" means one-way follows (https://docs.kongregate.com/docs/kongregate-launch-101.md).

### Chat, shout, invites and feed

These are in the live SDK but not in the current docs. [VERIFIED code, UNVERIFIED support]

- `kongregate.services.showInvitationBox({content, filter, kv_params}, cb)`: invites Kongregate friends. `kv_params` are passed to the invitee's game URL and from there into the iframe.
- `kongregate.services.showShoutBox(msg, cb)` and `privateMessage(msg, cb)`.
- `kongregate.services.showFeedPostBox({content, image_uri, kv_params}, cb)`.
- `kongregate.chat.showTab(name, description, {size})`, `displayMessage(msg, user)`, `displayCanvasImage/Text`, `clearMessages`, plus a `message` event (a game-owned tab in the site chat).
- `kongregate.sharedContent.addLoadListener(type, cb)` is documented (https://docs.kongregate.com/reference/client-api-sharedcontent-addloadlistener.md).

### Multiplayer

**No lobby, matchmaking or room API is documented.** [VERIFIED by absence] "Matchmaking" appears only as an example service inside a future "Platform API" revenue program.

---

## 4. Requirements and guidelines for HTML5 games

All [VERIFIED] unless marked. Sources: Alpha article, Checklist article, docs submission checklist, age-rating article https://blog.kongregate.com/hc/en-us/articles/44202662179597-AGE-RATING-Are-there-age-restrictions-for-games-submitted-to-Kongregate, and the Construct 3 article.

- **Frame size:**
  - Set a minimum and a maximum width/height, or tick "Scale to fit container", which keeps the aspect ratio of the minimum size.
  - Keep the minimum under 1100x700. The "fairly hard line" for a required size is 1150x750.
  - Portrait games need a minimum width of 620 or more.
  - A maximum wider than the page switches the page to theater mode. Design a responsive canvas. (https://blog.kongregate.com/hc/en-us/articles/44514641252109-UPLOAD-How-big-can-my-game-s-resolution-be)
  - Docs also: "don't require any larger than a 1050x700".
- **Aspect ratio:** 16:9 or 16:10 recommended. Common minimums: 1280x720 or 960x540 (Construct 3 article).
- **Fullscreen:** trigger only from a user gesture and show a visible button. The iframe has `allowfullscreen`.
- **Mobile:** HTML5 "should be compatible with mobile web". Provide touch controls and responsive layout. This is a recommendation, not a gate. [INFERRED]
- **Audio:** start only after user interaction.
- **Storage:** don't depend on third-party cookies or storage. Store progression on your own backend. Relevant to Safari: in a cross-site iframe, use bearer tokens, not cookies. [INFERRED for our server]
- **Content:**
  - Audience is 13+; nothing designed primarily for under-13s.
  - The age guide (13+/16+/18+) goes in the description and is volunteered by you. ESRB or PEGI are suggested references.
  - English description and an English in-game option.
  - Game instructions, at least one screenshot (up to 5, at least 600x400), and an icon of at least 500x400 (JPG/GIF/PNG).
  - An AI-use declaration if AI was used.
  - A privacy-policy link in the game and in the description if the game collects data. **We do collect data**, since we have our own server and accounts.
  - Content Standards: https://blog.kongregate.com/hc/en-us/articles/44202499794445-STANDARDS-Developer-Content-Standards
- **Technical checklist:**
  - Correct user switching.
  - Auth that cannot be tampered with.
  - An `initialized` stat submitted early.
  - A guest landing page with a Register button calling `showRegistrationBox()`, logging in automatically on the `login` event.
  - No dead links.
  - Works in Chrome, Firefox and Edge. Safari is optional; if unsupported, show a message.
- **Operations:** Agreement §4(i)-(j).
  - Answer player bug-report emails promptly.
  - Response time (TTR): 12 hours for critical/major defects, 24 hours for others. Missing the critical TTR can cost up to 5% of that week's Net Revenue.
  - Uptime must be "consistent with industry standards".
  - Keep the Kongregate build identical to the latest version (§4(d)).

---

## 5. Multiplayer specifics

- **External game servers: allowed implicitly. No rule against WebSockets was found.** [INFERRED]
  - The docs assume a game server ("If your game uses server-side game accounts… validate a logged-in Kongregate user via a server-side call").
  - The Agreement makes you responsible for "hosting and maintaining the availability of the Game" (§4(l)) and for preventing "pirate" servers (§4(g)).
  - **[UNVERIFIED]** I found no explicit statement on WebSockets.
- **Origin and CORS:** [VERIFIED live]
  - An uploaded HTML5 build runs on `https://game<GAME_ID>.konggames.com`, with `kongregate_host=www.kongregate.com` in its query.
  - Our server's CORS and WS `Origin` allowlist needs that exact origin. The id is only known after the first upload, so a pattern `^https://game\d+\.konggames\.com$` is the practical choice. That pattern also admits every other Kongregate game, which is acceptable because auth is token-based. [INFERRED]
  - With the Iframe type, the origin is our own domain.
  - The SDK talks to the parent with `postMessage` and checks `event.origin` against `kongregate_host`. The SDK needs no CORS change.
- **Mixed player pools with CrazyGames and web: no explicit rule. Treat it as a risk.** [INFERRED]
  - The license is non-exclusive, so the same game can live elsewhere.
  - But "Platform Data" (user account data, gameplay data, analytics collected via the Kongregate Platform) "is the property of Kongregate" (Agreement §6(b)) and "may only be used to operate and improve the Game on the Kongregate platform" (https://blog.kongregate.com/hc/en-us/articles/44203286009229-PRIVACY-Can-developers-use-Platform-Data-outside-the-Kongregate-platform).
  - Showing Kongregate usernames or ids to CrazyGames players in shared rooms or a global leaderboard is arguably using Platform Data off-platform.
  - **[UNVERIFIED]** Ask Kongregate for written consent before sharing rooms. If they refuse, either use our own generated display names for Kongregate players in cross-platform rooms, or pool Kongregate players separately.

---

## 6. Implementation estimate for our platform seam

Mapped against `client/src/platform/platform.ts` (`Platform` interface). The new `kongregate` PlatformId gets its own build mode with the upload zip, like `tools/crazygames/package.ts`.

| Adapter member                                 | Kongregate equivalent                                                                                                                    | Notes                                                                                                                                                                                         |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `loadingStart/Stop`, `gameplayStart/Stop`      | **none**                                                                                                                                 | No-op. Submit the `initialized` stat at title instead.                                                                                                                                        |
| `muted`, `onMutedChange`                       | **none**                                                                                                                                 | Keep our own mute.                                                                                                                                                                            |
| `adsAvailable`, `midgame()`                    | `kongregate.mtx.showInterstitialAd()` + `interstitialOpened/Closed`                                                                      | Undocumented and gated per game (`sdk_interstitial_ads`). Ship as `adsAvailable=false` until Kongregate enables it.                                                                           |
| `rewarded()`                                   | `mtx.initializeIncentivizedAds()`, `adsAvailable/adsUnavailable`, `showIncentivizedAd()` → `adCompleted` (true) or `adAbandoned` (false) | Same gating (`sdk_incentivized_ads`). "Q3 2026" per the help center.                                                                                                                          |
| `onAdPlaying`                                  | Driven by `adOpened`/`interstitialOpened` → `adCompleted`/`adAbandoned`/`interstitialClosed`                                             | Pause the sim and audio.                                                                                                                                                                      |
| `showBanner`/`clearBanner`                     | **none**                                                                                                                                 | Kongregate owns page banners and pre-roll. Return `false`; the slot falls back to house content.                                                                                              |
| `accountsAvailable`                            | `true`                                                                                                                                   |                                                                                                                                                                                               |
| `allowsOwnAccounts`                            | **`false`**                                                                                                                              | Required. Hide our signup/login. A small "link existing account" link is the only allowed exception.                                                                                          |
| `accountToken()`                               | `` `${getUserId()}:${getGameAuthToken()}` `` when not `isGuest()`, else `null`                                                           | Server: new `kongregateAuth.ts` calls `GET api.kongregate.com/api/authenticate.json` with `KONGREGATE_API_KEY` from env, and keys users on Kongregate `user_id`. Mirrors `crazyGamesAuth.ts`. |
| `promptLogin()`                                | `services.showRegistrationBox()`                                                                                                         | Resolves via the `login` event.                                                                                                                                                               |
| `onLogin`                                      | `services.addEventListener("login", …)`                                                                                                  | No reload; re-run token exchange.                                                                                                                                                             |
| `inviteLink(code)`                             | **No URL we can build.** Use `services.showInvitationBox({content, kv_params:{kv_party: code}})` (undocumented)                          | Outbound links are forbidden, so no copyable URL to our site. Return `null`, or change the seam to "invite action".                                                                           |
| `inviteParty`                                  | Read `kv_party` from `location.search` (forwarded `kv_` params)                                                                          | Verify in Preview. [UNVERIFIED that `kv_params` from invites arrive in the iframe query]                                                                                                      |
| `onJoinRoom`                                   | **none**                                                                                                                                 | No in-session join events.                                                                                                                                                                    |
| `instantMultiplayer`, `updateRoom`, `leftRoom` | **none**                                                                                                                                 | No room/presence API. No-ops.                                                                                                                                                                 |
| `touchDevice`, `ownsFullscreen`                | Ours. `ownsFullscreen=false`                                                                                                             | The page offers theater mode; our own fullscreen button works.                                                                                                                                |
| `houseAdsOnly`                                 | `true`                                                                                                                                   |                                                                                                                                                                                               |

**Also needed:**

- `shared/src/protocol.ts` `PLATFORMS` += `"kongregate"`.
- Server origin allowlist entry for `game\d+.konggames.com`.
- A `kongregate` provider in `server/src/db/users.ts`.
- `.env.example` key `KONGREGATE_API_KEY`.
- Optional: stats submission (server `submit_statistics.json` keyed on Kongregate user id, server-authoritative so it is safer than client) for leaderboard and badges.
- Obsidian docs page.
- Kreds is out of scope unless we add IAP.

**Effort:** [INFERRED]

- Client adapter plus tests: about 1 day.
- Server auth, provider, origins and stats: about 1 day.
- Packaging, upload, Preview testing as guest (`/api` guest access link) and as two users: about 0.5–1 day.
- Total **about 3 days**, plus Kongregate's developer-approval and review wait (no SLA).
- Ads stay off until Kongregate flips the per-game flags, and then take about half a day to finish and test.

### Questions to send to developers@kongregate.com before building

1. Is Welcome Back 70% still applied to games approved now, and is the rate locked after the program ends?
2. Can our game have `sdk_interstitial_ads` and `sdk_incentivized_ads` enabled? Is there documentation for `mtx.showInterstitialAd` and `showIncentivizedAd`, and are there frequency rules?
3. May Kongregate players share real-time rooms and leaderboards with players from other platforms? What name/id may we show them?
4. Are `services.showInvitationBox` and the `kv_` passthrough still supported for party invites?
5. Is a "link existing Taxiworld account" option acceptable for players who already have our accounts?
