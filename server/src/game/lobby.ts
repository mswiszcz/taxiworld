import type { CityId, PublicCityId } from "@taxiworld/shared";
import type { CabProfile } from "./cab.ts";
import type { HostClient, HostedWorldOptions, WorldHandle, WorldHost } from "./host/types.ts";

export class Lobby {
  private readonly worlds = new Map<string, WorldHandle>();
  private nextWorldId = 1;

  constructor(
    private readonly host: WorldHost,
    private readonly worldOptions: Pick<HostedWorldOptions, "botTarget"> = {},
  ) {}

  async join(
    cityId: PublicCityId,
    day: string,
    profile: CabProfile,
    client: HostClient,
  ): Promise<WorldHandle | null> {
    if (!(await this.host.hasCity(cityId, day))) return null;
    const worlds = this.worldsFor(cityId).filter((candidate) => candidate.day === day);
    const world =
      worlds.find((candidate) => candidate.isParked(profile.id)) ??
      worlds.filter((candidate) => !candidate.isFull).sort((a, b) => b.humans - a.humans)[0] ??
      this.openWorld(cityId, day);
    world.add(profile, client);
    return world;
  }

  worldsFor(cityId: CityId): WorldHandle[] {
    return [...this.worlds.values()].filter((world) => world.cityId === cityId);
  }

  private openWorld(cityId: CityId, day: string): WorldHandle {
    const world = this.host.open(`${cityId}-${this.nextWorldId++}`, cityId, {
      ...this.worldOptions,
      day,
      adBonus: true,
      onEmpty: (empty) => this.closeWorld(empty),
      onLost: (lost) => this.worlds.delete(lost.id),
    });
    this.worlds.set(world.id, world);
    world.start();
    return world;
  }

  private closeWorld(world: WorldHandle): void {
    world.stop();
    this.worlds.delete(world.id);
  }
}
