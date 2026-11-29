# DOC — document private parties and district maps

First read `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties/docs/superpowers/ledger/briefs/_common.md` and follow it.

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties-docs`, branch `parties-docs`, base `a895e4ff2b78b99ad52f2bcf633672331114922d`.

## Rule

Every sentence you write needs a line of code behind it. Read the code, not the spec, for anything the code decides. The spec (`docs/superpowers/specs/2026-11-26-private-parties-design.md`) and the contract (`docs/superpowers/ledger/contract-parties.md`) are older than some fixes. Where they disagree with the code, the code wins. List those disagreements, and anything in the code that looks wrong, in your report.

The docs are Obsidian-flavoured Markdown, with `[[wikilinks]]`, callouts and frontmatter. Match the style of the existing files. Prose is plain and short.

## Code to read

- `shared/src/party.ts`, `shared/src/partyApi.ts`, `shared/src/protocol.ts` (party parts), `shared/src/constants.ts` (CITIES, PUBLIC_CITIES).
- `server/src/game/party.ts`, `partyRegistry.ts`, `partyStore.ts`, `rounds.ts`, `simulation.ts` (party mode), `server/src/http/parties.ts`, `gameSocket.ts`, `server/migrations/004_party_shifts.sql`, `server/src/db/shifts.ts`, `server/src/metrics/report.ts`.
- `client/src/game/party*.ts`, `client/src/play/party*.ts`, `client/src/play/cityCache.ts`, `client/src/ui/partyRoom.ts`, `client/src/ui/partyCards.ts`, `client/src/main.ts`.
- `tools/mapgen/cities.ts` (districts, `parent`).

## Update

1. `docs/gdd/Game Design Document.md`:
   - Rewrite the "No waiting" anti-goal: no lobbies or matchmaking in public play; private parties are the one opt-in exception.
   - Add a "Private parties" section (design level: who it's for, the flow, rounds, districts, bots, the 2-player minimum and why).
   - Under Cities, add districts.
   - Update the session-flow mermaid only if it's wrong now.
2. `docs/architecture/Game Rules.md`: a Parties section with every number and rule from code:
   - limits, code alphabet, rounds, round/hard cap/interlude/countdown/expiry seconds;
   - bot levels and targets, and suggested cabs per map;
   - round end reasons (with the finished-leaver rule), abandoned rounds counting and ending the game early;
   - host handover (never-arrived host), kick, lock (former members may rejoin), who may send Back to room;
   - the economy: grade payout and coins yes, no placement, off boards/bests/metrics.
3. `docs/architecture/Protocol.md`: `hello` with `party`; every party client and server message with its fields; `POST /api/parties` and `GET /api/parties/:code` (rate limits, responses); close codes 4404 and 4409 and that the client stops reconnecting on them; the `PARTY_ERRORS` and `PARTY_NOTICES` strings verbatim.
4. `docs/architecture/Server.md`: the Party state machine (mermaid stateDiagram), `PartyRegistry`/`PartyStore`, the Redis key `party:{code}`, TTL refresh, coalesced writes, the node ownership rule (another node's record is not found; no multi-instance routing yet), the 004 migration, and the file table rows for the new files.
5. `docs/architecture/Client.md`: the routes (`/p/:code`), the join step and rejoin on reload, PartySession/PartyRounds/PartyFlow and how a round's map is loaded and disposed, the cards and the room, and the file table rows.
6. `docs/architecture/City Pipeline.md`: districts as `CityConfig` entries with `parent`, how to generate them (`npm run mapgen -- london-soho`), and the two known mapgen bugs as a `> [!warning]`:
   - `polygon-clipping` "Unable to complete output ring" in footprints overlap;
   - a road vertex exactly on the perimeter line fails validation because the blockade heading is rounded to 3 decimals.
7. `docs/superpowers/ledger/contract-parties.md`: add a short `> [!note] Superseded` at the top listing what changed after P0 (abandoned rule, backToRoom rule, lock rule, node rule, `suggestedCabs`). Don't rewrite the body.
8. `docs/index.md`: link anything new if the index lists docs.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/parties-docs
timeout 600 ./node_modules/.bin/prettier --check docs
```

The fence is `docs/**` only. Report: files changed, the spec/contract-vs-code disagreements you found, and anything in the code that looks wrong.
