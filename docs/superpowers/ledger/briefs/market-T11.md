# T11 — client reports loaded creatives (haiku)

Workspace `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-t11`, branch `ads-t11`, base `16ca3a069d42f71b689cd08285e87d33cb73bc3e`. Read `market-common.md` first, then spec "Impression pipeline" first bullet, and the `adsLoaded` message in `shared/src/protocol.ts`.

Read: `client/src/render/adView.ts`, `client/src/render/adView.test.ts`, `client/src/play/match.ts` (lines ~460–500 `ads`/`welcome` handling, and how `this.link?.send` is used).

## Build

1. `AdView` (`client/src/render/adView.ts`):
   - public `onShown: ((ads: AdAssignment[]) => void) | null = null`.
   - Track `loaded: Set<string>` of creative ids whose texture resolved to a real texture (not `undefined`), and `reported: Map<number, string>` (slot → creative last reported).
   - After `apply()` and after a creative texture finishes loading, schedule a report with `setTimeout(…, 500)`; while one is scheduled, do not schedule another (coalesce).
   - The report sends every `[slotId, creativeId]` from `assigned` where `loaded.has(creativeId)` and `reported.get(slotId) !== creativeId`; it records them in `reported`; it calls `onShown` only when the list is non-empty and `onShown` is set.
   - `resetReports()`: clears `reported` and schedules a report (used after a new `welcome`, because the server forgot what we loaded).
   - `dispose()` clears the pending timer.
2. `client/src/play/match.ts`: when the city view exists, set `cityView.ads.onShown` to send `{ t: "adsLoaded", ads }` over the link in chunks of at most `AD_LOADED_MAX` pairs. In `onWelcome`, call `this.cityView?.ads.resetReports()` before `apply(message.ads)`. Nothing else changes.

## Tests (`adView.test.ts`, use `vi.useFakeTimers()` and the existing fake `load`)

Reports after the texture resolves and 500 ms pass; not before; a failed load is never reported; a slot reassigned to a new loaded creative is reported again; same assignment re-applied → not reported twice; two applies within 500 ms → one report; `resetReports()` re-reports everything loaded; no call after `dispose()`; no call when `onShown` is null (no throw). One test in match is not required.

## Fence

`client/src/render/adView.ts`, `client/src/render/adView.test.ts`, `client/src/play/match.ts`.

## Done check

`timeout 600 npx vitest run --project client client/src/render/adView.test.ts client/src/play`, `timeout 600 npx tsc -p client --noEmit`, `timeout 600 npx eslint client/src/render client/src/play` — exit 0.
