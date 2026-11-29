import type { CarId, DriverId, PartyPhase, PartySettings } from "@taxiworld/shared";
import { PARTY } from "@taxiworld/shared";
import type { Redis } from "ioredis";

export const PARTY_TTL_REFRESH_SECONDS = 60;

export type PartyRedis = Pick<Redis, "get" | "set" | "expire">;

export interface PartyMemberRecord {
  id: string;
  name: string;
  car: CarId;
  driver: DriverId;
  connected: boolean;
  rounds: (number | null)[];
  total: number;
}

export interface PartyRecord {
  code: string;
  hostId: string;
  node: string;
  phase: PartyPhase;
  settings: PartySettings;
  round: number | null;
  members: PartyMemberRecord[];
  kicked: string[];
  createdAt: number;
}

function partyKey(code: string): string {
  return `party:${code}`;
}

export class PartyStore {
  constructor(private readonly redis: PartyRedis) {}

  async create(record: PartyRecord): Promise<boolean> {
    const stored = await this.redis.set(
      partyKey(record.code),
      JSON.stringify(record),
      "EX",
      PARTY.expirySeconds,
      "NX",
    );
    return stored === "OK";
  }

  async save(record: PartyRecord): Promise<void> {
    await this.redis.set(partyKey(record.code), JSON.stringify(record), "EX", PARTY.expirySeconds);
  }

  async touch(code: string): Promise<void> {
    await this.redis.expire(partyKey(code), PARTY.expirySeconds);
  }

  async load(code: string): Promise<PartyRecord | null> {
    const raw = await this.redis.get(partyKey(code));
    return raw ? (JSON.parse(raw) as PartyRecord) : null;
  }
}
