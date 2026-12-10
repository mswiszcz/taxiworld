---
title: Portal Survey
tags:
  - distribution
  - research
date: 2026-12-03
status: historical-research
---

# Taxiworld — browser-game distribution survey

Researched 2026-12-03. Scope: where to ship a 3D multiplayer arcade taxi game (three.js, own Node/WS server, own accounts + guests, 3.4 MB build / 824 KB zipped, desktop + touch) in addition to CrazyGames.

Legend: **[V]** = verified on the cited official page today. **[3P]** = third-party or vendor-blog source. **[U]** = unverified, from prior knowledge, or the source is dated. Confirm these before you commit.

Our seam today (`client/src/platform/platform.ts`, `server/src/http/origins.ts`): one `Platform` interface (lifecycle, mute, midgame/rewarded/banner, account token + login prompt, invite link/party/room, touch, fullscreen, house-ads-only), a `VITE_PLATFORM` build switch, and a `CORS_ORIGINS` allow-list that already accepts wildcard origins (`https://*.crazygames.com`). A new portal means a new `PlatformId`, an adapter, a build mode, origin entries and, if the portal has identity, a server-side token verifier.

---

## 1. Per-platform findings

### Poki

- **(a) Access:** Curated. You upload to Poki for Developers and pass a "Player Fit" test and then a "Web Fit" test (CTR, time on page, conversion against category averages) before a global release. https://developers.poki.com/guide/game-dev-tools [V]
- **(b) Hosting:** Poki hosts the build. No numeric size cap. "Players tend to move to another game if loading takes more than 10 seconds." 16:9, scale to 640x360 / 836x470 / 1031x580. https://developers.poki.com/guide/requirements-quality [V]
- **(c) Multiplayer / origin:** "Poki blocks all external requests by default." Externally hosted multiplayer servers are allowed once Poki approves them. You send the exact URLs and Poki adds them to the game's CSP. You also need an in-game privacy policy. https://developers.poki.com/guide/requirements-quality [V], https://sdk.poki.com/external-resources (redirects to developers.poki.com/guide/external-resources-policy) [3P summary of that page]. Poki also offers a free P2P WebRTC library (Netlib); we don't need it. https://github.com/poki/netlib [V]. Usernames need strict profanity filtering with Poki's bad-words list. [V, requirements-quality]
- **(d) Money:** Revenue is 50/50 on Poki-sourced players and 100% to you on players you bring. Poki asks for **web exclusivity**, which covers the open web only (Steam, app stores and consoles are free). https://developers.poki.com/guide/working-with-poki [V]. "Only Poki's advertisement system is allowed." No internal ad timers, and the game must stay playable with an ad blocker. [V, requirements-quality]
- **(e) SDK:** PokiSDK is mandatory: gameplayStart/Stop, commercialBreak, rewardedBreak, openExternalLink. It also has a user login. Its token expires after about 1 minute and can be verified server-side against Poki's user-vault endpoint with a team API key. https://sdk.poki.com/defold [3P summary of an official page]. AUDS is a data store. https://developers.poki.com/guide/working-with-poki [V]. No native invites/rooms API found. [U]
- **(f) Audience:** Poki claims "over 100 million monthly active players" (self-reported, 2025–26). https://developers.poki.com/guide/working-with-poki [V]. Poki's 2025 review cites 1 billion plays in June 2025. https://poki.com/blog/2025-at-poki-a-year-in-review [3P summary]
- **(g) Effort:** **M.** The adapter maps almost 1:1 onto our CrazyGames adapter (lifecycle, ads, login token). Blockers: (1) **web exclusivity conflicts with CrazyGames, GameDistribution, Y8 and the syndication networks**; (2) curated fit tests; (3) the CSP allow-list needs approval; (4) house billboards need Poki's sign-off, since only Poki ads are allowed.

### GameDistribution (Azerion)

- **(a) Access:** Self-serve upload in the GD developer portal. GD reviews the game, then pushes it to its publisher network. https://www.construct.net/en/tutorials/getting-started-2722 [3P]
- **(b) Hosting:** Zip upload to GD's CDN. A self-hosted iframe variant also exists (a zipped `index.html` with an iframe and `GD_SDK_REFERRER_URL`). https://github.com/GameDistribution/GD-HTML5 [V]. I found no published size cap. [U]
- **(c) Multiplayer / origin:** I found no published rule against external servers. [U] Syndicated sites embed GD's hosted copy in an iframe, so the game's `Origin` stays on GD's CDN host (`html5.gamedistribution.com`, from memory [U]). One or two `CORS_ORIGINS` entries should cover the whole network. Confirm with a test build.
- **(d) Money:** Ads only, through GD's IMA-based SDK. https://github.com/GameDistribution/GD-HTML5 [V]. Developer share is reportedly about **33% of net**. https://playgama.com/blog/business-faqs/poki-vs-crazygames-vs-gamedistribution-revenue-share/ [3P], https://www.gamearter.com/blog/pricing-revenue-share [3P, dated]. Non-exclusive. [U] Third-party ads are presumably banned, as on every portal. [U]
- **(e) SDK:** GD HTML5 SDK: preroll/midroll/rewarded through IMA, pause/resume events, GDPR consent events. No accounts, leaderboards or invites. [V, GD-HTML5 README]
- **(f) Audience:** "300M users a month", about 2,000 web publishers, "5K portals" (self-reported, older). https://defold.com/assets/gamedistribution [3P], https://ppc.land/azerions-gamedistribution-gains-15-million-users-via-gutefrage-net-deal/ [3P]
- **(g) Effort:** **S.** Ads plus lifecycle only. Accounts fall back to our own login and guests, and invites fall back to our own link format. The invite link must point at a canonical page, not at whichever host site the player is on. Blockers: the low revenue share, and no identity or invite APIs.

### Y8

- **(a) Access:** Self-serve. Create a studio, upload, then Y8 reviews it. Resubmissions have growing cooldowns (6 h → 5 d). https://developer.y8.com/ [V]
- **(b) Hosting:** Upload to Y8. The developer page doesn't state a size cap. [U]
- **(c) Multiplayer:** "Multiplayer mode" is listed as an SDK feature, and Y8 has a long-running multiplayer category. No rule against external servers was found. [V for the feature list, U for external servers]. The origin is Y8's game host; confirm the exact host with a test upload.
- **(d) Money:** **50% of eligible ad revenue** (Y8-managed, or AdSense for Platforms paid directly by Google). Your own or third-party ads are prohibited. **No exclusivity required.** https://developer.y8.com/ [V]
- **(e) SDK:** The Y8 SDK is required for monetization. It covers ads, leaderboards, cloud saves, achievements, screenshots, multiplayer mode and optional player accounts. [V]. Server-side verification of Y8 account tokens is not documented on that page. [U]
- **(f) Audience:** Y8 claims "30M+ monthly players" (self-reported, 2026). [V]
- **(g) Effort:** **S–M.** Ads and lifecycle are S. Y8 account linking is M if it exposes a verifiable token. Blocker: house billboards may count as "own ads", so ask Y8.

### GamePix

- **(a) Access:** A developer portal plus partner deals. The old `/developers` URL now returns 404 (checked 2026-12-03). GamePix's web distribution business was reportedly acquired by Xsolla. https://www.gaming.net/xsolla-acquires-gamepix-web-games-distribution-payments/ [3P, unverified]
- **(b) Hosting:** Hosted on GamePix and syndicated to partner sites. [U]
- **(c)** No published multiplayer rules. [U]
- **(d)** No published revenue share; non-exclusive by default. https://playgama.com/blog/business-faqs/poki-vs-crazygames-vs-gamedistribution-revenue-share/ [3P]
- **(e)** GamePix SDK: ads, loading and "happy moments"; a GDevelop extension exists. https://wiki.gdevelop.io/gdevelop5/extensions/game-pix-sdk/ [3P]
- **(f)** No reliable figure.
- **(g) Effort:** **S** for the SDK. The blocker is opaque terms and an ownership change, so contact them before investing.

### itch.io

- **(a) Access:** Open self-serve.
- **(b) Hosting:** Zip upload. Up to 500 MB extracted, 200 MB per file, 1,000 files, relative paths only, mobile-friendly flag. https://itch.io/docs/creators/html5 [V]. Served from itch's HTML CDN (`html-classic.itch.zone` / `html.itch.zone`) [U, the page doesn't name the host].
- **(c) Multiplayer:** Cross-domain requests must be HTTPS. Otherwise there are no restrictions. [V]. Add the itch CDN origin to `CORS_ORIGINS`.
- **(d) Money:** Pay-what-you-want or donations. The default "open revenue share" lets the creator set itch's cut (default 10%). https://gamedeveloper.com/business/itch-io-launches-open-revenue-sharing [3P, dated]. No ad network, and our house ads are fine. Non-exclusive.
- **(e) SDK:** None.
- **(f) Audience:** No official MAU figure. Discovery for web multiplayer is small. [U]
- **(g) Effort:** **S**, essentially the `web` platform plus an origin entry. It's a good free testbed and the link host Addicting Games asks for.

### Facebook Instant Games (Messenger)

- **(a) Access:** Self-serve app on developers.facebook.com, followed by app review. Since 2025-08-01, new apps must use **Zero Permissions** (SDK v8). Web/Canvas games were sunset on 2026-09-30, with an extension to 2026-12-30 for games that are migrating. https://developers.facebook.com/blog/post/2025/07/31/web-and-instant-games-changes/ [V]. The Messenger blog post only mentions Messenger as a way to reach mobile users. Whether games still launch inside the Messenger app is unclear. [U]
- **(b) Hosting:** Zip upload. Total 200 MB, at most 500 files, `index.html` and `fbapp-config.json` at the root, recommended initial load under 5 MB. https://developers.facebook.com/documentation/games/launch/upload-bundle [3P summary of official], https://developers.facebook.com/documentation/games/build/bundle-configuration [3P summary]
- **(c) Multiplayer / origin:** Network-enabled Zero Permissions allows HTTPS and **secure WebSockets** to domains listed in the dashboard CSP. Concrete hostnames only, no wildcards, valid TLS required. Reviewers may ask about your server's data handling. Don't send FB player IDs, names or photos to your server unless you comply with the Platform Terms. https://developers.facebook.com/documentation/games/build/content-security-policy [V], https://developers.facebook.com/documentation/games/build/zero-permissions/overview [V]. The game's own origin is an FB sandbox host (`*.fbsbx.com`, from memory [U]), which needs a `CORS_ORIGINS` entry.
- **(d) Money:** Interstitial and rewarded ads through Meta's ad API. Banners are being phased out by 2027-03-31. Mobile IAP. https://developers.facebook.com/documentation/games/whats-new/changelog/ [3P summary]. Ad revenue share is not published on the pages I found. [U] Third-party ads: not allowed. [U]
- **(e) SDK:** FBInstant v8. `player.getSignedPlayerInfoAsync(nonce)` returns a signature that your server verifies with the App Secret. The player ID is scoped per game. https://developers.facebook.com/documentation/games/sdk-reference/v8.0/player [3P summary of official]. It also has contexts (threads/groups) for invites, plus leaderboards and tournaments. [U]
- **(f) Audience:** No current Instant Games MAU figure found. Meta stopped publishing it. [U]
- **(g) Effort:** **L.** New SDK lifecycle, CSP plus app review, a signed-player verifier, mapping contexts to rooms, Meta data rules on player IDs, a portrait mobile-first audience, and platform churn (the Messenger status is unclear).

### Discord Activities (Embedded App SDK)

- **(a) Access:** Open: any developer can create an Activity. Unverified Activities can only launch in servers with **fewer than 25 members**. Verified Activities work everywhere, and only verified apps can enable App Directory discovery. https://support-dev.discord.com/hc/articles/21204493235991-How-Can-My-Friends-Play-My-Activity [3P summary], https://docs.discord.com/developers/discovery/enabling-discovery [3P summary]
- **(b) Hosting:** You host it. A Developer Portal "URL Mapping" root points at our host, and the Activity loads in an iframe at `https://{clientId}.discordsays.com`. No portal size limit. Runs on desktop, mobile and web. https://docs.discord.com/developers/activities/development-guides/networking [V], https://docs.discord.com/developers/activities/overview [V]
- **(c) Multiplayer / origin:** All traffic goes through Discord's proxy (Cloudflare Workers), and a CSP blocks unmapped hosts. **WebSockets are the only supported realtime transport**; WebRTC is not supported. Map `/api` and `/ws` prefixes to our server, or call `patchUrlMappings`. [V]. Our server sees `Origin: https://{clientId}.discordsays.com` (add it to `CORS_ORIGINS`). Client IPs are hidden. Requests can optionally be verified through proxy signature headers checked against the app's public key. https://docs.discord.com/developers/activities/development-guides/multiplayer-experience [V]
- **(d) Money:** In-app purchases only (durable and consumable SKUs, subscriptions) through Discord, paid out via Stripe. https://docs.discord.com/developers/monetization/implementing-iap-for-activities [3P summary], https://docs.discord.com/developers/monetization/overview [V]. The fee percentage is in the Monetization Terms and I couldn't confirm it. [U] Ads: no ad SDK, and third-party ads are presumably not allowed. [U]. Non-exclusive.
- **(e) SDK:** Embedded App SDK. `authorize` returns a code, our server exchanges it for an access token (that exchange makes it server-verifiable), then `authenticate`. `instanceId` is shared by everyone in the same launch, so it maps directly to our room code. The bot-token endpoint `get_activity_instance` lists the users in an instance. The SDK also has an invite dialog and rich presence. [V, multiplayer-experience]
- **(f) Audience:** Discord reports 200M+ MAU and says 90% of users play games. https://discordapp.com/developers [3P summary], https://discord.com/blog/build-where-the-world-plays [3P summary]. No Activities-specific player count is published.
- **(g) Effort:** **M.** We need a URL-mapping-aware connect URL, an OAuth code-exchange endpoint, a Discord identity verifier on the server, instance-to-room mapping, and to suppress our own login and ads (`allowsOwnAccounts=false`, `adsAvailable=false`). Blockers: verification before reaching servers with 25+ members, no ad revenue, and the proxy adds latency (WS through Cloudflare, so measure tick jitter).

### YouTube Playables

- **(a) Access:** Invite/partner only. Revenue share is a "pilot with select creators". https://developers.google.com/youtube/gaming/playables/reference/monetization [3P summary of official]
- **(b) Hosting:** Bundle upload. Initial load must be under 30 MiB (under 15 MiB recommended), total under 250 MiB, each file under 30 MiB. https://developers.google.com/youtube/gaming/playables/certification/requirements_stability [V]
- **(c) Multiplayer:** **"Playables must not make any external calls at this time."** A remote-data pilot runs with select titles. https://developers.google.com/youtube/gaming/playables/support/certification_faq [V]
- **(g) Effort:** **Blocked.** Not viable unless we're admitted to the network pilot. Playgama can't get around this rule either.

### Coolmath Games

- **(a) Access:** Curated. Submission form, staff review of every game, non-exclusive license reported. https://www.coolmathgames.com/de/node/240287 [3P summary of official], https://www.vanas.ca/en/blog/how-video-game-developers-publish-their-games-in-coolmath-games [3P]
- **(c) Multiplayer:** Allowed, but "in most cases… not have any chat feature whatsoever". Multiplayer games use approved emojis and phrases only, usernames are **randomly generated**, and there are no friends lists. Site is 13+. [3P summary of official review page, Wikipedia]
- **(d)** License deal; terms not published. [U]
- **(f) Audience:** About 13M monthly visitors, 74% US (Similarweb via a third party, 2026). https://tech-insider.org/crazygames-vs-poki-vs-coolmath-games-2026/ [3P]
- **(g) Effort:** **M.** A "safe mode" build: random names, no free-text input, and probably no own accounts. Blockers: curation, and its brand fit leans toward puzzle and skill games.

### Miniclip

- Now mostly a mobile publisher (it acquired Easybrain). Publishing happens through a contact form, and I found no current HTML5 portal submission spec. https://miniclip.com/publishing [3P summary], https://wikiwand.com/en/articles/Miniclip [3P]. **Not a realistic web channel; skip.** [U]

### Playgama (Bridge + portal + syndication)

- **(a) Access:** Self-serve developer portal. QA feedback within 24 h, then release to playgama.com and partners. Playgama also offers an MCP upload path for agents. https://playgama.com/developers [V]
- **(b) Hosting:** Playgama hosts the build. "100+ partners pull games through a link-based distribution API" (iframe/URL), and Lagged switched to embedding Playgama-hosted builds. [V], https://playgama.com/blog/success-case/doubling-gcpm-for-a-web-games-portal-lagged-com-case-with-playgama/ [3P]. Size cap not stated. [U]
- **(c) Multiplayer:** Bridge has its own room/state-sync API (`createRoom`/`joinRoom`, 1–10 updates per second), which is useless for our 20+ Hz authoritative server. There's no stated rule against external servers. https://github.com/playgama/bridge [V]. Iframed syndication keeps our origin on Playgama's host. But targets with their own sandbox, such as **YouTube (no external calls) or Facebook (CSP), break our networking**, so we must opt out of them.
- **(d) Money:** Ads plus IAP. Developer gets **70% net up to $1k, 80% from $1k–3k, 90% above $3k**. A fixed 50% on plays via playgama.com and its iframe network has also been reported. [V for tiers; 3P for the 50% note]. No exclusivity stated. Native in-game ads (Anzu) are offered.
- **(e) SDK:** Bridge: ads, IAP, cloud saves, leaderboards and achievements, social, player/device, remote config. It targets 24 platforms (Playgama, YouTube, CrazyGames, Poki, GameDistribution, Yandex, Facebook, Discord, Telegram, Reddit, TikTok, Microsoft Store, MSN, GameSnacks, Samsung, Huawei, Xiaomi, JioGames, VK, OK, Y8, Lagged…). [V, README]. Identity tokens are verifiable server-side only where the underlying platform supports it. [U]
- **(f) Audience:** "450M+ players" (self-reported). [V, as a claim]
- **(g) Effort:** **M.** One more adapter with ads and lifecycle. We would keep our own CrazyGames, Discord and Poki adapters instead of routing those through Bridge. Bridge's lowest-common-denominator API loses CrazyGames invites, Discord instances and so on. Blockers: per-target network compatibility, which we must curate.

### GameMonetize

- **(a) Access:** Self-serve upload. **(d)** "Shared income between $1.5–$3 per 1000 ad views", a "45%" figure that the page doesn't explain, NET 30. **(f)** "38,782 HTML5 games, 19,500+ developers and publishers" (self-reported); no player figure. https://gamemonetize.com/ [V as claims]. Hosting, multiplayer and SDK details are unknown. [U]
- **(g) Effort:** **S** (ads SDK), but low value: low-quality publisher sites, opaque terms. Optional tail channel.

### Addicting Games

- **(a)** Submission form; "we need a game link for testing, ideally via itch!" Review takes "some time". No published revenue share, ads, SDK or exclusivity terms. "Over 5000 free games." https://new.addictinggames.com/about/upload [V]
- **(g) Effort:** **S** if they iframe our itch or own URL. Low priority; send it after itch.io is live.

### Lagged

- Distributes through Playgama now. In 2022 Lagged also ran direct AdSense revenue sharing. https://playgama.com/blog/success-case/doubling-gcpm-for-a-web-games-portal-lagged-com-case-with-playgama/ [3P], https://www.html5gamedevs.com/topic/48454-laggedcom-revenue-share-with-adsense [3P, dated]. **Reach it through Playgama** at no extra effort.

### MSN Games (Microsoft Start)

- No public self-serve portal. You reach it through master publishers or distributors such as Playgama and GameDistribution. https://playgama.com/blog/business-faqs/how-do-i-get-my-game-onto-microsoft-msn/ [3P]. A Microsoft Start games SDK exists (https://assets.msn.com/staticsb/statics/latest/msstart-games-sdk/documentation/tou/index.html — the page didn't render). Its network rules are unknown. [U]. **Reach it through Playgama (MSN is a listed Bridge target)**; there's no direct path.

### Telegram Mini Apps

- **(a) Access:** Open. Create a bot with BotFather and set the Mini App URL. Store/catalog featuring is curated. [U, the official page was unreachable from this sandbox]
- **(b) Hosting:** Our own URL, so no size cap and the `Origin` is our own domain. [U]
- **(c) Multiplayer:** No portal network restrictions; normal WebSockets. [U]
- **(d) Money:** Digital goods are sold in Telegram Stars (bought via Apple/Google IAP). https://telegram.org/blog/telegram-stars [3P summary of official], https://telegram.org/tos/stars [3P]. Third-party ad networks (Adsgram, Monetag) are used widely. [U]
- **(e) SDK:** `telegram-web-app.js`. `initData` is HMAC-signed with the bot token and must be validated on our server; `initDataUnsafe` is untrusted. https://core.telegram.org/bots/webapps [3P summary of official, plus https://docs.telegram-mini-apps.com/platform/init-data]. Invites go through `startapp` deep links and share-to-chat. [U]
- **(f) Audience:** Telegram has 1B+ MAU (Durov, 2025-03-19). https://techcrunch.com/2025/03/19/telegram-founder-pavel-durov-says-app-now-has-1b-users-calls-whatsapp-a-cheap-watered-down-imitation [3P]. 400–500M users interacted with bots and Mini Apps (2024). https://telegram.org/blog/telegram-stars [3P summary]
- **(g) Effort:** **M.** initData verifier, `startapp` param to room code, fullscreen and landscape handling, Stars for any IAP. Blockers: a mostly mobile, often low-end audience for a 3D game; a crypto-heavy, bot-farm-prone ecosystem; and the audience skews toward CIS and Asia (latency to our server region).

### Steam (web-wrapper, brief)

- $100 Steam Direct fee per app, recoupable after $1k AGR. https://partner.steamgames.com/doc/gettingstarted/appfee [3P summary of official]. 30% base cut. https://www.pcgamer.com/uk/valves-new-revenue-sharing-favours-big-budget-games-and-indie-devs-arent-happy [3P]
- Wrap the client in Electron or Tauri. The `Origin` will be `file://` (`null`) or a custom scheme, so the server needs an explicit rule for that. Identity uses an auth session ticket verified with the Web API `ISteamUserAuth/AuthenticateUserTicket`. [U]
- Steam isn't on the open web, so it **doesn't conflict with Poki exclusivity**. **Effort: L** (packaging, store page, a paid or premium-ish model, Steamworks wrapper). Do this later, once the game is proven.

---

## 2. Ranking — (expected multiplayer audience × fit) / effort

Rough scoring: audience 1–5, fit 1–5 (WS allowed, identity, invites, monetization, no conflict with CrazyGames), effort S=1, M=2, L=3.

| #   | Platform               | Aud | Fit | Effort | Score | Why                                                                                                                                                                                         |
| --- | ---------------------- | --- | --- | ------ | ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1   | **GameDistribution**   | 4   | 3   | S      | 12    | One build, thousands of sites, iframe keeps a single origin; ads only, ~33% share [3P]                                                                                                      |
| 2   | **Y8**                 | 3   | 4   | S      | 12    | Open, 50% ads, non-exclusive, accounts + multiplayer in SDK, 30M+ MAU                                                                                                                       |
| 3   | **Discord Activities** | 4   | 5   | M      | 10    | Best multiplayer fit (instance = room, friends already in voice, invites, verifiable OAuth); no ads, IAP only; needs verification beyond 25-member servers                                  |
| 4   | **Poki** (conditional) | 5   | 4   | M      | 10    | Biggest web audience, external WS OK after approval, login token verifiable — but **web exclusivity** means dropping CrazyGames/GD/Y8 on the open web. A strategic either/or, not an add-on |
| 5   | **Playgama**           | 4   | 3   | M      | 6     | 70–90% share, reaches Lagged/MSN/others; must exclude sandboxed targets (YouTube, Facebook)                                                                                                 |
| 6   | **Telegram Mini Apps** | 4   | 3   | M      | 6     | Huge reach, own hosting (no CORS issue), verifiable initData; mobile/low-end audience risk                                                                                                  |

Next tier: itch.io (score 4, trivial, good testbed and the link Addicting Games wants), Facebook Instant Games (3, L effort, platform churn), Coolmath (curated, chat/name rules), GamePix/GameMonetize (opaque). Not viable: YouTube Playables (no external calls), Miniclip (mobile), MSN direct (no portal, reach via Playgama).

Suggested order: GameDistribution → Y8 → Discord (in parallel, since it's a different code path) → Playgama → Telegram. Make the Poki decision before step 1. If Poki is the goal, apply first: open-web syndication would violate its exclusivity.

---

## 3. Syndication networks — one build, many sites

| Network              | Model                                                                                                     | Does our server/CORS keep working?                                                                                                                                                                                                                      | Ads                                                                                  |
| -------------------- | --------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------ |
| **GameDistribution** | GD hosts the zip; ~2,000 publishers / "5K portals" embed GD's hosted URL in an iframe [3P]                | **Yes**, the game iframe's origin is GD's CDN, not the host site, so add one origin entry. Check `GD_SDK_REFERRER_URL` / site-lock behaviour [U]. Invite links must point at our canonical URL or the GD game page, not the host site                   | GD's SDK (IMA) controls all ads; revenue pooled across sites; ~33% to developer [3P] |
| **Playgama**         | Playgama hosts; 100+ partners pull via a link-based API (iframe), plus Bridge builds for 24 platforms [V] | **Yes for iframe partners** (Playgama origin). **No for sandboxed targets** (YouTube Playables blocks external calls; Facebook needs its own CSP entry and review; Discord needs URL mappings), so opt those out or handle them with dedicated adapters | Playgama-managed ads plus optional native in-game ads (Anzu); 70→90% tiers [V]       |
| **GameMonetize**     | Self-serve upload, distributed to its publisher list [V claims]                                           | Probably (hosted iframe) [U]. Verify the origin with a test build                                                                                                                                                                                       | Its ads only; $1.5–3 per 1000 ad views [V claim]                                     |
| **GamePix**          | Hosted and syndicated to partners [U]                                                                     | Probably (hosted iframe) [U]                                                                                                                                                                                                                            | GamePix SDK ads; terms not published [3P]                                            |

General notes:

- Every syndicated copy hits **one shared player pool**, which is good for us. Expect a long tail of low-quality host sites. Rate-limit and validate per session, not per origin.
- Network-wide origin allow-listing works only when the network iframes its own CDN. Never allow `*` for the WebSocket. Add the network's CDN origin(s), log refused origins, and widen deliberately.
- Our house-only billboards could count as "own ads" under Y8, Poki or GD rules. Ask each portal, or gate them behind `houseAdsOnly`.
- Exclusivity: Poki is the only one here asking for open-web exclusivity. CrazyGames exclusivity is optional; check our CrazyGames deal before syndicating. [U]
