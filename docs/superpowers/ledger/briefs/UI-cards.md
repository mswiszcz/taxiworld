# UI-cards — party in-game cards: waiting, interlude, results

First read `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties/docs/superpowers/ledger/briefs/_common.md` and follow it.

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties-ui-cards`, branch `parties-ui-cards`, base `a7f0329df3702ce513f4c898c7a8703a2d7d4bbd`.

## Read first

- The stub you implement: `client/src/ui/partyCards.ts`. Keep every exported name and signature exactly.
- Types in `shared/src/protocol.ts`: `PartyMemberView`, `RoundEndMessage`, `RoundStandingView`, `PartyResultsMessage`, `PartyResultEntry`. Shared map names come from `PARTY_MAPS` in `shared/src/party.ts`.
- Money formatting: `formatMoney` in `client/src/game/format.ts`. Always use it, never `£` by hand.
- Style references: `client/src/ui/resultsCard.ts` (the shift results card: reuse its visual language and CSS classes where they fit, without changing that file), `client/src/ui/dom.ts`, `client/index.html` (CSS variables, fonts), `docs/art/UI and VFX.md`.

## Behaviour

All three return an element that the caller places as an overlay over the game canvas. Put styles in a new `client/src/ui/partyCards.css`, imported from the TS file, with classes prefixed `party-card-`. Every card must work at 375 px wide. Self rows are highlighted (a class `party-card-self`).

1. **`renderWaitingForOthers(members, selfId)`** → `WaitingView`
   - Title `Time's up!`, subtitle `Waiting for others…`.
   - A list of members with `inRound: true`, sorted by `roundMoney` desc (null last), then name. Each row shows the name, `formatMoney(roundMoney ?? 0)`, and a `driving` badge when `driving` is true.
   - `update(members)` re-renders the list in place.
2. **`renderInterlude(round, nextMapName, endsAt, selfId)`** → `CardView`
   - Title `Round {round.round + 1} done`.
   - A standings table in the given order: place (1-based; equal `money` shares a place), name, money this round, total. Column headers `#`, `Driver`, `Round`, `Total`.
   - If `nextMapName` is non-null: `Next: {nextMapName} in {s}s`, where s = `Math.max(0, Math.ceil((endsAt - Date.now()) / 1000))`, refreshed every 250 ms in an `aria-live="polite"` element.
   - `dispose()` clears the interval.
3. **`renderPartyResults(results, selfId, actions)`** → `CardView`
   - Title `Final standings`.
   - A podium of entries with `place <= 3`, in order: place, name, `formatMoney(total)`. Ties share a place, so the podium can hold more than 3.
   - Then a list of the remaining entries: place, name, total.
   - A `Back to room` button that calls `actions.backToRoom()` once (disabled after the first click) and receives focus when the card is created.

## Tests (`client/src/ui/partyCards.test.ts`, jsdom)

- Waiting: only `inRound` members are listed, in roundMoney order, null last. The driving badge shows. `update()` reorders.
- Interlude: tied money shares a place. The self row is highlighted. The countdown text follows fake timers (`vi.useFakeTimers`, `vi.setSystemTime`) and never goes below 0. `dispose()` stops updates. With `nextMapName` null, there's no Next line.
- Results: tie at first place puts both on the podium. Back to room calls the action once on a double click and has focus.

## Fence

`client/src/ui/partyCards.ts`, `client/src/ui/partyCards.css`, `client/src/ui/partyCards.test.ts`. Nothing else.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties-ui-cards
timeout 600 npx tsc -p client --noEmit
timeout 600 npx vitest run --project client partyCards
timeout 600 ./node_modules/.bin/eslint client/src/ui
timeout 600 ./node_modules/.bin/prettier --check client/src/ui
```
