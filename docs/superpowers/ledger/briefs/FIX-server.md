# Fix round — server (from the Opus and Fable reviews)

Base: the integration SHA named in your message. Merge it into your worktree first. Reports: `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/review-opus.md` and `review-fable.md`. Read the cited findings there for the scenarios.

Every fix needs a test that fails before it and passes after. Paste which test went red for each.

1. **Handover timer fires early** (Fable 1, `party.ts` ~434/443). Node timers can fire up to 1 ms early, the clock re-check then skips the handover, and the host is left dead. Make the grace expiry decision timer-driven (or allow ≥ the timer jitter), so a fired grace timer always hands over when the host is still gone. Test with a clock that runs 1 ms behind the timer.
2. **Stuck in results** (Fable 2). A member who (re)joins while the phase is `results` receives `partyResults` right after `partyState`. Test: everyone reloads during results, and Back to room still works.
3. **Finished player leaving abandons the round** (Opus F2, `simulation.ts` ~354/568, `party.ts` ~346). New rules, replacing the contract's `abandoned` behaviour:
   - A leave counts toward abandonment only if the leaver was still on shift. A benched (finished) human who leaves doesn't end the round. The others drive on, and the round ends normally (`clock`/`hardCap`).
   - `abandoned` = a still-on-shift human leaves and fewer than `PARTY.minHumans` listed humans remain in the world (on shift or benched). The remaining humans are banked on that tick, as now.
   - An abandoned round **counts**: its money goes into `rounds[i]` and `total`, and `roundEnd` is sent. The party then goes to `results` with `partyResults` (game over early), not to `room` with wiped totals.
   - The same applies when a later countdown finds fewer than 2 connected members: go to `results` with the rounds played so far, or to `room` if no round has finished yet.
     Tests with exactly 2 humans: A finished and leaves while B drives → B finishes, reason `clock`. A driving leaves → `abandoned`, then results with both rows. Too few at the next countdown → results.
4. **Minimum not rechecked after `await createWorld`** (Opus F3, Fable 5). After the await, re-check connected members ≥ `PARTY.minHumans`. Otherwise apply the too-few rule from item 3 and stop the world. Test with a delayed world factory and a leave during the await.
5. **Locked party shuts out its own members** (Opus F4, Fable 7). Track every id that has been a member of this party (not kicked). `locked` only refuses ids never seen before. A host or member removed after the grace can rejoin a locked party. Test it.
6. **backToRoom from a late joiner** (Opus F5). Only members who are in the results standings can trigger `backToRoom`. Others are ignored. Lock and kick during a game stay out of scope.
7. **World keeps stepping after stop in `onRoundEnd`** (Fable 6, `world.ts` ~110). The catch-up loop must stop as soon as the world is stopped. No snapshots after `roundEnd`. Test through `World`.
8. **Settings spam** (Opus F7, Fable 9). Ignore `partySettings` equal to the current settings (no broadcast, no write). Coalesce Redis writes: at most one in flight plus one pending latest-wins write per party, so the promise chain can't grow. Test that 50 rapid settings produce ≤ 2 SETs and the final record is the last settings.
9. **Code reissued before close** (Fable 8). Code allocation must also refuse codes that are live in the in-memory registry, and `adopt` must never overwrite a live party. Test with a forced collision against an in-memory party whose Redis key expired.
10. **Multi-instance honesty** (Opus F9, Fable 15). `open()` adopts a record only when `record.node` is this instance's node id. Otherwise treat it as not found for now. Lookup returns the `ws` of `record.node`. No liveness work; the spec allows losing the round. Test that a record owned by another node isn't adopted.

Fence: `server/src/game/{party,partyRegistry,partyStore,simulation,rounds,world}.ts`, `server/src/http/{parties,gameSocket}.ts`, and their tests. Done check: `npm run typecheck`, `npx vitest run --project server --project shared`, `eslint server shared`, `prettier --check server shared`. Commit on your branch with the sandbox off, and send one report with the SHA.
