# cl-crowd — no mass waving, walking legs, dive out of the way

Read `docs/superpowers/ledger/briefs/cl-common.md` first. Task `crowd`, ports 3160/5260.

## Problem (user)

1. "Fix the population so they stop waving, every single one of them."
2. "Add walking animation to people."
3. "Make the people jump out of the way."

## Known (lead)

- `client/src/render/crowdMood.ts:59` `moodFor` returns `wave` for any ambient pedestrian within `WAVE_RADIUS` 22 m of the own cab. `:44` `customerCue` (customers hail) — keep customers hailing as today.
- `crowdMood.ts:48-98` scatter: fast cab, ahead, within a 3.2 m lateral band. `:123-159` `figurePose` (arm swing, hop, stride).
- Figures: `client/src/render/figures.ts` (one InstanceLayer per variant part: body, armLeft, armRight, whole), `client/src/render/models/people.ts` (nodes `ped{n}`, `_body`, `_arm_l`, `_arm_r` from `client/public/models/pedestrians.glb`; no leg nodes). Motion: `client/src/render/walkers.ts`. `worldView.ts:617-650 drawCrowd` applies reactions at near LOD (≤45 m).
- The seated passenger (`client/src/render/passengers.ts`) reuses the figure with legs hidden; it must keep working.
- Dogs: `client/src/render/fauna/fauna.ts:324` reacts to an owner waving; keep it consistent (no waving → no excitement trigger, or trigger off a different cue).

## What to do

1. Ambient pedestrians do not wave at the cab. Only customers (interested people) hail. Keep other moods (idle, chat, scatter) varied so the street is alive.
2. Walking legs: people who walk (and run when scattering) move their legs in step with their speed (stride frequency from ground speed, no foot sliding visible from the chase camera), arms counter-swing. Standing people stand still. Split legs from the body in code (derive the leg geometry from the existing mesh bounds, or add simple leg boxes in the figure's trouser colour and trim the body), no .glb edits, no image files. Keep it instanced and cheap; report instance/draw-call counts before/after for a busy street.
3. Dive out of the way: when a cab (own or other, or traffic) comes at a pedestrian fast enough to hit them within ~1.2 s, they jump sideways away from its path (a clear arcade leap: up and sideways, landing 2–4 m off the path, a short recovery), not just a walk-off. Customers dodge too and come back to their spot. Nobody is ever run over visually: test the worst case of a cab driving straight at a person at top speed.

## Tests (behaviour)

No wave for ambient people near the cab; customers still hail; stride phase advances with ground speed and is zero when standing; dodge triggers on a closing car and picks the side away from its path; no dodge for a car passing at distance or moving away. Break each rule once.

## Fence

`client/src/render/{crowdMood,walkers,figures,crowd}.ts`, `client/src/render/models/people.ts`, `client/src/render/passengers.ts` (only to keep it working), `client/src/render/fauna/fauna.ts` (wave trigger only), the `drawCrowd` hunk of `worldView.ts`, their tests, `docs/art/Vehicles and Characters.md` (crowd sections), `docs/art/Animals.md` (dog trigger).

Report per gm-common plus the draw-call numbers and screenshots: a street from the chase camera (nobody waving, people walking with legs), and a dodge sequence (3+ frames).
