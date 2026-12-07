# F4 — mute button top-right on every menu screen; headers reserve room

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

## Problem (measured on the box at d896a593)

The fixed `.mute-toggle` (44×44) covers the party lobby's COPY LINK button at 390×844 and the driving school's star total `.school-total` at 390×844; on the party lobby at 1280×800 it floats inside the title box. The landing is fine. Screenshots: `/private/tmp/claude-501/s/059842455801/scratchpad/run3/shots/` (`party-390x844.png`, `school-390x844.png`, `party-1280x800.png`, `landing-1440x900.png`, `landing-390x844.png`).

## Rule

The button sits top-right on every screen and size: `top: max(12px, env(safe-area-inset-top))`, `right: max(12px, env(safe-area-inset-right))`. Each menu screen's top bar keeps its right-most 56 px free: add a CSS custom property `--mute-slot: 56px` on `:root` in `muteButton.css`, and in each screen's own stylesheet give the element that holds its top-right controls `padding-right: var(--mute-slot)` (or `margin-right`, whichever keeps the existing layout), at every width.

## Changes

1. `client/src/ui/muteButton.css`: remove the `@media (min-width: 701px)` block (top centre) so the base top-right rule applies at all widths; add `:root { --mute-slot: 56px; }`. Keep `.mute-toggle[hidden] { display: none; }`.
2. The landing / garage top bar (right side holds Cab Coins and LOG IN / REGISTER on desktop): find its container in `client/src/ui/garage.css` or `client/src/styles.css` by reading `client/src/ui/landingScreen.ts` and `client/src/ui/garage.ts` for the class names; reserve the slot.
3. The party lobby header (title + COPY LINK): `client/src/ui/partyRoom.css` / `partyRoom.ts`; reserve the slot.
4. The driving school header (title + `.school-total`): `client/src/ui/school.css`; reserve the slot.

`rg -n "mute-slot" client/src` before you start must show nothing. Do not change any `.ts` file. Do not change element sizes or fonts.

## Fence

`client/src/ui/muteButton.css`, `client/src/ui/garage.css`, `client/src/styles.css`, `client/src/ui/partyRoom.css`, `client/src/ui/school.css`.

## Done check

```sh
cd <worktree>
npx prettier --check client/src/ui/*.css client/src/styles.css
timeout 600 npx vitest run --project client client/src/ui
```

In the report, list per screen the selector you changed and the property you added.
