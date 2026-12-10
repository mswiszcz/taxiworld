# Taxiworld

3D multiplayer arcade taxi game in the browser, set in real cities generated from OpenStreetMap. Inspired by Crazy Taxi 1 and 3 — see `docs/gdd/` for the game design.

## Status

In development, not released: there are no real players and no production data. Change data models, wire formats and stored data freely; a migration may reset or drop data rather than carry it over. Revisit this section at launch.

## Layout

- `shared/` — code and types used by both sides: constants, car roster, persona, city data format, WebSocket protocol (zod schemas for client→server), arcade car physics. Server tick rate and message formats live here only.
- `server/` — Node + TypeScript. Fastify for HTTP (auth, leaderboard, health), `ws` via `@fastify/websocket` for gameplay. Authoritative for positions, scoring, fares.
- `client/` — Vite + TypeScript + three.js. Sends inputs, renders snapshots (with local prediction from `shared` physics).
- `tools/mapgen/` — generates `shared/data/<city>.json` from OpenStreetMap (Overpass API). Cities are data, never hardcoded geometry.
- `docs/` — Obsidian-flavoured Markdown docs. Update them with every feature.

## Conventions

- World coordinates are metres in a local plane: `x` = east, `y` = north, origin at the city's `origin` lat/lon. Heading is radians, 0 = east, counter-clockwise. three.js mapping: `(x, z_height, -y)` → `Vector3(x, height, -y)`.
- Server is authoritative. Client messages are validated with the zod schemas in `shared/src/protocol.ts`.
- Persistent data → Postgres (`DATABASE_URL`). Realtime/ephemeral state (auth sessions) → Redis (`REDIS_URL`). Never hardcode connection settings; see `.env.example`.
- 3D models: Tripo only generates (or regenerates) organic silhouettes; hard-surface vehicles/props use `bpy`/`bmesh` (`tools/art/cabs/`, `tools/art/city_props.py`). Always follow `.agents/skills/3d-asset-pipeline/SKILL.md` (also symlinked at `.claude/skills/3d-asset-pipeline/SKILL.md`): align to GDD references, rebuild single targets, pass `npm run art:audit`, and inspect both `npm run art:inspect` and `npm run art:inspect:game` locally before running remote GPU verification. See `docs/art/Model Delivery.md`.
- Git workflow: always end completed work with a commit (stage only your task's files; leave unrelated working-tree changes untouched). For bigger work, always develop in an isolated git worktree (under `.claude/worktrees/`) and squash-merge it into `main` when done, unless the user explicitly asks to wait before merging.

## Commands

Run at the repo root:

- `npm install` — once before first start.
- `npm run dev` — server on :3000, client on :5173.
- `npm test` — vitest across all workspaces (`npx vitest run --project server` for one), then the intake unit tests (`python3 tools/art/intake_test.py`, plain Python, no Blender). Whole-city tests (`*.city.test.ts`) run in the `city` project; `--project client` skips them. Outside CI, vitest uses a quarter of the cores.
- `npm run test:related -- <files>` — the local run for agents: only the test files that import the given source files. The full suite runs on the remote gate.
- `npm run lint`, `npm run typecheck`.
- `npm run art:vehicles -- [targets...]` — rebuild all cabs or specific targets (`hatch`, `cruiser`, `cabbie`, `traffic`, etc.; outside sandbox for Blender).
- `npm run art:audit` — run `meshAudit.ts` geometry containment, surface attachment gap, wheel symmetry, floating island, see-through, exterior winding, trim spike, and UV1 checks.
- `npm run art:inspect -- <glb>` — render a local Blender diagnostic contact sheet (3×3 for cars with UV1 checker, backfaces, low arch, grille/lamp crops, and max kit; 2×3 for props/characters; outside sandbox).
- `npm run art:inspect:game -- [cars...]` — render 13-panel live Three.js game contact sheets (`client/dev/car-sheet.html`: chase, front 3/4, low arch, rear, door+driver, max kit, 4 half-side wheel views, hood, trunk/bed, roof; outside sandbox).
- `npm run art:inspect:cars -- [cars...]` — run `art:audit`, `art:check`, Blender `art:inspect`, and live `art:inspect:game` together (supports `--diff-against`, `--blender-only`, `--game-only`; outside sandbox).
- `npm run art:rig-audit -- <glb>` — measure pose edge-stretch across diagnostic poses for rigged GLBs (outside sandbox).
- `npm run art:check` — validate every GLB/KTX2 in `client/public/` against `tools/art/budgets.json` + `meshAudit.ts`.
- `npm run remote:gate -- [ref]` — the default gate for agents: install, tests, typecheck and lint for a commit on the homelab box (sandbox off). Exit 75 means the box is unreachable: only then run the three commands locally. Uncommitted changes are not shipped.
- `npm run remote:capture -- [ref]` and `tools/remote/stack.sh` — headless captures and browser e2e on the box's GPU. Agents do browser work there, not with a local dev server and browser: follow `docs/superpowers/ledger/briefs/remote-browser.md` and point worker briefs at it. Local only on exit 75. See `docs/architecture/Remote Offload.md`.
- `npm run mapgen -- london` — regenerate a city from OSM.

In the Claude Code sandbox `~/.npm` is not writable: prefix npm commands with `npm_config_cache=$TMPDIR/npm-cache`.

## Pitfalls

- After any atlas bake, check that every cell holds baked texels and not the fill colour (`npm run art:check` enforces it).
- Any new placement rule keyed on area or road kind must be checked against `shared/data/school.json`, which is made entirely of plazas and service roads.
- Never pin whole-city prop counts or exact defect counts in a test: `main` edits the map often and every edit moves them. Assert the rule on a small synthetic city; ratchets of maxima are fine.
