# UI-room — the party waiting room screen

First read `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties/docs/superpowers/ledger/briefs/_common.md` and follow it.

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties-ui-room`, branch `parties-ui-room`, base `a7f0329df3702ce513f4c898c7a8703a2d7d4bbd`.

## Read first

- The stub you implement: `client/src/ui/partyRoom.ts`. Keep every exported name and signature exactly.
- Types: `PartyStateMessage`, `PartyMemberView` in `shared/src/protocol.ts`; `PARTY`, `PARTY_MAPS`, `PARTY_BOT_LEVELS`, `RANDOM_MAP`, `PARTY_ERRORS`, `PartySettings` in `shared/src/party.ts`; `CAR_IDS` and car specs (display names) in `shared/src/roster.ts`.
- Style references (follow their DOM and CSS approach): `client/src/ui/landingScreen.ts`, `client/src/ui/garage.ts` + `client/src/ui/garage.css`, `client/src/ui/dom.ts` (`el`, `setText`), `client/index.html` (global CSS variables and fonts). Art direction: `docs/art/UI and VFX.md`.

## Behaviour

`renderPartyRoom(props, actions)` returns `{ element, update, dispose }`. `update(props)` re-renders in place and keeps focus on the control that had it, where that control still exists. `dispose()` removes listeners and timers.

"Host" means `props.state.hostId === props.selfId`.

Layout, top to bottom (it must work at 375 px wide and on desktop; use a new `client/src/ui/partyRoom.css` imported from the TS file, with class names prefixed `party-room-`):

1. **Header.** The title `Party {code}`. A button `Copy link`. On click it awaits `actions.copyLink()`, then shows `Copied!` for 2 s, or `Copy failed` if the promise rejects. `props.link` is shown as selectable text under the title.
2. **Notice.** If `props.notice` is set, show it in a banner with `role="status"`.
3. **Players.** The heading `Players {n}/{PARTY.maxHumans}`, where n is the number of members. One row per member, in the order given:
   - the name, with ` (you)` appended for self;
   - the car display name;
   - a `HOST` badge for the host;
   - disconnected members (`connected: false`) are dimmed and show `reconnecting…`.
     The host sees a `Kick` button on every other member's row, which calls `actions.kick(id)`.
4. **Settings.** These are editable by the host. Others see the same values as read-only text, not disabled inputs.
   - **Rounds:** a `−` button / the value / a `+` button, clamped to `PARTY.minRounds`…`PARTY.maxRounds`. Growing the count appends `RANDOM_MAP` entries to `maps`; shrinking it truncates `maps`.
   - **Maps:** one row per round, labelled `Round {i+1}`, with a `<select>` holding `Random` plus every `PARTY_MAPS` entry by `name`. Under the select show the chosen map's `blurb` and `Best for {min}–{max} cabs` (for Random: `Any map`).
   - **Bots:** three toggle buttons `Off`, `Few`, `Busy` (for `PARTY_BOT_LEVELS`), with `aria-pressed`.
   - **Lock:** a checkbox labelled `Lock party`.
     Every change calls `actions.settings(fullSettings)` with the complete new `PartySettings` object. Never mutate `props.state.settings`.
5. **Footer.**
   - **Host:** a `Start` button that calls `actions.start()`. It is disabled while fewer than `PARTY.minHumans` members are `connected`, and then shows `PARTY_ERRORS.needPlayers.message` beside it.
   - **Others:** the text `Waiting for {hostName} to start…`.
   - **Everyone:** a `Leave` button that calls `actions.leave()`.

Accessibility: every control is a real `<button>`, `<select>` or `<input>` with a visible label. Touch targets are at least 44 px. Selects get an `<label for>`.

## Tests (`client/src/ui/partyRoom.test.ts`, jsdom like other client UI tests)

- The host sees Kick on others, not on self. A non-host sees no Kick and no inputs.
- Start is disabled with one connected member and shows the needPlayers text. It's enabled with two.
- `+` from 3 sends `rounds: 4` with `maps` length 4 ending in `random`. `−` from 1 sends nothing.
- Changing round 2's select sends a full settings object with only `maps[1]` changed.
- A bots toggle and the lock checkbox each send full settings.
- Copy link shows `Copied!`, and `Copy failed` on rejection.
- `update()` with an equal state keeps focus on the focused select.
- A disconnected member row shows `reconnecting…`.

## Fence

`client/src/ui/partyRoom.ts`, `client/src/ui/partyRoom.css`, `client/src/ui/partyRoom.test.ts`. Nothing else.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties-ui-room
timeout 600 npx tsc -p client --noEmit
timeout 600 npx vitest run --project client src/ui/partyRoom.test.ts
timeout 600 ./node_modules/.bin/eslint client/src/ui
timeout 600 ./node_modules/.bin/prettier --check client/src/ui
```

If the vitest path filter doesn't match, run `npx vitest run --project client partyRoom`.
