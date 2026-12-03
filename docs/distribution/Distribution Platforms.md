---
tags:
  - distribution
  - business
  - research
aliases:
  - Distribution
  - Portals
---

# Distribution platforms

Where Taxiworld can ship besides its own site, ranked for a multiplayer game that needs the largest possible shared player pool. Researched 2026-12-03. Every claim and its source URL is in the research notes:

- [[Portal Survey]]: Poki, GameDistribution, Y8, GamePix, itch.io, Facebook Instant Games, Discord Activities, YouTube Playables, Coolmath, Miniclip, Playgama, GameMonetize, Addicting Games, Lagged, MSN, Telegram, Steam.
- [[Kongregate]]: the full Kongregate build requirements.
- [[Armor Games and Newgrounds]]: both portals in depth.
- [[Poki]]: process, exclusivity terms, conflicts with our features, and revenue benchmarks.

Already shipped: [[CrazyGames]].

> [!warning] Self-reported numbers
> Audience figures are mostly the portals' own claims or Semrush/Similarweb estimates. Use them for ordering, not forecasting.

## The one strategic decision: Poki

Poki has the largest web audience (it claims 100M+ monthly players). External WebSocket servers are allowed after Poki approves our URLs, and its login token can be verified on our server. It also asks for **web exclusivity**: 50/50 revenue on Poki players in exchange for not being on other open-web portals. That means CrazyGames, GameDistribution, Y8, Newgrounds, Kongregate, Armor Games and itch.io. Steam, app stores and consoles stay free. Discord and Telegram are probably outside "open web", but that is unverified.

So it is **either Poki alone, or everyone else together**. Syndicating first closes the Poki door, so this decision comes before any other portal.

### Poki in detail

Full notes: [[Poki]].

- **Process:**
  1. Player Fit test: 500 players, about 5 hours. Average playtime must be over 3 minutes, with at least 25% of plays over 3 minutes.
  2. Web Fit test: about 10,000 players over 3–7 days, scored on click-through, time on page and the share of visitors who start playing.
  3. Review, contract, QA and a soft release. Poki puts this at 2–3 months after the tests pass.

  Failed tests can be retried for free. Poki does not publish its acceptance rate.

- **Our first shift is 210 s** (next shifts 180 s), so one full first shift already clears the 3-minute mark. Shifts were lengthened from 135 s / 90 s for this test ([[Game Rules#Shifts]]).
- **Exclusivity** is 5 years on the open web, explicitly including Discord and YouTube Playables. It very likely covers our own website as well (unverified). Games already on other portals only get a flat fee.
- **CrazyGames can keep the game up for a year** after we terminate (CrazyGames developer terms §9.2). We would need to negotiate an early removal before signing with Poki. Testing on Poki while on CrazyGames is fine, as long as we don't take CrazyGames' 2-month exclusivity bonus.
- **Also not allowed on Poki:** links to our own site, our own email or Google login, advertiser billboards, in-game purchases, our own banners and text chat. Usernames need strict profanity filtering, and our WebSocket host needs Poki's approval and a privacy policy.
- **What Poki provides instead:**
  - Poki login (verifiable on our server).
  - Invite links through `shareableURL` / `getURLParam`.
  - Ads (Poki controls frequency).

## Ranking

Score = (multiplayer audience × fit) ÷ effort. Effort is in our [[Client#Platform|platform seam]]: S ≈ 1–2 days, M ≈ 3–5 days, L ≈ 1–2 weeks, plus each portal's review time.

| #   | Platform               | Audience                                                                  | Money for us                                         | Identity we can verify server-side      | Effort | Notes                                                                                                                                                                                  |
| --- | ---------------------- | ------------------------------------------------------------------------- | ---------------------------------------------------- | --------------------------------------- | ------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| —   | **CrazyGames**         | tens of millions                                                          | ad share                                             | JWT                                     | done   | Ready to submit                                                                                                                                                                        |
| 1   | **GameDistribution**   | claims 300M users across ~2,000 publisher sites                           | ads, ~33% (third-party figure)                       | none                                    | S      | One build, thousands of sites. The iframe keeps one origin, so one `CORS_ORIGINS` entry covers the network                                                                             |
| 2   | **Y8**                 | claims 30M+ monthly players                                               | 50% of ads                                           | Y8 accounts (verification undocumented) | S–M    | Non-exclusive; its SDK has accounts and multiplayer                                                                                                                                    |
| 3   | **Discord Activities** | 200M+ Discord MAU                                                         | IAP only, no ads                                     | OAuth code exchange                     | M      | Best multiplayer fit: everyone in a launch shares an `instanceId`, which becomes our room. Unverified apps only run in servers with fewer than 25 members                              |
| 4   | **Newgrounds**         | ~44M visits a month, mobile-heavy                                         | none                                                 | `App.checkSession`                      | S–M    | Self-serve, live at once. Needs a first-run "connects to our server" notice with an opt-out                                                                                            |
| 5   | **Playgama**           | claims 450M+ players                                                      | 70–90% tiers                                         | depends on target                       | M      | Also reaches Lagged and MSN Games. Opt out of sandboxed targets (YouTube, Facebook)                                                                                                    |
| 6   | **itch.io**            | small for web multiplayer                                                 | donations / pay-what-you-want                        | none                                    | S      | Near-free testbed; Addicting Games wants an itch link                                                                                                                                  |
| 7   | **Kongregate**         | no official figures; new HTML5 games get very few plays without featuring | 70% (2026 program, "ends later in 2026")             | `authenticate.json`                     | M      | Reopened April 2026 with human review. Midgame and rewarded ads must be enabled per game. **Its player data may only be used on Kongregate**, so a shared player pool needs written OK |
| 8   | **Telegram Mini Apps** | 1B+ Telegram MAU                                                          | Stars IAP, third-party ad networks                   | HMAC `initData`                         | M      | Mostly mobile and low-end; the audience skews towards CIS and Asia (latency)                                                                                                           |
| 9   | **Armor Games**        | ~3M visits a month, US desktop                                            | no ad share; paid branding or exclusivity deals only | `authenticate/user.json`                | S      | Curated pitch by email. Only worth it if they offer a deal                                                                                                                             |

Not worth it now:

- **Facebook Instant Games** (L): new SDK, app review, Meta data rules, platform churn.
- **Coolmath** (curated): needs a "safe mode" with random names and no free text.
- **GamePix** and **GameMonetize**: opaque terms; GamePix is changing owner.
- **Miniclip**: a mobile publisher now.
- **MSN Games**: reach it through Playgama.
- **YouTube Playables**: **blocked**, because playables "must not make any external calls".
- **Steam**: later, once the game is proven. It does not conflict with Poki.

## Recommended order

If we **stay off Poki**:

1. CrazyGames: submit the build we have.
2. GameDistribution, then Y8. Small adapters, the widest reach.
3. Discord Activities, in parallel, because it is a different code path. It is the best place for friends to play together.
4. Newgrounds and itch.io: cheap reach.
5. Playgama, then Kongregate once its five questions are answered (see [[Kongregate#Questions to send to developers@kongregate.com before building]]).
6. Pitch Armor Games for a deal. Leave Telegram for later.

If we **go with Poki**: apply first, ship only Poki on the open web, and add Discord (and later Steam) alongside it.

## Cross-cutting work every new portal needs

- **An adapter** in `client/src/platform/` and a build mode, the way [[CrazyGames]] is done.
- **Origins**: the portal's game host goes in `CORS_ORIGINS`. Never `*` for the WebSocket.
- **A server-side identity verifier** per portal that has one, linking to the existing `user_identities` table:
  - Poki: user token
  - Discord: OAuth code exchange
  - Kongregate: `authenticate.json`
  - Newgrounds: `checkSession`
  - Armor Games: `authenticate`
  - Telegram: `initData` HMAC
- **House billboards**: ask GameDistribution, Y8 and Poki whether our own promos count as "own ads". `houseAdsOnly` already removes paid creatives.
- **Privacy notice**: Poki asks for one in-game, and Newgrounds asks for a first-run notice with an opt-out for external servers. Build it once.
- **Invite links** must point at a canonical page, never at whichever syndication site the player is on.
- **One shared player pool across portals** is good for us. Kongregate's data rule is the exception to clear first.
