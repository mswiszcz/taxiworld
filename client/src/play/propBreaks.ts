import type { Vector3 } from "three";
import { propAdSlot, type AdSlot, type CityData, type CollisionWorld } from "@taxiworld/shared";
import { PropMirror } from "../game/propMirror.ts";
import { propHitKind } from "../render/vfx/comicWords.ts";
import type { LevelScene } from "./levelScene.ts";
import { DEBRIS, nearestSmasher, type SmashingCab, type StreetSmash } from "./streetSmash.ts";

const SMASH_SHAKE = 0.25;
const PROP_CULPRIT_RANGE = 8;

export class PropBreaks {
  readonly mirror: PropMirror;
  private readonly adSlots: Map<number, AdSlot>;
  private quiet = true;

  constructor(
    private readonly city: CityData,
    world: CollisionWorld,
    private readonly scene: LevelScene,
    private readonly smash: StreetSmash,
  ) {
    this.mirror = new PropMirror(world);
    this.adSlots = new Map(city.adSlots.map((slot) => [slot.id, slot]));
  }

  reset(broken: readonly number[]): void {
    this.mirror.reset(broken);
    this.quiet = true;
  }

  sync(smashers: readonly SmashingCab[], time: number, listener: Vector3): void {
    const { cityView, worldView, effects, camera } = this.scene;
    const { hidden, shown } = this.mirror.changes();
    for (const index of shown) cityView.setPropBroken(index, false);
    for (const index of hidden) {
      cityView.setPropBroken(index, true);
      const slot = this.adSlotOf(index);
      if (slot) {
        if (!this.quiet) this.smash.shatterSlot(slot, smashers, time, listener);
        continue;
      }
      const at = cityView.propPositions.get(index);
      if (at && !this.quiet) {
        worldView.particles.burst(at.x, at.y + 0.6, at.z, 26, DEBRIS, 7, 1.1);
        effects.debrisPuff(at.x, at.y + 0.3, at.z);
        camera.kick(0, SMASH_SHAKE);
        this.wordAtProp(index, at.x, -at.z, at.y, smashers, time);
      }
    }
    this.quiet = false;
  }

  private adSlotOf(index: number): AdSlot | undefined {
    const slotId = propAdSlot(index);
    return slotId === undefined ? undefined : this.adSlots.get(slotId);
  }

  private wordAtProp(
    index: number,
    x: number,
    y: number,
    z: number,
    smashers: readonly SmashingCab[],
    time: number,
  ): void {
    const culprit = nearestSmasher(smashers, x, y, PROP_CULPRIT_RANGE);
    const kind = this.city.props[index]?.kind;
    if (!culprit || !kind) return;
    this.scene.words.hit(
      { kind: propHitKind(kind), seed: index, source: culprit.source, own: culprit.own, x, y, z },
      time,
    );
  }
}
