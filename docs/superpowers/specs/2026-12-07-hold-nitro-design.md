# Hold-to-burn nitro

Date: 2026-12-07. Replaces the dash described in [[Game Rules#Nitro]].

## Intent

Today Shift fires a one-off speed kick that fades in under a second. To feel fast the player has to keep hammering Shift. The owner wants nitro that works as in Need for Speed: hold the key, the cab stays fast for as long as it is held, and the meter is earned back by driving with style.

## Goals

- Holding nitro gives sustained, smooth extra speed until release or an empty meter.
- Style driving (drift, close shave, air time, smash) is the main way to refill, with or without a passenger.
- Flame, blur and camera effects last for the whole burn.

## Non-goals

- No new audio assets. The existing whoosh plays when the burn starts.
- No bot nitro. Bots do not dash today and stay that way.
- No new wire field for other cabs' boost state. Remote cabs keep today's speed-based effects.
- Turbo Tea (the item) is untouched.
- No gamepad-specific work beyond keeping the existing button mapping compiling ([[no-gamepad-audience]]).

## Anti-goals

- Pulsing or stuttering speed while held. This is the feel being removed.
- A meter that refills fast enough by waiting that style does not matter.
- Flicker at an empty meter (burn on, off, on each tick as the trickle refills it).

## Approaches

1. **Sustained thrust (picked).** While held, extra acceleration and a higher speed cap; the meter drains per second. Smooth, and the player chooses the burn length.
2. Auto-repeat the existing dash while held. Smallest change, but speed arrives in pulses, which is the complaint.
3. Extra acceleration without a higher cap. Nothing is felt at top speed, where nitro matters most.

The owner picked 1.

## Design

### Physics (`shared/src/physics.ts`)

Runs identically on the server and in client prediction.

- `CarState.dashCooldown` is removed. `CarState.boosting: boolean` is added.
- `DriveInput.dash` becomes `DriveInput.nitro`: a level (held or not), no longer an edge.
- A burn starts when `nitro` is held, the cab is grounded, forward speed is ≥ 0, throttle is ≥ 0 and the meter is at least `NITRO.igniteMin`. It ends on release, on braking (throttle < 0) or when the meter reaches 0. After it ends it needs `igniteMin` again. This prevents flicker at empty.
- While boosting and grounded:
  - forward speed gains `spec.nitroThrust` m/s², with or without throttle, and with the handbrake;
  - the top speed is the existing hard ceiling, `max(slope cap, maxSpeed) × MAX_OVERSPEED` (1.25), the same ceiling the dash has today. Thrust is clamped there and the overspeed decay is not applied during the burn. Nothing can exceed today's maximum speed, so the speedometer dial and crowd-dodge range still hold;
  - the meter drains `1 / NITRO.burnSeconds` per second and passive refill is paused.
- In the air `boosting` stays true (kerbs and crests cause short flights, and a new onset on every landing would pulse). There is no thrust and no drain until the cab lands.
- A spin effect suppresses nitro the same way it overrides throttle.
- On release the existing overspeed decay brings speed back to the normal cap.
- The dash cooldown and `DASH_COOLDOWN` are deleted.

Starting constants, to be tuned by driving:

| Constant         | Value | Meaning                                  |
| ---------------- | ----- | ---------------------------------------- |
| `burnSeconds`    | 4     | Full meter lasts 4 s of continuous burn  |
| `igniteMin`      | 0.1   | Meter needed to start a burn             |
| `regenPerSecond` | 1/60  | Passive refill: full in 60 s (was 20 s)  |
| `styleRefill`    | 0.15  | Refill per style event (was `tipRefill`) |

`dashCost` is removed.

### Car stat

`CarSpec.dashImpulse` is renamed `nitroThrust` (m/s²) everywhere: roster, tuning (`TunableStat`, `performanceIndex`), tests, docs. The per-car numbers are kept as starting values, so cars and parts keep their relative strength. The builder retunes one global scale if the starter cab does not reach its boosted cap from top speed in roughly 1.5 s.

### Refill (`server/src/game/tips.ts`, `simulation.ts`)

- The tip tracker reports style events (drift, close shave, air time) whether or not a fare is aboard. The simulation refills `styleRefill` for each event, and pays the tip only when a paying fare is aboard, as today.
- Smash refills without a fare too.
- A Nervous passenger still pays no tips and builds no combo, but style now refills nitro.
- Shortcut stays tied to a fare (it is claimed per fare) and refills as today.
- Poach refills, as the code already does. [[Game Rules#Nitro]] says it does not; the doc is corrected to match. The Tourist sight tip does not refill, as today.
- A style event without a paying fare refills nitro and does nothing else: no money, no combo, no tip stats, no mission or challenge progress.
- Combo rules are unchanged and apply only to paid tips.

### Protocol (`shared/src/protocol.ts`)

- Input message: `dash` → `nitro` (boolean, held state).
- `self.nitro` stays and `self.boosting` is added, so the owner's prediction reconciles the burn state with the server (a server-side refill near empty could otherwise leave the two disagreeing). No snapshot change for other cabs.
- The input queue's rule that keeps a dropped dash press, and the simulation's reset of `dash` after a step, exist for the edge trigger and are removed.

### Client

- **Input:** the dash `EdgeTrigger` in `client/src/input/mapping.ts` is removed; the sampler sends the held state. Shift stays the key. The touch button is relabelled "Nitro" and works by holding.
- **Gauge (`client/src/game/nitro.ts`):** one continuous level instead of three charges. `ready` means a burn can start or is running. The refill pulse stays.
- **HUD:** one continuous bar. Low state when not `ready`. Screen-reader text gives the percentage, updated in coarse steps so it does not announce every frame.
- **Effects (`CabFxTracker`, `cabFeel`):** driven by `boosting` from the predicted car state. `boost` is true for the whole burn; onset and the whoosh fire on its rising edge. The fixed-length boost tail tied to the cooldown jump is removed. Flame, speed lines, trail reach, boost tint and blur follow `boost`. Reduced-motion handling is unchanged.
- **Driving school, dev camera scripts, how-to-play:** updated to the hold wording and the new state field. The Bridge Jump rule stays: two stars at full throttle, three only with nitro, on every car (`shared/src/schoolLessons.test.ts`). Its thresholds and the expert drivers are retuned for a held burn.

### Docs

[[Game Rules#Nitro]] rewritten; passenger-type lines about nitro refill corrected; [[Protocol]] input field; [[Game Design Document]] Dash rows; [[Client]] and [[Game Feel]] where they describe the dash.

## Tests

- Physics: holding sustains speed above the normal cap; drain rate; stops at empty; needs `igniteMin` to restart; no drain or thrust in the air; no burn in reverse; passive refill paused while burning.
- Tips/simulation: style events refill without a fare and with a Nervous passenger; no money is paid in those cases; smash refills without a fare.
- Input: held state is sent every tick; release stops it.
- Gauge, HUD view and effect tracker: continuous level, `ready`, boost for the whole burn, single onset.
- Existing dash tests are replaced, not kept beside the new ones.

## Verification

`npm run remote:gate` on the merge result with current `main`, then a drive on the remote box: hold Shift on a straight, release, burn to empty, refill by close shaves with an empty cab ([[verify-from-cab]]).

## Left to the builder

- The exact thrust scale.
- Naming of internal helpers and CSS for the single bar.
- How coarse the screen-reader steps are.

## As built

Only where the code differs from or adds to the design above.

- **Burn ceiling.** Burn ceiling is `maxSpeed × 1.25` on every slope; the design's `max(slope cap, maxSpeed) × 1.25` would have allowed 1.56 × downhill.
- A burn no longer ends when forward speed goes negative: wall bounces made it flicker. Only release, braking or an empty meter end it.
- **Thrust scale.** Each car's `nitroThrust` is its old `dashImpulse` × 0.8, for example 12 → 9.6 and 14 → 11.2 (`shared/src/roster.ts`; old values in `git show 61087f5a:shared/src/roster.ts`). The target was for the starter cab to reach its ceiling from top speed in 0.8 to 1.2 s. A builder run measured 0.90 s. That measurement is not in the code.
- **Lesson thresholds.** Three Fares: 3 stars at 36.75 s (was 37). Bridge Jump: 3 stars at 34.85 m (was 40). `shared/src/schoolLessons.ts`.
- **Smash cooldown.** A smash refills at most once per `SMASH_REFILL_COOLDOWN_SECONDS` = 1 s per cab (`server/src/game/simulation.ts`). Added after review.
- **No re-ignition inside the fade.** `CabFxTracker` (`client/src/render/vfx/cabFx.ts`) raises no onset and no whoosh for a burn that resumes within `AFTERGLOW_SECONDS` = 0.3 s of release. Physics has no such rule: thrust and drain apply as normal, so the rule only affects effects.
- **Locked input.** In a match, input that is locked (round held, modal, ad break or input lock) sends `nitro: false` (`lockedInput` in `client/src/input/mapping.ts`, used in `client/src/play/match.ts`).
- **Effect fade-out.** Speed trails, speed lines and the flame's reach fade over 0.3 s after release (`afterglow`). The flame falls over 0.25 s (`BoostEnvelope`). The colour grade rises in 0.2 s and falls in 1 s ([[UI and VFX#Lighting and post]]).
- **Rename.** `tipRefill` is now `styleRefill` (`NITRO.styleRefill`).
- **Tap on touch.** A touch tap is latched for one sample (`TouchPad`, `tapped`), so a tap lights a burn for one tick.
- **Late input.** While the server waits for input, the last input's `nitro` flag still applies, so a held burn keeps draining during the wait (`server/src/game/simulation.ts`, `drive`). See [[Server#Input queue]].
