import {
  CAR_IDS,
  DEFAULT_PARTY_SETTINGS,
  defaultPersona,
  encodePersona,
  generatePartyCode,
  type PartySummary,
} from "@taxiworld/shared";
import { Party, type PartyDeps } from "./party.ts";
import type { PartyRecord, PartyStore } from "./partyStore.ts";

export const PARTY_CODE_ATTEMPTS = 10;

export type PartyPersistence = Pick<PartyStore, "create" | "save" | "touch" | "load">;

export type PartyRegistryDeps = Omit<PartyDeps, "store" | "onClose"> & { node: string };

export class PartyRegistry {
  private readonly parties = new Map<string, Party>();

  constructor(
    private readonly store: PartyPersistence,
    private readonly deps: PartyRegistryDeps,
  ) {}

  async create(host: { id: string; name: string }): Promise<string | null> {
    for (let attempt = 0; attempt < PARTY_CODE_ATTEMPTS; attempt++) {
      const record = this.newRecord(generatePartyCode(this.deps.random), host);
      if (this.parties.has(record.code)) continue;
      if (await this.store.create(record)) {
        this.adopt(record, { arrived: false });
        return record.code;
      }
    }
    return null;
  }

  async lookup(code: string): Promise<PartySummary | null> {
    const record = this.parties.get(code)?.record() ?? (await this.store.load(code));
    if (!record || record.node !== this.deps.node) return null;
    return {
      code: record.code,
      phase: record.phase,
      humans: record.members.length,
      locked: record.settings.locked,
      hostName: record.members.find((member) => member.id === record.hostId)?.name ?? "",
    };
  }

  async open(code: string): Promise<Party | null> {
    const live = this.parties.get(code);
    if (live) return live;
    const record = await this.store.load(code);
    if (!record || record.node !== this.deps.node) return null;
    return this.parties.get(code) ?? this.adopt(record, { arrived: true });
  }

  close(): void {
    for (const party of [...this.parties.values()]) party.close();
  }

  private adopt(record: PartyRecord, arrival: { arrived: boolean }): Party {
    if (this.parties.has(record.code)) throw new Error(`party ${record.code} is already live`);
    const party = new Party(
      record,
      {
        ...this.deps,
        store: this.store,
        onClose: (closed) => {
          if (this.parties.get(closed.code) === closed) this.parties.delete(closed.code);
        },
      },
      arrival,
    );
    this.parties.set(record.code, party);
    return party;
  }

  private newRecord(code: string, host: { id: string; name: string }): PartyRecord {
    return {
      code,
      hostId: host.id,
      node: this.deps.node,
      phase: "room",
      settings: { ...DEFAULT_PARTY_SETTINGS, maps: [...DEFAULT_PARTY_SETTINGS.maps] },
      round: null,
      members: [
        {
          id: host.id,
          name: host.name,
          car: CAR_IDS[0],
          persona: encodePersona(defaultPersona("male")),
          connected: false,
          rounds: [],
          total: 0,
        },
      ],
      kicked: [],
      createdAt: Date.now(),
    };
  }
}
