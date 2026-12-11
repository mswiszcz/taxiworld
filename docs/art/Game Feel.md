---
title: Game Feel
tags:
  - art
  - ui
  - audio
  - client
---

# Game Feel

Presentation layer that makes a shift feel like an arcade run: the cab body on springs, the start ceremony, pickup and drop-off moments, the results card, the loading screen and the audio. Targets the GO!, PICK UP and drop-off panels of `docs/gdd/reference/storyboard.png`. Wiring lives in [[Client]]; HUD and VFX basics in [[UI and VFX]].

> [!info] Rules of thumb
> Nothing here touches gameplay or the server clock. Input is held back for at most 1.2 s (first shift only). Everything respects `prefers-reduced-motion` and the quality profile.

## Modules

| Module                    | Kind | Role                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | ---- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `render/suspension.ts`    | pure | `Spring` (semi-implicit, sub-stepped) and `BodyDynamics`: pose samples → roll, pitch, heave, squash                                                                                                                                                                                                                          |
| `game/ceremony.ts`        | pure | Countdown plan and frame, swoop path, camera punch envelope                                                                                                                                                                                                                                                                  |
| `game/presentation.ts`    | pure | `countUp`, `fareQuote`, `dropoffBreakdown`, `CalloutQueue`, results reveal schedule                                                                                                                                                                                                                                          |
| `game/speech.ts`          | pure | Story-driven & punny speech line pools (`SPEECH_LINES`), destination-dependent `LANDMARK_SPEECH` across all 50 London landmarks, plus `POWER_SPEECH`, `CHAOS_ORB_SPEECH`, `CHAOS_CLAIM_SPEECH` and `REACTION_SPEECH` for passenger and driver reaction bubbles; `SpeechPicker` (no back-to-back repeats), `hailShown` rhythm |
| `audio/gearbox.ts`        | pure | Five-gear engine pitch with hysteresis and throttle load                                                                                                                                                                                                                                                                     |
| `audio/musicDirector.ts`  | pure | Music scene roles, song choice, panic hysteresis and the reactive mix envelope ([[Client#Music]])                                                                                                                                                                                                                            |
| `play/impact.ts`          | pure | Impact strength from speed, the camera jolt vector and the cooldown between impacts ([[#Collisions]])                                                                                                                                                                                                                        |
| `render/cameraMoments.ts` | glue | Intro swoop and punch-in applied **after** `CameraDirector.update` (the chase camera itself is untouched)                                                                                                                                                                                                                    |
| `play/presentation.ts`    | glue | `Presentation`: owns ceremony, callouts, speech bubbles (forwarding `landmarkId`), camera moments and sound cues for `Match` (`SoloRun` wires `Chatter` directly)                                                                                                                                                            |
| `ui/callouts.ts`          | glue | Countdown beats, the drop-off tally and mission callouts, `aria-live` announcer (also used for the pickup line)                                                                                                                                                                                                              |
| `ui/speechBubbles.ts`     | glue | World-anchored DOM bubbles (projected each frame)                                                                                                                                                                                                                                                                            |
| `ui/resultsCard.ts`       | glue | Staged results card                                                                                                                                                                                                                                                                                                          |
| `ui/loadingScreen.ts`     | glue | Logo, London card, progress bar, rotating tips                                                                                                                                                                                                                                                                               |
| `audio/sound.ts`          | glue | Cue voices (engine, screech, impacts, UI) on the engine's buses, with ducking of the music bus                                                                                                                                                                                                                               |

## Cab body dynamics

`BodyDynamics` turns what the renderer already has (forward speed, heading, height, airborne, drifting, boosting) into a bouncy, cartoony body pose. It differentiates only when the pose actually changes (the predictor steps at 30 Hz, the screen at 60+), smooths the accelerations, then drives softer, slightly underdamped springs (`CAB_BODY`, `ROLL_SPRING`, `PITCH_SPRING`, `HEAVE_SPRING`).

| Channel | Source                                            | Look                                                                                                        |
| ------- | ------------------------------------------------- | ----------------------------------------------------------------------------------------------------------- |
| Roll    | lateral acceleration (speed × yaw rate)           | leans out of turns, extra 0.07 rad drifting                                                                 |
| Pitch   | longitudinal acceleration + sustained boost squat | squats on throttle/nitro (`+0.055 rad` sustained), dives on brakes                                          |
| Wheelie | ballistic `punch("boost")` rear-axle hop          | front tyres pop off the road on nitro ignition, then drop back into a spongey heave/squash touchdown bounce |
| Heave   | vertical acceleration; landing & wheelie bounce   | bounces over kerbs, slope changes, and nitro wheelie touchdowns                                             |
| Squash  | heave compression                                 | squash-and-stretch on landings and wheelie touchdowns                                                       |

Teleports (respawn, splash, reconciliation snaps) are ignored: a jump of more than 3 m or 1.2 rad in one sample resets the history.

`buildCar` moves everything except wheels and steering pivots onto a `chassis` group pivoting 0.55 m above the ground, so wheels stay planted while the body moves, while `model` itself pivots around the rear axle (`axles.rear`) for the nitro wheelie hop (`WHEELIE_SCALE[carId]`, from `0.6×` on `limo` up to `1.25×` on `tuktuk`). The own cab also gets:

- **Steering** smoothed at rate 10/s (keyboard steering no longer snaps).
- **Wheel blur**: a translucent motion-blur disc per wheel fades in from 16 to 30 rad/s; above 55 % the rim and hub meshes hide.
- **Lights**: headlights emissive 2.4 (bloom), tail lights 0.6 running / 3 braking, additive halos on all four (the shared `LampHalos` layer, see [[UI and VFX#Lamp halos]]), white reverse lights when reversing.

Remote cabs stay one instanced draw per batch; `WorldView` keeps a `BodyDynamics` per remote cab and pushes a leaning instance matrix (roll, pitch, heave, squash). No wheel or light animation for them.

## Shift start ceremony

```mermaid
gantt
  dateFormat X
  axisFormat %Ls
  section First shift
  Swoop (crane drop to chase cam) :0, 1500
  3 · 2 · 1 (input held)         :0, 1200
  GO!                            :1200, 1950
  section Next shift
  Swoop                          :0, 900
  GO! (no hold)                  :0, 750
```

- Triggered when `self.onShift` turns true (join or `startShift`), not on a resumed session.
- **First shift**: full 3 · 2 · 1 · GO! at 0.4 s per beat; throttle and steering are zeroed until GO! (1.2 s). The server clock runs regardless, so the hold stays short.
- **Next shifts**: only GO! with a shorter swoop and no hold. The player just pressed Enter and wants to drive; the swoop still helps orientation at the fresh spawn.
- **Swoop**: starts 24 m above the cab (a crane shot, safe in narrow streets), orbits from beside to behind and ends on the Close chase pose (9 m behind, 3.2 m up, `CHASE_FRAMINGS.close`). It hands over to the chase camera between 55 % and 80 % of its length, so the first shift's GO! (at 80 %) starts on the gameplay framing.
- Beeps on 3 · 2 · 1, a bright chord on GO!.

## Shift-end podium flyover & results

- In public London play with a podium, `shiftOver` launches a street-following drone flyover (`createPodiumStreetFlight` in `game/podiumFlight.ts`) from the player's live camera to the Westminster podium (`WESTMINSTER_PODIUM_POS = [2, -598]` facing Big Ben):
  - **First-second low left-side pass (`PASS_HOLD_SECONDS = 1.0 s`)**: the drone starts just above the coasting cab's speed (`carSpeed + 5.2 m/s`, clamped `8–42 m/s`), drops low (`1.6 m` above ground — door/roof level, not above the cab), glides `3.4 m` to the cab's left flank while holding camera gaze across the cab with zero flight FX so the player clearly sees their cab passed on the left.
  - **Street acceleration & arrival**: after clearing the front-left nose (~1 s), `droneAccelEase` ramps smoothly up to `200–900 m/s` at `5.4 m` street height with FOV boost, radial blur and speed lines, then decelerates along a power curve (`2.4`) into Westminster without a target snap.
  - **Westminster keepouts (`podiumKeepouts` in `game/podiumLayout.ts`)**: reserves the podium deck/drift area (`[2, -598]`, `r = 17 m`), camera/portrait corridor (`[-10.5, -599.6]`, `r = 12 m`) and Big Ben sightline (`[24, -594.5]`, `r = 11 m`) across `placeStreetLife`, baked city packs (`CITY_PACK_VERSION = 13`), runtime `CityView` street/lamp/ad-slot filtering, and London mapgen `excludeAdSlots`.
- Fallback non-podium runs use `driftStopInput` (`game/shiftEnd.ts`), sweeping low to a hero framing of the cab; with `prefers-reduced-motion`, the camera cuts directly to the podium/results frame.

## Chase camera roll

Close, Far and Further lean with the cab's lateral acceleration (the suspension's smoothed forward speed × yaw rate, so the lean is the same at any frame rate): 0.004 rad per m/s², capped at 3°, faded in between 4 and 10 m/s so walking pace does not jitter, and spring-smoothed (stiffness 40, damping 10). The camera rolls with the body, so the horizon tilts against the turn. The roll is zero when airborne, when reversing and with reduced motion. Hood and Cockpit are mounted and do not roll. The rule is `chaseRollTarget` in `render/chaseCamera.ts`.

## Boost onset kick

On the frame a nitro burn ignites from a fresh press or Turbo Tea starts (`CabFx.onset`), `CabFeel` calls the chase camera's existing `kick(1, 0.35)` (`ChaseCamera.kick` clamps both inputs to `[0, 1]`). The kick is momentary: it adds up to 11° (`KICK_FOV`) and decays at 3.5/s (`KICK_DECAY`), on top of the speed FOV range, settling back within a second. A burn that resumes within 0.3 s of release does not ignite again, so it does not kick. Close passes never jump the camera or hop the body: `CabFeel.closeShave` plays only its golden spark/trail VFX (no body punch), `bashShove` applies no extra boost-onset camera kick, and nitro ignitions triggered by a mid-hold refill or within 0.6 s of a Close Shave suppress the boost-onset camera kick and punch (Turbo Tea onset still kicks). With reduced motion there is no kick at all: `ChaseCamera.kick` ignores the call, field of view and shake both. The rest of the onset ([[UI and VFX#Boost onset]]) fires on the same frame.

## Slipstream drafting & Slingshot

Tailgating inside a moving cab's wake (`SlipstreamCone` in `render/vfx/slipstreamCone.ts`) projects an additive cyan-to-gold wind-tunnel cone from the leader's tail to the trailing cab's nose while a dual-oscillator filtered turbine hum (`Sound.driveSlipstream`) sweeps upward in pitch with charge, paired with the `.hud-slipstream` gauge above the speedometer. Launching into Slingshot (`CabEffects.slingshotBurst` + `Sound.slingshot`) fires a cyan-gold shock ring, star/halo flash, nose Mach-sheath, supersonic noise sweep + rising fifth chime, `SLINGSHOT!` comic word, `0.85` camera FOV kick, and boost chassis punch.

## Collisions

The own cab's collisions are heard and felt, not only read. `CabFeel` (`play/cabFeel.ts`) drives all of it from the predicted cab, so nothing waits for the server; the rules and numbers live in `play/impact.ts`.

| Impact               | Trigger (unchanged thresholds)                                                                                                                                                         | Impact speed                                                                     | Full strength at | Feedback                                                                                                                                                                                          |
| -------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------- | ---------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Wall                 | `WallWatch`: first touch of a wall at 7 m/s or more                                                                                                                                    | the velocity the wall took away in that tick, never more than the speed going in | 25 m/s           | clang, camera shake and jolt; CLANG! and the scrape sparks as before                                                                                                                              |
| Car                  | `BumpWatch` for cabs and traffic; the own cab against traffic from the predictor's contacts, one per touching episode (`TrafficHits`, `trafficBump`). A touch closing at 3 m/s or more | the closing speed                                                                | 18 m/s           | thump, camera shake and jolt, 18 sparks at the contact point, hit word                                                                                                                            |
| Bash / Yoink / Clash | `poach`, `bashShove`, `tourSpill`, `bash`, and `bashClash` server events (`CabEffects.bashLunge`, `bashImpact`, `bashClash`)                                                           | –                                                                                | always heavy     | 35–45 ms hitstop, chassis impact punch, bump + slam sound (plus blip threat warning on incoming target), heavy camera kick + directional jolt, sparks & shock ring (`CLASH!` word on mutual bash) |
| Splash               | `SplashWatch`: the cab goes under                                                                                                                                                      | the speed going in                                                               | 30 m/s           | splash sound only (the cab respawns, so the camera is left alone)                                                                                                                                 |
| Spin-out             | the server's `spun` event for the own cab                                                                                                                                              | none                                                                             | always full      | spin-out sound only                                                                                                                                                                               |

- **Strength** (`impactStrength`): `0.3 + 0.7 × min(1, speed / full speed)`, so the lightest counted touch is still heard and a glancing wall touch at high speed stays soft. It scales the sound's level and brightness, the shake and the jolt.
- **Shake**: `kick(0, 0.6 × strength)`, the same decaying jitter a prop smash uses (up to 0.18 m at shake 1, decay 6/s).
- **Jolt** (`ChaseCamera.jolt`, `impactJolt`): the whole view (camera and look-at point) is shoved up to 0.5 m × strength straight away from the contact and eases back at 9/s, so it is gone in about half a second. For a wall the direction is the bounce, the velocity change over the tick; for a car it runs from the contact point to the cab. A newer jolt replaces the one in flight. Mounted views and the car shot ignore it, like kicks.
- **Cooldown** (`ImpactCooldown`): wall and car impacts share one cooldown of 0.25 s. An impact inside it plays no sound, shake, jolt or car sparks; it does not extend the cooldown. The watches already report a contact once, so scraping along a wall is one clang, and the cooldown covers a cab chattering on and off a wall or a pile-up of traffic. The own cab's traffic bumps come once per touching episode (`TrafficHits`), so a cab resting on a car bumps once. Splash and spin-out are single events and skip the cooldown.
- **Sparks**: a car impact calls `CabEffects.clash`, which uses the wall scrape's spark pool and asks the effect director first ([[UI and VFX#Effect budget]]).
- **Reduced motion**: sounds play; there is no shake and no jolt.

Remote cabs get no impact sound or camera feedback; their bumps still show a hit word.

## Pickup and drop-off moments

| Moment   | Callout                                                                                            | World                                                                                          | Camera                           | Sound                 |
| -------- | -------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------- | -------------------------------- | --------------------- |
| Pickup   | HUD shout "PICK UP!" + fare quote (`5 + distance × 0.02`) + destination + `aria-live` announcement | sparkles, door swing                                                                           | punch-in (FOV −10 %, dolly 12 %) | horn, music ducks     |
| Drop-off | HUD shout + HUD rating stamp, rows Fare / Style tips / Time bonus / Total counting up, 3 s         | coins + confetti (more on Speedy), crowd cheer with star pops ([[UI and VFX#Secondary beats]]) | punch-in                         | ka-ching, music ducks |

`CalloutQueue`: a higher priority callout (drop-off) interrupts, equal ones queue (max 2 waiting). Style tips come from the last snapshot's `fare.tips`. Every callout is also announced through an `aria-live="assertive"` region, and so is the pickup, which has no callout any more.

On desktop the drop-off panel sits right of the cab (storyboard panel 9); on touch it is centred and scaled.

### Clock bonus

When the own cab's `dropoff` event carries a `timeBonus` above zero, the shift clock shows the gain (`Hud.gainTime`, called by `Match`). The event is the server's own record of the seconds it added, so nothing is guessed from the clock jumping. A shared party clock and the last fare at 0:00 carry no bonus and show nothing.

| Piece | Look                                                                                                                                                                                                                                |
| ----- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Punch | the clock digits start at 1.3 × and green (`--go`) and settle over 0.45 s on the overshoot curve `cubic-bezier(0.2, 1.6, 0.4, 1)`, scaling from their left edge; the green holds for the first 60 %                                 |
| Chip  | "+7.5s" or "+3s" (`clockBonusLabel`, rounded to a tenth) in green beside the Time label, 13 px, 1.6 s: pops in over the first 12 %, holds, then fades and lifts 4 px over the last quarter. A new bonus replaces the chip in flight |

The red pulse under 10 s animates the panel's opacity and the punch animates the digits' scale and colour, so both run together; the digits go back to red when the punch ends. With reduced motion the digits do not move or change colour, and the chip shows still for the same 1.6 s. The chip is hidden from screen readers: the drop-off tally already announces the time bonus.

### Speech bubbles

World-anchored DOM bubbles with original, London-flavoured lines (no passenger name prefix inside bubbles). Passenger lines use warm yellow (`tone-rider`), kerbside hails use cream (`tone-hail`), and cab driver callouts use sky-ice (`tone-driver`):

| Pool       | Speaker          | When                                                                                                                                                                       | Lines (sample)                                                                        |
| ---------- | ---------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| `hail`     | Waiting customer | the customer the arrow points at, within 90 m, 2.6 s every 4.5 s                                                                                                           | "TAXI!", "Hurry, my hamster needs to eat!"                                            |
| `board`    | Passenger        | beside the cab as the passenger boards (destination-specific `LANDMARK_SPEECH` when available)                                                                             | "Big Ben! Gotta beat the next bongs!", "Step on it, guv!"                             |
| `thanks`   | Passenger        | beside the cab as the drop-off callout fades                                                                                                                               | "Cheers! My hamster sends his regards!", "Ta very much!"                              |
| `power`    | Driver / Rider   | activating any of the 12 powers (driver when empty; alternates passenger reaction / driver quip)                                                                           | "Cleared for takeoff!", "Did we just turn into a bus?!"                               |
| `chaosOrb` | Driver / Rider   | claiming or activating any of the 5 Chaos Orbs (driver hypes own claim; rider/driver react live)                                                                           | "Hyper London! Double speed — eyes forward!", "WHOA! Why is London in fast-forward?!" |
| `reaction` | Passenger/Driver | driving stunts (air, close shave, drift, shortcut, pinball), Nervous scares, Tourist sights, spins, splashes and poaches (5.5 s cooldown; never interrupts active bubbles) | "Too close! My eyebrows are gone!", "I can see my house from here!"                   |

## Coins

Server rules in [[Game Rules#Coins]]; the client side lives in `play/coinRun.ts` (glue), `render/coinView.ts` and `game/coinPrediction.ts` (pure).

| Piece      | Look and feel                                                                                                                                                                                                                                                                                       |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Coin       | 1.24 m bevelled gold lathe coin (16 segments, 192 triangles): a rim with emissive 2.2 so it catches the high-threshold bloom, and an embossed "£" on both faces; spins at 3.2 rad/s and bobs 0.12 m, phase-shifted along the trail. About one coin in six carries a star glint ([[UI and VFX#VFX]]) |
| Ring       | the same coins on a 1.6 m ring inside a visual-only hoop of 2.42 m (a 0.16 m tube with 12 glowing bulbs), facing along the road or ramp, drawn while any coin of it is left                                                                                                                         |
| Collect    | coin sprite flips up, 9 gold sparks, a world-anchored "+£0.20" popup (0.9 s, rises 1.6 m, fades from 55 %), two-note square "ding" whose pitch rises 6 % per coin in a quick streak (≤ 1.2 s apart, capped at 8 steps)                                                                              |
| Rivals     | 8 pale-gold sparks where a nearby cab took a coin                                                                                                                                                                                                                                                   |
| Bonus      | TRAIL BONUS tip panel (+£1.00), a green popup over the group, rising four-note arpeggio, music ducks 0.6 s                                                                                                                                                                                          |
| Money tick | the HUD money climbs to the new amount (10 /s exponential, at least £2/s) in taxi yellow and 12 % larger while it is still counting; drops (new shift) snap at once                                                                                                                                 |

### Prediction

The own cab collects visually before the server answers: every frame, `CoinRun.predict` runs the shared `coinInReach` test on the predicted car against present coins and hides a hit coin at once (pop, ding and popup immediately). `CoinPrediction` then:

- keeps the coin hidden when the `coin` event confirms it (no second pop), until a snapshot drops it or 2 s pass;
- shows it again if no confirmation came within **0.5 s** (`CONFIRM_SECONDS`) and the snapshot still has it, and refuses to guess that coin again for 1 s so it does not flicker;
- treats an unpredicted `coin` event for the own cab as a late confirm: hide it and play the effects then.

Events are sent before the snapshot of the same tick, so a confirmation never arrives after the snapshot that removes the coin.

## Shattering street props

Trees, lamp posts, phone boxes, post boxes, benches, bus stops and planters (the ~5,100 street-life props) shatter when any cab drives into them: your own (predicted pose), remote cabs (interpolated) and traffic. It is **purely cosmetic and local**: no server message, no physics, no money. The server's smashables (stall, bin, bollard) keep their own server-driven break and Smash tip; scatter never places props within 1.5 m of them, so the two never overlap.

| Step    | Rule                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| ------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Hit     | `PropGrid` (8 m spatial grid): centre distance < 0.75 × cab radius + the prop's trunk/body radius (`PROP_BODIES`: tree 0.45–0.6, lamp 0.3, phone box 0.65, bench 0.9, bus stop 1.4 m), unless the cab flies higher than the prop                                                                                                                                                                                                                                                                         |
| Hide    | the `BatchedMesh` instance is hidden (`StreetLife.setBroken`), combined with the distance cull                                                                                                                                                                                                                                                                                                                                                                                                           |
| Chunks  | `shatterChunks`: 12–28 low-poly chunks per prop × quality `vfx`, at least 4, coloured and placed by part (leaves high and green, trunk low and brown; lamp glass glow + black iron + gold; phone box red panels + glass), thrown up 3–8 m/s, outwards 2–6 m/s and along the cab's velocity (0.6–1.4 × its speed, capped at 50 m/s)                                                                                                                                                                       |
| Physics | `ChunkPool` in its `rock` shape, the pool `CabEffects.debris` that landings also use: one `InstancedMesh` of dodecahedra, gravity 20 m/s², air drag 0.6 /s, bounce 0.35 on the prop's ground height, friction 0.7, tumbling spin; 1.6–2.4 s life, shrinking over the last 0.4 s; capacity `fxPools.debris` (49 / 20 / 14), shared and arbitrated by the effect director ([[UI and VFX#Effect budget]]), the least-lived chunk recycled when full. Ad-slot shards use their own 128 × `vfx` pool of boxes |
| Feel    | dust puff (`CabEffects.debrisPuff`) carried at the cab's velocity; own cab: crunch (wood thunk, glass tinkle or metal clank), camera shake 0.3 and a comic hit word ([[UI and VFX#Hit words]]); others within 60 m: the crunch at 35 %                                                                                                                                                                                                                                                                   |
| Regrow  | after **45 s** the prop scales back in over 0.6 s with an ease-out-back overshoot (`ShatterClock`, `growScale`)                                                                                                                                                                                                                                                                                                                                                                                          |

### Crash momentum

Every crash effect starts with the velocity of what hit, so at speed the debris travels on with the crash, slows, and falls in front of the chase camera. Before, it was thrown from a standstill and a cab at 40 m/s left it behind the camera at once.

| Effect                         | Carried velocity                                                                                                                                                                                                                                                                                                                                                     | Drag                                  |
| ------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------- |
| Prop and ad-slot debris points | nearest smasher's (`debrisBurst`, `crashCarry`); spread grows to 30 % of its speed (at least the old 7–13 m/s)                                                                                                                                                                                                                                                       | 1 /s (`CRASH_DRAG`)                   |
| Dust puffs (`debrisPuff`)      | the same smasher's                                                                                                                                                                                                                                                                                                                                                   | puff drag 1.8 /s                      |
| Prop and ad-slot chunks        | 0.6–1.4 × the smasher's speed along its heading                                                                                                                                                                                                                                                                                                                      | 0.6 /s in the air, friction on bounce |
| Wall scrape sparks             | the cab's velocity along the wall (the part into the wall is dropped); they start at the front corner on the wall's side (`cabFeel` passes the wall normal from the bounce), bounce off the wall instead of into it, rise 4–8 m/s, live 0.6–0.9 s and are 3× thicker and 1.5× longer than other sparks, so at 40 m/s they show for about 0.6 s from the chase camera | 1.5 /s (all streaks)                  |
| Car impact sparks              | the mean of both bodies (`Bump.vx/vy`; against traffic, the cab and the traffic car's knocked velocity)                                                                                                                                                                                                                                                              | 1.5 /s (all streaks)                  |

A still smasher gives no carry and the burst is the same as before. Counts are unchanged, so the phone and low budgets are too.

Hits are tested once per rendered frame for every cab in the interest radius; a cab moving 30 m/s at 60 fps advances 0.5 m per frame, well inside the smallest reach. The game feeds the chunk pools `Math.random`, so two clients see the same prop break but not the same debris; the dev camera stages feed a seeded generator so captures repeat.

## Results card

Staged reveal (`RESULTS_STAGES`): money counts up from 0.35 s with ticks, fares and poaches follow, the licence grade slams in at 1.85 s with a flash ring and the spinning ray burst, rank at 2.25 s. The end-round screen uses the **Trophy Polaroid Stage** layout: a top-center `#2 / #1 / #3` podium & dynamic callout band, up to two large tilted shift-snapshot Polaroids (`640×360` clean captures with click-to-zoom lightbox + shutter flash) flanking the open Westminster 3D podium view, the Licence Grade medallion slammed onto the left Polaroid (or docked beside the score when no photos were captured), and a warm-asphalt bottom arcade dock topped by a two-row yellow-and-black taxi cab checkerboard rail. Buttons are live from the start (Enter works immediately), once the flyover/car shot has landed ([[#Shift-end podium flyover & results]]); Enter is ignored during the flight. Screen readers get a one-line summary. With reduced motion everything shows at once. Standalone design prototypes live in `client/dev/podium-proto-1-tabloid.html`, `client/dev/podium-proto-2-polaroids.html`, and `client/dev/podium-proto-3-postcard.html`, and the live component preview harness lives in `client/dev/results-preview.html`.

## Loading screen

Logo, London world card, status line, striped progress bar and a tip rotating every 3.2 s. Progress is coarse and honest: 6 % at start, +28 % as each of city JSON, city models and the model library resolves, 90 % while the city geometry builds (one painted frame before the synchronous build), 94 % while shaders warm, 98 % with the connection status while it waits for the first snapshot. The screen stays over the game view (`.game > .loading`) until the player can drive: in a match until the road graph is built, the own cab is drivable (first snapshot after `welcome`) and two more frames have painted (`Match.reveal`); in the driving school until the lesson has begun and two frames have painted. If the socket closes for good while it waits, the screen shows "Lost the dispatcher" and a back button. `platform.loadingStop()` runs at the reveal, and gameplay is not reported as started while the screen is up.

## Audio

Cues are procedural WebAudio. The music is recorded clips, see [[Client#Music]]. `master → compressor → destination`, with a music bus at 0.35 that ducks to 35 % under horn, ka-ching, GO! and the grade slam.

| Sound        | Recipe                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| ------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Engine       | saw + square (octave) through a resonant low-pass; pitch from `Gearbox` (5 gears, hysteresis 0.04), cutoff and level from rpm and throttle; a short pop on upshifts; free-revs in the air                                                                                                                                                                                                                                                                                                                                    |
| Tyre screech | looping noise through a narrow band-pass, level from speed while drifting                                                                                                                                                                                                                                                                                                                                                                                                                                                    |
| Whoosh       | band-pass noise sweep on nitro ignition                                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Thud         | falling sine + low noise on landing, scaled by air time                                                                                                                                                                                                                                                                                                                                                                                                                                                                      |
| Horn         | two-tone square "beep-beeep" on pickup                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       |
| Ka-ching     | noise click, drawer thunk and three bell partials on drop-off                                                                                                                                                                                                                                                                                                                                                                                                                                                                |
| Coin         | square two-note ding (988 → 1319 Hz), +6 % pitch per coin in a quick streak                                                                                                                                                                                                                                                                                                                                                                                                                                                  |
| Trail bonus  | four-note square + sine arpeggio, ducks the music                                                                                                                                                                                                                                                                                                                                                                                                                                                                            |
| Impact       | `Sound.impact(kind, strength)`: level follows strength, filters open from 40 % to 100 % with it, and every hit is detuned at random within ±8 %. Wall: sine drop 95 → 42 Hz, band-passed noise around 2.8 kHz, two square partials (415 and 623 Hz). Car: triangle drop 180 → 70 Hz and low-passed noise under 1.5 kHz, no ring. Splash: sine plunge 160 → 45 Hz under a 0.7 s noise sweep from 3.2 kHz down to 500 Hz. Spin-out: sawtooth whirl 700 → 180 Hz with a noise squeal sweep, 0.6 s. None of them ducks the music |
| Crunch       | falling triangle thunk + band-passed noise; glass adds three high sine tinkles and a hiss, metal a short square clank                                                                                                                                                                                                                                                                                                                                                                                                        |
| UI           | click on any button, beeps for the countdown, ticks and slam on the results card, a falling "wah" when a fare fails                                                                                                                                                                                                                                                                                                                                                                                                          |
| Music        | Recorded clips, not synthesised: see the mix below and [[Client#Music]], [[Music Direction]]                                                                                                                                                                                                                                                                                                                                                                                                                                 |

The `AudioContext` is created on the first key, pointer or touch gesture (autoplay rules).

What the player hears in the music:

- **Throttle:** the music dips up to 29 % at full throttle and top speed.
- **Boost:** the music rises 19 %.
- **Air:** the low-pass closes to 800 Hz until the cab lands.
- **Crash:** an impact of at least 0.35 strength cuts the music to 63 % and closes the filter to 1200 Hz for 0.4 s.
- **Spin-out:** the same cut for 0.9 s.
- **Pause:** the filter closes to 1500 Hz while the pause menu is open.
- **Last 10 s:** the song gives way to the panic loop, and returns below 15 s left ([[Client#Music]]).
- **Stings:** GO!, panic entry, time up, the grade slam (good or bad) and a failed fare play over the music. The pause menu's Sound option mutes everything. The choice is saved in `localStorage` (`taxiworld.muted`); with no saved choice, sound starts muted on the Vite dev server (`import.meta.env.DEV`) and on in production builds.

## Reduced motion and quality

| Setting                  | Effect                                                                                                                                                                                                                                                                                                                    |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `prefers-reduced-motion` | no swoop, no punch-in, no shake, no impact jolt, no chase roll, no shift-end glide, no camera kick of any kind (boost and landing included), pop, colour shift or blur floor and no speed lines; plates, rings, coins and markers hold still; CSS animations off so callouts and GO! appear static; results shown at once |
| Quality `vfx` scale      | confetti capacity and counts scale with the profile (desktop 1, phone 0.6, low 0.35)                                                                                                                                                                                                                                      |

> [!note] Cost
> Own cab: +4 blur discs (only drawn above ~16 rad/s), +1 confetti `Points` buffer. Remote cabs: one spring set and matrix compose per cab per frame, no extra draw calls. Callouts and bubbles are a handful of DOM nodes updated only when their text or position changes.

## Related

- [[UI and VFX]]
- [[Client]]
- [[Vehicles and Characters]]
- [[Game Rules]]
