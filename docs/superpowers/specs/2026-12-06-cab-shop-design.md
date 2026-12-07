---
title: Cab shop — new cabs and more garage content for Cab Coins
tags:
  - spec
status: approved
updated: 2026-12-06
---

# Cab shop — design

The Double Decker was later replaced; see [[2026-12-06-cab-swap-design]].

## Intent

Give players a reason to start another shift: things worth saving Cab Coins for. Four new cabs are sold for coins, the garage gets more to buy, and guests (every Poki player) keep what they earn and buy.

## Goals

- Seven cabs. The three current ones stay free. Four new ones cost Cab Coins.
- Every cab is a sidegrade. No paid cab outperforms the best free cab.
- Guests keep coins, stars, stamps and purchases for as long as they keep their browser storage, and can use the whole shop.
- The server refuses to start a shift in a cab the player does not own.
- More paints, roof signs, trails, horns, tints and decals. Rims, tyres, spoilers and exhausts fit every cab.

## Non-goals

- No career track, level, XP or licence ladder. (User decision, 2026-12-06.)
- No new currency, no real-money purchase, no ad that grants a cab.
- No purge job for abandoned guest data.
- Bumpers, skirts and hoods stay Hackney Classic only. Decals stay Hackney Classic only.
- No Poki account identity (waits for a Poki deal).

## Anti-goals

- A paid cab that is measurably better than every free cab.
- A guest losing coins or purchases while their browser still holds its session.
- A player stuck on the landing screen because a stored cab is locked.

## Approaches

1. **Cabs as shop items in the existing inventory (chosen).** A cab id is one more `ShopItemId`. One purchase path, one ownership list, one handover.
2. A separate `owned_cars` table. Rejected: duplicates the inventory for no gain.
3. A career ladder that unlocks cabs. Rejected by the user in favour of coins.

Guest ownership: the inventory tables key on `owner_id text` like wallets, stars and stamps (chosen), instead of turning guests into `users` rows (rejected: changes what an account is, touches leaderboards and login).

## Contract

### Roster (`shared/src/roster.ts`)

`CarSpec` gains `price: number` (Cab Coins, `0` = free). `CAR_IDS` becomes, in this order:

`["cabbie", "roadster", "hatch", "bus", "float", "tuktuk", "icecream"]`

| id       | name               | tagline                                               | color   | price | maxSpeed | reverseSpeed | acceleration | braking | turnRate | grip | driftGrip | mass | radius | dashImpulse |
| -------- | ------------------ | ----------------------------------------------------- | ------- | ----- | -------- | ------------ | ------------ | ------- | -------- | ---- | --------- | ---- | ------ | ----------- |
| cabbie   | (unchanged)        | (unchanged)                                           |         | 0     |          |              |              |         |          |      |           |      |        |             |
| roadster | (unchanged)        | (unchanged)                                           |         | 0     |          |              |              |         |          |      |           |      |        |             |
| hatch    | (unchanged)        | (unchanged)                                           |         | 0     |          |              |              |         |          |      |           |      |        |             |
| bus      | Double Decker      | Heavy, slow off the line, and nothing argues with it. | #d2232a | 900   | 41       | 8            | 12           | 24      | 2.3      | 8    | 3.4       | 2.6  | 2.5    | 16          |
| float    | Dawn Float         | Silent, slow, and gone before the lights change.      | #f3ead2 | 400   | 33.5     | 9            | 20           | 30      | 3.0      | 8    | 3.8       | 1.2  | 2.0    | 11          |
| tuktuk   | Brick Lane Tuk-Tuk | Fits anywhere. Gets shoved by everything.             | #f6c21a | 550   | 35       | 10           | 18           | 30      | 3.4      | 8    | 4.0       | 0.6  | 1.5    | 10          |
| icecream | Ninety-Nine Van    | Tall, tippy, born to slide.                           | #ff9ec4 | 700   | 37       | 9            | 15           | 27      | 2.7      | 7    | 4.6       | 1.5  | 2.3    | 13          |

`performanceIndex` (from `shared/src/tuning.ts`): cabbie 14.515, roadster 13.980, hatch 15.172, bus 14.301, float 15.128, tuktuk 14.694, icecream 14.498.

**Sidegrade rule (invariant test):** for every cab with `price > 0`, `performanceIndex` is not above the highest and not below the lowest `performanceIndex` among cabs with `price === 0`. `radius` never exceeds `MAX_CAR_RADIUS` (`shared/src/physics.ts`).

Bots keep picking uniformly from all `CAR_IDS`: bots show the paid cabs off.

### Shop items (`shared/src/cosmetics.ts`)

```ts
export type ShopItemId = TuningPartId | CosmeticId | PersonaPieceId | CarId;
// SHOP_ITEM_IDS gains ...CAR_IDS at the end
export function isCar(id: ShopItemId): id is CarId; // id in CARS
export function ownsCar(owned: ReadonlySet<string>, car: CarId): boolean; // CARS[car].price === 0 || owned.has(car)
// shopPrice(id): isCar(id) → CARS[id].price
```

- A cab is bought through `POST /api/shop/buy { item: "<car id>" }`. Buying a free cab answers `400 { error: "That cab is free." }`.
- A cab cannot be equipped: `POST /api/shop/equip` with a cab id answers `400 { error: "Unknown item" }`.
- `ShopState.owned` lists owned paid cabs with every other owned item. Free cabs are never in it.

### Kit items that now fit every cab

`cars` is removed from: `spoilerLip`, `spoilerDelete`, `rimsDish`, `rimsSplit`, `tyresLow`, `tyresBalloon`, `exhaustOval`. Two new ids are appended to `COSMETIC_IDS` (no `cars`):

| id          | kind    | name        | price | value |
| ----------- | ------- | ----------- | ----- | ----- |
| rimsWire    | rims    | Wire Wheels | 240   | "3"   |
| spoilerWing | spoiler | Big Wing    | 180   | "3"   |

GLB nodes (see `shared/src/partNode.json`): every cab's GLB carries `rims_0..3_<corner>` under each wheel, `spoiler_1` and `spoiler_3` (and `spoiler_0` where the stock cab has one), `exhaust_0` and `exhaust_1`. The tuk-tuk has three wheels: `wheel_fl`/`steer_fl` is its single centred front wheel and it has no `wheel_fr`/`steer_fr`.

### Protocol (`shared/src/protocol.ts`)

The server error message gains a code: `{ t: "error"; code: "unauthorized" | "badMessage" | "carLocked"; message: string }`.

A `hello` whose `car` the player does not own (`!ownsCar(owned, car)`) is answered with `{ t: "error", code: "carLocked", message: "You don't own that cab" }` and the socket is closed with close code `4403` (`CLOSE_CODES.carLocked`, reason `"car locked"`). The check runs after the loadout is loaded and before the connection replaces the player's live connection, so a refused hello evicts nobody. `4403` is a terminal close for the client (no reconnect). The client keeps its session.

### Guest identity and ownership (server)

- Guest sessions live `GUEST_SESSION_TTL_SECONDS = 400 * 24 * 60 * 60` and **slide**: every successful `SessionStore.resolve` of a guest session resets its TTL (`SessionRedis` gains `expire`). Account sessions are unchanged (7 days, no slide). The guest's link to its progress is this Redis key: production Redis must persist to disk and must not evict session keys (documented in the docs task).
- A guest session is still created on the first Drive, Friends or School, not on landing load (no session per page view). A visitor with no session sees the shop as "balance 0, nothing owned".
- Migration `012_owner_loadouts.sql`: in `inventory`, `equipped_tuning`, `equipped_cosmetics`, `equipped_parts`, `cab_plates`, `personas` the column `user_id uuid REFERENCES users` becomes `owner_id text NOT NULL` with no foreign key. Existing rows keep their id as text. Primary keys keep their shape.
- No code path deletes a user today, so the lost cascade needs no replacement.
- `LoadoutRepository.buy` takes `lockOwner` for the buyer inside its transaction, so a purchase cannot race a handover and leave rows under the guest id.
- **Handover on login.** `POST /api/auth/login` accepts the optional `guestToken` that register accepts, and hands the guest over in one transaction with the same rules; the guest token is revoked. CrazyGames sign-in hands the guest over for an existing account too, not only for a new one. Once-only rewards cannot be collected twice this way: `wallet.transferOwner` drops ledger rows whose `(reason, ref)` the account already has.
- `LoadoutRepository` drops every guest special case: `load(ownerId, car)`, `state(ownerId)`. Guests get real inventories.
- Every shop route (`buy`, `equip`, `unequip`, `plate`, `PUT /api/persona`) works for guests. The 403 `"Register to use the shop"` is removed.
- `LoadoutRepository.transferOwner(client, guestId, userId)` joins `handOverGuest`: inventory is the union; for equipped tuning, cosmetics, parts, plate and persona the account's row wins and the guest's fills the gaps; then the guest's rows are deleted. Coins the guest spent are not refunded when both owned an item.

### Client

- **Shop access follows the session, not the account.** Everything on the landing screen that today checks for an account before loading or using the shop (the look preview, the persona editor's balance and buy, the garage's item actions) checks for a session instead. With no session at all the shop is "balance 0, nothing owned" and nothing is fetched.
- **Picker.** The landing car picker lists all seven cabs. A cab the player does not own shows a lock and its price. Selecting it makes it the _shown_ cab: the preview and stat bars show it and a buy row appears. The _driving_ cab (`loadout.car`) does not change and nothing is saved. The body picker follows the shown cab. The garage dialog always tunes and previews the driving cab; opening it sets the shown cab back to the driving cab.
  - Buy row, affordable: button `Buy · <price>` (calls `buyItem(<car id>)`); on success the cab becomes the selected, saved cab.
  - Buy row, not affordable: disabled button `Need <n> more Cab Coins`.
  - While a locked cab is selected, Drive, Friends and School start with the last owned cab (`loadout.car`), and the Drive button reads `Drive the <owned cab name>`.
  - Until the shop state has loaded, paid cabs count as locked. A stored paid cab is kept as the selection while loading; once the state arrives (or fails) and the cab is not owned, the selection and storage fall back to `CAR_IDS[0]`.
  - Buying on the landing screen and buying in the garage update the same shop state (one source, no stale copy).
- **carLocked.** On that error (in a public match, a party session, or the school) the client returns to the landing screen, shows the message, and resets the stored cab to `CAR_IDS[0]`. It does not clear the session and does not reconnect (`4403` joins the terminal close codes).
- **Login** sends the guest token when the browser holds a guest session, as register does.
- **Results card.** One line under the coin lines, from a pure function `nextCab(balance, owned)` in `client/src/game/nextCab.ts` returning the cheapest paid cab not owned as `{ car, name, price, short }` (`short = max(0, price - balance)`), or `null` when all are owned:
  - `short > 0`: `<short> Cab Coins to the <name>`
  - `short === 0`: `You can afford the <name>!`
  - `balance` is the shop balance the client held when the shift started (0 with none) plus every coin amount the card itself lists for this shift. The per-tick `wallet` is shift earnings, not a balance, and the server saves the shift asynchronously, so the client does not refetch. After the double-coins ad the line re-renders from the returned `wallet`, which is exact.
- **Guests.** No shop control is disabled for a guest. The register prompt stays as an invitation with this copy:
  - garage and persona editor: `Register to keep your cabs on any device and join the leaderboard.`
  - privacy text: guest progress is kept for as long as this browser keeps its data and the player comes back within 400 days.

### Art

Four GLBs in `client/public/models/`: `bus.glb`, `float.glb`, `tuktuk.glb`, `icecream.glb`, built by `tools/art/vehicles.py`, family `car` in `tools/art/budgets.json` (≤ 3000 triangles for the heaviest fitted combination, required nodes and material slots as for roadster and hatch). The tuk-tuk is its own family `trike` with the same rules minus `wheel_fr` and `steer_fr`. The `car` and `trike` families declare kit `slots` so spare kit variants do not count toward the triangle cap. `vehicles.py` already has a traffic `bus()`: the cab builder has its own name; the cab's root node is still `bus` in `bus.glb`.

Three wheels: the front axle is the single wheel's x and the track is the rear pair's (`groundTilt.ts` `axlesFrom`); the centred wheel's spin blur shows on both sides. The Double-Decker pickup multiplies mass as for any cab.

With the kit (task T1b) `roadster.glb`, `hatch.glb` and `cabbie.glb` are regenerated to carry the kit nodes below. The root node is named after the cab id. +X is forward, the origin is on the ground at the centre.

| id       | look                                                                                              | length × width × height (m) |
| -------- | ------------------------------------------------------------------------------------------------- | --------------------------- |
| bus      | stubby red double-decker, open rear platform, destination blind, two rows of windows              | 5.4 × 2.4 × 3.6             |
| float    | electric milk float: small cab at the front, open flat bed with crates of bottles, striped canopy | 3.8 × 1.8 × 2.2             |
| tuktuk   | three-wheeled auto-rickshaw, canvas roof, open sides, handlebar steering                          | 2.8 × 1.4 × 1.9             |
| icecream | tall box van, serving hatch on the left, giant cone on the roof                                   | 4.6 × 2.1 × 2.7 (+ cone)    |

Paint uses the `paint_*` slots so shop paints recolour every cab. The vehicles-and-characters group stays under 1,572,864 bytes.

### New garage content (style kinds)

Appended to `COSMETIC_IDS` after the kit ids, in this order. Decals keep `cars: CAB_ONLY`.

| id               | kind         | name            | price | value            |
| ---------------- | ------------ | --------------- | ----- | ---------------- |
| paintTaxiBlack   | paint        | Taxi Black      | 200   | "#17181c"        |
| paintRoyalBlue   | paint        | Royal Blue      | 220   | "#1f3fa8"        |
| paintBubblegum   | paint        | Bubblegum       | 240   | "#ff6fb1"        |
| paintCream       | paint        | Clotted Cream   | 200   | "#f2e6c9"        |
| paintBurntOrange | paint        | Burnt Orange    | 230   | "#e2621b"        |
| paintMint        | paint        | Mint Choc       | 240   | "#7fd8b4"        |
| roofSignViolet   | roofSign     | Violet Sign     | 100   | "#a66bff"        |
| roofSignWhite    | roofSign     | Bright White    | 90    | "#f4f7ff"        |
| trailGold        | trail        | Gold Trail      | 400   | "#ffcf33"        |
| trailWhite       | trail        | Ghost Trail     | 260   | "#eef4ff"        |
| hornChime        | horn         | Ice-Cream Chime | 150   | "chime"          |
| hornTuk          | horn         | Tuk-Tuk Beep    | 110   | "tuk"            |
| windowTintGreen  | windowTint   | Bottle Green    | 100   | "#0f3a26"        |
| lightTintRose    | lightTint    | Rose Lamps      | 110   | "#ff9fc0"        |
| bandChevron      | decalBand    | Chevron Band    | 160   | "chevron"        |
| stripeTwinGold   | decalStripe  | Gold Twin       | 180   | "twin:#d4af37"   |
| stripeSide       | decalStripe  | Side Sweep      | 160   | "sweep:#f5f5f5"  |
| graphicUnionJack | decalGraphic | Union Flag      | 260   | "flag:#ffffff"   |
| graphicCheckers  | decalGraphic | Finish Line     | 200   | "finish:#1b1b1f" |
| graphicStars     | decalGraphic | Star Shower     | 220   | "stars:#ffd23f"  |

New decal designs: `chevron`, `sweep`, `flag`, `finish`, `stars`. New horn voices: `chime`, `tuk`.

## Left to the builder

File layout inside each task's fence, CSS for the locked state, the shape code for each cab, test file names.
