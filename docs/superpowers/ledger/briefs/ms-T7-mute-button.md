# T7 — menu mute button (component only)

Read `ms-common.md` in this folder first. Worktree, branch and base SHA are in the dispatch message.

## Goal

A speaker button for the home, garage and lobby screens that toggles the saved mute setting. You build the component, its CSS and its test. Mounting it on screens is a later task (T6); do not touch `main.ts` or any screen.

## API (`client/src/ui/muteButton.ts`)

```ts
import type { Unsubscribe } from "../platform/index.ts";

export interface MuteControl {
  readonly playerMuted: boolean;
  setPlayerMuted(muted: boolean): string;
  onMuteChange(listener: (playerMuted: boolean) => void): Unsubscribe;
}

export function createMuteButton(control: MuteControl): {
  element: HTMLButtonElement;
  dispose(): void;
};
```

`AudioEngine` in `client/src/audio/audioEngine.ts` satisfies `MuteControl` (another worker is implementing its body; use your own fake in tests).

## Rules

- Build with `el` from `client/src/ui/dom.ts`. Import `./muteButton.css` at the top of the module (as `client/src/ui/garage.ts:73` imports its CSS).
- `<button type="button" class="mute-toggle" aria-label="Mute sound" aria-pressed="<true|false>">` holding one inline SVG icon (24×24 viewBox, `aria-hidden="true"`, `focusable="false"`, stroke `currentColor`): a speaker with sound waves when not muted, a speaker with a diagonal slash when muted. Build the SVG with `document.createElementNS` (`el` only makes HTML elements).
- Initial state from `control.playerMuted`.
- Click → `control.setPlayerMuted(!control.playerMuted)`. Ignore the returned notice string.
- `control.onMuteChange` updates `aria-pressed` and swaps the icon (a mute changed from the in-match settings must show here too).
- `dispose()` unsubscribes the listener and removes the element's click listener. Calling it twice is safe.

## CSS (`client/src/ui/muteButton.css`)

- Match the look of the round icon button `.name-dice` in `client/src/styles.css:2529` (colours, border, focus ring at `:2539`). Reuse the same CSS custom properties it uses; do not invent new colours.
- Size at least 44×44 px (touch target). `position: fixed`, bottom-right: `right: max(12px, env(safe-area-inset-right))`, `bottom: max(12px, env(safe-area-inset-bottom))`, `z-index: 20`.
- `rg -n "mute-toggle" client/src` must show no other users of the class name before you start.

## Tests (`client/src/ui/muteButton.test.ts`, jsdom)

- with sound on: `aria-pressed="false"`, label "Mute sound";
- click calls `setPlayerMuted(true)`; when muted, click calls `setPlayerMuted(false)`;
- a mute change from outside updates `aria-pressed` and the icon;
- after `dispose()`: outside changes no longer update it, clicks no longer call the control, a second `dispose()` does not throw.

## Fence

`client/src/ui/muteButton.ts`, `client/src/ui/muteButton.css`, `client/src/ui/muteButton.test.ts`. Nothing else.

## Done check

```sh
cd <worktree>
timeout 600 npx vitest run --project client client/src/ui/muteButton.test.ts
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client/src/ui/muteButton.ts client/src/ui/muteButton.test.ts
npx prettier --check client/src/ui/muteButton.ts client/src/ui/muteButton.css client/src/ui/muteButton.test.ts
```

Fix until all pass, at most 3 attempts per failure.
