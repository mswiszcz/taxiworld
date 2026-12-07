# Brief B round 4 — settle the effect director

Read `p4-common.md` and `p4-budget.md` in this folder first. Branch `p4-budget`, on top of `8d2e8763`. You take over from the first implementer after three fix rounds; each round redesigned the arbitration and each redesign brought new defects. This round changes the approach instead of patching it again.

## Read

- The three reviews, in order: `/tmp/claude-501/p4/B-review-report.md`, `/tmp/claude-501/p4/B-rereview.md`, `/tmp/claude-501/p4/B-rereview-3.md` (the last one holds the open defects D1–D4 and two judgments, with probes: reproduce the probes as tests first).
- The implementer's last report: `/tmp/claude-501/p4/B-report-3.md`.
- The ledger, all of it: `docs/superpowers/ledger/fidelity-phase4.md` (Rulings bind you, the Worker runs rows 17–19 are this task's history).
- The code as it stands: `client/src/render/vfx/fxBudget.ts`, `fxDirector.ts`, `cabEffects.ts`, `sparkStreaks.ts`, `skidMarks.ts`, `client/src/render/chunks.ts`, and their tests.

## Why the last three designs failed

They arbitrate live, per-frame, variable costs: a pool's ask grows and shrinks with what is alive, spare triangles are handed out, lent and taken back, and every pool's limit moves every frame. That produced, in turn: flicker, rooms that admit several pools, live effects ignoring refusals, sparks ratcheted to zero, a skid history that vanishes mid-drift, pickup puffs cut in half, and a boost onset that loses its flame pop.

## The approach for this round (lead's ruling)

Arbitrate **fixed reservations**, not live costs.

1. Every cosmetic pool has a **fixed cost per profile**: its draw calls and a triangle cap (its capacity on that profile × triangles per instance). The numbers live in one table next to `QualityProfile.fxBudget`. A pool's cap never moves at run time.
2. A pool is either **reserved** or not. It asks for a reservation when it wants to emit while idle; it keeps it while anything in it is alive, plus the hold (0.5 s); then it releases it. The director's whole state is the set of reservations.
3. A reservation is granted when the pool's fixed cost fits in what the reservations of **equal and higher priority** leave free. Priority: delivery > pickup > boost > drift > ambient; inside a category the explicit rank (smoke, sparks, skids). Delivery and pickup are always granted.
4. When a higher-priority pool needs room that lower-priority reservations hold, the lowest-priority, lowest-rank reservation is **revoked**: that pool stops emitting and ends the way it ends normally (flame fades, ribbons retract, puffs and sparks live out, skid marks: see 7). Its reservation is released when it is empty. The higher pool's reservation is granted at once: the budget may be exceeded only for that short tail, and the tail is the only allowed excess. Say so in the docs and bound it in a test.
5. Inside its own fixed cap a pool **steals its shortest-lived instance** when full (puffs and sparks both). No drop-new, no lending, no growth asks. This restores the accepted smoke behaviour and removes the ratchet.
6. The **boost onset** stays pending until the flame's reservation is granted, for at most 0.2 s; the flame pop, the kick, the grade and the speed lines fire together on the frame it is granted (boost is third in priority: with the revocation rule it is granted on the same frame in every case except a delivery and a pickup burst both alive, and then within the tail). If 0.2 s passes, the cues fire without the flame. Test: a scrape or debris emission between frames just before the onset does not lose the pop.
7. **Skid marks** are ground decals with a history. Give them a fixed history cap per profile (their fixed cost) and never retire history because of the budget: when their reservation is revoked they stop adding segments, and the existing history fades over its normal life. If their fixed cost cannot fit beside smoke and sparks on low, lower the low history cap until the drift category fits whole (smoke + sparks + skids together inside the drift share), rather than arbitrating them against each other.
8. Size the fixed caps so that each **single stage** fits the budget whole on every profile with its accepted look (the captures in `tools/art/captures/2026-12-07T03-50-02-8d2e8763/` are the accepted look: single-effect stages must stay pixel-identical, `art:diff` 0 %), and so that the staged worst case `fx=all` fits by revoking only ambient and, on low, skids or sparks. Report the table.

Gameplay objects stay outside the director, measured only (ruling in the ledger). Do not change any effect's look, the camera, or the onset's cues.

Delete what this replaces: `wake`, `lend`, `allow`, growth asks, category rooms, drop-new, the skid retire path, and their tests. The director should end up smaller than it is now.

## Tests (first, each seen failing)

- The reviewer's probes as tests: alternating cost never flips a reservation more than once per hold; several idle pools and one free call admit one; steady top-speed drift for 6 s on each profile keeps smoke emitting every frame at the tyres, keeps sparks alive, and never drops the skid history; a pickup ring emits 6 of 6 puffs after a 3 s drift; a boost onset after a between-frame scrape keeps its pop; delivery during a boosted drift on low revokes in the order the table says.
- The cosmetic total never exceeds the limit except during a revoked pool's tail, and the tail is bounded by that pool's longest instance life.
- State resets on match end, respawn and lesson restart.

## Done check

- `fx=all` and every single stage inside the cosmetic budget on desktop, phone and low in `__camera.stats`; the two-line table (cosmetic, gameplay) in REPORT.md.
- Captures on desktop, phone and low for drift, boost, landing, pickup, dropoff, coins, `all`; `art:diff` against `2026-12-07T03-50-02-8d2e8763` 0 % for single stages; read `all` at full size.
- Client tests, `npm run typecheck`, whole-repo `npm run lint` on the final SHA. Docs (`UI and VFX.md`, `Client.md`) describe the design that ships, not its history.
