import { CAB_TIERS, ITEM_IDS, type CabTier, type ItemId } from "./constants.ts";
import { EFFECT_KINDS, type ActiveEffect } from "./effects.ts";
import { FARE_ROLES, type FareRole, type HotPotatoItem } from "./liveEvents.ts";
import { PASSENGER_KINDS } from "./passengers.ts";
import type {
  BoardTuple,
  BusPortalTuple,
  CarTuple,
  ChaosOrbTuple,
  CoinTuple,
  CrownTuple,
  CustomerTuple,
  FugitiveTuple,
  HotPotatoTuple,
  LiveEventTuple,
  ParcelTuple,
  QueuedFareView,
  SelfState,
  SirenTuple,
  SnapshotMessage,
  TourBusLoadTuple,
  TourStopLoad,
  TrafficTuple,
  TrapTuple,
} from "./protocol.ts";

export const BINARY_SNAPSHOT_TAG = 0x53;
export const BINARY_SNAPSHOT_VERSION = 1;

const SECTION_CROWN = 1;
const SECTION_LIVE_EVENT_DEFINED = 2;
const SECTION_LIVE_EVENT_VALUE = 4;
const SECTION_ORB_DEFINED = 8;
const SECTION_ORB_VALUE = 16;
const SECTION_TRAPS = 32;

const TRAFFIC_EXTENDED = 0x80;
const ORB_CLAIMER_NET = 1;
const ORB_CLAIMER_NAME = 2;
const EVENT_HAS_SIRENS = 1;
const EVENT_HAS_FUGITIVES = 2;
const EVENT_HAS_HOT_POTATOES = 4;
const EVENT_HAS_SITES = 8;
const EVENT_HAS_BUS_PORTALS = 16;
const EVENT_HAS_TOUR_HUBS = 32;
const EVENT_HAS_TOUR_BUSES = 64;

const SELF_ON_SHIFT = 1;
const SELF_BOOSTING = 2;
const SELF_HAS_FARE = 4;
const SELF_HAS_ITEM = 8;
const SELF_HAS_MISSION = 16;
const SELF_HAS_COMBO = 32;
const SELF_REVENGE_DEFINED = 64;
const SELF_REVENGE_VALUE = 128;
const SELF_HAS_COIN_BOOST = 256;
const SELF_HAS_QUEUE = 512;
const SELF_HAS_BASH_COOLDOWN = 1024;
const SELF_HAS_TOURISTS = 2048;
const SELF_HAS_TOUR_STOPS = 4096;
const SELF_HAS_DRAFT = 8192;
const SELF_HAS_DRAFT_LEADER = 16384;

const FARE_ROLE_HOT_POTATO_BRIEFCASE = FARE_ROLES.length + 1;

function encodeFareRoleByte(role?: FareRole, hotPotatoItem?: HotPotatoItem): number {
  if (!role) return 0;
  if (role === "hotPotato" && hotPotatoItem === "briefcase") {
    return FARE_ROLE_HOT_POTATO_BRIEFCASE;
  }
  return FARE_ROLES.indexOf(role) + 1;
}

function decodeFareRoleByte(byte: number): { role?: FareRole; hotPotatoItem?: HotPotatoItem } {
  if (byte === 0) return {};
  if (byte === FARE_ROLE_HOT_POTATO_BRIEFCASE) {
    return { role: "hotPotato", hotPotatoItem: "briefcase" };
  }
  const role = FARE_ROLES[byte - 1];
  if (!role) return {};
  return role === "hotPotato" ? { role, hotPotatoItem: "minister" } : { role };
}

const TIER_NAMES: readonly CabTier[] = CAB_TIERS.map((entry) => entry.tier);
const textEncoder = new TextEncoder();
const textDecoder = new TextDecoder();

class BinaryWriter {
  private buf = new ArrayBuffer(4096);
  private view = new DataView(this.buf);
  private bytes = new Uint8Array(this.buf);
  private pos = 0;

  private ensure(extra: number): void {
    const needed = this.pos + extra;
    if (needed <= this.buf.byteLength) return;
    let size = this.buf.byteLength;
    while (size < needed) size *= 2;
    const next = new ArrayBuffer(size);
    new Uint8Array(next).set(this.bytes.subarray(0, this.pos));
    this.buf = next;
    this.view = new DataView(next);
    this.bytes = new Uint8Array(next);
  }

  u8(value: number): void {
    this.ensure(1);
    this.view.setUint8(this.pos++, value);
  }

  i8(value: number): void {
    this.ensure(1);
    this.view.setInt8(this.pos++, value);
  }

  u16(value: number): void {
    this.ensure(2);
    this.view.setUint16(this.pos, value, true);
    this.pos += 2;
  }

  u32(value: number): void {
    this.ensure(4);
    this.view.setUint32(this.pos, value >>> 0, true);
    this.pos += 4;
  }

  i32(value: number): void {
    this.ensure(4);
    this.view.setInt32(this.pos, Math.round(value), true);
    this.pos += 4;
  }

  f64(value: number): void {
    this.ensure(8);
    this.view.setFloat64(this.pos, value, true);
    this.pos += 8;
  }

  str(value: string): void {
    const encoded = textEncoder.encode(value);
    this.u16(encoded.byteLength);
    this.ensure(encoded.byteLength);
    this.bytes.set(encoded, this.pos);
    this.pos += encoded.byteLength;
  }

  finish(): Uint8Array<ArrayBuffer> {
    const out = new Uint8Array(this.buf.slice(0, this.pos));
    this.pos = 0;
    return out;
  }
}

class BinaryReader {
  private readonly view: DataView;
  private readonly bytes: Uint8Array;
  private pos = 0;

  constructor(data: ArrayBuffer | Uint8Array) {
    if (data instanceof Uint8Array) {
      this.view = new DataView(data.buffer, data.byteOffset, data.byteLength);
      this.bytes = data;
    } else {
      this.view = new DataView(data);
      this.bytes = new Uint8Array(data);
    }
  }

  private need(length: number): void {
    if (this.pos + length > this.view.byteLength) {
      throw new Error("Truncated binary snapshot");
    }
  }

  u8(): number {
    this.need(1);
    return this.view.getUint8(this.pos++);
  }

  i8(): number {
    this.need(1);
    return this.view.getInt8(this.pos++);
  }

  u16(): number {
    this.need(2);
    const v = this.view.getUint16(this.pos, true);
    this.pos += 2;
    return v;
  }

  u32(): number {
    this.need(4);
    const v = this.view.getUint32(this.pos, true);
    this.pos += 4;
    return v;
  }

  i32(): number {
    this.need(4);
    const v = this.view.getInt32(this.pos, true);
    this.pos += 4;
    return v;
  }

  f64(): number {
    this.need(8);
    const v = this.view.getFloat64(this.pos, true);
    this.pos += 8;
    return v;
  }

  str(): string {
    const len = this.u16();
    this.need(len);
    const slice = this.bytes.subarray(this.pos, this.pos + len);
    this.pos += len;
    return textDecoder.decode(slice);
  }
}

const writer = new BinaryWriter();

export function encodeBinarySnapshot(message: SnapshotMessage): Uint8Array<ArrayBuffer> {
  const sectionFlags =
    (message.w !== null ? SECTION_CROWN : 0) |
    (message.e !== undefined ? SECTION_LIVE_EVENT_DEFINED : 0) |
    (message.e ? SECTION_LIVE_EVENT_VALUE : 0) |
    (message.o !== undefined ? SECTION_ORB_DEFINED : 0) |
    (message.o ? SECTION_ORB_VALUE : 0) |
    (message.h !== undefined ? SECTION_TRAPS : 0);

  writer.u8(BINARY_SNAPSHOT_TAG);
  writer.u8(BINARY_SNAPSHOT_VERSION);
  writer.u32(message.k);
  writer.u8(sectionFlags);

  writer.u16(message.c.length);
  for (const [net, x, y, z, heading, vx, vy, flags, effects, tier] of message.c) {
    writer.u32(net);
    writer.i32(x * 100);
    writer.i32(y * 100);
    writer.i32(z * 100);
    writer.i32(heading * 1000);
    writer.i32(vx * 100);
    writer.i32(vy * 100);
    writer.u8(flags);
    writer.u32(effects);
    writer.i8(tier);
  }

  writer.u16(message.r.length);
  for (const tuple of message.r) {
    writer.u32(tuple[0]);
    writer.i32(tuple[1] * 100);
    writer.i32(tuple[2] * 100);
    writer.i32(tuple[3] * 1000);
    if (tuple.length > 4) {
      writer.u8(((tuple[5] ?? 0) & ~TRAFFIC_EXTENDED) | TRAFFIC_EXTENDED);
      writer.i32((tuple[4] ?? 0) * 100);
    } else {
      writer.u8(0);
    }
  }

  writer.u16(message.u.length);
  for (const tuple of message.u) {
    writer.u32(tuple[0]);
    writer.i32(tuple[1] * 100);
    writer.i32(tuple[2] * 100);
    writer.i32(tuple[3]);
    const layout = tuple.length >= 7 ? 2 : tuple.length >= 6 ? 1 : 0;
    writer.u8(layout);
    if (layout >= 1) {
      writer.u8(tuple[4] ?? 0);
      writer.u8(tuple[5] ?? 1);
    }
    if (layout >= 2) {
      writer.u8(tuple[6] ?? 0);
    }
  }

  writer.u16(message.p.length);
  for (const [id, x, y, item] of message.p) {
    writer.u32(id);
    writer.i32(x * 100);
    writer.i32(y * 100);
    writer.i8(item);
  }

  writer.u16(message.m.length);
  for (const [site, mask] of message.m) {
    writer.u32(site);
    writer.u32(mask);
  }

  writer.u16(message.b.length);
  for (const [net, money] of message.b) {
    writer.u32(net);
    writer.i32(money * 100);
  }

  if (message.w !== null) {
    writer.u32(message.w[0]);
    writer.i32(message.w[1] * 100);
    writer.i32(message.w[2] * 100);
  }

  if (message.e) {
    const ev = message.e;
    writer.u8(ev[0]);
    writer.u8(ev[1]);
    writer.i32(ev[2]);
    writer.i32(ev[3] * 10);
    const sirens = ev[4];
    const fugitives = ev[5];
    const hotPotatoes = ev[6];
    const sites = ev[7];
    const busPortals = ev[8];
    const tourHubs = ev[9];
    const tourBuses = ev[10];
    const subFlags =
      (sirens !== undefined ? EVENT_HAS_SIRENS : 0) |
      (fugitives !== undefined ? EVENT_HAS_FUGITIVES : 0) |
      (hotPotatoes !== undefined ? EVENT_HAS_HOT_POTATOES : 0) |
      (sites !== undefined ? EVENT_HAS_SITES : 0) |
      (busPortals !== undefined ? EVENT_HAS_BUS_PORTALS : 0) |
      (tourHubs !== undefined ? EVENT_HAS_TOUR_HUBS : 0) |
      (tourBuses !== undefined ? EVENT_HAS_TOUR_BUSES : 0);
    writer.u8(subFlags);
    if (sirens !== undefined) {
      writer.u8(sirens.length);
      for (const [id, x, y] of sirens) {
        writer.u32(id);
        writer.i32(x * 100);
        writer.i32(y * 100);
      }
    }
    if (fugitives !== undefined) {
      writer.u8(fugitives.length);
      for (const [net, x, y] of fugitives) {
        writer.u32(net);
        writer.i32(x * 100);
        writer.i32(y * 100);
      }
    }
    if (hotPotatoes !== undefined) {
      writer.u8(hotPotatoes.length);
      for (const [net, x, y, passes, jackpot, item] of hotPotatoes) {
        writer.u32(net);
        writer.i32(x * 100);
        writer.i32(y * 100);
        writer.u8(passes);
        writer.u16(jackpot);
        writer.u8(item);
      }
    }
    if (sites !== undefined) {
      writer.u8(sites.length);
      for (const idx of sites) writer.i32(idx);
    }
    if (busPortals !== undefined) {
      writer.u8(busPortals.length);
      for (const [id, x, y] of busPortals) {
        writer.u32(id);
        writer.i32(x * 100);
        writer.i32(y * 100);
      }
    }
    if (tourHubs !== undefined) {
      writer.u8(tourHubs.length);
      for (const idx of tourHubs) writer.i32(idx);
    }
    if (tourBuses !== undefined) {
      writer.u8(tourBuses.length);
      for (const [net, count] of tourBuses) {
        writer.u32(net);
        writer.u8(count);
      }
    }
  }

  if (message.o) {
    const orb = message.o;
    writer.u8(orb[0]);
    writer.u8(orb[1]);
    writer.i32(orb[2]);
    writer.i32(orb[3] * 10);
    const orbFlags =
      (orb[4] !== undefined ? ORB_CLAIMER_NET : 0) | (orb[5] !== undefined ? ORB_CLAIMER_NAME : 0);
    writer.u8(orbFlags);
    if (orb[4] !== undefined) writer.u32(orb[4]);
    if (orb[5] !== undefined) writer.str(orb[5]);
  }

  if (message.h !== undefined) {
    writer.u16(message.h.length);
    for (const [id, x, y, kind] of message.h) {
      writer.u32(id);
      writer.i32(x * 100);
      writer.i32(y * 100);
      writer.u8(kind);
    }
  }

  const s = message.s;
  const selfFlags =
    (s.onShift ? SELF_ON_SHIFT : 0) |
    (s.boosting ? SELF_BOOSTING : 0) |
    (s.fare !== null ? SELF_HAS_FARE : 0) |
    (s.item !== null ? SELF_HAS_ITEM : 0) |
    (s.mission !== null ? SELF_HAS_MISSION : 0) |
    (s.combo !== undefined ? SELF_HAS_COMBO : 0) |
    (s.revengeTarget !== undefined ? SELF_REVENGE_DEFINED : 0) |
    (s.revengeTarget !== null && s.revengeTarget !== undefined ? SELF_REVENGE_VALUE : 0) |
    (s.coinBoost !== undefined ? SELF_HAS_COIN_BOOST : 0) |
    (s.queued && s.queued.length > 0 ? SELF_HAS_QUEUE : 0) |
    (s.bashCooldown !== undefined && s.bashCooldown > 0 ? SELF_HAS_BASH_COOLDOWN : 0) |
    (s.tourists !== undefined && s.tourists > 0 ? SELF_HAS_TOURISTS : 0) |
    (s.tourStops && s.tourStops.length > 0 ? SELF_HAS_TOUR_STOPS : 0) |
    (s.draft !== undefined && s.draft > 0 ? SELF_HAS_DRAFT : 0) |
    (s.draftLeader !== undefined ? SELF_HAS_DRAFT_LEADER : 0);

  writer.u32(s.net);
  writer.i32(s.timeLeft * 100);
  writer.i32(s.money * 100);
  writer.u16(s.fares);
  writer.u16(s.poaches);
  writer.u16(selfFlags);
  writer.u16(s.streak);
  writer.u8(Math.max(0, TIER_NAMES.indexOf(s.tier)));
  writer.u16(s.rank);
  writer.u16(s.ranked);
  writer.u32(s.lastInputSeq);
  writer.i32(s.nitro * 10_000);
  writer.i32(s.wallet);

  if (s.item !== null) writer.u8(Math.max(0, ITEM_IDS.indexOf(s.item)));
  if (s.combo !== undefined) writer.u16(s.combo);
  if (s.revengeTarget !== null && s.revengeTarget !== undefined) writer.u32(s.revengeTarget);
  if (s.coinBoost !== undefined) writer.u16(s.coinBoost);
  if (s.bashCooldown !== undefined && s.bashCooldown > 0) {
    writer.u16(Math.round(s.bashCooldown * 100));
  }
  if (s.tourists !== undefined && s.tourists > 0) writer.u8(s.tourists);
  if (s.tourStops && s.tourStops.length > 0) {
    writer.u8(s.tourStops.length);
    for (const stop of s.tourStops) {
      writer.i32(stop.landmark);
      writer.u8(stop.count);
    }
  }
  if (s.draft !== undefined && s.draft > 0) writer.u8(Math.min(100, Math.round(s.draft * 100)));
  if (s.draftLeader !== undefined) writer.u32(s.draftLeader);

  writer.u8(s.effects.length);
  for (const effect of s.effects) {
    writer.u8(Math.max(0, EFFECT_KINDS.indexOf(effect.kind)));
    writer.i32(effect.remaining * 100);
  }

  if (s.fare !== null) {
    writer.u32(s.fare.customerId);
    writer.i32(s.fare.destination);
    writer.i32(s.fare.timeLeft * 100);
    writer.i32(s.fare.timeLimit * 100);
    writer.i32(s.fare.tips * 100);
    writer.u8(Math.max(0, PASSENGER_KINDS.indexOf(s.fare.passenger)));
    writer.i32(s.fare.bonus * 100);
    writer.u8(s.fare.stopsLeft);
    writer.u8(encodeFareRoleByte(s.fare.role, s.fare.hotPotatoItem));
  }

  if (s.queued && s.queued.length > 0) {
    writer.u8(s.queued.length);
    for (const entry of s.queued) {
      writer.i32(entry.destination);
      writer.u8(Math.max(0, PASSENGER_KINDS.indexOf(entry.passenger)));
      writer.u8(entry.stops);
      writer.u8(encodeFareRoleByte(entry.role, entry.hotPotatoItem));
    }
  }

  if (s.mission !== null) {
    writer.str(s.mission.id);
    writer.str(s.mission.text);
    writer.f64(s.mission.progress);
    writer.f64(s.mission.target);
    writer.i32(s.mission.reward);
    writer.u8(s.mission.done ? 1 : 0);
  }

  return writer.finish();
}

export function decodeBinarySnapshot(data: ArrayBuffer | Uint8Array): SnapshotMessage {
  const reader = new BinaryReader(data);
  const tag = reader.u8();
  if (tag !== BINARY_SNAPSHOT_TAG) {
    throw new Error(`Unexpected snapshot tag: ${tag}`);
  }
  const version = reader.u8();
  if (version !== BINARY_SNAPSHOT_VERSION) {
    throw new Error(`Unsupported binary snapshot version: ${version}`);
  }

  const k = reader.u32();
  const sectionFlags = reader.u8();

  const carCount = reader.u16();
  const c: CarTuple[] = [];
  for (let i = 0; i < carCount; i++) {
    c.push([
      reader.u32(),
      reader.i32() / 100,
      reader.i32() / 100,
      reader.i32() / 100,
      reader.i32() / 1000,
      reader.i32() / 100,
      reader.i32() / 100,
      reader.u8(),
      reader.u32(),
      reader.i8(),
    ]);
  }

  const trafficCount = reader.u16();
  const r: TrafficTuple[] = [];
  for (let i = 0; i < trafficCount; i++) {
    const id = reader.u32();
    const x = reader.i32() / 100;
    const y = reader.i32() / 100;
    const heading = reader.i32() / 1000;
    const flags = reader.u8();
    if ((flags & TRAFFIC_EXTENDED) !== 0) {
      r.push([id, x, y, heading, reader.i32() / 100, flags & ~TRAFFIC_EXTENDED]);
    } else {
      r.push([id, x, y, heading]);
    }
  }

  const customerCount = reader.u16();
  const u: CustomerTuple[] = [];
  for (let i = 0; i < customerCount; i++) {
    const id = reader.u32();
    const x = reader.i32() / 100;
    const y = reader.i32() / 100;
    const destination = reader.i32();
    const layout = reader.u8();
    if (layout === 0) {
      u.push([id, x, y, destination]);
    } else if (layout === 1) {
      u.push([id, x, y, destination, reader.u8(), reader.u8()]);
    } else {
      u.push([id, x, y, destination, reader.u8(), reader.u8(), reader.u8()]);
    }
  }

  const parcelCount = reader.u16();
  const p: ParcelTuple[] = [];
  for (let i = 0; i < parcelCount; i++) {
    p.push([reader.u32(), reader.i32() / 100, reader.i32() / 100, reader.i8()]);
  }

  const coinCount = reader.u16();
  const m: CoinTuple[] = [];
  for (let i = 0; i < coinCount; i++) {
    m.push([reader.u32(), reader.u32()]);
  }

  const boardCount = reader.u16();
  const b: BoardTuple[] = [];
  for (let i = 0; i < boardCount; i++) {
    b.push([reader.u32(), reader.i32() / 100]);
  }

  const w: CrownTuple | null =
    (sectionFlags & SECTION_CROWN) !== 0
      ? [reader.u32(), reader.i32() / 100, reader.i32() / 100]
      : null;

  let e: LiveEventTuple | null | undefined;
  if ((sectionFlags & SECTION_LIVE_EVENT_DEFINED) !== 0) {
    if ((sectionFlags & SECTION_LIVE_EVENT_VALUE) !== 0) {
      const kind = reader.u8();
      const phase = reader.u8();
      const landmark = reader.i32();
      const remaining = reader.i32() / 10;
      const subFlags = reader.u8();
      let sirens: SirenTuple[] | undefined;
      let fugitives: FugitiveTuple[] | undefined;
      let hotPotatoes: HotPotatoTuple[] | undefined;
      let sites: number[] | undefined;
      let busPortals: BusPortalTuple[] | undefined;
      let tourHubs: number[] | undefined;
      let tourBuses: TourBusLoadTuple[] | undefined;
      if ((subFlags & EVENT_HAS_SIRENS) !== 0) {
        const count = reader.u8();
        sirens = [];
        for (let i = 0; i < count; i++) {
          sirens.push([reader.u32(), reader.i32() / 100, reader.i32() / 100]);
        }
      }
      if ((subFlags & EVENT_HAS_FUGITIVES) !== 0) {
        const count = reader.u8();
        fugitives = [];
        for (let i = 0; i < count; i++) {
          fugitives.push([reader.u32(), reader.i32() / 100, reader.i32() / 100]);
        }
      }
      if ((subFlags & EVENT_HAS_HOT_POTATOES) !== 0) {
        const count = reader.u8();
        hotPotatoes = [];
        for (let i = 0; i < count; i++) {
          hotPotatoes.push([
            reader.u32(),
            reader.i32() / 100,
            reader.i32() / 100,
            reader.u8(),
            reader.u16(),
            reader.u8(),
          ]);
        }
      }
      if ((subFlags & EVENT_HAS_SITES) !== 0) {
        const count = reader.u8();
        sites = [];
        for (let i = 0; i < count; i++) sites.push(reader.i32());
      }
      if ((subFlags & EVENT_HAS_BUS_PORTALS) !== 0) {
        const count = reader.u8();
        busPortals = [];
        for (let i = 0; i < count; i++) {
          busPortals.push([reader.u32(), reader.i32() / 100, reader.i32() / 100]);
        }
      }
      if ((subFlags & EVENT_HAS_TOUR_HUBS) !== 0) {
        const count = reader.u8();
        tourHubs = [];
        for (let i = 0; i < count; i++) tourHubs.push(reader.i32());
      }
      if ((subFlags & EVENT_HAS_TOUR_BUSES) !== 0) {
        const count = reader.u8();
        tourBuses = [];
        for (let i = 0; i < count; i++) tourBuses.push([reader.u32(), reader.u8()]);
      }
      if (tourBuses !== undefined) {
        e = [
          kind,
          phase,
          landmark,
          remaining,
          sirens ?? [],
          fugitives ?? [],
          hotPotatoes ?? [],
          sites ?? [],
          busPortals ?? [],
          tourHubs ?? [],
          tourBuses,
        ];
      } else if (tourHubs !== undefined) {
        e = [
          kind,
          phase,
          landmark,
          remaining,
          sirens ?? [],
          fugitives ?? [],
          hotPotatoes ?? [],
          sites ?? [],
          busPortals ?? [],
          tourHubs,
        ];
      } else if (busPortals !== undefined) {
        e = [
          kind,
          phase,
          landmark,
          remaining,
          sirens ?? [],
          fugitives ?? [],
          hotPotatoes ?? [],
          sites ?? [],
          busPortals,
        ];
      } else if (sites !== undefined) {
        e = [
          kind,
          phase,
          landmark,
          remaining,
          sirens ?? [],
          fugitives ?? [],
          hotPotatoes ?? [],
          sites,
        ];
      } else if (hotPotatoes !== undefined) {
        e = [kind, phase, landmark, remaining, sirens ?? [], fugitives ?? [], hotPotatoes];
      } else if (fugitives !== undefined) {
        e = [kind, phase, landmark, remaining, sirens ?? [], fugitives];
      } else if (sirens !== undefined) {
        e = [kind, phase, landmark, remaining, sirens];
      } else {
        e = [kind, phase, landmark, remaining];
      }
    } else {
      e = null;
    }
  }

  let o: ChaosOrbTuple | null | undefined;
  if ((sectionFlags & SECTION_ORB_DEFINED) !== 0) {
    if ((sectionFlags & SECTION_ORB_VALUE) !== 0) {
      const kind = reader.u8();
      const phase = reader.u8();
      const landmark = reader.i32();
      const remaining = reader.i32() / 10;
      const orbFlags = reader.u8();
      if ((orbFlags & ORB_CLAIMER_NET) !== 0 && (orbFlags & ORB_CLAIMER_NAME) !== 0) {
        o = [kind, phase, landmark, remaining, reader.u32(), reader.str()];
      } else if ((orbFlags & ORB_CLAIMER_NET) !== 0) {
        o = [kind, phase, landmark, remaining, reader.u32()];
      } else {
        o = [kind, phase, landmark, remaining];
      }
    } else {
      o = null;
    }
  }

  let h: TrapTuple[] | undefined;
  if ((sectionFlags & SECTION_TRAPS) !== 0) {
    const trapCount = reader.u16();
    h = [];
    for (let i = 0; i < trapCount; i++) {
      h.push([reader.u32(), reader.i32() / 100, reader.i32() / 100, reader.u8()]);
    }
  }

  const net = reader.u32();
  const timeLeft = reader.i32() / 100;
  const money = reader.i32() / 100;
  const fares = reader.u16();
  const poaches = reader.u16();
  const selfFlags = reader.u16();
  const streak = reader.u16();
  const tier = TIER_NAMES[reader.u8()] ?? "plain";
  const rank = reader.u16();
  const ranked = reader.u16();
  const lastInputSeq = reader.u32();
  const nitro = reader.i32() / 10_000;
  const wallet = reader.i32();

  const item: ItemId | null =
    (selfFlags & SELF_HAS_ITEM) !== 0 ? (ITEM_IDS[reader.u8()] ?? ITEM_IDS[0]) : null;
  const combo = (selfFlags & SELF_HAS_COMBO) !== 0 ? reader.u16() : undefined;
  const revengeTarget =
    (selfFlags & SELF_REVENGE_DEFINED) !== 0
      ? (selfFlags & SELF_REVENGE_VALUE) !== 0
        ? reader.u32()
        : null
      : undefined;
  const coinBoost = (selfFlags & SELF_HAS_COIN_BOOST) !== 0 ? reader.u16() : undefined;
  const bashCooldown = (selfFlags & SELF_HAS_BASH_COOLDOWN) !== 0 ? reader.u16() / 100 : undefined;
  const tourists = (selfFlags & SELF_HAS_TOURISTS) !== 0 ? reader.u8() : undefined;
  let tourStops: TourStopLoad[] | undefined;
  if ((selfFlags & SELF_HAS_TOUR_STOPS) !== 0) {
    const stopCount = reader.u8();
    tourStops = [];
    for (let i = 0; i < stopCount; i++) {
      tourStops.push({ landmark: reader.i32(), count: reader.u8() });
    }
  }
  const draft = (selfFlags & SELF_HAS_DRAFT) !== 0 ? reader.u8() / 100 : undefined;
  const draftLeader = (selfFlags & SELF_HAS_DRAFT_LEADER) !== 0 ? reader.u32() : undefined;

  const effectCount = reader.u8();
  const effects: ActiveEffect[] = [];
  for (let i = 0; i < effectCount; i++) {
    effects.push({
      kind: EFFECT_KINDS[reader.u8()] ?? EFFECT_KINDS[0],
      remaining: reader.i32() / 100,
    });
  }

  const fare: SelfState["fare"] =
    (selfFlags & SELF_HAS_FARE) !== 0
      ? (() => {
          const customerId = reader.u32();
          const destination = reader.i32();
          const fTimeLeft = reader.i32() / 100;
          const fTimeLimit = reader.i32() / 100;
          const tips = reader.i32() / 100;
          const passenger = PASSENGER_KINDS[reader.u8()] ?? "regular";
          const bonus = reader.i32() / 100;
          const stopsLeft = reader.u8();
          const roleInfo = decodeFareRoleByte(reader.u8());
          return {
            customerId,
            destination,
            timeLeft: fTimeLeft,
            timeLimit: fTimeLimit,
            tips,
            passenger,
            bonus,
            stopsLeft,
            ...(roleInfo.role !== undefined && { role: roleInfo.role }),
            ...(roleInfo.hotPotatoItem !== undefined && { hotPotatoItem: roleInfo.hotPotatoItem }),
          };
        })()
      : null;

  let queued: QueuedFareView[] | undefined;
  if ((selfFlags & SELF_HAS_QUEUE) !== 0) {
    const queueCount = reader.u8();
    queued = [];
    for (let i = 0; i < queueCount; i++) {
      const destination = reader.i32();
      const passenger = PASSENGER_KINDS[reader.u8()] ?? "regular";
      const stops = reader.u8();
      const roleInfo = decodeFareRoleByte(reader.u8());
      queued.push({
        destination,
        passenger,
        stops,
        ...(roleInfo.role !== undefined && { role: roleInfo.role }),
        ...(roleInfo.hotPotatoItem !== undefined && { hotPotatoItem: roleInfo.hotPotatoItem }),
      });
    }
  }

  const mission: SelfState["mission"] =
    (selfFlags & SELF_HAS_MISSION) !== 0
      ? {
          id: reader.str(),
          text: reader.str(),
          progress: reader.f64(),
          target: reader.f64(),
          reward: reader.i32(),
          done: reader.u8() !== 0,
        }
      : null;

  const s: SelfState = {
    net,
    timeLeft,
    money,
    fares,
    poaches,
    onShift: (selfFlags & SELF_ON_SHIFT) !== 0,
    fare,
    ...(queued !== undefined && { queued }),
    item,
    effects,
    streak,
    tier,
    rank,
    ranked,
    lastInputSeq,
    nitro,
    boosting: (selfFlags & SELF_BOOSTING) !== 0,
    wallet,
    ...(combo !== undefined && { combo }),
    ...(revengeTarget !== undefined && { revengeTarget }),
    ...(coinBoost !== undefined && { coinBoost }),
    ...(bashCooldown !== undefined && { bashCooldown }),
    ...(tourists !== undefined && { tourists }),
    ...(tourStops !== undefined && { tourStops }),
    ...(draft !== undefined && { draft }),
    ...(draftLeader !== undefined && { draftLeader }),
    mission,
  };

  return {
    t: "snapshot",
    k,
    c,
    r,
    u,
    p,
    m,
    b,
    w,
    ...(e !== undefined && { e }),
    ...(o !== undefined && { o }),
    ...(h !== undefined && { h }),
    s,
  };
}
