# F3 — move the menu mute button out of the menu grid

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

## Problem (measured on the box)

`.mute-toggle` is `position: fixed` bottom-right. At 390×844 it overlaps the LEADERBOARD tile of the landing menu grid; at 1280×577 it sits on the HACKNEY CLASSIC cab card, which the garage pushes to the bottom on short screens. The top bar is free in both places: on a phone the top-right corner (right of the WORLD LONDON badge); on desktop the middle of the top bar, between the WORLD LONDON badge (ends ≈525 px from the left) and the Cab Coins pill (starts ≈920 px at 1280 wide).

## Change (`client/src/ui/muteButton.css` only)

- Default (narrow, `max-width: 700px` and below): `top: max(12px, env(safe-area-inset-top))`, `right: max(12px, env(safe-area-inset-right))`; remove `bottom`.
- `@media (min-width: 701px)`: `top: max(18px, env(safe-area-inset-top))`, `left: 50%`, `transform: translateX(-50%)`, `right: auto`.
- Keep size, colours, border, shadow, focus ring and `z-index` as they are. Keep `[hidden]` working (do not set `display` in a way that beats the `hidden` attribute: the base rule uses `display: inline-flex`; add `.mute-toggle[hidden] { display: none; }`).

## Fence

`client/src/ui/muteButton.css`. Nothing else.

## Done check

```sh
cd <worktree>
npx prettier --check client/src/ui/muteButton.css
timeout 600 npx vitest run --project client client/src/ui/muteButton.test.ts
```
