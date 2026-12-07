# T4 — client: guest copy and item gating in the pure modules

Read first: `docs/superpowers/ledger/briefs/cs-common.md`, the spec's Contract section "Client" → "Guests", then the four files below.

Guests can now use the whole shop. Remove what blocks them and change the copy.

## Changes

1. `client/src/game/garage.ts` — `itemView` (near lines 91–94) no longer returns the `"register"` action for a guest. A guest gets the same result as an account: Unequip when equipped, Equip when owned, Buy when affordable, otherwise disabled with "Need N more". Remove the `guest` input from `itemView` if nothing else in the function uses it, and remove `"register"` from the action type if nothing else produces it. Keep `styleLock` ("Hackney Classic only") as it is.
2. `client/src/game/garage.test.ts` — replace the guest test(s) with: "gives a guest the buy action" and "gives a guest the equip action". Keep every other test.
3. `client/src/ui/personaEditor.ts` — near lines 288–292 and 315: a guest sees the balance and can buy and save like an account. The register call to action stays visible for guests with exactly this text: `Register to keep your cabs on any device and join the leaderboard.`
4. `client/src/game/format.ts` — near lines 109–120 (`guestKeepPrompt` and friends): any sentence that says a guest must register to keep coins, to use or "unlock" the shop, or that progress is lost, becomes: `Register to keep your cabs on any device and join the leaderboard.` Keep function names and signatures. Update its tests in `client/src/game/format.test.ts` to the new string.
5. `client/src/ui/privacy.ts` — near line 12: replace the statement that guest data expires after 24 hours with: `Guest progress is kept for as long as this browser keeps its data and you come back within 400 days.` Change nothing else in that file.

## Rules

- Change only what is listed. If removing `"register"` from the action type makes `client/src/ui/garage.ts` fail to compile, do NOT edit `client/src/ui/garage.ts` (another task owns it): keep `"register"` in the type and say so in the report.
- Every other user-facing string stays as it is.

## Fence

`client/src/game/garage.ts`, `client/src/game/garage.test.ts`, `client/src/ui/personaEditor.ts`, `client/src/game/format.ts`, `client/src/game/format.test.ts`, `client/src/ui/privacy.ts`. Nothing else.

## Done check

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client client/src/game
```

All clean. Fix until it passes, at most 3 attempts. Commit as "Open the garage and persona shop to guests in the client models".
