import type { CityData } from "@taxiworld/shared";
import { Group, type Vector3 } from "three";
import type { Mover } from "../crowdMood.ts";
import type { MoodVisual } from "../moods.ts";
import type { QualityProfile } from "../quality.ts";
import type { ScatterItem } from "../scatter.ts";
import type { FlyerImageLoader } from "./flyerAtlas.ts";
import { RainStreaks } from "./rainStreaks.ts";
import {
  StreetEnvironment,
  streetParticleBudget,
  type StreetParticleBudget,
} from "./streetEnvironment.ts";
import { StreetLitter, type LitterFocus, type LitterKind } from "./streetLitter.ts";
import { SunlitDust } from "./sunlitDust.ts";

export interface StreetParticlesSite {
  insideBuilding(x: number, y: number): boolean;
  isInWater(x: number, y: number): boolean;
  groundHeight(x: number, y: number): number;
}

export interface StreetParticlesOptions {
  city: Pick<CityData, "roads" | "areas">;
  items: readonly Pick<ScatterItem, "kind" | "position">[];
  site: StreetParticlesSite;
  quality: QualityProfile["name"];
  reducedMotion: boolean;
  random?: () => number;
  flyerCreatives?: readonly string[];
  flyerLoader?: FlyerImageLoader;
}

const ZERO_COUNTS: Record<LitterKind, number> = { flyer: 0, trash: 0, leaf: 0 };
const DUST_FLOOR_REFRESH_SQ = 4;

/**
 * Coordinates ambient street-level particles (reactive flyers/trash/leaves + GPU dust motes).
 * Disabled completely on `low` quality and `reducedMotion` (zero draw calls, zero allocations).
 */
export class StreetParticles {
  readonly root = new Group();
  readonly budget: StreetParticleBudget;
  private readonly site: StreetParticlesSite;
  private readonly litter: StreetLitter | undefined;
  private readonly dust: SunlitDust | undefined;
  private readonly rain: RainStreaks | undefined;
  private dustFloor = 0;
  private dustFloorX = Infinity;
  private dustFloorY = Infinity;

  constructor(options: StreetParticlesOptions) {
    this.site = options.site;
    this.budget = streetParticleBudget(options.quality, options.reducedMotion);
    if (this.budget.litter === 0 && this.budget.dust === 0 && this.budget.rain === 0) {
      this.root.visible = false;
      return;
    }

    if (this.budget.litter > 0) {
      const env = new StreetEnvironment(options.city, options.items);
      this.litter = new StreetLitter({
        capacity: this.budget.litter,
        radius: this.budget.radius,
        wakeRange: this.budget.wakeRange,
        env,
        site: options.site,
        random: options.random,
        flyerCreatives: options.flyerCreatives,
        flyerLoader: options.flyerLoader,
        anisotropy: options.quality === "desktop" ? 4 : 2,
      });
      this.root.add(this.litter.flyerMesh, this.litter.propMesh);
    }

    if (this.budget.dust > 0) {
      this.dust = new SunlitDust({
        count: this.budget.dust,
        random: options.random,
      });
      this.root.add(this.dust.points);
    }

    if (this.budget.rain > 0) {
      this.rain = new RainStreaks({
        count: this.budget.rain,
        random: options.random,
      });
      this.root.add(this.rain.mesh);
    }
  }

  setMood(visual: Pick<MoodVisual, "rainIntensity" | "starStrength">): void {
    this.rain?.setIntensity(visual.rainIntensity);
    if (this.dust) {
      this.dust.points.visible = visual.rainIntensity <= 0.01 && visual.starStrength < 0.5;
    }
  }

  get count(): number {
    return (
      (this.litter?.activeCount ?? 0) +
      (this.dust?.points.visible ? this.dust.count : 0) +
      (this.rain?.active ? this.rain.count : 0)
    );
  }

  get litterCounts(): Record<LitterKind, number> {
    return this.litter ? this.litter.kindCounts() : { ...ZERO_COUNTS };
  }

  update(
    time: number,
    dt: number,
    focus: LitterFocus,
    movers: readonly Mover[],
    eye: Vector3,
  ): void {
    this.litter?.update(time, dt, focus, movers, eye);
    if (this.dust || this.rain?.active) {
      const dx = focus.x - this.dustFloorX;
      const dy = focus.y - this.dustFloorY;
      if (dx * dx + dy * dy > DUST_FLOOR_REFRESH_SQ) {
        this.dustFloor = this.site.groundHeight(focus.x, focus.y);
        this.dustFloorX = focus.x;
        this.dustFloorY = focus.y;
      }
      if (this.dust?.points.visible) {
        this.dust.update(time, focus.x, focus.z, -focus.y, this.dustFloor);
      }
      if (this.rain?.active) {
        this.rain.update(time, focus.x, focus.z, -focus.y, this.dustFloor);
      }
    }
  }

  reset(): void {
    this.litter?.reset();
    this.dustFloorX = Infinity;
    this.dustFloorY = Infinity;
  }

  dispose(): void {
    this.litter?.dispose();
    this.dust?.dispose();
    this.rain?.dispose();
    this.root.clear();
  }
}
