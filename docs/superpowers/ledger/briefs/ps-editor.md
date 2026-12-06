# ps-editor: persona editor (model and dialog)

Read `ps-common.md` in this directory first.

## Goal

A persona editor dialog. It is NOT wired into the landing screen in this task (a later task does that). Three new files:

- `client/src/game/personaEditor.ts`: pure editor rules, no DOM;
- `client/src/game/personaEditor.test.ts`;
- `client/src/ui/personaEditor.ts`: the dialog, plus `client/src/ui/personaEditor.css` imported by it (follow how `client/src/ui/garage.ts` imports `garage.css`).

## Read first

- Spec section "What the player sees" (the layout sketch) and "Data".
- `shared/src/persona.ts` (all of it).
- `client/src/ui/garage.ts` (dialog with tabs, item cards, buy flow: lines 147-330 and 426-580), `client/src/ui/garage.css`, `client/src/ui/dom.ts` (`el`), `client/src/game/garage.ts` (how pure rules are kept apart from the DOM), `client/src/styles.css:9-28` (design tokens) and `:337-404` (`.choices`).

## Model API (`client/src/game/personaEditor.ts`), exact

```ts
import type { Persona, PersonaBody, PersonaPieceId, PersonaSlot } from "@taxiworld/shared";

export const EDITOR_TABS = ["body", "hair", "face", "top", "bottom", "shoes", "extras"] as const;
export type EditorTab = (typeof EDITOR_TABS)[number];
export const TAB_LABELS: Record<EditorTab, string>; // Body, Hair, Face, Top, Bottom, Shoes, Extras
export const TAB_SLOTS: Record<EditorTab, readonly PersonaSlot[]>;
// body: [], hair: ["hair"], face: [], top: ["top"], bottom: ["bottom"], shoes: ["shoes"],
// extras: ["hat", "glasses", "gloves", "bag"]

export type PersonaTrait = "skin" | "hairColor" | "eyeColor" | "eyes" | "mouth" | "nose";

export interface EditorItem {
  id: PersonaPieceId;
  name: string;
  price: number;
  owned: boolean; // ownsPiece(id, owned)
  worn: boolean;
}

export function slotItems(
  persona: Persona,
  slot: PersonaSlot,
  owned: ReadonlySet<string>,
): EditorItem[];
export function wear(persona: Persona, piece: PersonaPieceId): Persona;
export function takeOff(persona: Persona, slot: PersonaSlot): Persona;
export function setColor(persona: Persona, slot: PersonaSlot, color: number): Persona;
export function setTrait(persona: Persona, trait: PersonaTrait, value: number): Persona;
export function setBody(persona: Persona, body: PersonaBody): Persona;
export function lockedPieces(persona: Persona, owned: ReadonlySet<string>): PersonaPieceId[];
export function unlockCost(persona: Persona, owned: ReadonlySet<string>): number;
```

Rules:

1. Every function returns a new persona and never mutates its input (including the nested `wear` object).
2. `slotItems`: the pieces of `SLOT_PIECES[slot]` in catalogue order.
3. `wear`: puts the piece in its own slot (`PERSONA_PIECES[piece].slot`). It keeps the colour the slot had; an empty slot starts at colour 0. A hair piece always has colour 0.
4. `takeOff`: empties the slot. For a slot in `REQUIRED_SLOTS` it returns the persona unchanged.
5. `setColor`: changes the colour of the worn piece in that slot; with nothing worn, or for the `hair` slot, or for a colour outside `CLOTH_COLORS`, returns the persona unchanged.
6. `setTrait`: sets the trait when the value is an integer inside that trait's list (`SKIN_TONES`, `HAIR_COLORS`, `EYE_COLORS`, `FACE_PRESETS.eyes|mouth|nose`); otherwise unchanged.
7. `setBody`: changes only `body`; every worn piece is kept (all pieces fit both bodies).
8. `lockedPieces`: worn pieces for which `ownsPiece` is false, in `PERSONA_SLOTS` order. `unlockCost`: the sum of their prices.

Tests: one or more per rule, including the unchanged-input check (deep-freeze the input) and each "unchanged" branch. Do not test the catalogue's contents.

## Dialog API (`client/src/ui/personaEditor.ts`), exact

```ts
export interface PersonaPreview {
  canvas: HTMLCanvasElement;
  show(persona: Persona): void;
}

export interface PersonaEditorOptions {
  persona: Persona; // the saved persona to start from
  owned(): ReadonlySet<string>; // read again after every buy
  balance(): number | undefined; // undefined while loading
  guest: boolean;
  preview: PersonaPreview;
  buy(piece: PersonaPieceId): Promise<void>; // rejects with an Error whose message is shown
  register(): void; // opens sign-up, for guests
  done(persona: Persona): void; // called with a persona that has no locked pieces
}

export interface PersonaEditor {
  dialog: HTMLDialogElement; // the caller appends it to the page
  open(): void; // showModal(), resets the draft to options.persona
}

export function personaEditor(options: PersonaEditorOptions): PersonaEditor;
```

Behaviour:

1. Layout as in the spec sketch: preview canvas on the left (above on narrow screens, max-width 720 px breakpoint), tabs and items on the right, footer with **Randomise** and **Done**. The preview canvas is `options.preview.canvas`, inserted as given.
2. Every change to the draft calls `options.preview.show(draft)`. `open()` calls it too.
3. Tabs are buttons with `role="tab"` in a `role="tablist"`; arrow keys move between them (copy the garage's tab key handling). The panel has `role="tabpanel"`.
4. **Body** tab: two choices, labelled "Body A" (`male`) and "Body B" (`female`), plus the skin tone swatches. **Hair** tab: hair pieces, a "None" choice (takes the hair off), and hair colour swatches. **Face** tab: three groups (Eyes, Mouth, Nose), each a row of buttons labelled with the preset name capitalised, plus eye colour swatches. **Top / Bottom / Shoes**: the pieces and, when a piece is worn, the `CLOTH_COLORS` swatches. **Extras**: one group per slot (Hat, Glasses, Gloves, Bag), each with a "None" choice, pieces, and swatches when worn.
5. A piece button shows its name. Owned or free: no badge. Not owned: a lock mark and the price (`🔒 250`). Clicking any piece wears it in the draft (trying on is always allowed). The worn piece has `aria-pressed="true"`.
6. A colour swatch is a button with `aria-label` "Colour N" (N from 1), `aria-pressed` on the chosen one, and the colour as its background.
7. Footer while `lockedPieces(draft, owned())` is not empty: Done is disabled, and a line reads `Locked: <names, comma separated>.` with one button per locked piece: `Buy <name> · <price>`. For a guest the buttons are replaced by one button `Sign up to unlock` that calls `options.register()`. A buy button is disabled while its request runs (double-click guard) and when `balance()` is a number below the price (its title says `Not enough cabcoins`). When `balance()` is `undefined` the button is enabled.
8. Buying: call `options.buy(piece)`; on success re-render (ownership is read again from `owned()`); on failure show the error message in a `role="alert"` line in the footer and re-enable the button.
9. The balance is shown in the dialog header as `<n> cabcoins`, or `…` while undefined; nothing for a guest.
10. **Randomise** replaces the draft with `randomPersona(Math.random)`, keeping nothing.
11. **Done** calls `options.done(draft)` and closes the dialog. Closing with Escape or the close button (×, `aria-label="Close"`) discards the draft and calls `options.preview.show(options.persona)`.
12. Touch targets: every button at least 44 × 44 px. Use the design tokens from `:root` (`--panel`, `--panel-hi`, `--line`, `--ink`, `--muted`, `--taxi`, `--purple`, `--display`, `--body`); no new colours except the swatches. Prefix every class with `persona-`.
13. No logic in the DOM file beyond calling the model and rendering: ownership, cost and the draft rules come from the model.

The DOM file has no automated test (the client test environment has no DOM); keep it thin.

## Fence

The four new files only.

## Done check

```
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p client --noEmit
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client client/src/game/personaEditor.test.ts
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx eslint client/src/game/personaEditor.ts client/src/game/personaEditor.test.ts client/src/ui/personaEditor.ts
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check client/src/game/personaEditor.ts client/src/game/personaEditor.test.ts client/src/ui/personaEditor.ts client/src/ui/personaEditor.css
```

If the vitest project name differs, find it in the root vitest config. Fix until all pass, at most 3 attempts.
