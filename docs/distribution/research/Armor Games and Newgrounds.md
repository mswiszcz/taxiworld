---
title: Armor Games and Newgrounds
tags:
  - distribution
  - research
date: 2026-12-03
status: historical-research
---

# Distribution research: Armor Games and Newgrounds (as of 2026-12-03)

Scope: whether Taxiworld (3D multiplayer, own Node/WS server, own accounts + guest, ~3.4 MB build, CrazyGames platform seam already in place) should also ship to Armor Games (AG) and Newgrounds (NG).

How confident each claim is:

- **[P]** primary source (the platform's own docs, terms, or code) read during this research.
- **[S]** secondary source.
- **[I]** my own inference from the sources.
- **[U]** unverified or dated.

Access notes:

- newgrounds.com returns HTTP 403 to automated fetches. I read the NG wiki pages through Wayback Machine snapshots. Each citation below gives the snapshot date.
- newgrounds.io and developers.armorgames.com fetched normally.

---

## TL;DR

|                             | Armor Games                                                                           | Newgrounds                                                                                          |
| --------------------------- | ------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Self-serve publish          | No. You pitch by email and they curate it.                                            | Yes. You upload a zip and it goes live immediately, then a community vote decides whether it stays. |
| Hosting                     | HTML5. An iframe of **your own URL** is allowed for multiplayer/MMO games.            | Zip upload (`index.html` at the root), served from `uploads.ungrounded.net`                         |
| Traffic (Semrush, Oct 2026) | ~3.0M visits/mo, desktop-heavy                                                        | ~43.8M visits/mo, mobile-heavy                                                                      |
| Ad revenue share            | None documented                                                                       | None. The legacy program is inactive.                                                               |
| Money                       | Upfront branding fees, timed exclusivity deals, IAP through the AG storefront         | Monthly "Best of" cash prizes only (small)                                                          |
| Server-verifiable identity  | Yes: `user_id` + `auth_token` in query string, then REST check                        | Yes: `ngio_session_id`, then `App.checkSession` on the gateway                                      |
| Ads SDK                     | None                                                                                  | None                                                                                                |
| Invites                     | None (a friends list REST call exists)                                                | None                                                                                                |
| Effort in our seam          | ~1–2 dev-days, plus business-development time                                         | ~2–3 dev-days                                                                                       |
| Verdict                     | Only worth it if they offer a deal. The pitch costs little, the integration is small. | Worth a cheap port for reach and visibility. Expect no revenue.                                     |

---

## Armor Games

### 1. Publishing model

- **Not self-serve.** The developer overview says to "share your game with us and how we can play it… to mygame@armorgames.com". **[P]** https://developers.armorgames.com/docs/introduction/overview/
- **Hosting.** "We currently accept only HTML5 games; as well as the ability to host your game in `<iframe/>` if it's multiplayer, an MMO, or other special cases." **[P]** (same URL)
  - So Taxiworld could be iframed from our own domain. **[I]**
  - The Authentication Service doc confirms how this works: "External games are loaded via an iframe within the armorgames.com site. The URI loaded is specified by the Game Studio prior to game launch." **[P]** https://developers.armorgames.com/docs/rest-services/authentication-service/
- **Developer portal.** A portal exists (create a game, get an API key, test environment). **[P]** https://developers.armorgames.com/docs/introduction/what-is-the-agi/ , https://developers.armorgames.com/
- **Size limits.** None documented. With the iframe model they don't apply to us. **[U]/[I]**
- **Review.** Curated. When submitting you must disclose any use of generative AI and what it was used for. **[P]** overview URL above.
- **Exclusivity and sponsorship options [P]** (overview URL):
  - "Our branding + Your Game": compensation for adding the AG logo and links back to AG.
  - In-game purchases through their API.
  - "Timed Site Exclusivity": all future versions carry AG branding, plus a limited period of site exclusivity. They call it "one of the highest paying options".
  - Amounts are not published.
- **Recent secondary context:**
  - A Nov 2026 guide lists AG as "Email pitch, curated", "Upfront sponsorship/licensing fee", "No revenue share", reach "Smaller". **[S]** https://app.cinevva.com/guides/publish-web-game
  - AG laid off part of its publishing team in Aug 2024. That affects Armor Games Studios (Steam publishing), not necessarily the portal. **[S]** https://wikiwand.com/en/articles/Armor_Games

### 2. Audience

- **Semrush (updated Nov 11, 2026)**, armorgames.com **[S]** https://www.semrush.com/website/armorgames.com/overview/
  - Visits: Aug 2026 2.97M, Sep 2.76M, Oct 2.96M.
  - Countries: US 55.6% (72% desktop), DE 4.7%, BR 4.2%, UK 3.9%, CA 2.2%.
  - Engagement: average visit 9:20, 3.03 pages per visit, 59.6% bounce.
  - Similar sites: kongregate.com, addictinggames.com.
  - An older Semrush snapshot (Dec 2025) showed ~1.6M visits/mo, so traffic is roughly flat to rising. **[S]/[U]**
- No public age or gender demographics found. **[U]**
- Desktop-heavy traffic suits a 3D WebGL game. **[I]**
- No data on how multiplayer or .io games perform on AG. The docs carve out an exception for "multiplayer, an MMO", and the Users Service has a `plays_game` flag "for a launchable game, such as an mmo", which suggests they host some. **[P]/[U]** https://developers.armorgames.com/docs/rest-services/users-service/

### 3. Monetization

- **Ad revenue share: none documented** in the developer docs. The site runs its own ads around the game page. **[U]**
- **IAP: supported**, through the AG Premium Content service.
  - "The Armor Games team does the initial product setup… creating new products… setting prices." Contact tasselfoot@armorgames.com. **[P]** https://developers.armorgames.com/docs/javascript-api/premium-content-methods/
  - Server-side check of a user's products: `GET https://services.armorgames.com/services/rest/v1/products/user/{uid}.json?api_key=…&parent_id=…`. **[P]** https://developers.armorgames.com/docs/rest-services/purchasing/
  - Payout terms and revenue split are not published. **[U]**
- **Sponsorship and licensing:** branding fee or timed exclusivity (see §1). **[P]**
- **Rules on third-party ads, external links, cross-promotion and external accounts:** not documented in the developer docs. **[U]**
  - The branding deals themselves involve "links back to our website", so expect AG to require AG links and to forbid competing portal links during an exclusivity period. **[I]**
  - Our house-only billboards should be fine. Confirm in the pitch. **[I]**

### 4. API/SDK (the "AGI")

**Client JS API [P]** https://developers.armorgames.com/docs/javascript-api/usage/

- You download `ag.min.js` from the developer portal and bundle it with the game.
- It requires `document.domain = "armorgames.com"` and reads `parent.agi` / `parent.apiAuth`:

```js
document.domain = "armorgames.com";
const ag = new ArmorGames({
  user_id: parent.apiAuth.user_id,
  auth_token: parent.apiAuth.auth_token,
  game_id: parent.apiAuth.game_id,
  api_key: '<game api key>',
  agi: parent.agi,
});
ag.authenticateUser().then(user => /* {uid, username, avatar, premium, ...} */);
```

- Methods, all promise-based **[P]**:
  - Users: `authenticateUser()`, `getUser(uid|username, isUsername)`, `getFriends({uid,limit,offset,page})`.
  - Storage: `saveGame(key,value)`, `retrieveGame(key)`, `eraseGame`, `incrementGame`, `decrementGame`.
  - Quests (site achievements): `retrieveQuests()`, `submitQuest(id, 0..1)`, `resetQuest(id)`.
  - Purchases: `showStorefront(sku?)`, `setPurchaseHandler(cb)`, `retrievePurchases()`, `retrievePurchase(sku)`, `consume(sku,qty)`.
  - Docs: https://developers.armorgames.com/docs/javascript-api/user-methods/ , https://developers.armorgames.com/docs/javascript-api/storage-methods/ , https://developers.armorgames.com/docs/javascript-api/quest-methods/
- **No scoreboard and no ad methods** exist in the documented API. **[P]**
- **Caveat on `document.domain`:**
  - Chrome made the `document.domain` setter a no-op by default from Chrome 115, unless the page sends `Origin-Agent-Cluster: ?0`. **[S]** https://developer.chrome.com/blog/document-domain-setter-deprecation
  - The JS API pattern above also only works if the game is served from an armorgames.com subdomain. **[I]**
  - For our iframe-of-own-URL model, the parent cannot be reached cross-origin, so treat the JS API (storage, quests, storefront) as **unavailable** to us. Plan on the REST path only. **[I]** Ask AG whether they offer a postMessage bridge. **[U]**

**Server-side identity (the part we need) [P]** https://developers.armorgames.com/docs/rest-services/authentication-service/

1. AG appends `?user_id=<md5 hex>&auth_token=<md5 hex>` to our iframe URL when the user is logged in.
2. Our server calls `GET https://services.armorgames.com/services/rest/v1/authenticate/user.json?user_id=…&auth_token=…&api_key=…`.
3. A valid token returns `payload: {uid, username}`. An expired or invalid token returns `payload: null`.
4. Tokens are short-lived. The test token generator issues a 300-second token. **[P]**
5. A test token for development comes from `https://armorgames.com/service/user-auth-token-generator/{game_id}`.

Other REST services **[P]**:

- Users Service (`/v1/users/{uid}.json`).
- Friends Service (`/v1/friends/{uid}.json`, up to 500 friends per call).
- Docs: https://developers.armorgames.com/docs/rest-services/users-service/ , https://developers.armorgames.com/docs/rest-services/friends-service/

### 5. Multiplayer specifics

- External servers are explicitly allowed through the iframe exception for multiplayer. **[P]** overview URL.
- **Origin.** With the iframe model the game runs on **our own origin**, so CORS and WebSocket origin checks are unchanged. **[I]**
- **What we must configure [I]:**
  - Allow `https://armorgames.com` (and `www.`) in `frame-ancestors` / `X-Frame-Options`.
  - Make sure cookies and storage work in a third-party iframe (Safari ITP, Chrome partitioning). Our token-in-query-string → server-session flow avoids depending on cookies.

### 6. Adapter effort (our seam)

Estimates and the work they cover are my inference **[I]**; the API facts they rest on are cited in §4.

| Seam slot                | AG equivalent                                                                                                                                     | Effort                           |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------- |
| Accounts + server verify | Query params, then REST `authenticate/user.json`, then our session (link AG `uid` to our account or create a guest)                               | 0.5–1 day                        |
| Ads                      | **None** (no ad SDK). No-op.                                                                                                                      | 0                                |
| Invites                  | **None.** The Friends REST lists AG friends but has no invite or deep-link API. Use our own share link if their rules allow external links (ask). | 0 / unknown                      |
| Banners                  | House-only billboards. Possibly an AG branding slot if a deal requires it.                                                                        | ~0.5 day if branding is required |
| IAP                      | Only if AG sets up products. The storefront UI is JS-API-only, which is likely unusable cross-origin.                                             | blocked / ask                    |
| Build mode               | None needed. Same as our web build on our domain plus `frame-ancestors`.                                                                          | <0.5 day                         |

Total: ~1–2 dev-days, plus email/business-development cycles.

### 7. Verdict (AG)

Small audience (~3M visits/mo), but desktop-leaning and US-heavy, which suits a 3D game. There is no ad revenue share, so the only money is a negotiated branding or exclusivity fee. Integration is cheap because they iframe our URL.

**Send the pitch email.** Integrate only if they offer a fee or a front-page feature. Do not accept timed exclusivity if it would block CrazyGames or other portals. **[I]**

---

## Newgrounds

### 1. Publishing model

- **Self-serve: yes.** You create a project at https://www.newgrounds.com/projects/games/new. **[P]** https://www.newgrounds.io/get-started/
- **Hosting is a zip upload** (snapshot 2026-11-06). **[P]** https://www.newgrounds.com/wiki/help-information/content-submission/games-and-movies
  - The page says games are accepted "in SWF and HTML5 (zip) format… you must have an index.html in the root of your zip. It will be loaded in an iframe on our view page."
  - **[P]** Archived page: https://web.archive.org/web/20261106120337/https://www.newgrounds.com/wiki/help-information/content-submission/games-and-movies
  - **[I]** No documented "embed external URL" mode.
- **Served origin:** HTML5 zips are served from `https://uploads.ungrounded.net/alternate/<bucket>/<id>_alternate_<n>.zip/`. **[S]**
  - Evidence: Wayback CDX index of that host, captures from 2021 and 2025: https://web.archive.org/cdx/search/cdx?url=uploads.ungrounded.net/alternate/*
  - Confirm on a live upload preview.
- **Size limit.** The official wiki only says "If your filesize limit is too small, you may request a raise." **[P]** (same wiki page)
  - The often-quoted 250 MB comes from a 2019 forum post. **[U]** https://itch.io/t/144349/html5-files-limits-are-bugging-me
  - Our 3.4 MB build is not a concern. **[I]**
- **Review.**
  - "Game and movie submissions appear immediately on the site and go through a judgment phase where users vote on them. If a sufficient score is not achieved… the submission will be blammed, aka deleted."
  - Limit of 2 submissions per day. Files can be updated later.
  - **[P]** (same wiki page)
- **AI rules (snapshot 2026-11-19)** **[P]** https://web.archive.org/web/20261119074406/https://www.newgrounds.com/wiki/help-information/terms-of-use/game-guidelines
  - No games "generated via an AI prompt".
  - Disclose any AI use in the author comments.
  - No AI-generated thumbnails.
- **Exclusivity and sponsorship:** NG has no formal sponsorship or exclusivity program today. **[U]**
  - The wiki asks sponsors and producers to credit the developers' accounts. **[P]** (games-and-movies page)

### 2. Audience

- **Semrush (updated Nov 11, 2026)**, newgrounds.com **[S]** https://www.semrush.com/website/newgrounds.com/overview/
  - Visits: Aug 2026 32.25M, Sep 30.07M, Oct 43.8M.
  - Countries: US 42.7% (67% mobile), BR 5.1%, CA 4.6%, MX 4.5% (82% mobile), DE 3.1%.
  - Engagement: average visit 5:52, 5.45 pages per visit.
  - Global rank ~998.
  - Audience overlap: pixiv, furaffinity, itch.io.
- This is the whole site (animation, art, audio, games), not games alone. **[I]**
- The audience is mobile-heavy by visits, so our touch controls and mobile performance matter. **[I]**
- No public age or gender data found. **[U]**
- **Multiplayer on NG:** no data on how .io or multiplayer games perform. **[U]**
  - Multiplayer games do exist. For example, an NG front-page news item in Nov 2026 reads "MULTIPLAYER IS HERE IN DR MANCELL AND MR FLAME" (seen in the 2026-11-25 wiki snapshot sidebar). **[P, anecdotal]**
  - Culturally NG favours single-player, authored and comedic content. Ratings come from community votes, so a game that needs a populated lobby on day one is risky. **[I]**

### 3. Monetization

- **Ad revenue share: none.**
  - "Newgrounds is attempting to transition to being ad free for everyone, with the ultimate goal of creating a new revenue sharing system once we have enough paying supporters… The information below is regarding legacy systems that are no longer active."
  - Snapshot 2026-11-12. **[P]** https://web.archive.org/web/20261112180347/https://www.newgrounds.com/wiki/creator-resources/monetization
  - The legacy terms (NET 30, $100 minimum) are still posted but apply to the inactive program. **[P]** https://web.archive.org/web/20261107004208/https://www.newgrounds.com/wiki/help-information/terms-of-use/revenue-terms-and-conditions
  - A Nov 2026 secondary guide agrees: "Legacy ad-revenue program inactive". **[S]** https://app.cinevva.com/guides/publish-web-game
- **Cash prizes:** monthly "Best of" game prizes, historically around $100–$250 for the top places. **[S]/[U, dated]** https://www.newgrounds.com/bbs/topic/1461008 , https://newgrounds.fandom.com/wiki/Flash_Portal_Awards
- **IAP:** no NG payment API. Newgrounds.io has no purchase component. **[P]** https://www.newgrounds.io/help/components/
  - NG's own users have a `supporter` flag (paid NG Supporter). **[P]** https://www.newgrounds.io/help/objects/
- **Rules (Game Guidelines, snapshot 2026-11-19) [P]** https://web.archive.org/web/20261119074406/https://www.newgrounds.com/wiki/help-information/terms-of-use/game-guidelines
  - "Your submission must not auto-redirect to a new site or open pop-ups."
  - "Your game must work on Newgrounds, in a web browser."
  - "It would be best if your game does not rely on any calls to third party servers. If you are using a third party API or anything that could be used to track a user, you must give notice of this at the start of your game and give the user the option to opt out. If the user opts out, you may not give the third party any access to their session."
  - "Your game must not be shovelware made to serve ads or promote your site."
  - **Consequence for us [I]:** show a first-run notice that the game connects to the Taxiworld server.
    - If the player opts out, do not forward their NG session or identity to our server. They can still play as an anonymous guest, or be offered offline/solo mode.
    - Keep billboards house-only.
    - Make external links user-initiated only.

### 4. API/SDK (Newgrounds.io)

- **Free to use.** It needs an NG account and a game project. **[P]** https://www.newgrounds.io/help/
- **Credentials:** App ID and AES encryption key, from the project's "API Tools" page. **[P]** https://www.newgrounds.io/get-started/

**Loading the official JS library [P]** https://github.com/PsychoGoldfishNG/NewgroundsIO-JS

- Via CDN: `<script src="https://cdn.jsdelivr.net/gh/PsychoGoldfishNG/NewgroundsIO-JS@8c72515/dist/NewgroundsIO.min.js">`.
- Or vendor `dist/NewgroundsIO.min.js`.
- Repo last pushed 2025-09-29.

**Identity and session [P]** https://www.newgrounds.io/help/passport/

- When the game is hosted on NG, the iframe URL carries `ngio_session_id`. Verify it with `App.checkSession`.
- Off-site, `App.startSession` returns a `passport_url` to open in a new window, then you poll `checkSession` every ~5 s.
- Session lifetime: 1 hour idle, or 30 days if `remember`. Keep it alive with `Gateway.ping` about every 5 min.
- Session object: `{id, user, remember, passport_url, expired}`.
- User object: `{id:int, name, supporter, url}`. **[P]** https://www.newgrounds.io/help/objects/

**Server-side verification: possible [P/I]** https://www.newgrounds.io/help/communicating-with-the-server/

- The gateway is a plain HTTPS POST to `https://www.newgrounds.io/gateway_v3.php`, so our Node server can call it directly:

```json
{
  "app_id": "<APP_ID>",
  "session_id": "<ngio_session_id from client>",
  "execute": { "component": "App.checkSession", "parameters": {} }
}
```

- A response with `result.data.session.user` gives a verified NG user id and name. Map it to our account the same way as the CrazyGames path. **[I]**
- Server-authoritative medals and scores **[I]**:
  - `Medal.unlock` and `ScoreBoard.postScore` are "secure" calls: AES-128 encrypt the execute object, Base64 it, and send it as `{secure: "..."}`.
  - Our server can make these calls with the user's session_id, keeping the AES key off the client. This fits our authoritative server.
  - NG itself says client-side encryption is obfuscation only in HTML5. **[P]** https://www.newgrounds.io/help/encryption/

**Components [P]** https://www.newgrounds.io/help/components/

- `App.*`: checkSession, startSession, endSession, logView, getHostLicense, getCurrentVersion.
- `Medal.*`: getList, unlock, getMedalScore.
- `ScoreBoard.*`: getBoards, getScores (period D/W/M/Y/A, tag, social), postScore (int32 value, tag ≤32 chars).
- `CloudSave.*`: loadSlot(s), setData, clearSlot. Needs a logged-in user.
- `Event.logEvent`.
- `Loader.*`: loadAuthorUrl, loadMoreGames, loadNewgrounds, loadOfficialUrl, loadReferral.
- `Gateway.*`: ping, getDatetime, getVersion.
- Up to 10 calls per request. Spamming is treated as a DDoS and blocks the user.
- **No ads, no invites, no friends list** (only the `social` filter on scoreboards), and **no payments**.

**Client wrapper example [P]** https://github.com/PsychoGoldfishNG/NewgroundsIO-JS/wiki/NGIO

```js
NGIO.init(APP_ID, AES_KEY, {
  version: "1.0.0",
  checkHostLicense: true,
  autoLogNewView: true,
  preloadMedals: true,
  preloadScoreBoards: true,
});
// in the loop:
NGIO.getConnectionStatus((status) => {
  if (status === NGIO.STATUS_LOGIN_REQUIRED) {
    /* show "Log in" → NGIO.openLoginPage() / "No thanks" → NGIO.skipLogin() */
  }
  if (status === NGIO.STATUS_READY && NGIO.hasUser) {
    sendToServer({ ngSession: NGIO.session.id }); // server verifies with App.checkSession
    // NGIO.user.id, NGIO.user.name
  }
});
NGIO.keepSessionAlive();
NGIO.unlockMedal(id, cb);
NGIO.postScore(boardId, value, tag, cb);
NGIO.getScores(boardId, { period: NGIO.PERIOD_TODAY }, cb);
NGIO.setSaveSlotData(slot, jsonString, cb);
NGIO.getSaveSlotData(slot, cb);
```

The wiki Home page shows `NGIO.UnlockMedal` / `NGIO.SetSaveSlotData` with a capital first letter. The API reference lists the lowercase `unlockMedal` / `setSaveSlotData`. Trust the reference. **[P]**

For us the client library is optional. All we need is to read `ngio_session_id` from `location.search` and have the server call `App.checkSession`. **[I]**

### 5. Multiplayer specifics

- **Origin for CORS / WS `Origin` check:** `https://uploads.ungrounded.net`. **[S]** Wayback CDX above. Confirm against a live upload preview.
  - Add it to the server's CORS allowlist and the WebSocket origin check, as we did for CrazyGames. **[I]**
- **External servers:** discouraged but allowed, with a notice and an opt-out. **[P]** Game Guidelines quote in §3.
  - No rule forbids WebSockets. **[I]**
  - The API ToS lists NG service domains as newgrounds.com and ngads.com. Irrelevant to our server. **[P]** https://web.archive.org/web/20260721123155/https://www.newgrounds.com/wiki/help-information/terms-of-use/newgrounds-api
- **No iframe-of-our-URL mode.** Uploading an `index.html` that only iframes or redirects to our domain risks the "auto-redirect to a new site" and "must work on Newgrounds" rules. **[P]/[I]**
  - Ship the real client bundle in the zip, using our existing absolute-server-URL build mode.

### 6. Adapter effort (our seam)

Estimates and the work they cover are my inference **[I]**; the API facts they rest on are cited in §4–§5.

| Seam slot                                        | NG equivalent                                                                                                            | Effort    |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------ | --------- |
| Build                                            | New build mode `newgrounds`: absolute server URL, zip with `index.html` at root, relative asset paths                    | 0.5 day   |
| Accounts + server verify                         | `ngio_session_id`, then server POST `App.checkSession`, then our session; Passport popup flow for off-site is not needed | 0.5–1 day |
| Third-party notice / opt-out                     | First-run consent screen. Opt-out means anonymous guest with no NG id forwarded.                                         | 0.5 day   |
| Ads                                              | **None.** No-op.                                                                                                         | 0         |
| Invites                                          | **None.** No invite or deep-link API. Copy the game's NG URL, which is still in-site, not external.                      | 0         |
| Banners                                          | House-only (already).                                                                                                    | 0         |
| Medals / scoreboards (optional, NG-native extra) | Server-side secure `Medal.unlock` / `ScoreBoard.postScore` with AES key in env                                           | 1 day     |
| Cloud saves                                      | Not needed. Our server persists progress.                                                                                | 0         |

Total: ~2–3 dev-days, plus ~1 for medals.

### 7. Verdict (NG)

Large site (~30–44M visits/mo, Semrush), self-serve, a clean server-verifiable identity, and a good fit for our authoritative server. But there is **zero direct revenue** (no ad share, no IAP) and the audience is mobile-heavy and community-judged.

**Worth a cheap port** for reach, community feedback and player liquidity in multiplayer lobbies. Treat it as marketing, not income. Ship once mobile controls are solid, and time the launch to avoid empty lobbies during the judgment window. Releasing alongside a CrazyGames push lets both pools share servers. **[I]**

---

## Things with no equivalent on either platform (vs CrazyGames seam)

- Rewarded and midroll ad SDK: neither platform has one.
- Platform invite links or a "join friend" API: neither has one.
- Platform-managed IAP: AG only, set up manually by AG staff, and its JS storefront is likely unusable in iframe-of-own-URL mode **[I]**. NG has none.
- AG: no scoreboard API. NG: no friends or invite API.

## Open questions to confirm directly

1. AG: whether a postMessage bridge to the AGI exists for iframe-hosted external games, current deal ranges, and rules on links back to our site and on cross-portal releases.
2. NG: the actual current per-project upload cap, the live game origin (check the preview iframe `src`), and whether a connection to our own game server counts as "third party" for the notice rule. Ask on the NG.io Discord: https://discord.gg/wcsCk2ErhH (linked from https://www.newgrounds.io/help/).
