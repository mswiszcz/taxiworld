---
title: Landmark passport — design
tags:
  - spec
  - metaprogression
status: proposed
updated: 2026-12-06
---

# Landmark passport — design

Branch `feat/passport`, cut from `feat/passenger-types` (`3803023`). It must be rebased onto main once passenger types merge.

## Intent

A permanent collection: every landmark a player delivers a fare to gets a **stamp** in their passport, **gold** when the drop-off was Speedy. The player can see which waiting customers lead to a missing stamp and choose to hunt them.

**Why.** Taxiworld needs reasons to start another shift (Poki judges playtime), and it needs progression that is not power. The passport serves the pillar "Know the real city" ([[Game Design Document#Pillars]]): it pays for going everywhere, and gold pays for knowing the fast way there.

## Goals

- A stamp is earned by play the game already has. No new mode.
- The passport changes fare choice: a customer who leads to a missing stamp is marked.
- It works alone with bots, for guests, and on Poki (no new personal data, no links).
- Progress is visible in three places: during the shift, on the results card, and in the garage.

## Non-goals

- Stamps in private parties, on any map. Party districts have no passport page.
- Pages for other cities. The data model allows them; no other public city exists yet.
- Leaderboards for stamps, sharing, or city-specific challenges.
- New 3D models or sounds. The drop-off sound and callout system are reused.
- A setting to hide the markers.

## Anti-goals

- **Grind.** A stamp pays once. Repeating a landmark pays nothing extra from the passport.
- **Power.** Stamps pay Cab Coins only ([[Game Design Document#Anti-goals]]).
- **HUD noise.** One small badge per marked customer. When the page is full, nothing is marked.

## Approaches

1. **Stamps ride the shift outcome (chosen).** The server loads a player's stamps when they join, keeps them in memory on the cab, adds to them at each drop-off and saves the new ones at shift end in the transaction that already saves the shift. This is how wallet coins and challenge progress already work, so guests, the alias handover and failure handling come for free.
2. **Write on every drop-off.** A database write inside the game tick path. Nothing else in the simulation does that, and it would need its own failure and retry rules. The only gain is not losing stamps if the server dies mid-shift, which also loses the shift's money today.
3. **Derive stamps from a fare log.** Record every fare, compute the passport by query. A general fare log is a bigger feature nobody asked for.

The user handed the how to the builder; approach 1 is the builder's call.

## Decided with the user

- A stamp per landmark delivered to; gold for a Speedy drop-off.
- **Marked customers:** a waiting customer whose destination is a landmark the player has not stamped carries a stamp badge, on the street and on the minimap.

## Builder's calls (the user may overrule any of them)

| Call                                                                                                       | Reason                                                                                                                                                                                                                                                                                                                                                                                                                                                                                              |
| ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Guests collect stamps under their guest id; registering moves them to the account                          | Same as the wallet and challenges                                                                                                                                                                                                                                                                                                                                                                                                                                                                   |
| Bots never collect                                                                                         | Bots are off every persistent record                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Stamps count only in public worlds. Party rounds never stamp, on any map                                   | A party opens a new world per round and adds cabs with no point to load from the database (`server/src/game/party.ts`), and the cab lives in a worker, so a passport loaded at party join is stale by round 2 and every round would pay every stamp again. Fixing that means the party merging outcomes back into member profiles. Party shifts already stay off boards and personal bests. **This narrows what was said in chat** (party rounds and shared district landmarks were going to count) |
| Only unstamped landmarks are marked, not "stamped but not gold"                                            | Otherwise most customers stay marked for a long time and the badge stops meaning anything                                                                                                                                                                                                                                                                                                                                                                                                           |
| Every paid drop-off counts, Slow included, each leg of a group fare included, a poached passenger included | The stamp is for getting there                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Rewards are credited when the shift is saved, one wallet-ledger entry per stamp with a unique reference    | The review found that paying at the drop-off from in-memory state could pay a stamp twice (a guest registering inside the reconnect grace). The ledger's unique key makes a second payment impossible. The coins are outside `walletEarned`, so the rewarded-ad doubling does not double them                                                                                                                                                                                                       |
| Reward sizes (below)                                                                                       | A grade-B shift pays 30 coins and shop items cost 100–230. The whole London page pays 1,450                                                                                                                                                                                                                                                                                                                                                                                                         |

## Rules

Constants live in `shared/src/passport.ts` (exported from the shared index):

```ts
export const PASSPORT = {
  stampCoins: 10,
  goldCoins: 10,
  pageCoins: 150,
  goldPageCoins: 300,
} as const;
```

1. **Page.** The page of a city is every landmark of that city that has a drop-off point (`dropoffs[i] !== null`), in `landmarks` order. A stamp is keyed by city id and landmark id (the stable string id), never by index.
2. **Eligible world.** A public world, and the cab belongs to a human. Party worlds never stamp.
3. **Earning.** On every paid drop-off in an eligible world, after the fare is rated:
   - landmark not stamped → stamped; pays `stampCoins`. If the rating is Speedy it is gold at once and also pays `goldCoins`.
   - landmark stamped, not gold, rating Speedy → gold; pays `goldCoins`.
   - otherwise nothing.
4. **Page bonuses.** The drop-off that stamps the last landmark of the page also pays `pageCoins`. The drop-off that makes the last one gold also pays `goldPageCoins`. Both can land on one drop-off.
5. **Coins** are whole Cab Coins credited by the shift sink when the shift is saved, never by the simulation: reason `passport` (and `passport-gold`) with reference `<city>:<landmark>`, and `passport-page` / `passport-gold-page` with reference `<city>`. The wallet ledger's unique key on owner, reason and reference means each pays once. They are not part of `cab.wallet`, `walletEarned` or `stats.coins`. The drop-off event's `stampCoins` is what the simulation expects the save to pay and is for display only.
6. **No stamp** on a failed fare, a stolen fare (the thief's later drop-off stamps the thief's passport), in a party, or for a bot.
7. **Saving.** At shift end the outcome carries the stamps earned or upgraded in that shift. The shift sink upserts them in its transaction, after `resolveOwner`, so a guest who registered mid-session saves to the account. A shift that is not recorded (the `recordShift` duplicate guard) saves no stamps.
8. **Loading.** At `hello`, where the loadout is already awaited before the profile is built (`server/src/http/gameSocket.ts`), the server also loads the owner's stamps for the live public city, for guests too, under the id they joined with (no alias lookup at join, as today). The profile carries them to the cab. The cab's passport map lives as long as the cab: it survives `startShift` and a reconnect inside the grace period, while the per-shift changed set resets in `beginShift`. `welcome.passport` is always read from the cab, never from a fresh load. A load failure joins the player with an empty in-memory passport and logs the error. The player then sees stamp callouts for landmarks they already hold, but the save pays nothing for them.
9. **Guest handover.** Stamps move with the wallet and challenges: per landmark, gold if either side has gold, earliest `stamped_at` kept.

## Data

Migration `009_passport.sql` (the driving-school branch holds `008`; renumber if it does not land first):

```sql
CREATE TABLE passport_stamps (
  owner_id text NOT NULL,
  city text NOT NULL,
  landmark_id text NOT NULL,
  gold boolean NOT NULL DEFAULT false,
  stamped_at timestamptz NOT NULL DEFAULT now(),
  gold_at timestamptz,
  PRIMARY KEY (owner_id, city, landmark_id)
);
```

`owner_id` is text with no foreign key, like `wallets` and `challenge_progress`, because guests own rows. A landmark id that later disappears from the city data is ignored when the page is built.

## Protocol (`shared/src/protocol.ts`)

- `WelcomeMessage` gains `passport: StampView[] | null`, `StampView = { landmark: string; gold: boolean }`. `null` in a world that does not stamp (a party), so the client shows no badges there; `[]` is a player with no stamps yet.
- `GameEvent` `dropoff` gains `stamp: "stamp" | "gold" | null` and `stampCoins: number` (all passport coins paid by this drop-off, page bonuses included; 0 when `stamp` is null). `"gold"` means the landmark is gold after this drop-off, whether or not it was stamped before.
- Nearby players already receive `dropoff` events of other cabs. The client acts on `stamp` only for its own `net`.
- `shared/src/passportApi.ts`: `PassportResponse = { city: CityId; total: number; stamps: { landmark: string; name: string; gold: boolean | null }[] }`, in page order, `gold: null` meaning not stamped.

## Server

- `shared/src/passport.ts` also holds the pure rule: given the current stamp state of a landmark and a rating, return the new state and what it pays; and given page size and counts, the page bonuses. This is where the unit tests go.
- `server/src/db/passport.ts`: `PassportRepository` with `load(ownerId, city)`, `save(client, ownerId, city, stamps)` (upsert; gold never goes back to false) and `transferOwner(client, from, to)`.
- `server/src/game/progress.ts`: `ShiftOutcome` gains `stamps: { landmark: string; gold: boolean }[]`; a `PassportSource` interface beside `LoadoutSource`, a required socket dependency like it. Unlike `LoadoutRepository.load` it must not return empty for guests.
- `server/src/game/fares.ts` / `simulation.ts`: the drop-off path applies rule 3–5 and fills the event fields. The cab holds the passport map and the per-shift changed set.
- `server/src/http/passport.ts`: `GET /api/passport`, authenticated like `/api/challenges`, returns the page of the live public city for the caller.
- `server/src/auth/guestHandover.ts`: calls the repository's `transferOwner`.

## Client

**During a shift**

- **Street badge.** A waiting customer whose `destination` landmark is on the page and not stamped shows a stamp badge: a small round postmark disc, drawn (not an emoji), white with a red ring. It sits beside the passenger-type emblem when there is one, and in the emblem's place when there is none. Visible whenever the cone marker is visible.
- **Minimap.** The same customer's dot gets a white outer ring. Shape, not colour, carries the signal.
- **Drop-off.** With `stamp` set, the drop-off show adds a callout: `NEW STAMP · {landmark name}` or `GOLD STAMP · {landmark name}`, with `+{stampCoins}` and the page count `{n}/{total}`. A full page reads `PASSPORT COMPLETE` and a full gold page `ALL GOLD`. The drop-off breakdown is unchanged: stamps pay coins, not £.
- The client keeps its own copy of the passport from `welcome` and updates it from its own `dropoff` events, so the badges go out the moment a stamp lands.
- The client builds the page from city data with the shared `dropoffPoints`, keeping the raw nullable result (`client/src/play/match.ts` replaces nulls with the landmark position for its own use). Badges appear once the city graph has loaded.
- A group customer is marked by its first destination only; the client does not know the later legs before pickup.

**Results card.** One line under the wallet lines when the shift earned anything: `Passport {n}/{total} · +{k} new` (and `· {g} gold` when any). The line ends with the shift's passport coins (`· +30 coins`); they are not part of the street-coin total above it.

**Garage.** A fourth tab, **Passport**, after Challenges. It fetches `/api/passport` like the Challenges tab does.

```
PASSPORT · LONDON                         12 / 50   gold 4
Stamp +10   Gold +10   Full page +150   All gold +300

[●] Big Ben            [◎] Trafalgar Square   [ ] London Eye
[ ] Westminster Abbey  [●] Charing Cross      [◎] Chinatown
...
● stamped   ◎ gold   empty = not yet
```

- A grid of stamp tiles in page order: landmark name, and one of three states that differ by shape and label as well as colour (empty outline, inked stamp, gold stamp with a star).
- Works with keyboard and screen reader: each tile is a list item whose text says the state.
- Before the first shift (no identity yet) it reads `Drive a shift to start your passport.`, as Challenges does.

**How to play** gains two lines on stamps and the badge.

## Tests

- Shared: the stamp rule and page bonuses (new, repeat, upgrade, Speedy first time, last stamp, last gold, both at once).
- Server simulation: a human drop-off stamps and pays; a bot does not; a party world does not; the passport survives the next shift and a resume; a failed and a poached fare do not; each group leg stamps; the event fields; the outcome's `stamps`.
- Repository and sink (real database, like `shiftSink.test.ts`): upsert, gold never downgraded, duplicate shift saves nothing, alias resolution, handover merge.
- HTTP: `/api/passport` page order, `gold: null`, unknown stored ids ignored, auth.
- Client: which customers are marked (pure function), the callout text, the results line.

## Docs to update in the same change

[[Game Design Document]] (wallet sources, HUD table), [[Game Rules]] (new `Passport` section with the numbers), [[Protocol]], [[Server]], [[Client]], [[UI and VFX]], and tick the item in [[Improvement Loop]].

## Left to the builder

- The exact look of the badge and the stamp tiles, within the existing HUD and garage styles.
- Where the passport state lives on the cab and how the drop-off code is split between `fares.ts` and `simulation.ts`.
- Whether `/api/passport` and the welcome payload share one page-building function (they should).
