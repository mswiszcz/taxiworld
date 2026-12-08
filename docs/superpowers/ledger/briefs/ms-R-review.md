# R — review of the merged music-system range

Read-only. Do not edit, commit or run anything that writes. Read the integration worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/music-system` at commit `559492d20e4c0f635bf4729f7430a5ea2b2b2e40` (`git -C <worktree> diff 5a19f54b..559492d2 -- client tools`).

Read first: the spec `docs/superpowers/specs/2026-12-07-music-system-design.md` and the ledger `docs/superpowers/ledger/music-system.md` (decisions). The briefs in `docs/superpowers/ledger/briefs/ms-*.md` show what each task was asked.

## Focus, most important first

1. Seams between tasks: engine ↔ Sound ↔ GameAudio ↔ player ↔ main/match/school wiring. Lifetimes (a `Sound` disposed while the shared context lives on; a garage `GameAudio` created on first gesture), mute and ad mute reaching music, the first-gesture unlock before and after `initPlatform()`.
2. Async races in `musicPlayer.ts`: scene changes while a song loads, `go` sting `onended` vs a scene change, panic enter/leave around results, rotation during panic, tab hidden during a crossfade, two decks both paused or both audible.
3. Wiring completeness against the spec's event map: every moment hooked once, in match, party rounds and school; nothing fires twice per event; pause state reset on every exit path.
4. Mobile and Poki: autoplay rules (`play()` before a gesture), iOS Safari `MediaElementAudioSourceNode` with blob URLs, memory, the cache never on the critical path.
5. Code quality per the repo rules (no dead code, no comments, no alias methods, tests test behaviour).

Out of scope: musical choices, mix values, clip cut points.

## Report

Write nothing to disk. Reply under 3,000 characters, defects first: per finding `S1|S2|S3 — path:line — the defect — a concrete failure scenario — suggested fix`. S1 = broken for players or data loss, S2 = wrong in a real case, S3 = minor. Then one line on what you checked and found sound.
