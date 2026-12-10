import {
  cabBuildSchema,
  decodeSnapshot,
  defaultPersona,
  encodePersona,
  type CarView,
  type GameEvent,
  type RosterEntry,
  type Snapshot,
  type SnapshotMessage,
} from "@taxiworld/shared";
import { DEFAULT_LOOK, cabLook, type CabLook } from "../game/cabLook.ts";

export interface RemoteCab extends CarView {
  name: string;
  car: RosterEntry["car"];
  persona: RosterEntry["persona"];
  bot: boolean;
  look: CabLook;
}

export interface WorldFrame {
  snapshot: Snapshot;
  own: CarView | undefined;
  remotes: Map<number, RemoteCab>;
}

const UNKNOWN_CAB: Omit<RosterEntry, "net" | "name" | "build"> = {
  car: "cabbie",
  persona: encodePersona(defaultPersona("male")),
  bot: false,
};

export class Roster {
  private readonly entries = new Map<number, RosterEntry>();
  private readonly looks = new Map<number, CabLook>();

  reset(entries: readonly RosterEntry[]): void {
    this.entries.clear();
    this.looks.clear();
    for (const entry of entries) this.add(entry);
  }

  apply(event: GameEvent): void {
    if (event.kind === "joined") this.add(event.player);
    else if (event.kind === "left") {
      this.entries.delete(event.net);
      this.looks.delete(event.net);
    }
  }

  get(net: number): RosterEntry | undefined {
    return this.entries.get(net);
  }

  look(net: number): CabLook {
    return this.looks.get(net) ?? DEFAULT_LOOK;
  }

  name(net: number): string {
    return this.entries.get(net)?.name ?? `Cab ${net}`;
  }

  get size(): number {
    return this.entries.size;
  }

  all(): RosterEntry[] {
    return [...this.entries.values()];
  }

  private add(entry: RosterEntry): void {
    this.entries.set(entry.net, entry);
    const build = cabBuildSchema.safeParse(entry.build);
    this.looks.set(entry.net, cabLook(build.success ? build.data : undefined));
  }
}

export function readSnapshot(
  message: SnapshotMessage,
  roster: Roster,
  selfNet: number,
): WorldFrame {
  const snapshot = decodeSnapshot(message);
  const remotes = new Map<number, RemoteCab>();
  let own: CarView | undefined;
  for (const car of snapshot.cars) {
    if (car.net === selfNet) {
      own = car;
      continue;
    }
    const entry = roster.get(car.net);
    remotes.set(car.net, {
      ...car,
      name: entry?.name ?? `Cab ${car.net}`,
      car: entry?.car ?? UNKNOWN_CAB.car,
      persona: entry?.persona ?? UNKNOWN_CAB.persona,
      bot: entry?.bot ?? UNKNOWN_CAB.bot,
      look: roster.look(car.net),
    });
  }
  return { snapshot, own, remotes };
}
