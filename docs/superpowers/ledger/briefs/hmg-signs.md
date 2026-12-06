# T1: remove the shortcut signs

Read `docs/superpowers/ledger/briefs/hmg-common.md` first and follow it.

## Read first

- `client/src/render/shortcutMarkers.ts` (whole file)
- `client/src/render/shortcutMarkers.test.ts` (whole file)
- `client/src/render/cityView.ts` around line 455 (the only caller of `ShortcutMarkers`)

## Change

The "SHORTCUT / NAME" sprites that float above each shortcut gate go away. The white gate posts stay exactly as they are.

In `client/src/render/shortcutMarkers.ts`:

1. Delete `KICKER`, `SIGN_LIFT`, `SIGN_SCALE`, the `ShortcutSign` interface, the `signs` field of `ShortcutLayout`, the sign loop in the constructor, the `materials` map and its disposal, and the imports that become unused (`Sprite`, `SpriteMaterial`, `arcadeLabel`, `toScene` if nothing else uses them).
2. `ShortcutLayout` then holds only posts. An interface with one field adds nothing: replace `shortcutLayout` with

```ts
export function shortcutPosts(shortcuts: readonly Shortcut[], height: Height): PlacedCone[];
```

returning what `posts` held, with the same post rule. Delete `ShortcutLayout`. 3. `ShortcutMarkers` keeps its constructor signature, `root` and `dispose()`.

Do not touch `arcadeLabel` in `client/src/render/markers.ts`; the destination beacon uses it.

`rg -n "shortcutLayout|ShortcutSign|ShortcutLayout" client shared server` must return nothing when you finish.

## Tests

In `client/src/render/shortcutMarkers.test.ts`: remove every assertion about signs, and move the post assertions to `shortcutPosts`. Keep every existing post case. Add nothing new unless a post rule has no case today.

## Fence

`client/src/render/shortcutMarkers.ts`, `client/src/render/shortcutMarkers.test.ts`. Nothing else.

## Done check

The common done check with `--project client client/src/render/shortcutMarkers.test.ts`.
