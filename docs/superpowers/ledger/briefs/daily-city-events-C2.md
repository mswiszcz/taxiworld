# Brief C2 — client render: make the events look like events

## Workspace

- Worktree: `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/dce-render`, branch `dce-render`, base SHA given in the dispatch message.
- Your workspace is that worktree. Stay there even if a system note names another directory; those notes belong to the lead.
- First confirm `git log -1` shows the base SHA.
- Run every check in the FOREGROUND wrapped in `timeout 600`. Never end your turn waiting for a background run: its notification will not reach you. The one exception is a dev server you start for screenshots: start it with the Bash tool's `run_in_background`, and stop it before you report.
- Report as soon as the done check passes. Commit BEFORE reporting.
- `git commit` in this worktree needs the sandbox off (index.lock). If a hook aborts the commit, re-add and commit again. Never amend, never set core.hooksPath, never `git reset --hard`.
- If a command is denied, stop and report; don't ask the lead to run it.
- Never read or print secret files or env output. Do not put `.env` in any shell command.
- Stay in the fence. If you need a change outside it, stop and ask the lead in your report.
- Every search, loop and retry has an explicit bound.
- Your final reply is the report. Keep it under 3,000 characters.
- Use your own session's Co-Authored-By line. Do not push.
- npm in the sandbox: prefix with `npm_config_cache=$TMPDIR/npm-cache`. Use `rg`, not `grep`; `trash`, not `rm`.
- Browser: load the `chromium-testing` skill before the first `agent-browser` command. One named headless session, closed when you finish. Chained `agent-browser` calls need the sandbox off. Ports 3000/5173 may be taken by other apps; pick free ones.
- Code style: no comments in code, self-explanatory names, no alias methods, no new dependencies, no new art files unless stated below. Zero lint or type warnings.

## Read first

- `docs/superpowers/specs/2026-12-06-daily-city-events-design.md` — "What the player sees", "Art", anti-goals.
- `shared/src/cityEvents.ts` — `CityEvent`, `pickCityEvents`, `applyCityEvents`, `isShutEvent`.
- `docs/art/Low-Poly Fidelity Plan.md` (budgets around lines 185-240), `docs/superpowers/ledger/visual-quality.md`.
- `client/src/render/cityView.ts`: constructor (`:164`), `SMASHABLE_KINDS` (`:71`), `addSmashables` (`:443`, `:486`), `addClosures` (`:526-548`), `loadModel` (`:115`).
- `client/src/render/closures.ts` (whole file) — the closure kit: `road_barrier`, `traffic_cone`, `road_closed_sign`, `hoarding_panel`.
- `client/src/render/scatter.ts:270-295` (keep-outs), `client/src/render/crowd.ts`, `client/src/render/walkers.ts`, `client/src/render/figures.ts`, `client/src/render/models/people.ts` (`pedestrianParts`).
- `client/src/render/vfx/comicWords.ts` and `propHitKind` (find it with `rg -n "propHitKind" client/src`).
- `client/src/play/match.ts` around the `new CityView(` call and `this.loaded` (the fetched `CityEventsResponse`).
- `client/src/dev/camera.ts`, `client/src/dev/cameraParams.ts` — the dev camera page and its URL parameters.

## Where things stand

The match already builds everything from the day's city: `applyCityEvents` has appended each shut event's two `blockade` props and each roadworks event's `cone` and `barrier` smashable props. So today a shut street shows the existing barrier/cone/sign layout at both ends and nothing between; the new smashable kinds have no model and may not render or may throw.

## What to build

### 1. Cone and barrier smashables

- `cone` renders with the `traffic_cone` model, `barrier` with `road_barrier`, through the same path the other smashables use: they break when hit, come back on `propRestored`, and show whatever break effect the others show.
- If a smashable kind is assumed to live in the prop atlas or a per-kind table, extend that table; do not special-case at call sites.
- Hit words: `CONE!` for `cone`, `BARRIER!` for `barrier`, in the style of the existing entries.

### 2. Dressing between the barriers

`CityView` receives the day's events (add them to its constructor options; pass `this.loaded.events` from `match.ts`). Build the dressing as static merged geometry, once, at city build time. No per-frame work.

- **Protest**: a standing crowd filling the stretch between the two barricades. Figures from the existing pedestrian parts, posed still, facing roughly toward the nearer end with some variation. About one figure per 3 m² of carriageway, at most 40 on high and medium quality and 16 on the lowest quality tier. Every third or fourth figure holds a placard: a flat board on a stick above head height, in 3–4 strong flat colours, no text. Deterministic placement (seed from the event's path), so every player sees the same crowd.
- **Collapse**: a hole in the carriageway. An irregular dark polygon covering roughly the middle third of the stretch and 60–80 % of the road width, a lighter broken rim, and 8–15 rubble chunks on and around the rim. It must not z-fight with the road surface at any camera distance used in play.
- **Roadworks**: a dug-up surface patch on the closed half (flat, darker than the road, inside the cones). Optional if the cones and barriers already read clearly; say which you chose and why.

All three follow terrain slope (see how `closureChunks` uses `groundAt` and `slopeAcross`).

### 3. Keep the street furniture out

Inside a shut stretch and within 2 m of its end blockades: no walking pedestrians, no scattered props. Roadworks: no scattered props on the obstacle positions. Find how `scatter.ts` and `CrowdSite.isFree` exclude areas today and extend that.

### 4. Check the ends

The end barricades come from `blockadeLayout`, designed for the map edge. Mid-street they are wider (wall to wall, across the pavements) and may sit on a slope. Look at them in the browser at 3 different events and fix what looks wrong (gaps at the building line, floating or sunk pieces, a sign facing the wrong way: the sign should face traffic approaching from outside the stretch at both ends).

### 5. Dev: look at any day

The dev camera page loads city JSON directly, not from the API. Add a `day=YYYY-MM-DD` URL parameter to it: when present it applies `applyCityEvents(city, pickCityEvents(city, day))` and passes the events to `CityView`. This is how you, the reviewer and the owner inspect a specific day.

## Budgets and look

- All event dressing in a city together: at most 10 draw calls on the phone profile, and at most 25,000 triangles in full London on the phone profile. Report measured draw calls and triangles per profile, with the measurement method.
- Target look: each event type is recognisable from a cab approaching at 60 km/h from 60 m away, in the default chase camera, at midday lighting. A protest reads as a crowd of people, not a blob; a collapse reads as a hole, not a shadow; roadworks read as roadworks.
- Colours come from the existing palette/material helpers used by the closure kit and pedestrians. No glow, no emissive.

## Verify in the browser

Use the dev camera page with `day=`. For London on 3 different days capture, for one protest, one collapse and one roadworks each: a shot from 60 m along the road in chase-camera framing, and a shot from 15 m. Also one phone-profile shot of each. Save them under your worktree in `docs/superpowers/ledger/briefs/daily-city-events-shots/` (commit them) and list the paths in the report. Look at each image yourself and fix what is wrong before reporting; say what you fixed.

The browser console must be clean (no errors or warnings from this code).

## Tests

- Dressing layout functions (pure, in the style of `closures.ts` tests): deterministic for the same event; figure count respects the caps per quality tier; every figure, rubble chunk and patch vertex lies inside the stretch polygon (between the ends, within the road width); placards only on the stated share.
- Keep-outs: a scatter candidate and a crowd spot inside a shut stretch are rejected; one just outside is accepted.
- Cone and barrier smashables: whatever table maps kinds to models covers every `SmashableKind` (a test that iterates the kinds), and breaking then restoring one flips its visibility the same way as a bin.
- Dev param: parsing `day` (valid, missing, malformed → ignored).

Do not test three.js internals, constants or pixel output.

After the tests pass, break each rule once (figure cap, inside-the-stretch, keep-out) and paste in the report which test went red.

## Fence

`client/src/render/**`, `client/src/dev/**`, the single `new CityView(` call site in `client/src/play/match.ts`, and `docs/superpowers/ledger/briefs/daily-city-events-shots/**`. Nothing in `shared/**` or `server/**`. No new model files: build the placard, hole and rubble procedurally like `render/models/people.ts` does.

## Done check

```
timeout 600 npx tsc -p shared --noEmit
timeout 600 npx tsc -p client --noEmit
timeout 600 npx eslint client
timeout 600 npx prettier --check client/src
timeout 600 npx vitest run --project client client/src/render/closures.test.ts <your new test files> client/src/render/scatter.test.ts client/src/dev
```

Then once: `timeout 900 npx vitest run --project client`. Some render tests time out when the machine is busy and also fail on the base SHA; if a file you did not touch fails, re-run that file alone and report both results.

## Report

```
SHA: <full sha>
Scoped tests: <command> → <result>
Measured: draw calls and triangles for event dressing, per profile, full London, and how measured
Shots: <paths>, and what you fixed after looking
Rule breaks: <rule → test that went red>
Choices: roadworks patch yes/no; how cone/barrier models are wired
Open questions: <none | list>
```
