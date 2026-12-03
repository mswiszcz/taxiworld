---
tags:
  - distribution
  - plan
  - todo
aliases:
  - Portal launch plan
  - Launch todo
---

# Launch plan: Poki, CrazyGames and the rest

Where Taxiworld ships, in what order, and what is left to do. Engineering details: [[Poki]] and [[CrazyGames]] (architecture), [[Distribution Platforms]] (portal ranking), research notes in `docs/distribution/research/`. State as of 2026-12-03.

## Strategy

```mermaid
flowchart TD
  A[Poki tests<br/>Player Fit + Web Fit] -->|exclusive revenue-share offer| B{Decide}
  A -->|rejected or weak numbers| C[CrazyGames Basic Launch]
  B -->|Poki| D[Poki only on the open web<br/>negotiate keeping our own site]
  B -->|CrazyGames| C
  C --> E[CrazyGames Full Launch<br/>+50% for 2 months exclusive]
  E --> F[GameDistribution, Y8, Discord,<br/>Newgrounds, itch.io, Playgama, Kongregate]
```

1. **Poki first.** Nothing goes public anywhere else until Poki's tests are done.
   - A game already live on another portal only gets Poki's flat-fee deal.
   - CrazyGames may keep a game for a year after we leave.
2. **Then decide.**
   - **Poki** means 5 years exclusive on the open web: CrazyGames, Discord, other portals and probably our own site are off.
   - **CrazyGames** means its 2-month exclusivity bonus (+50%), then every other portal.
3. **Revenue expectation.** About €1–5 per 1,000 plays on CrazyGames, 50% of ads on Poki traffic. Matching the €24k/year CrazyGames benchmark takes about 1–1.5M plays a month. Poki's tests are what tell us whether that is reachable.

## Status

| Build      | Command                    | State                                                                                                                             |
| ---------- | -------------------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| Web        | `npm run build`            | unchanged                                                                                                                         |
| Poki       | `npm run build:poki`       | merged and smoke-tested: SDK, ads at next shift, parody billboards, guests, share-link invites, privacy notice, no outbound links |
| CrazyGames | `npm run build:crazygames` | merged and smoke-tested, waiting on the Poki decision                                                                             |

Both builds need `VITE_SERVER_URL` set to the public game server.

## Your to-do list

### Before the Poki submission (next week)

- [ ] Finish the game adjustments planned for this week.
- [ ] **Host the game server publicly** over HTTPS/WSS with:
  - `CORS_ORIGINS=https://*.crazygames.com,https://*.poki-gdn.com,https://*.gdn.poki.com`
  - `TRUST_PROXY` if it runs behind a proxy
  - Postgres and Redis configured
  - Run `npm run bench:workers -w server` on the server and set `WORLD_WORKERS` if the container has a CPU limit. See [[Server#Benchmark on the server]].
- [ ] Add `CORS_ORIGINS=`, `CRAZYGAMES_GAME_ID=`, `TRUST_PROXY=`, `AD_ADMIN_IDS=`, `PUBLIC_URL=`, `WORLD_WORKERS=`, `STRIPE_SECRET_KEY=` and `STRIPE_WEBHOOK_SECRET=` to `.env.example`, and set them in `.env`. The agent sandbox cannot edit either file.
- [ ] **Privacy policy:**
  - Legal review of the in-game notice (`client/src/ui/privacy.ts`).
  - Add a data controller contact and a retention period.
  - Host it at a public URL, which Poki asks for.
- [ ] Create the Poki developer account and the game entry.
- [ ] Send Poki our WSS and API host for external-request approval.
- [ ] Build: `VITE_SERVER_URL=https://<server> npm run build:poki`, then upload `dist/taxiworld-poki.zip`.
- [ ] Cover art and a short gameplay video. The thumbnail drives Poki's click-through score.
- [ ] Optional: email Poki whether a small CrazyGames Basic Launch during their tests would rule out the exclusive deal.

### During the Poki tests (about 2–3 weeks)

- [ ] Watch the Player Fit result: average playtime above 3 minutes, and at least 25% of plays above 3 minutes.
- [ ] Watch the Web Fit result: click-through, conversion to play, and time on page.
- [ ] Iterate and retest if a test fails. Retests are free.

### Decision

- [ ] **Poki offers exclusive:** negotiate keeping our own website version, then compare it with the CrazyGames path.
- [ ] **CrazyGames:**
  - Create the CrazyGames developer account.
  - Set `CRAZYGAMES_GAME_ID`.
  - Build with `npm run build:crazygames` and submit to Basic Launch.
  - Take the 2-month exclusivity at Full Launch.
  - Then follow the [[Distribution Platforms#Recommended order|portal order]].

### In-house ads (advertiser portal)

Open since the ads projects 2–4 were merged. See [[Advertising]] and [[Portal]].

> [!warning] Paid billboards are switched off
> Since December 2026 every build, web included, draws parody billboards ([[Parody Ads]]), so no client shows paid creatives. Switch `billboards` in `client/src/platform/web.ts` back to `"paid"` before selling any campaign.

- [ ] Sign up on the advertiser portal, then put your advertiser id in `AD_ADMIN_IDS`.
- [ ] Check the advertiser portal in a browser at `http://localhost:5174/advertise/` (`npm run dev`). It has not been looked at yet.

### Business

- [ ] Kongregate: send the five questions in [[Kongregate]] before building for it.
- [ ] Armor Games: pitch only if a paid deal is on the table.

## Engineering backlog (agents can do these)

- [ ] Automatic graphics quality tiers before the graphics upgrade: phones and 4 GB Chromebooks get a lighter tier. See [[Distribution Platforms]].
- [ ] A phone performance pass on a mid-range device.
- [ ] Poki login on the server, once a Poki deal provides the API key.
- [ ] More adapters after the decision: GameDistribution, Y8, Discord Activities, Newgrounds, Playgama, Kongregate.
