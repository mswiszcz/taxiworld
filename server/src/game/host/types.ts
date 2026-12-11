import type { CityId, CityMood, GameplayMessage } from "@taxiworld/shared";
import type { CabProfile } from "../cab.ts";
import type { HotShiftMode, PartyMode, RoundResult } from "../simulation.ts";
import type { WorldClient } from "../world.ts";

export type LostReason = "unavailable" | "crashed";

export interface HostClient extends WorldClient {
  sendEncoded(data: string | Uint8Array, droppable: boolean, sentAt?: number): void;
  badMessage(text: string): void;
  lost(reason: LostReason): void;
}

export interface HostedWorldOptions {
  day: string;
  botTarget?: number;
  party?: PartyMode;
  mood?: CityMood;
  hotShift?: HotShiftMode;
  adBonus: boolean;
  onEmpty?(world: WorldHandle): void;
  onRoundEnd?(world: WorldHandle, result: RoundResult): void;
  onLost?(world: WorldHandle, reason: LostReason): void;
}

export interface HostedCab {
  money: number;
  onShift: boolean;
}

export interface WorldHandle {
  readonly id: string;
  readonly cityId: CityId;
  readonly day: string;
  readonly ready: Promise<boolean>;
  readonly humans: number;
  readonly isFull: boolean;
  isParked(id: string): boolean;
  add(profile: CabProfile, client: HostClient): void;
  disconnect(id: string): void;
  handle(id: string, message: GameplayMessage): void;
  handleRaw(id: string, raw: string): void;
  startRound(humans: readonly string[]): Promise<number>;
  find(id: string): HostedCab | undefined;
  start(): void;
  stop(): void;
}

export interface WorldHost {
  hasCity(id: CityId, day: string): Promise<boolean>;
  healthy(): boolean;
  open(id: string, city: CityId, options: HostedWorldOptions): WorldHandle;
  close(): Promise<void>;
}
