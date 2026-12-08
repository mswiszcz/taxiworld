# V — music system on the remote box

Read `docs/superpowers/ledger/briefs/remote-browser.md` in the integration worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/music-system` and follow it exactly (no local dev server or browser). Commit to run: `559492d20e4c0f635bf4729f7430a5ea2b2b2e40`. Read-only on the repo: do not edit or commit. Always `down` your stack before you report.

Nobody can hear the audio here, so check behaviour through the browser:

1. Landing loads with a clean console (`agent-browser errors`). Screenshot the landing at desktop size and at a phone size (390×844). The speaker button `.mute-toggle` must be visible bottom-right, not covering other controls; note any overlap.
2. Before any click: no request for an `.mp3` has been made and no `AudioContext` exists yet. After one click on the page: `eval` that `.mp3` requests start (use `performance.getEntriesByType("resource")` filtered on `.mp3`) and, after a few seconds, that IndexedDB `poki_ignore_taxiworld_music` store `clips` holds keys (`eval` with an `indexedDB.open` promise; list the key count).
3. Click the mute button: `aria-pressed` flips to `true`, `localStorage["taxiworld.muted"]` becomes `true`; click again to restore.
4. Start a solo shift from the garage (the Drive button) and play through the countdown: the `.mute-toggle` is hidden during the match; the console stays clean through GO. Hold the throttle a few seconds. If you can, let the shift run to the results card (or report why not).
5. Leave back to the garage: the mute button is visible again and the console is clean.
6. Reload: the `.mp3` requests should now be served without a network fetch of the full files, or at least the IndexedDB keys are still there. Report what you observe.

Report under 3,000 characters, defects first, with the screenshot paths you fetched, the console errors verbatim (if any) and the numbers from steps 2 and 6. Include a short visual verdict on the mute button (placement, size, contrast, overlap) at both sizes.
