# Poki distribution research for Taxiworld

Researched 2026-12-03. Tags: **[V]** checked by me against a primary source (Poki or CrazyGames page or legal PDF). **[3P]** third-party source. **[U]** unverified, dated, anecdotal, or my own inference.

Note on sources: most old `sdk.poki.com/*` URLs now 302-redirect to `developers.poki.com/guide/*`. Reddit could not be fetched (blocked from this environment), and searches did not return r/gamedev threads, so developer anecdotes come from forums, Substack, X and Poki case studies.

---

## A. Process and timeline

### Stages (current Poki for Developers funnel)

| #   | Stage                       | What happens                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | Duration                                                                              | Pass bar                                                                                                                                             | Source                                                                                                                                                            |
| --- | --------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 0   | Upload + content moderation | Upload a web build to P4D. Games not yet in QA/soft/global must pass a content check first. Run the Poki Inspector beforehand.                                                                                                                                                                                                                                                                                                                                                     | not stated                                                                            | Content standards                                                                                                                                    | [V] https://developers.poki.com/guide/adding-your-game                                                                                                            |
| 1   | Playtests                   | 10 recorded sessions from real players per run. Unlimited, free.                                                                                                                                                                                                                                                                                                                                                                                                                   | "within hours"                                                                        | none. Watching 10 recordings unlocks the Player Fit test.                                                                                            | [V] https://developers.poki.com/guide/game-dev-tools                                                                                                              |
| 2   | Player Fit test             | 500 Poki players. Measures **playtime only**. Max 2 tests/day. Free. Needs a thumbnail.                                                                                                                                                                                                                                                                                                                                                                                            | ~5 h                                                                                  | **Avg playtime > 3 min AND ≥ 25 % of plays > 3 min**. "Stronger": 5+ min (10+ for management/sim).                                                   | [V] https://developers.poki.com/guide/player-fit-test                                                                                                             |
| 3   | Web Fit test                | ~10,000 players on real category pages, styled like a released game. Metrics: **CTR** (thumbnail), **average time on page**, **C2P** (conversion to first `gameplayStart()`), equally weighted. Each scored 0–5 against category average (3 = at or above average). The game stays live but unpromoted and unmonetized (placeholder ads). It cannot be stopped once started. **Multiplayer games must bring their own bots or server population** because test traffic is limited. | 3–5 days per the test page, "about 7 days" per the overview page, busy periods longer | No published overall pass mark. Recommended before review: **C2P ≥ 65 %, avg playtime ≥ 5 min**. The average Poki game is about 70 % C2P and 6+ min. | [V] https://developers.poki.com/guide/web-fit-test ; [V] https://developers.poki.com/guide/game-dev-tools ; [V] https://developers.poki.com/guide/reading-results |
| 4   | Final review                | Human review of results, quality, originality, craft and category fit (portfolio overlap).                                                                                                                                                                                                                                                                                                                                                                                         | 1–2 weeks                                                                             | Discretionary                                                                                                                                        | [V] https://developers.poki.com/guide/final-review                                                                                                                |
| 5   | Agreement (legal)           | Poki legal drafts the contract.                                                                                                                                                                                                                                                                                                                                                                                                                                                    | not stated                                                                            | —                                                                                                                                                    | [V] https://developers.poki.com/guide/release-process                                                                                                             |
| 6   | QA                          | Checked against requirements, with a QA report. Iterate until it passes.                                                                                                                                                                                                                                                                                                                                                                                                           | not stated                                                                            | requirements-quality                                                                                                                                 | [V] same                                                                                                                                                          |
| 7   | Soft release                | Category pages only, no homepage. Cannot be skipped. Measures C2P and engagement, errors, **≥ 1 ad per DAU** with a healthy midroll/rewarded split, and player feedback.                                                                                                                                                                                                                                                                                                           | 1–2 weeks to schedule, then 2–3 weeks live                                            | Discretionary                                                                                                                                        | [V] same                                                                                                                                                          |
| 8   | Global release              | Up to 2 weeks of "new game" discoverability push with a sparkle badge. After that, placement on localized homepages and category pages follows performance.                                                                                                                                                                                                                                                                                                                        | 2–3 weeks from soft release                                                           | —                                                                                                                                                    | [V] same                                                                                                                                                          |

**End-to-end:** Poki says "after a green light, the path to global release takes roughly 2 to 3 months" [V] https://developers.poki.com/guide/game-dev-tools. Add the test loops before that (days to months, depending on iteration). Realistic total from first upload to global is about **3–5 months** [U, my estimate].

One developer reported playtest and web fit turnaround of "5-7 business days" against the "2-5 days" Poki quoted. Their three web fit attempts on a block puzzle failed on playtime (Oct–Nov 2024) [3P] https://forum.defold.com/t/daily-block-puzzle-poki-play-test-ready/78362

### Acceptance rate

- **Not published** by Poki [V] (absent from final-review and reading-results pages). Third-party guides confirm there is no public number [3P] https://app.cinevva.com/guides/publish-game-poki (Jul 2026).
- Declined for: low CTR (thumbnail), low playtime, low C2P (load, size, onboarding), originality/craft ("heavily tool-assisted or rapidly assembled", templates, repackaged APKs), content that advertisers won't sit next to, and portfolio overlap with existing games [V] https://developers.poki.com/guide/reading-results

### If the game fails

- A failed Player Fit or Web Fit test means iterate and retest. Tests are free and repeatable [V] https://developers.poki.com/guide/web-fit-test
- A failed final review means "Poki does not see a fit for the game at this time, and it cannot be published on Poki." You may submit other games [V] https://developers.poki.com/guide/final-review
- Poki's advice is to "keep risks low, avoid over-investing, and submit your next idea" [V] https://developers.poki.com/guide/reading-results

### Implications for Taxiworld [U]

- **The playtime bar is the key risk.** We need more than 3 min average with at least 25 % of players past 3 min from cold traffic, and 5+ min to be safe.
- **C2P ≥ 65 %** depends on the time to first `gameplayStart()`. A 3.4 MB three.js build plus a WebSocket join must load fast, with no login wall.
- **Web Fit with about 10k players spread over days means lobbies will be sparse.** We need bots or a solo-playable mode. Poki explicitly calls this out.
- **CTR depends on the thumbnail.** Poki needs both static and animated thumbnails for global release.

---

## B. Exclusivity

### Scope (published agreement)

- **Default deal is "Web exclusive":** "on the open web, your game is published only on Poki." [V] https://developers.poki.com/guide/revenue-deal-types
- **Discord Activities and YouTube Playables count as web** and are covered: "Discord and YouTube Playables run HTML5 in a browser, so they count as web." [V] same
- **Not covered:** Steam, mobile app stores and consoles. "You keep these platforms." [V] same and https://developers.poki.com/guide/working-with-poki
- **Our own website (taxiworld domain):** not named explicitly. The wording "on the open web, your game is published only on Poki" plainly includes a self-hosted browser version. So a playable taxiworld.com version **conflicts with the default exclusive deal unless it is carved out in the contract** [U, inference from the [V] wording]. Poki's "100 % on your own traffic" model sends your community to the Poki game page, not to your own host.
- **Telegram Mini Apps:** not mentioned. A Telegram Mini App is an HTML5 webview, so by the same logic as Discord it is very likely "web" [U].
- **Other web portals or aggregators:** forbidden ("you can't publish the same game on other web portals or aggregators") [V] https://developers.poki.com/guide/working-with-poki

### Duration

- "By default, exclusive deals run for **5 years**." The terms are labelled "indicative", and "the real terms depend on the game and are set out in your agreement." [V] https://developers.poki.com/guide/revenue-deal-types
- An older version of the page (cached in search snippets) said **7 years** [U]. The current page says 5.

### Non-exclusive alternative

- Offered for games "already live on other web platforms", or with a niche or short-term fit. It pays a **one-time flat license fee** with no revenue share and no marketing investment [V] https://developers.poki.com/guide/revenue-deal-types. The amount is not published. One third-party developer quotes typical portal license fees of **$1,500–2,500** per platform (2023 game, posted May 2026) [3P] https://gameplaydev.substack.com/p/my-ai-generated-game-earned-25000
- **This is the route that lets us stay on CrazyGames and our own site,** but it gives no ongoing revenue and no promotion push [U].

### During the test phases (Player Fit, Web Fit, review)

Governed by the **Poki for Developers Terms (2024-03-13)**, which is the PDF linked from the requirements page [V] https://app.poki.dev/2024.03.13_Terms_and_Conditions_Poki_for_Developers.pdf

- §1.5: these terms cover "temporary distribution… for the purpose of testing". Distribution deals are agreed separately.
- §3.3: "You are not allowed to include **third party trackers** in the Game." You also may not distribute the game through the Poki preview link on any competing platform.
- §4.3: Poki pays nothing during tests.
- §5.1: you grant Poki a worldwide license to distribute the game on Poki for testing. It ends when you remove the game.
- **§5.2(e): you warrant "that you have not granted any exclusive rights to the Game to any third party."** Being on CrazyGames **non-exclusively** is compatible with testing. Opting into CrazyGames' 2-month exclusivity bonus (CG Terms §5.5) **would breach this warranty** [V].
- Nothing in the test terms requires removing the game from other portals while testing [V]. Removal becomes a condition only when a web-exclusive agreement is signed [U, inference].

### If we are already on other portals

- Poki points those games to the **non-exclusive** deal [V] https://developers.poki.com/guide/revenue-deal-types. For an exclusive deal we would have to take down CrazyGames (and any own-site or Discord version).
- **CrazyGames take-down friction [V]**, from CrazyGames Developer Terms 2025-08-18 (https://files.crazygames.com/documents/developer_terms_20250818.pdf):
  - §9.1: the initial term is 1 year from Full Launch and **auto-renews yearly**. Notice must be given **≥ 1 month before term end** by email to developer-relations@crazygames.com.
  - **§9.2 Transition Period: "After expiration or termination… for any Game(s) that has integrated the SDK, Publisher is entitled (but not obliged) to maintain the publication of the Game on any Portal Site for up to a one (1) year period."** CrazyGames could keep Taxiworld live for up to a year after we terminate, which would clash with a Poki exclusivity start date. This needs a negotiated early removal.
  - §4.6(a): updates must go to CrazyGames "no later than they are provided to any other third party."

### Contract terms if published

- Revenue share on Poki-brought players, 100 % on direct players, a 5-year default term, and marketing investment. Everything is "indicative" and set per agreement [V] https://developers.poki.com/guide/revenue-deal-types
- The actual distribution agreement is not public. No termination, buy-out, or post-term rules were found [U].
- The test terms are governed by Dutch law with Amsterdam courts (§12), and Poki's liability is capped at €1,000/yr (§9.2) [V] (Poki T&C PDF above).

---

## C. Technical and policy requirements (and conflicts with Taxiworld)

### SDK (HTML5) [V] https://developers.poki.com/guide/sdk-html5 , https://developers.poki.com/guide/sdk-overview

- `PokiSDK.init()`: continue to the game in both `then` and `catch`.
- `gameLoadingFinished()`: feeds C2P.
- `gameplayStart()`: fire on the **player's first input**, not on load. `gameplayStop()` fires on any interruption (pause, menu, level end, cutscene). Never fire the same event twice in a row [V] https://developers.poki.com/guide/requirements-quality
- `commercialBreak()`: at natural breaks. Poki decides whether an ad plays, so "call it often". Requirements say it should fire **only when returning from a pause or menu into gameplay** [V] requirements-quality.
- `rewardedBreak()`: resolves with a success flag. Tell the player first. It resets the ad timer.
- `shareableURL(params)` / `getURLParam(name)`: build a Poki.com URL with `gd`-prefixed params. **This is the invite-link mechanism.**
- `movePill()`: repositions the Poki mobile pill.
- Accounts: `login()`, `getUser()`, `getToken()` (see below).

### Ads rules [V] https://developers.poki.com/guide/requirements-quality

- Only Poki's ad SDK is allowed. "No branding or external ads."
- **No internal ad timers or cooldowns**, because Poki manages frequency. CrazyGames-style "max 1 midgame per 3 min" logic must be disabled in the Poki adapter.
- Mute audio during ads. Do not fire SDK events during ads.
- Rewarded buttons need a prominent 🎬 icon and **must not be green**. A standard continue button must always appear alongside, of equal or larger size and next to or above the reward button. No multi-video rewards, no double rewards. If an adblocker is detected on rewarded, grant no reward and show no custom adblock message.
- Soft-release target: ≥ 1 ad per DAU [V] https://developers.poki.com/guide/release-process

### Banners

- **No developer-placed banner API exists in current docs.** The only display format is **Gamebar Display ads**, a Poki-managed mobile title-bar unit for portrait-capable games with no developer work [V] https://developers.poki.com/guide/how-monetization-works
- Our CrazyGames banner slots have no Poki equivalent, so the adapter's banner method should be a no-op [U].

### External requests, servers, CSP [V] https://developers.poki.com/guide/external-resources-policy

- **All external requests are blocked by default.** Bundle fonts, assets and libraries; no Google Fonts and no CDNs.
- **"Externally hosted game servers are fine once approved by Poki."** Request them in P4D **Settings → CSP** with exact URLs and a usage note. The game's CSP is updated after approval, and you then re-upload to bust the cache. Our WebSocket server and HTTP API hosts must both be listed [U on the WSS detail; the policy does not mention WebSockets by name].
- Analytics is case by case, and **Google Analytics cannot be approved**. Third-party trackers are forbidden in testing (T&C §3.3).
- An **in-game, accessible Privacy Policy UI** and a hosted policy URL (not a Google Doc) are required whenever the game talks to external services [V] external-resources-policy and requirements-quality.

### Accounts and login: **major conflict**

- **"Games must not collect personal information." Email logins and Google/Facebook sign-in are prohibited** [V] https://developers.poki.com/guide/external-resources-policy
- **Poki User Accounts exist [V]** https://developers.poki.com/guide/accounts
  - `login()` must only be called from a user action. Success triggers a **full page reload**, and the promise rejects on close or after 45 s.
  - `getUser()` returns `{username, avatarUrl}` or null.
  - `getToken()` returns a game-specific JWT that **expires in 1 min**. Verify it server-side with `GET https://user-vault.poki.com/auth/verify-token`, sending `Authorization: Bearer <jwt>` and `X-Poki-Team-Api-Key` (the key comes from your Poki account manager). It returns `{user_id}`, which is immutable and per game.
  - Cloud saves sync automatically from localStorage/IndexedDB, with a 1 MB gzipped cap. Keys prefixed `poki_ignore` are excluded.
  - Accounts must be enabled for the game.
- **Implications [U]:**
  - On Poki, our own account system (if it uses email or OAuth) must be hidden.
  - Server-side identity mirrors the CrazyGames seam: verify a Poki token and map `user_id` to an internal account.
  - Guest play is implicitly fine, since `getUser()` returns null when logged out.
  - **"Guest handover" to our own site is not possible on Poki**, because it is an outgoing link, our own site is a competing web host, and it pulls players off Poki.

### Usernames and chat

- **"Chat systems aren't allowed."** Use emoji systems instead [V] https://developers.poki.com/guide/external-resources-policy and https://developers.poki.com/guide/content-player-safety
- Multiplayer username input must have **"strict profanity filtering"** using Poki's linked list (https://github.com/MauriceButler/badwords/blob/master/array.js), extended by you [V] requirements-quality.
- Content must suit all ages ("a playground for everyone, including kids") [V] content-player-safety.

### Multiplayer

- **Netlib** is Poki's open-source P2P WebRTC library (beta), with free hosted signaling and STUN/TURN and built-in lobbies. It is **optional**, and own servers are allowed with approval [V] https://developers.poki.com/guide/netlib
- Web Fit needs bots or an existing population to fill lobbies [V] web-fit-test.
- Private parties and invite links should use `shareableURL({party: id})` → `poki.com/en/g/taxiworld?gdparty=…`, read back with `getURLParam` [V for the API, U for the design].

### External links and branding

- Buttons that open URLs must use `PokiSDK.openExternalLink(url)`, **and "Remove outgoing links from the game."** [V] requirements-quality. These two are in tension. In practice, only approved, necessary links (for example the privacy policy) should exist [U].
- Remove splash screens. A studio logo is allowed **on the loading screen only** [V] same.
- No links to our own site and no "play on taxiworld.com" CTA [V/U].

### In-world billboards and our Stripe-paid ad portal: **conflict**

- Requirements say "No branding or external ads." [V] requirements-quality
- **The Poki test T&C §5.2(c) warrants the game "does not contain any sound and/or wording and/or image: i) with direct or indirect advertising purposes (unless requested by Poki in writing)…"** [V] Poki T&C PDF.
- Content must be something "an advertiser is comfortable placing their brand next to"; Poki sells its own brand deals [V] content-player-safety and how-monetization-works.
- **Implication [U]:**
  - On Poki, billboards must carry **only fictional or in-game art**: no real advertisers, and no house promos for our site, ad portal, or other platforms.
  - The Stripe ad portal cannot surface on Poki at all.
  - Paid placements would need Poki's written consent, which is unlikely.

### In-game purchases

- **Not available.** "Remove in-game UI for buying currency or disabling ads." Poki ads are the only monetization [V] requirements-quality and https://developers.poki.com/guide/how-monetization-works

### Mobile, size, loading

- Must work on desktop, mobile and tablet. Tablets use mobile controls. Fill the screen on mobile; 16:9 desktop with reference sizes 640×360, 836×470 and 1031×580 [V] requirements-quality.
- No hard MB limit is published. Players leave after about 10 s of loading, so use progressive loading [V] requirements-quality and https://developers.poki.com/guide/easy-access. A third-party guide cites **< 8 MB initial download** [3P] https://app.cinevva.com/guides/publish-game-poki. **Our 3.4 MB is fine.**
- Wrap localStorage in try/catch (incognito). ESC or space pauses and resumes. Cutscenes must be skippable. No debug code [V] requirements-quality.

### Localization

- Recommended for text-heavy games: use images over text, and leave layouts room for longer strings [V] requirements-quality and easy-access.

### Data and analytics

- No third-party trackers during tests [V] T&C §3.3. Analytics is case by case post-approval, and Google products are not allowed [V] external-resources-policy.
- GDPR obligations come via a Privacy Addendum (T&C §7) [V].
- Player-level data on Poki is limited to the dashboard. No data export terms were found [U].

### Conflict summary (Taxiworld feature → Poki status)

| Feature                              | Poki                                                     | Notes                                                              |
| ------------------------------------ | -------------------------------------------------------- | ------------------------------------------------------------------ |
| Own accounts (email/OAuth)           | ✗ prohibited                                             | Swap to Poki accounts with `getToken` verification. Guest play OK. |
| Guest handover to our site           | ✗                                                        | Outgoing link and competing web host                               |
| Own website version                  | ✗ under default exclusive deal                           | Negotiate a carve-out, or take the non-exclusive deal              |
| CrazyGames build                     | ✗ under exclusive; ✓ during tests if non-exclusive on CG | Watch CG §9.2's 1-year tail                                        |
| Discord Activity / YouTube Playables | ✗ under exclusive                                        | Explicit in Poki's terms                                           |
| Advertiser billboards / house promos | ✗                                                        | §5.2(c) plus "no external ads"                                     |
| Stripe ad portal                     | ✗ in-game                                                | Off-platform only                                                  |
| Banners                              | Poki-managed Gamebar only                                | Adapter no-op                                                      |
| Midgame + rewarded                   | ✓                                                        | No internal cooldowns                                              |
| Text chat                            | ✗                                                        | Emotes only                                                        |
| Usernames                            | ✓ with strict profanity filter                           | badwords list                                                      |
| Own WS server                        | ✓ after CSP approval + privacy policy UI                 |                                                                    |
| Invites / parties                    | ✓ via `shareableURL` / `getURLParam`                     |                                                                    |
| IAP                                  | ✗                                                        |                                                                    |
| 3.4 MB build                         | ✓                                                        |                                                                    |

---

## D. Revenue

### Poki split and payment

- **100 %** of revenue from players who arrive "directly, through bookmarks, search, social media or through your own community". **50/50** for players who arrive "through Poki.com, or through a marketing effort from Poki." [V] https://developers.poki.com/guide/working-with-poki
- The deal-types page says the percentages are "indicative" and set per agreement [V] https://developers.poki.com/guide/revenue-deal-types
- Attribution is by Poki's own tracking. All play happens on Poki's game page, so "own traffic" means your audience landing on poki.com/…/taxiworld [U].
- Payouts are made in your preferred currency by wire or PayPal, in payment cycles with a billing deadline. No net days or threshold are published [V] https://developers.poki.com/guide/payouts-billing
- Non-exclusive deals pay a one-time flat fee [V].

### CrazyGames split and payment ([V] Developer Terms 2025-08-18, https://files.crazygames.com/documents/developer_terms_20250818.pdf)

- **No percentage is published in the terms.** Compensation is "calculated monthly" from traffic and ad performance (§5.4).
- It requires the SDK, no other portal's branding, no non-SDK ads, and originality (§5.3).
- **+50 % compensation** applies if the game is exclusive to CrazyGames for 2 months after Full Launch **and** hosted by CrazyGames. Steam and app stores are excluded from the exclusivity (§5.5).
- Payment is net **30 days** after invoice (self-billing). Advertisers pay CrazyGames 30–90 days after month end. The minimum is **€100** with carry-over (§5.6).
- Non-exclusive by default (§3.1). Own branding is allowed (§3.3a).
- The FAQ also lists no percentage, with a €100 monthly minimum [V] https://docs.crazygames.com/faq/
- Third-party reports: **40 %** (an HTML5GameDevs dev) to **60 % ads / 70 % IAP** (2026 GameMaker jam terms) [3P] https://app.cinevva.com/guides/web-game-monetization

### Other portals (shares)

- GameDistribution: **33 % of net revenue**, €100 minimum, paid within 60 days [3P] (Cinevva above and https://www.impulsemediahub.com/blog/html5-game-monetization-2026/ citing the GD license agreement).
- Y8: **50 %** of in-game ad revenue, with a minimum of $100 PayPal or $500 bank [3P] Cinevva.
- GameMonetize: 45 % [3P] https://github.com/pocketagent98-ai/html5-game-opportunity-report

### Real-world revenue per 1,000 plays (all sparse; no portal publishes a rate)

| Portal                   | Figure                                                                                                                             | Basis                                                                                                                 | Date                                            | Source                                                                                                                                                                            |
| ------------------------ | ---------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| CrazyGames               | **≈ €1.20 / 1k plays**                                                                                                             | €556.92 from 451,327 plays across 8 simple WebGL games ("donislawdev")                                                | games from ~2018, cumulative over several years | [3P] https://app.cinevva.com/guides/web-game-monetization ; [3P] https://froessell.substack.com/p/15000-from-one-browser-game-the-math (Oct 2026). Original post not located [U]. |
| CrazyGames               | **≈ $5 / 1k plays**                                                                                                                | one game, 50k plays ≈ $250 (attributed to Anul Agarwal)                                                               | ~2025–26                                        | [3P/U] https://github.com/pocketagent98-ai/html5-game-opportunity-report                                                                                                          |
| CrazyGames               | ≈ €31/day                                                                                                                          | Liquid Swarm, 6 weeks after Full Launch. Adding a rewarded ad gave about +25 % next day. No play count.               | 2026                                            | [3P/U] same GitHub report                                                                                                                                                         |
| CrazyGames (model)       | $1 / $5 / $15 per 1k sessions (low/mid/high)                                                                                       | Assumption model: 1–3 ads per session × $2–10 eCPM × 50 % share. The author says the €1.20 real figure matches "low". | Oct 2026                                        | [3P] Froessell, above                                                                                                                                                             |
| Poki                     | **No per-play figure published or found**                                                                                          | —                                                                                                                     | —                                               | [V absence]. A third-party study also found none [3P] (GitHub report above).                                                                                                      |
| Poki (platform)          | top developers earn **$50k–$1M per year**, up 10× in 5 yrs                                                                         | Poki press release                                                                                                    | Dec 4 2025                                      | [V] https://www.prnewswire.com/news-releases/poki-wins-best-in-business-at-dutch-game-awards-302633566.html                                                                       |
| Poki/portals (estimate)  | $500–3,000/month for a first game; $200–2,000/month for a "well-performing casual game"                                            | guide-site estimates; the two Cinevva pages disagree                                                                  | 2026                                            | [3P/U] https://app.cinevva.com/guides/publish-game-poki , https://app.cinevva.com/guides/web-game-monetization                                                                    |
| GameDistribution         | **≈ €0.3–0.9 / 1k plays**                                                                                                          | older GD portfolio, tier-3 traffic                                                                                    | 2019–21                                         | [3P/U] GitHub report above                                                                                                                                                        |
| GameDistribution         | "gCPM $2.50"                                                                                                                       | hypothetical example in a forum definition, not a result                                                              | May 2020                                        | [3P/U] https://www.html5gamedevs.com/topic/45456-about-gcpm-on-gamedistribution/                                                                                                  |
| Kongregate               | ≈ $1.57 / 1k plays                                                                                                                 | $163.79 from 104,444 plays (same donislawdev)                                                                         | older                                           | [3P] Cinevva                                                                                                                                                                      |
| Y8                       | no figures found                                                                                                                   | —                                                                                                                     | —                                               | —                                                                                                                                                                                 |
| Web ad network benchmark | rewarded eCPM $15–28 US, $8–15 EU, $1–3 tier-3; interstitial $3–12 US; banner $0.2–1.5; realized average $3.62 global and $6.98 US | AppLixir network data (provider-reported)                                                                             | 2026                                            | [3P] GitHub report and Froessell                                                                                                                                                  |

**Taxiworld planning range [U]:**

- CrazyGames: €1–5 per 1k plays at today's ad mix.
- Poki: no hard data. For Poki-sourced traffic, assume CrazyGames-like gross at 50 %. Direct traffic earns 2× that.
- GameDistribution and other syndication: €0.3–1 per 1k plays.

### Plays and earnings examples

- **Rob a Garden** (Thomas Tschinkel, CrazyGames, released Oct 2026): about 622k plays and +42k/day per AppBrain; 9.2 rating. **No earnings figure found** [3P] https://gamestats.appbrain.com/games/rob-a-garden ; listing [V] https://www.crazygames.com/game/rob-a-garden
- **Anul Agarwal**: an AI-made 2023 game with 50M+ players across platforms, $20k+ from web platforms (license fees plus ads), and $25k+ total. License fees averaged $1.5–2.5k per platform [3P] https://gameplaydev.substack.com/p/my-ai-generated-game-earned-25000 (May 2026)
- **Bolt Pit** (Frederik Roessell, three.js on CrazyGames): $0 during Basic Launch because ads are off for 7–21 days. He did not opt into CG exclusivity, so he could still test on Poki [3P] https://froessell.substack.com/p/15000-from-one-browser-game-the-math (Oct 2026)
- Poki case studies give no money figures:
  - Vortella's Dress Up: 16M plays/month, 460k DAU, 12m40s sessions (May 2025) [V] https://poki.com/blog/i-quit-my-job-to-make-a-dress-up-web-game-and-it-blew-up
  - Emolingo: about 800k plays/day across 8 games; the studio grew to 5 FTE on Poki revenue (Jul 2025) [V] https://poki.com/blog/how-emolingo-games-built-business-html5-web-games-poki
  - Blumgi: 100M plays in 2 years, "live comfortably" (Sep 2023) [V/3P] https://poki.com/blog/blumgi-my-journey-on-the-web-how-i-reached-100m-players-in-2-years-as-an-indie-game-developer

---

## E. Developer-reported downsides and upsides

### Downsides

- **Long, iterative funnel:**
  - Test, review and release takes 2–3 months after green light [V] game-dev-tools.
  - Soft release cannot be skipped [V] release-process.
  - One developer saw 5–7 business days per test against the quoted 2–5, then three failed web fits and abandoned the concept [3P] https://forum.defold.com/t/daily-block-puzzle-poki-play-test-ready/78362
- **Opaque rejection:**
  - There is no acceptance rate.
  - The final review is discretionary ("no fit at this time"). Portfolio overlap can sink a good game [V] reading-results.
  - Poki historically said it cannot respond to every submission [3P] (search snippet from old sdk.poki.com, via https://app.cinevva.com/guides/publish-game-poki).
- **Exclusivity lock-in:**
  - 5-year default term [V], covering Discord and YouTube Playables [V].
  - It blocks our own site and other portals.
  - Revenue percentages are "indicative" and set per contract [V].
- **Monetization constraints:** ads only, no IAP, no own ads or sponsors, no in-game banners, and no ad-cooldown control [V].
- **Data and identity limits:** no personal data, no email or social login, no Google Analytics, and no third-party trackers [V]. Identity is Poki's `user_id`, per game.
- **Traffic decay:**
  - Vortella's traffic tapered after launch while they built multiplayer, and the sprint was "near-nonstop… high stress" [V] Poki blog above.
  - The new-game push is up to 2 weeks; after that, placement follows performance [V].
- I found no Reddit or X first-person "exclusivity regret" postmortem with numbers [U]. Treat this as an evidence gap, not as evidence there are no complaints.

### Upsides

- **Scale:** 100M+ monthly players and 1B plays/month (June 2025) [V] PR Newswire above.
- **Free, fast testing:** playtest recordings in hours and a Player Fit test in about 5 h. Useful even if we never sign [V].
- **Featuring:** homepage tiles driven by performance; Vortella held the largest USA homepage tile for 7 weeks [V]. Poki's staff coached features such as Vortella's multiplayer mode [V].
- **Monetization handled:** premium demand and brand deals, plus 100 % on our own traffic [V].
- **Multiplayer support:** free hosted Netlib signaling and TURN if we ever go P2P [V].
- **Positive partner reviews:** a Trustpilot reviewer (a developer) calls Poki "professional, responsive, and genuinely invested" [3P] https://se.trustpilot.com/review/poki.com

---

## Bottom line for Taxiworld [U]

**1. Poki is viable to test now** while staying on CrazyGames, as long as we do not opt into CrazyGames' 2-month exclusivity. The Poki adapter can mirror the CrazyGames seam:

- `commercialBreak`/`rewardedBreak` with cooldowns removed
- banners as a no-op
- Poki accounts with server-side `verify-token`
- `shareableURL` for invites
- `openExternalLink` for the privacy policy only
- billboards limited to fiction-only art
- text chat off
- strict profanity filter on names

**2. Signing the default exclusive deal means giving up the following** for about 5 years:

- CrazyGames, which has a possible 1-year tail under §9.2
- our own playable website
- Discord, YouTube Playables, and probably Telegram
- the billboard ad portal inside the Poki build

**3. The alternative is a non-exclusive flat-fee deal.** It preserves everything else but has no revenue share and no Poki promotion.
