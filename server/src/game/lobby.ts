import type { CityId, PublicCityId } from "@taxiworld/shared";
import type { CabProfile } from "./cab.ts";
import type { ShiftSink } from "./progress.ts";
import type { CityRuntime } from "./simulation.ts";
import { World, type WorldClient, type WorldOptions } from "./world.ts";

export type CityLoader = (id: CityId) => Promise<CityRuntime | null>;

export class Lobby {
  private readonly worlds = new Map<string, World>();
  private nextWorldId = 1;

  constructor(
    private readonly loadCity: CityLoader,
    private readonly shifts: ShiftSink,
    private readonly worldOptions: Omit<WorldOptions, "onEmpty"> = {},
  ) {}

  async join(
    cityId: PublicCityId,
    profile: CabProfile,
    client: WorldClient,
  ): Promise<World | null> {
    const city = await this.loadCity(cityId);
    if (!city) return null;
    const worlds = this.worldsFor(cityId);
    const world =
      worlds.find((candidate) => candidate.isParked(profile.id)) ??
      worlds.filter((candidate) => !candidate.isFull).sort((a, b) => b.humans - a.humans)[0] ??
      this.openWorld(city);
    world.add(profile, client);
    return world;
  }

  worldsFor(cityId: CityId): World[] {
    return [...this.worlds.values()].filter((world) => world.city.id === cityId);
  }

  close(): void {
    for (const world of this.worlds.values()) world.stop();
    this.worlds.clear();
  }

  private openWorld(city: CityRuntime): World {
    const world = new World(`${city.id}-${this.nextWorldId++}`, city, this.shifts, {
      ...this.worldOptions,
      onEmpty: (empty) => this.closeWorld(empty),
    });
    this.worlds.set(world.id, world);
    world.start();
    return world;
  }

  private closeWorld(world: World): void {
    world.stop();
    this.worlds.delete(world.id);
  }
}
