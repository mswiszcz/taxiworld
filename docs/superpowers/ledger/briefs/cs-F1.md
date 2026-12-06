# F1 — cleanup after the guest tasks merged

Read first: `docs/superpowers/ledger/briefs/cs-common.md`.

1. `client/src/game/garage.ts`: `itemView(shop, item, car, _guest)` loses its unused fourth parameter. Update its caller in `client/src/ui/garage.ts` (near line 320, passes `!token`) and every call in `client/src/game/garage.test.ts`. `rg -n "itemView\(" client/src` must show no four-argument call afterwards.
2. `client/src/game/format.ts` `guestKeepPrompt(accounts, _currency)`: remove the unused second parameter and update every caller (`rg -n "guestKeepPrompt\(" client/src`, including `client/src/ui/resultsCard.ts`) and its tests. Restore the two branches:
   - `accounts.allowsOwnAccounts` → `Register to keep your cabs on any device and join the leaderboard.`
   - otherwise → `Log in with CrazyGames to keep your cabs on any device and join the leaderboard.`
     It still returns `undefined` when `canLogIn(accounts)` is false. Tests: one per branch plus the undefined case, in `client/src/game/format.test.ts`.
3. `client/src/ui/garage.ts`: the CrazyGames call-to-action text `Log in with CrazyGames to keep your Cab Coins and shop.` becomes `Log in with CrazyGames to keep your cabs on any device and join the leaderboard.` Change no other string.
4. `client/src/ui/personaEditor.ts`: the register button added for guests uses the whole sentence as its label. Make it a line of text (`Register to keep your cabs on any device and join the leaderboard.`, same element and class style as the existing `persona-locked-line` paragraph) followed by a button labelled `Register` that calls `options.register()`. Keep `data-key="register"` on the button.

Fence: the four files above plus `client/src/game/garage.test.ts`, `client/src/game/format.test.ts`, `client/src/ui/resultsCard.ts`. Nothing else.

Done check:

```
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run typecheck
npm_config_cache=$TMPDIR/npm-cache timeout 600 npm run lint
npm_config_cache=$TMPDIR/npm-cache timeout 600 npx vitest run --project client client/src/game
```

All clean, at most 3 attempts. Commit as "Drop unused guest parameters and align the sign-in prompts".
