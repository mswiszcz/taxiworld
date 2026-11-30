# cf-camera — five camera views

First read `docs/superpowers/ledger/briefs/cf-common.md` (in your worktree) and follow it.

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/cf-camera`, base SHA given in your message.
- Ports: server 3122, client 5222. Browser session `cf-camera`.
- Fence: `client/src/render/{chaseCamera,cameraBoom,cameraMoments}.ts`, `client/src/input/*`, new camera files under `client/src/render/` or `client/src/game/`, wiring in `client/src/play/match.ts`, `client/src/render/worldView.ts` (own-cab visibility only), the HUD controls hint in `client/src/ui/*`, and their tests. Do not touch the car pose maths (pitch/roll/height in `worldView.ts` / `suspension.ts`): another worker changes that in parallel.

## Goal

Today there is one chase view (`client/src/render/chaseCamera.ts`). Add views the player cycles with one key:

1. **Close** — today's chase view, unchanged, the default.
2. **Far** — same behaviour, further back and higher (sees more road).
3. **Further** — a high wide view, further still; obstacle handling (`CameraBoom`) keeps working.
4. **Hood** — on the bonnet, looking forward along the car's heading; the car body below the bonnet line may show, nothing must clip the view.
5. **Cockpit** — behind the wheel, driver's eye height; hide or trim what would block the view (roof, own head/driver). The own cab must look normal again in other views.

Rules:

- Key `KeyC` cycles forward (add a `camera` action in `client/src/input/mapping.ts`, keyboard only; touch and gamepad unchanged unless a free gamepad button exists — say which). Works during a shift and while idle; not while a menu/typing field has focus (follow how other keys behave).
- The choice persists in `localStorage` (try/catch around every access; default Close).
- Hood and cockpit follow the car's pitch and roll from the rendered pose (they ride with the body), with mild smoothing; no FOV speed kick shake that makes it nauseating — keep a small FOV gain with speed. Respect `prefers-reduced-motion` like today.
- Camera moments (`cameraMoments.ts`: drop-off/ceremony shots) still work from any view and return to the chosen view afterwards.
- A short on-screen label ("Camera: Hood") for ~1.5 s when switching, styled like existing HUD toasts/callouts.

Tests: view cycling order and wrap, persistence (stored, missing, garbage value, storage throws), per-view placement maths (hood/cockpit relative to the car pose, far views behind and above), own-cab visibility toggling. Screenshots of all five views from the same spot.
