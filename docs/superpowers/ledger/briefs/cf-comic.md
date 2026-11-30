# cf-comic — comic-book hit words

First read `docs/superpowers/ledger/briefs/cf-common.md` (in your worktree) and follow it. Also read `docs/gdd/Game Design Document.md` for tone (arcade, London cabbie, Crazy Taxi spirit — words in our own style, no copied art).

- Worktree `/Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/cf-comic`, base SHA given in your message.
- Ports: server 3124, client 5224. Browser session `cf-comic`.
- Fence: new `client/src/render/vfx/comicWords.ts` (+ test), wiring in `client/src/play/{presentation,match,streetSmash}.ts`, `client/src/render/vfx/{cabEffects,sprites}.ts`, `client/src/render/{propHits,particles}.ts` and their tests. Do not touch `worldView.ts` car pose or the camera files (other workers change them in parallel). No protocol change; if one is truly needed, report.

## Goal

When the cab hits things, a comic-book word bursts out of the hit spot: bold outlined lettering on a jagged starburst, popping in (overshoot scale), wobbling, floating up and fading in ~0.8 s. Examples by hit type (pick the set, keep it short and readable):

- smashing a prop (bin, bollard, phone box, bench…) — "BAM!", "CRASH!", "SMASH!", "KRAK!";
- soft things (bushes, hedges, piles, boxes) — "POOF!", "FWUMP!";
- cab-to-cab and cab-to-traffic bumps — "BONK!", "WHAM!", "THUD!"; a poach — "POW!";
- wall scrape / hard stop — "CLANG!"; landing a big jump — "THUMP!".

Rules:

- Driven by what the client already knows: `propBroken` events, local smash prediction (`streetSmash.ts`, `propHits.ts`), `spun`, poach events, collision impulses the client already detects for sounds/shake. Map each source once; pick the word deterministically from the source and a hash so the same hit doesn't flicker between words.
- Canvas-generated textures, cached per word+colour; billboards (sprites) in the 3D world at the hit point, always facing the camera, readable at 1280×720 and on phone, drawn over geometry (no depth clipping into walls). Palette from `docs/art/UI and VFX.md`.
- Cap: at most 4 words alive, at most one word per 0.25 s per source cab; words only for the own cab and cabs within ~40 m. Reduced motion: no wobble, quicker fade.
- Cheap: one pooled set of sprites, no per-frame allocations, no new draw-call storm (state your measured draw calls before/after).

Tests: word choice per hit kind and determinism, rate limit and cap (oldest replaced), distance gate, lifecycle (pop, float, fade, release to pool). Screenshots of at least three different words in the live game.
