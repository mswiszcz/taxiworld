---
tags:
  - spec
  - poki
  - distribution
---

# Poki build: design

A Poki build of Taxiworld for Poki's Player Fit and Web Fit tests, built on the same platform seam as the CrazyGames build (dropped 2026-12-07). Research: [[Poki]] and [[Distribution Platforms]]. The SDK digest is in `2026-12-03-poki-sdk-reference.md`, next to this file.

## Decisions (user, 2026-12-03)

- Test on Poki first. The CrazyGames launch waits until the Poki results are in. Nothing goes public on any other portal, and there is no public own-site version in the meantime.
- Billboards in the Poki build show **fictional pun "parody" ads**, never paid or promotional creatives. The art is HTML now; Codex illustrations come once the shared Codex limit resets (~07:00), coordinated with the other Taxiworld session.

## Decisions (orchestrator)

- **Platform id.** New platform id `poki` (shared `PLATFORMS`, `hello.platform`) and build mode `poki` (`npm run build:poki` → `dist/taxiworld-poki.zip`), mirroring the CrazyGames build.
- **Billboard setting.** `Platform.houseAdsOnly` becomes `billboards: "paid" | "house" | "parody"`:
  - web: `paid`
  - crazygames: `house`
  - offline portal: `house`
  - poki: `parody`

  Any value other than `paid` never reports `adsLoaded`.

- **No own accounts on Poki.** No register, login or logout, and no links to our site. The Poki account is used when the SDK offers one; otherwise the player is a guest with a generated name. Account linking reuses `user_identities` (provider `poki`) behind a server-verified token, if Poki documents server verification. Otherwise Poki players stay guests (see the SDK digest).
- **Ads.**
  - Midgame at shift end via `commercialBreak`.
  - Double coins via `rewardedBreak`, reusing the ad-bonus claim. The server issues bonuses to `poki` sockets from an allowed portal origin, the same rule as CrazyGames.
  - No banners.
- **Invites.** Party invites use `shareableURL({ party })`, and joiners are read with `getURLParam("party")`.
- **Names.** Every name shown to other players passes a shared profanity filter, enforced on the server in every build, because all builds share one player pool.
- **Privacy policy.** Shown in-game: a "Privacy" link in the garage footer opens a dialog. The text describes what Taxiworld actually stores. Flagged for the user's legal review.
- **Hosting.** Poki's game host goes in `CORS_ORIGINS`, and our WebSocket and API host goes in Poki's external-request approval.

## Decisions after the SDK digest

- **Login.** Poki's verify endpoint needs an API key that only an account manager hands out, and it returns only `user_id`. **For the tests, Poki players are guests** with generated names. A `poki` identity provider waits for a deal.
- **Origins.** Poki serves games from `*.poki-gdn.com` / `*.gdn.poki.com` (from SDK code, unverified). Both wildcards go in `CORS_ORIGINS` for the test server. Our `wss://` and API host go in Poki's external-request approval.
- **`init()`** runs behind a timeout, because it may hang under ad blockers. If it fails, the build falls back to the offline-portal platform (no ads), the same as CrazyGames.
- **No banners.** We don't use `displayAd`.

## Out of scope

Signing a deal, in-game purchases (not allowed), chat (none), and the CrazyGames launch.
