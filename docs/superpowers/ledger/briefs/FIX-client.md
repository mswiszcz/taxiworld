# Fix round — client (from the Opus and Fable reviews and the browser pass)

Base: the integration SHA named in your message. Your old worktree is gone, so use the new one named in your message. Reports: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/review-opus.md`, `review-fable.md`, and `e2e/REPORT.md` (browser findings, if present). Read the cited findings for the scenarios.

Every logic fix needs a node test that fails before it and passes after. Paste which test went red.

1. **Same round and map doesn't remount while the podium is up** (Opus F1, Fable 3, `partyFlow.ts` ~131). A new game whose round 0 matches the last round's index and map must clear results and mount the new round. Back to room must never unmount a live round. Test with a 1-round game played twice on the same map.
2. **The room view ignores the phase** (Fable 4, `partyFlow.ts` ~104, `ui/partyRoom.ts` ~258). Outside `room`, the room screen shows the live standings and the phase ("Round 2 of 3 in progress, you'll join next round") instead of Start and the settings controls. Late joiners see the live standings; a reloaded host gets no Start button. You may edit `partyRoom.ts` / `game/partyRoomModel.ts` for this. Keep logic in the model, with tests.
3. **Abandoned round gives no explanation** (Fable 10). The server now sends an abandoned game straight to `results`, counting the rounds played. When the last `roundEnd` before `partyResults` had reason `abandoned`, the results card shows `Game ended early: not enough players left.` Put that string next to `PARTY_ERRORS` in `shared/src/party.ts` as `PARTY_NOTICES.endedEarly` (that one line is allowed in shared). `renderPartyResults` may take an optional `notice?: string` (you may edit `ui/partyCards.ts` for this).
4. **Pre-attach backlog drops events** (Fable 11, `partyRounds.ts` ~60). Buffer everything for the round, in order, until the match attaches, then replay it all. There must be no event or roster loss on a slow map load. Test with a delayed load and several messages in between.
5. **Party play posts the public first-drive metric** (Fable 12, `match.ts` ~801). Skip it in party mode.
6. **Two tabs ping-pong forever** (Opus F6, Fable 13, `net/socket.ts` ~66). The close codes 4409 (replaced) and 4404 (party rejected) stop reconnecting. On 4409, show `You're playing in another tab.` on the landing screen. Test it.
7. **WebGL context per round never released** (Opus F8, Fable 14, `render/stage.ts` ~159). On dispose: `renderer.dispose()` + `renderer.forceContextLoss()`, and remove the canvas.
8. Browser-pass findings from `e2e/REPORT.md` that the lead lists in your message.

Fence: `client/**` plus the one `PARTY_NOTICES` line in `shared/src/party.ts`. Done check: `npx tsc -p client --noEmit`, `npx vitest run --project client`, `eslint client`, `prettier --check client shared`. Commit on your branch with the sandbox off, and send one report with the SHA.

## Browser-pass items (item 8)

Screenshots: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/e2e/`.

- 8a. **Reload mid-round needs a Join tap**, and the round ends for everyone after the 10 s grace. On `/p/:code` with a saved session and loadout, rejoin straight away with no join step. Show the join step only on first visit, when no saved session exists. Test the decision logic.
- 8b. **The loading screen shows "WORLD LONDON" for district rounds** (`ui/loadingScreen.ts:50`, `cityCard()`). Show the `PARTY_MAPS` name of the round's map.
- 8c. **The party rank pill says "#5 of 6"** (it counts bots), while the board lists humans only. In a party, rank among the humans in the round.
- 8d. **During interlude and results**, the live board collapses to an empty bar and the clock freezes at red 0:01. Hide the HUD board and clock while a party card is up.
- 8e. **A locked party gives no hint** until a stranger presses Join. The lookup response has `locked`, so show `PARTY_ERRORS.locked.message` on the join step as a notice (Join stays enabled, because former members may rejoin).
- 8f. **Bots Off/Few/Busy selected state is nearly invisible** (`partyRoom.css:171` vs `:195`). Give the pressed state a clear fill and contrast.
- 8g. **District selects are native grey with the system font** (`.party-room-select`, `partyRoom.css:159`). Style them to match the garage controls.
- 8h. **Room controls and body text use the system font** (`partyRoom.css:13-17`). Use the game's fonts and tokens from `client/index.html`, as the garage does.
- 8i. **Start is small and looks like a bot chip**, and its disabled state is muddy (`partyRoom.css:195-217`). Make it the primary CTA, styled like the landing Drive button, with a clear disabled state (≥ 4.5:1 text contrast).
- 8j. **The Kick button makes its row taller** (`.party-room-member`). Keep row heights equal.
- 8k. **The JOIN CTA wraps to 3 lines at 375 px** and covers the name field and driver picker (`.garage-picks .btn-drive`, `styles.css:464/532`). Keep it on one line, with nothing covered.
- 8l. **At 1280×800 the driver picker is clipped** inside `.picks-scroll` (`styles.css:455`), with no scroll hint. This is pre-existing and also affects the public landing. Fix it.
- 8m. **The party join step shows WORLD LONDON and the public TOP DRIVERS board.** On the party join step, show the party code and host name instead (from the lookup), and hide the public board.
