# Task V — render ad slots and apply assignments (client)

Workspace: /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-v (branch ads/v). Read `ads-common.md` next to this file first.

Also read: `client/src/render/cityView.ts` (constructor ~:135, `addSmashables` ~:343 is the style reference for InstancedMesh + `world.groundHeight(x, y)` + `owned` disposal), `client/src/play/match.ts` (`case "welcome"` ~:440, events ~:446), `client/src/game/partyFlow.ts` ~:69, `client/src/play/partySession.ts` ~:135, `client/src/play/partyRounds.ts` ~:26, and an existing render test that builds three.js objects in node (e.g. `client/src/render/cityGeometry.test.ts`).

## 1. `client/src/render/adView.ts` (new)

```ts
import type { AdAssignment, AdSlot } from "@taxiworld/shared";
export type TextureLoad = (url: string) => Promise<Texture>;
export class AdView {
  readonly group: Group;
  constructor(
    slots: readonly AdSlot[],
    groundHeight: (x: number, y: number) => number,
    load?: TextureLoad,
  );
  apply(ads: readonly AdAssignment[]): void;
  dispose(): void;
}
```

Default `load`: `new TextureLoader().loadAsync(url)`, then `colorSpace = SRGBColorSpace`, `anisotropy = 8`.

Geometry per slot (`n` = face normal (cos h, sin h), `u` = along the face (-sin h, cos h); world (x, y, z) → `Vector3(x, z, -y)`; ground `g = groundHeight(position)`; `F = AD_FACES[kind]`):

- billboard: two legs, cylinder radius 0.25, from `g` to `g + F.elevation + F.height`, at `position - n*0.4 ± u*4.5`. Back panel box `(F.width + 0.4) × (F.height + 0.4) × 0.3`, centred at `position - n*0.2`, height `g + F.elevation + F.height/2`. Face plane `F.width × F.height` at `position + n*0.01`, same height, facing `n`.
- post: pole cylinder radius 0.08 from `g` to `g + F.elevation + F.height + 0.2` at `position`. Panel box `(F.width+0.1) × (F.height+0.1) × 0.15` centred at height `g + F.elevation + F.height/2`. Two face planes at `position ± n*0.08`, one facing `n`, one facing `-n`.
- wall: only a face plane `F.width × F.height` at `position + n*0.06`, bottom edge at `g + F.elevation`, facing `n`. Material uses `polygonOffset` (factor -2, units -2).
- Frames (legs, panels, poles): one InstancedMesh per part, built once, `MeshStandardMaterial({ color: 0x2b2f3a, roughness: 0.8, flatShading: true })`, castShadow true.

Faces:

- Faces are InstancedMeshes keyed by `${kind}:${creativeId}`, one PlaneGeometry per kind shared across keys (post back faces are separate instances in the same mesh, rotated 180°). Slots without an assignment use key `${kind}:` with the placeholder material.
- Placeholder material: `MeshStandardMaterial({ color: 0xf2e8cf, roughness: 0.6 })`.
- Creative material: one per creative id, cached for the AdView's life. Starts as a clone of the placeholder look (no map); when the texture resolves, set `map`, set `color` to white, `needsUpdate = true`.
- Texture cache: `Map<creativeId, Promise<Texture>>`; `load(adCreativeUrl(id))` is called once per creative id for the AdView's life. A rejected load: `console.warn` once for that id, material stays placeholder, `apply` never throws.

apply(ads) rules:

1. Merges into the current assignment (partial updates: slots not mentioned keep their creative).
2. Unknown slot ids are ignored. Creative ids failing `AD_CREATIVE_ID` are ignored.
3. Rebuilds the face meshes: remove + dispose old face InstancedMeshes (not the shared geometries or cached materials), build new ones with the right instance counts, add to `group`.
   dispose(): disposes every geometry, material and texture it owns and removes children.

## 2. Wiring

- `CityView` constructs `new AdView(city.adSlots, (x, y) => world.groundHeight(x, y))`, adds `ads.group` to its root, exposes `readonly ads: AdView`, disposes it in its dispose path.
- Every place that handles `t: "welcome"` for a match (public match.ts, and the party path — find where party rounds receive welcome) calls `cityView.ads.apply(message.ads)` once the city view for that welcome exists.
- Every client message switch that handles `t: "events"` also handles `t: "ads"` → `cityView.ads.apply(message.ads)`. Search: `rg -n '"events"' client/src`. Exhaustive switches must compile.

## Tests (`client/src/render/adView.test.ts`, with an injected fake `load`)

- apply puts each slot on its creative mesh (instance counts per key).
- partial apply keeps other slots.
- unknown slot id ignored; bad creative id ignored.
- load called once per creative across several applies.
- rejected load: no throw, mesh still present.
- slots with no assignment sit on the placeholder key.
- dispose leaves the group empty.
  Don't test geometry dimensions.

## Fence

`client/src/render/adView.ts`, `adView.test.ts`, `client/src/render/cityView.ts`, and the client files that switch on server messages (`match.ts`, party flow/session/rounds files) — only the lines for `ads`.

## Done check

```
cd /Users/mswiszcz/Labs/Taxiworld/.claude/worktrees/ads-v
timeout 600 ./node_modules/.bin/vitest run --project client
timeout 600 ./node_modules/.bin/tsc -p client --noEmit
./node_modules/.bin/eslint client/src
./node_modules/.bin/prettier --check client/src
```

Fix until it passes, at most 3 attempts.
