# ps-visual: run the game and judge the persona with your eyes

Read `ps-common.md` in this directory first. You are the first to see this feature run. Everything so far was verified by tests only: no browser has rendered a persona figure, the atlas, a badge or the editor. Expect real bugs. Fix what you find (you own `client/src/` for this task); report what you could not fix.

## Read first

- The spec, sections "What the player sees", "Level of detail", "Anti-goals".
- `client/src/render/persona/` (kit, figure, pose, rivals, badge, stage, detail), `client/src/ui/personaEditor.ts` and `.css`, `client/src/ui/landingScreen.ts`, `client/src/render/garagePreview.ts`, `client/src/render/models/car.ts`, `client/src/render/worldView.ts`, `client/src/ui/hud.ts`, `client/src/ui/partyRoom.ts`.
- `docs/architecture/Local Setup.md` for how to run the stack. Known facts about this host: throwaway containers `taxiworld-dev-pg` (postgres on :5440, user/password/database `taxi`/`taxi`/`taxiworld`) and `taxiworld-dev-redis` (:6390) may already be up (`docker ps`); start them with `docker run` if not. Pass `DATABASE_URL` and `REDIS_URL` inline on the command line, never through a file. Ports 3000 and 5173 are often taken: pick free ones and state them. Start servers with your shell tool's background mode so you can stop them; stop them and close the browser when you finish. `tsx` needs the sandbox off.
- Browser: use the `agent-browser` CLI, ONE named session for the whole task, headless, closed at the end. Chained agent-browser calls need the sandbox off. Take screenshots into `$TMPDIR/ps-visual/` and LOOK at each (read the image) before judging.

## What to check, in this order

1. **Landing screen**: the persona card shows a badge (not empty, not black, head and shoulders framed, transparent background). The 3D preview shows the cab with the persona standing beside the driver's door, feet on the ground, facing the camera, not inside the car, correct scale against the door. Drive works without opening the editor.
2. **Editor**: opens; the stage shows the persona; drag turns it. Go through every tab: each body, each hair piece, hair colours, each face preset of eyes, mouth and nose (the face must visibly change), each top, bottom, shoes, each extra. For every piece: it appears, sits on the body (not floating, not swallowed), takes its colour, and looks right on BOTH bodies. Write a table of piece × body with ok / problem. A locked piece can be tried on; Done is disabled with the locked line; as a guest the button says `Sign up to unlock`. Register an account, give it coins the way the server tests or a dev route allow (or directly in the dev database), buy a piece, check the balance drops in the editor and in the garage, press Done, reload: the persona is still there. Check `PUT /api/persona` in the network log.
   - Layout at 1440×900, 1024×768 and a phone (390×844, touch): nothing clipped or overlapping, every button reachable, tab row usable, canvas keeps its aspect.
   - Keyboard: tab order, arrow keys on tabs, focus stays on the control after a click, Escape closes.
   - Console must be clean (no errors, no warnings from our code, no 404 for a model or texture).
3. **In the cab**: start a shift. The driver sits on the seat, hands at the wheel, head inside the roof, visible through the glass in the chase view; no limbs through the door or roof. Cockpit view hides the driver. Earn a tip (or trigger `celebrate` from the dev console) and see the fist pump. HUD badge top-left matches the persona.
4. **Detail levels**: bring the camera close to the own cab (the dev camera tools in `client/src/dev/` or the lobby) and confirm the face appears at `full` and is absent at `cab`, with no flicker at the boundary and no visible pop of the body. State the pixel heights at which you saw the switch.
5. **Rivals**: with bots in the world, rival cabs have drivers at the driver's seat, tinted differently, following the cab's lean; far cabs have none. Use `renderer.info.render.calls` from the dev console at 1 nearby rival and with many: report both numbers. Compare the frame time on the same view against `main` if you can run it side by side (same spot, same bot count); report both or say why not.
6. **Party room**: create a party in two browser contexts; each member row shows that member's badge.

## Rules

- Judge the stand-in art for placement, scale, colour and legibility, not for beauty: the pieces are placeholders until Tripo models arrive. A piece that reads as the wrong thing or sits wrong is a problem; plain looks are not.
- Fix code bugs in `client/src/`. Art problems (a piece's shape or fit) are NOT yours to fix: list them with the piece id, the body and a screenshot path.
- Every fix needs the done check below. Add a test for each bug whose cause lives in a pure module.
- Do not change thresholds, sizes or poses by guesswork: change, reload, screenshot, compare.

## Fence

`client/src/` only.

## Done check

```
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx tsc -p client --noEmit
timeout 900 env npm_config_cache=$TMPDIR/npm-cache npx vitest run --project client client/src/game client/src/play client/src/app client/src/net client/src/ui client/src/render/persona client/src/render/models client/src/render/worldView.test.ts client/src/render/cameraDirector.test.ts
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx eslint client
timeout 600 env npm_config_cache=$TMPDIR/npm-cache npx prettier --check client
```

## Report

The template from `ps-common.md`, then: bugs found and fixed (one line each, with the file), bugs left open, the piece × body table, the draw-call and frame-time numbers, the detail switch heights, and the absolute paths of the 8 to 12 screenshots that best show the result (landing, editor per tab type on both bodies, cab chase view, close-up, rivals, HUD, party room, phone layout). Servers stopped and browser closed: confirm.
