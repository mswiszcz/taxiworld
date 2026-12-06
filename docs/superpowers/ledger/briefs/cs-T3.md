# T3 — client: picker locks and buy, carLocked, results line, garage for guests

Read first: `docs/superpowers/ledger/briefs/cs-common.md`, the spec's Contract section "Client" (every string there is exact), then `client/src/ui/landingScreen.ts`, `client/src/ui/garage.ts`, `client/src/app/storage.ts`, `client/src/app/api.ts`, `client/src/main.ts`, `client/src/play/match.ts`, `client/src/ui/hud.ts`, `client/src/ui/resultsCard.ts`, `client/src/game/wallet.ts`, `client/src/styles.css` (`.choices`, `.choice`, `.choice-card`).

## What to build

1. **Pure model** `client/src/game/cabPicker.ts` (+ test). It decides everything the picker shows, so the DOM code only renders it:
   ```ts
   export interface CabOption {
     car: CarId;
     name: string;
     owned: boolean;
     price: number;
   }
   export type BuyRow =
     | null // selected cab is owned
     | { kind: "buy"; car: CarId; label: string } // "Buy · 400"
     | { kind: "short"; label: string }; // "Need 150 more Cab Coins"
   export interface CabPickerView {
     options: CabOption[];
     selected: CarId; // what the preview and stat bars show
     driving: CarId; // loadout.car: what Drive, Friends and School start with
     buyRow: BuyRow;
     driveLabel: string; // "Drive" when selected is owned, otherwise "Drive the <driving cab name>"
   }
   export function cabPickerView(input: {
     selected: CarId;
     driving: CarId;
     shop: ShopState | null;
     shopSettled: boolean;
   }): CabPickerView;
   export function settledCar(stored: CarId, shop: ShopState | null): CarId; // stored if ownsCar, else CAR_IDS[0]
   ```
   `shop === null` with `shopSettled === false` means still loading; `null` with `true` means the load failed. Paid cabs count as locked in both. Keep "Drive"'s existing label text for the owned case (read it from the code; do not rename it).
2. **Landing picker** (`landingScreen.ts`, `styles.css`): seven cabs. Extend `optionGroup` (or the car call site) so an option can show a lock and a price sublabel; use `is-locked` for the state class. The row must fit seven cards at 360 px and 1280 px wide without clipping names (wrap or scroll inside `.picks-scroll`; give every single-line row a width budget). Buy row under the picker per the spec. A double click on Buy sends one request (disable while in flight). On buy failure show the server's error text in the form's existing error element.
3. **Stored cab** (`storage.ts`): unchanged format. When the shop state settles, apply `settledCar` and save. Selecting a locked cab is never saved.
4. **One shop state**: the landing screen and the garage dialog must read and update the same shop state object flow (today `garage.ts` keeps a closure-local `shop` and reports it through `onShopState`). After a landing-screen purchase the garage shows the new balance and ownership without a reload, and after a garage purchase the picker updates. Choose the smallest change that gives one source of truth.
5. **Garage dialog for guests** (`garage.ts`): no control is disabled because the player is a guest (recon: guest flag near line 171, register call to action near 192 and 229, disabled buttons near 414–429). The register call to action stays, with the spec's copy. `loadShop` loads for guests (they have a token). The garage keeps working on `loadout.car` (the owned cab), never on a locked selection.
6. **carLocked** (`main.ts` / `client/src/net/`): on `{ t: "error", code: "carLocked" }` return to the landing screen, show the message in its error element, store `CAR_IDS[0]` as the cab. Do not clear the session and do not auto-retry. Read how `unauthorized` is handled so you do not reuse its session-clearing path. The server (task T2, in parallel) closes the socket after sending it; make sure the close that follows does not trigger a reconnect loop or overwrite the message.
7. **Results line**: `client/src/game/nextCab.ts` (+ test) exactly as the spec's `nextCab`. Render one line under the coin lines in `resultsCard.ts`; nothing when it returns `null`. Work out the post-shift balance from what the client already has (the shop balance from the landing screen plus this shift's coins, or the per-tick self `wallet` if that is a running total — read `shared/src/protocol.ts` and the server to find which, and say which in your report). After the double-coins ad the line re-renders from the response's `wallet`. Party shifts: show the line only if the card shows coin lines.
8. **School and Friends** start with `loadout.car` like Drive.

## Edge cases

- Shop load fails: paid cabs locked, selection falls back to `CAR_IDS[0]`, Drive works.
- Stored cab is paid and owned: stays selected through loading and after.
- Stored cab is paid and not owned (new guest id after cleared storage): falls back once the state settles; Drive pressed before it settles starts with the last known owned cab, never a paid one that is not confirmed owned.
- Buying the selected cab makes it the driving cab and saves it.
- Sign-out or account switch on the landing screen: ownership is re-read; a cab the new identity does not own is not left selected as driving.
- Balance exactly equal to the price: `Buy · <price>`.
- All cabs owned: no buy row, no results line.

## Tests

Pure-function tests for `cabPickerView`, `settledCar`, `nextCab`: one per edge case above plus the two string forms of each label. No DOM tests. Do not test the catalogue.

## Fence

`client/src/ui/landingScreen.ts`, `client/src/ui/garage.ts`, `client/src/ui/resultsCard.ts`, `client/src/ui/hud.ts`, `client/src/styles.css`, `client/src/ui/garage.css`, `client/src/app/storage.ts` (+ test), `client/src/main.ts`, `client/src/net/**`, `client/src/play/match.ts`, `client/src/game/cabPicker.ts`, `client/src/game/nextCab.ts`, `client/src/game/wallet.ts` (+ tests). Not `client/src/game/garage.ts`, `client/src/game/format.ts`, `client/src/ui/personaEditor.ts`, `client/src/ui/privacy.ts` (task T4 owns them, in parallel: `itemView` there stops returning `"register"`; if `garage.ts` handles that action, keep compiling against today's type and tell the lead). Not `shared/**`, `server/**`, `client/src/render/**`.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client
```

Client: only the known-red GLB tests from the ledger may fail. Fix until it passes, at most 3 attempts. Do not start a dev server or a browser: the lead runs the browser pass on the remote box after merge. Commit as "Show locked cabs with a price, buy from the picker, next-cab line".

## Amendments (builder check) — these override the text above where they differ

- **No session on landing.** A first-time visitor has no session until the first Drive, Friends or School (`main.ts` `sessionFor`). Do not create one on landing load. With no session: fetch nothing, treat the shop as balance 0 and nothing owned, `shopSettled = true`. `cabPickerView` therefore takes `shop: ShopState | null` where a settled `null` behaves as balance 0, nothing owned (buy row: `Need <price> more Cab Coins`).
- **Session, not account.** Everything in `landingScreen.ts` and `ui/garage.ts` that gates shop loading or use on `account` (recon: `showLook` near `landingScreen.ts:228`, the persona editor's `guest: !account` and `buy` near 443–447, `itemView(..., guest || !token)` and `registerCta` near `ui/garage.ts:171,320`) gates on having a session instead. The register call to action still shows for guests and for visitors with no session.
- **Shown cab vs driving cab.** Add a separate shown-cab state. `loadout.car` stays the driving cab and is the only one saved. The preview, stat bars and body picker follow the shown cab. The garage dialog's `car: () => loadout.car` stays; opening the garage sets the shown cab back to the driving cab. `cabPickerView`'s `selected` is the shown cab.
- **carLocked close.** The server closes with code `4403`. Add it to the terminal close codes in `client/src/net/socket.ts` (`TERMINAL_CLOSES`, today `{4409, 4404}`) so there is no reconnect. Handle the `carLocked` error in all three places that act on `unauthorized` today: `Match.onMessage` (`client/src/play/match.ts` near 422), `PartySession.receive` (`client/src/play/partySession.ts` near 144) and `play()`'s `ended` path in `main.ts`. `client/src/play/partySession.ts` and the school run file are in your fence for this.
- **Balance for the results line.** The per-tick `wallet` is shift earnings. Use: the shop balance held when the shift started (0 with none) plus every coin amount the card lists for this shift. No refetch. After the ad bonus use the response's `wallet`.
- **Login sends the guest token** (`client/src/app/api.ts`, in your fence): when the stored session is a guest session, `login` sends `guestToken` the same way `register` does (near line 71).
- **Body-kit tab per item.** Rims, tyres, spoilers and exhausts now fit every cab; bumpers, skirts and hoods are Hackney Classic only, so `styleLock` no longer locks the whole body-kit tab for other cabs. In `ui/garage.ts`, where a style tab lists its items, list only the items that fit the driving cab (`fitsCar(id, car())`). The tab-level lock message stays for a tab where nothing fits.
