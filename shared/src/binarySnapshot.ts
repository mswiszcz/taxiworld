import { CAB_TIERS, ITEM_IDS, type CabTier, type ItemId } from "./constants.ts";
import { EFFECT_KINDS, type ActiveEffect } from "./effects.ts";
import { PASSENGER_KINDS } from "./passengers.ts";
import type {
  BoardTuple,
  CarTuple,
  ChaosOrbTuple,
  CoinTuple,
  CrownTuple,
  CustomerTuple,
  ParcelTuple,
  QueuedFareView,
  SelfState,
  SnapshotMessage,
  SurgeTuple,
  TrafficTuple,
  TrapTuple,
} from "./protocol.ts";

export const BINARY_SNAPSHOT_TAG = 0x53;
export const BINARY_SNAPSHOT_VERSION = 1;

const SECTION_CROWN = 1;
const SECTION_SURGE_DEFINED = 2;
const SECTION_SURGE_VALUE = 4;
const SECTION_ORB_DEFINED = 8;
const SECTION_ORB_VALUE = 16;
const SECTION_TRAPS = 32;

const TRAFFIC_EXTENDED = 0x80;
const ORB_CLAIMER_NET = 1;
const ORB_CLAIMER_NAME = 2;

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
    (message.z !== undefined ? SECTION_SURGE_DEFINED : 0) |
    (message.z ? SECTION_SURGE_VALUE : 0) |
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

  if (message.z) {
    writer.i32(message.z[0]);
    writer.i32(message.z[1] * 10);
    writer.u8(message.z[2] ?? 0);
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
    (s.bashCooldown !== undefined && s.bashCooldown > 0 ? SELF_HAS_BASH_COOLDOWN : 0);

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
  }

  if (s.queued && s.queued.length > 0) {
    writer.u8(s.queued.length);
    for (const entry of s.queued) {
      writer.i32(entry.destination);
      writer.u8(Math.max(0, PASSENGER_KINDS.indexOf(entry.passenger)));
      writer.u8(entry.stops);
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

  let z: SurgeTuple | null | undefined;
  if ((sectionFlags & SECTION_SURGE_DEFINED) !== 0) {
    if ((sectionFlags & SECTION_SURGE_VALUE) !== 0) {
      const landmark = reader.i32();
      const remaining = reader.i32() / 10;
      const kind = reader.u8();
      z = kind === 1 || kind === 2 ? [landmark, remaining, kind] : [landmark, remaining];
    } else {
      z = null;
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
      ? {
          customerId: reader.u32(),
          destination: reader.i32(),
          timeLeft: reader.i32() / 100,
          timeLimit: reader.i32() / 100,
          tips: reader.i32() / 100,
          passenger: PASSENGER_KINDS[reader.u8()] ?? "regular",
          bonus: reader.i32() / 100,
          stopsLeft: reader.u8(),
        }
      : null;

  let queued: QueuedFareView[] | undefined;
  if ((selfFlags & SELF_HAS_QUEUE) !== 0) {
    const queueCount = reader.u8();
    queued = [];
    for (let i = 0; i < queueCount; i++) {
      queued.push({
        destination: reader.i32(),
        passenger: PASSENGER_KINDS[reader.u8()] ?? "regular",
        stops: reader.u8(),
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
    ...(z !== undefined && { z }),
    ...(o !== undefined && { o }),
    ...(h !== undefined && { h }),
    s,
  };
}
