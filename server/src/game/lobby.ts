import {
  PUBLIC_ROUND,
  hotShiftSeed,
  pickPublicMood,
  type CityId,
  type PublicCityId,
} from "@taxiworld/shared";
import type { CabProfile } from "./cab.ts";
import type { HostClient, HostedWorldOptions, WorldHandle, WorldHost } from "./host/types.ts";

export type LobbyOptions = Pick<HostedWorldOptions, "botTarget"> & {
  clock?: () => number;
};

export class Lobby {
  private readonly worlds = new Map<string, WorldHandle>();
  private readonly openedAt = new Map<string, number>();
  private readonly worldOptions: Pick<HostedWorldOptions, "botTarget">;
  private readonly clock: () => number;
  private readonly moodWaveOffset: number;
  private nextWorldId = 1;

  constructor(
    private readonly host: WorldHost,
    options: LobbyOptions = {},
  ) {
    const { clock = Date.now, ...worldOptions } = options;
    this.clock = clock;
    this.worldOptions = worldOptions;
    this.moodWaveOffset = Math.floor(clock() / (PUBLIC_ROUND.seconds * 1000));
  }

  async join(
    cityId: PublicCityId,
    day: string,
    profile: CabProfile,
    client: HostClient,
    excludeWorldId?: string,
  ): Promise<WorldHandle | null> {
    if (!(await this.host.hasCity(cityId, day))) return null;
    const now = this.clock();
    const joinWindowMs = PUBLIC_ROUND.joinWindowSeconds * 1000;
    const worlds = this.worldsFor(cityId).filter(
      (candidate) => candidate.day === day && candidate.id !== excludeWorldId,
    );
    const world =
      worlds.find((candidate) => candidate.isParked(profile.id)) ??
      worlds
        .filter(
          (candidate) =>
            !candidate.isFull && now - (this.openedAt.get(candidate.id) ?? now) <= joinWindowMs,
        )
        .sort((a, b) => b.humans - a.humans)[0] ??
      this.openWorld(cityId, day);
    world.add(profile, client);
    return world;
  }

  async joinHotShift(
    cityId: CityId,
    day: string,
    profile: CabProfile,
    client: HostClient,
  ): Promise<WorldHandle | null> {
    if (!(await this.host.hasCity(cityId, day))) return null;
    const world = this.host.open(`${cityId}-hotshift-${this.nextWorldId++}`, cityId, {
      day,
      botTarget: 0,
      adBonus: false,
      hotShift: { day, seed: hotShiftSeed(day, cityId) },
      onEmpty: (empty) => this.closeWorld(empty),
      onLost: (lost) => {
        this.worlds.delete(lost.id);
        this.openedAt.delete(lost.id);
      },
    });
    this.worlds.set(world.id, world);
    this.openedAt.set(world.id, this.clock());
    world.start();
    world.add(profile, client);
    return world;
  }

  worldsFor(cityId: CityId): WorldHandle[] {
    return [...this.worlds.values()].filter((world) => world.cityId === cityId);
  }

  stats(): { worlds: number; humans: number } {
    let humans = 0;
    for (const world of this.worlds.values()) humans += world.humans;
    return { worlds: this.worlds.size, humans };
  }

  private openWorld(cityId: CityId, day: string): WorldHandle {
    const waveIndex = this.moodWaveOffset + this.nextWorldId - 1;
    const mood = pickPublicMood(waveIndex);
    const world = this.host.open(`${cityId}-${this.nextWorldId++}`, cityId, {
      ...this.worldOptions,
      day,
      mood,
      adBonus: true,
      onEmpty: (empty) => this.closeWorld(empty),
      onLost: (lost) => {
        this.worlds.delete(lost.id);
        this.openedAt.delete(lost.id);
      },
    });
    this.worlds.set(world.id, world);
    this.openedAt.set(world.id, this.clock());
    world.start();
    return world;
  }

  private closeWorld(world: WorldHandle): void {
    world.stop();
    this.worlds.delete(world.id);
    this.openedAt.delete(world.id);
  }
}
