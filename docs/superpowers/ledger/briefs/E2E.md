# E2E — play a real party in two browsers

Run the real app and play a private party end to end with two players. Report what breaks, with screenshots. Do not fix code. This is a test and visual-judgement pass.

## Workspace

- Detached checkout `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties-e2e` at `633b36028a2e9cf94f1f2c1ea7f6eb2951ad8740`. Don't edit tracked files there. Don't commit.
- Load the `chromium-testing` skill before the first `agent-browser` command, and follow it (session names, closing browsers when done). Chained agent-browser calls need the sandbox disabled, or they spawn a fresh blank browser each time.

## Environment

> Superseded for new runs: use `remote-browser.md` (a stack on the homelab box) instead of a local dev server and browser. The steps below are how this pass ran on 2026-11-27.

- Read `docs/architecture/Local Setup.md` and `CLAUDE.md`. The server needs `DATABASE_URL` (Postgres) and `REDIS_URL`.
- Options, in order:
  1. `~/.local/bin/labs` (shared dev Postgres :5432 / Redis :6379): `labs create taxiworld_parties` then `labs env taxiworld_parties --file <worktree>/.env`. Run `labs drop taxiworld_parties` when done.
  2. Or a throwaway Docker Postgres + `redis:8-alpine` on unused ports, removed when done.
  3. Or ask nothing, and report it as blocked.
- Never print `.env` contents or env output. Redirect them to /dev/null. Never `FLUSHALL`.
- `npm run dev` runs the server on :3000 and the client on :5173. Run it in the background, unsandboxed (tsx IPC), with `npm_config_cache=$TMPDIR/npm-cache`. Check that those ports are free first, and pick others via env if they aren't. Stop everything you started when done.

## Scenario (two browser sessions, A = host, B = friend)

1. A: the landing screen shows **Play with friends**. Click it, which goes to `/p/CODE`. Do the name/car step, then the waiting room. Screenshot at desktop size and at 375 px wide.
2. B: open the link from A's room. Do the name/car step, then the room. Both see 2 players and the host badge.
3. A: set 2 rounds, round 1 `Westminster & the Eye`, round 2 `Soho & Piccadilly`, bots Few. B sees the changes live and read-only.
4. B tries a host action, if the UI exposes any. There should be none.
5. A: Start, then the 3-2-1-GO countdown on both, then driving works on the district map. Drive a little in each (keyboard), and check pickup and the HUD work.
6. Let round 1 run out. The player whose clock ends first sees "waiting for others". Then the interlude card shows standings and `Next: Soho & Piccadilly in Ns`. Round 2 loads the new map, with no leftover geometry from round 1 (screenshot).
7. After round 2: results podium on both. A presses Back to room. B's podium stays until B presses Back to room.
8. Edge cases: reload B mid-round (resume within ~10 s); A kicks B in the room; a locked party refuses a new join; an unknown code `/p/ZZZZ` shows "not found".
9. Check the browser console for errors and warnings in both sessions throughout.
10. Public play: a fresh session pressing **Drive** still plays public London as before.

90 s rounds are long. Waiting is fine, but bound every wait to at most 4 minutes.

## Report

Write `/private/tmp/claude-501/-Users-mswiszcz-Labs-Taxiworld/776b78a5-2e5f-47c2-9fc0-a61668d3c446/scratchpad/e2e/REPORT.md`, with screenshots in the same folder. For each step: pass or fail, what you saw, and a screenshot path. Then list the visual and layout problems (overflow, clipping, contrast, spacing, touch target size), each with a file and selector where you can tell, and every console error. Reply with the report path and one line per problem.
