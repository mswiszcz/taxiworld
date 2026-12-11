import { z } from "zod";
import {
  CAB_TIERS,
  MAX_MESSAGE_BYTES,
  ITEM_IDS,
  PUBLIC_CITIES,
  type CabTier,
  type CityId,
  type FareRating,
  type ItemId,
  type LicenceGrade,
  type TipKind,
} from "./constants.ts";
import {
  AD_CREATIVE_ID,
  AD_LOADED_MAX,
  ADS_LOADED_ENVELOPE_BYTES,
  type AdAssignment,
} from "./ads.ts";
import { CAB_BODIES } from "./cabBuild.ts";
import {
  CHAOS_ORB_KINDS,
  CHAOS_ORB_PHASES,
  type ChaosOrbKind,
  type ChaosOrbPhase,
} from "./chaosOrb.ts";
import {
  HOT_POTATO_ITEMS,
  LIVE_EVENT_KINDS,
  LIVE_EVENT_PHASES,
  type CustomerRole,
  type FareRole,
  type HotPotatoItem,
  type LiveEventKind,
  type LiveEventPhase,
} from "./liveEvents.ts";
import { DAY_KEY_PATTERN } from "./cityEvents.ts";
import { EFFECT_KINDS, type ActiveEffect, type EffectKind } from "./effects.ts";
import type { ShiftStats } from "./challenges.ts";
import { PASSENGER_KINDS, type PassengerKind } from "./passengers.ts";
import { AIR_STUNT_KINDS, type AirStuntKind } from "./physics.ts";
import {
  PARTY,
  PARTY_BOT_LEVELS,
  PARTY_MAP_CHOICES,
  SHARED_CLOCK_CHOICES,
  parsePartyCode,
  type PartyErrorCode,
  type PartyPhase,
  type PartySettings,
  type RoundEndReason,
} from "./party.ts";
import { CAR_IDS, type CarId, type CarSpec } from "./roster.ts";
import { defaultPersona, personaSchema } from "./persona.ts";
import { QUICK_CHAT_IDS, type QuickChatId } from "./quickChat.ts";
import { PARTY_MOOD_CHOICES, type CityMood } from "./moods.ts";
import { HOT_SHIFT_CITY, HOT_SHIFT_MEDAL_IDS, type HotShiftShiftSummary } from "./hotShift.ts";

export const inputSchema = z.object({
  t: z.literal("input"),
  seq: z.number().int().nonnegative(),
  throttle: z.number().min(-1).max(1),
  steer: z.number().min(-1).max(1),
  handbrake: z.boolean(),
  nitro: z.boolean(),
  viewTick: z.number().finite().nonnegative().optional(),
});
export type InputMessage = z.infer<typeof inputSchema>;

export const partyCodeSchema = z
  .string()
  .max(16)
  .transform((raw, context) => {
    const code = parsePartyCode(raw);
    if (code) return code;
    context.addIssue({ code: "custom", message: "Not a party code" });
    return z.NEVER;
  });

export const partySettingsSchema = z
  .object({
    rounds: z.number().int().min(PARTY.minRounds).max(PARTY.maxRounds),
    maps: z.array(z.enum(PARTY_MAP_CHOICES)).min(PARTY.minRounds).max(PARTY.maxRounds),
    bots: z.enum(PARTY_BOT_LEVELS),
    sharedClock: z.literal(SHARED_CLOCK_CHOICES).nullable(),
    locked: z.boolean(),
    gps: z.boolean(),
    mood: z.enum(PARTY_MOOD_CHOICES).optional(),
    liveEvents: z.boolean().optional(),
  })
  .refine((settings) => settings.maps.length === settings.rounds, {
    message: "Pick one map per round",
    path: ["maps"],
  }) satisfies z.ZodType<PartySettings>;

export const PLATFORMS = ["web", "poki"] as const;
export type Platform = (typeof PLATFORMS)[number];

export const pokiLoadoutSchema = z.object({
  cosmetics: z.record(z.string(), z.string()).default({}),
  plate: z.string().max(16).optional(),
});
export type PokiLoadout = z.infer<typeof pokiLoadoutSchema>;

export const pokiShiftUpdateSchema = z.object({
  rep: z.number().int().min(0).max(1_000_000).default(0),
  loadout: pokiLoadoutSchema.default({ cosmetics: {} }),
  firstShiftEligible: z.boolean().default(false),
  coinBoostShifts: z.number().int().min(0).max(20).default(0),
  startItem: z.enum(ITEM_IDS).optional(),
  testDrive: z.boolean().optional(),
  hotShiftMedals: z.array(z.enum(HOT_SHIFT_MEDAL_IDS)).max(4).optional(),
});
export type PokiShiftUpdate = z.infer<typeof pokiShiftUpdateSchema>;

export const pokiHelloProfileSchema = pokiShiftUpdateSchema.extend({
  id: z.string().regex(/^poki-[A-Za-z0-9_-]{8,64}$/),
  name: z.string().min(1).max(32),
});
export type PokiHelloProfile = z.infer<typeof pokiHelloProfileSchema>;

const helloFields = {
  t: z.literal("hello"),
  token: z.string().min(1).max(200),
  car: z.enum(CAR_IDS),
  persona: z.string().transform((text) => {
    const parsed = personaSchema.safeParse(text);
    return parsed.success ? parsed.data : defaultPersona("male");
  }),
  body: z.enum(CAB_BODIES).optional(),
  platform: z.enum(PLATFORMS).optional(),
  binary: z.boolean().optional(),
  profile: pokiHelloProfileSchema.optional(),
};

export const helloSchema = z.union([
  z.object({
    ...helloFields,
    city: z.enum(PUBLIC_CITIES),
    day: z.string().regex(DAY_KEY_PATTERN),
    hotShift: z.undefined().optional(),
    party: z.undefined().optional(),
  }),
  z.object({
    ...helloFields,
    city: z.literal(HOT_SHIFT_CITY),
    day: z.string().regex(DAY_KEY_PATTERN),
    hotShift: z.literal(true),
    party: z.undefined().optional(),
  }),
  z.object({
    ...helloFields,
    party: partyCodeSchema,
    city: z.undefined().optional(),
    day: z.undefined().optional(),
    hotShift: z.undefined().optional(),
  }),
]);
export type HelloMessage = z.infer<typeof helloSchema>;
export type HelloRequest = z.input<typeof helloSchema>;

export const gameplayMessageSchema = z.discriminatedUnion("t", [
  z.object({ t: z.literal("startShift"), profile: pokiShiftUpdateSchema.optional() }),
  z.object({ t: z.literal("useItem") }),
  z.object({ t: z.literal("bash"), viewTick: z.number().finite().nonnegative().optional() }),
  z.object({ t: z.literal("emote"), emote: z.enum(QUICK_CHAT_IDS) }),
  z.object({
    t: z.literal("devPower"),
    action: z.enum(["grant", "trigger", "clear", "fillNitro", "spawnOrb", "triggerOrb"]),
    item: z.enum(ITEM_IDS).optional(),
    orb: z.enum(CHAOS_ORB_KINDS).optional(),
  }),
  z.object({
    t: z.literal("adsLoaded"),
    ads: z
      .array(z.tuple([z.number().int().nonnegative(), z.string().regex(AD_CREATIVE_ID)]))
      .max(AD_LOADED_MAX),
  }),
  inputSchema,
]);
export type GameplayMessage = z.infer<typeof gameplayMessageSchema>;
export type AdsLoadedMessage = Extract<GameplayMessage, { t: "adsLoaded" }>;

export function adsLoadedMessages(ads: readonly AdAssignment[]): AdsLoadedMessage[] {
  const messages: AdsLoadedMessage[] = [];
  let current: AdAssignment[] = [];
  let bytes = ADS_LOADED_ENVELOPE_BYTES;
  for (const entry of ads) {
    const entryBytes = JSON.stringify(entry).length;
    if (current.length > 0 && bytes + 1 + entryBytes > MAX_MESSAGE_BYTES) {
      messages.push({ t: "adsLoaded", ads: current });
      current = [];
      bytes = ADS_LOADED_ENVELOPE_BYTES;
    }
    bytes += (current.length > 0 ? 1 : 0) + entryBytes;
    current.push(entry);
  }
  if (current.length > 0) messages.push({ t: "adsLoaded", ads: current });
  return messages;
}

export const partyMessageSchema = z.discriminatedUnion("t", [
  z.object({ t: z.literal("partySettings"), settings: partySettingsSchema }),
  z.object({ t: z.literal("startParty") }),
  z.object({ t: z.literal("kick"), id: z.string().min(1).max(200) }),
  z.object({ t: z.literal("backToRoom") }),
  z.object({ t: z.literal("playAgain") }),
]);
export type PartyClientMessage = z.infer<typeof partyMessageSchema>;

export const clientMessageSchema = z.union([
  gameplayMessageSchema,
  helloSchema,
  partyMessageSchema,
]);
export type ClientMessage = z.infer<typeof clientMessageSchema>;
export type ClientRequest = z.input<typeof clientMessageSchema>;

const PARTY_MESSAGE_TYPES: ReadonlySet<ClientMessage["t"]> = new Set(
  partyMessageSchema.options.map((option) => option.shape.t.value),
);

export function isPartyMessage(message: ClientMessage): message is PartyClientMessage {
  return PARTY_MESSAGE_TYPES.has(message.t);
}

export interface RosterEntry {
  net: number;
  name: string;
  car: CarId;
  persona: string;
  bot: boolean;
  build: string;
}

export interface PodiumEntry {
  net: number;
  name: string;
  money: number;
  car: CarId;
  build: string;
  persona: string;
}

export interface CarView {
  net: number;
  x: number;
  y: number;
  z: number;
  heading: number;
  vx: number;
  vy: number;
  drifting: boolean;
  hasFare: boolean;
  onShift: boolean;
  parked: boolean;
  airborne: boolean;
  vip: boolean;
  immune: boolean;
  boosting: boolean;
  tier: CabTier;
  effects: EffectKind[];
  stunt?: AirStuntKind;
}

export interface TrafficView {
  id: number;
  x: number;
  y: number;
  heading: number;
  lift: number;
  knocked: boolean;
  deck: boolean;
}

export interface CustomerView {
  id: number;
  x: number;
  y: number;
  destination: number;
  passenger: PassengerKind;
  stops: number;
  role?: CustomerRole;
  hotPotatoItem?: HotPotatoItem;
}

export interface ParcelView {
  id: number;
  x: number;
  y: number;
  item: ItemId;
}

export const TRAP_KINDS = ["oilSlick", "rocketSpring"] as const;
export type TrapKind = (typeof TRAP_KINDS)[number];

export interface TrapView {
  id: number;
  kind: TrapKind;
  x: number;
  y: number;
}

export interface CoinGroupView {
  site: number;
  mask: number;
}

export interface BoardEntry {
  net: number;
  money: number;
}

export interface CrownView {
  net: number;
  x: number;
  y: number;
}

export interface SirenPickupView {
  id: number;
  x: number;
  y: number;
}

export interface FugitiveView {
  net: number;
  x: number;
  y: number;
}

export interface HotPotatoCarrierView {
  net: number;
  x: number;
  y: number;
  passes: number;
  jackpot: number;
  item: HotPotatoItem;
}

export interface BusPortalView {
  id: number;
  x: number;
  y: number;
}

export interface TourBusLoadView {
  net: number;
  count: number;
}

export interface TourStopLoad {
  landmark: number;
  count: number;
}

export interface LiveEventView {
  kind: LiveEventKind;
  phase: LiveEventPhase;
  landmark: number;
  remaining: number;
  sites?: number[];
  sirens?: SirenPickupView[];
  fugitives?: FugitiveView[];
  hotPotatoes?: HotPotatoCarrierView[];
  busPortals?: BusPortalView[];
  tourHubs?: number[];
  tourBuses?: TourBusLoadView[];
}

export interface ChaosOrbView {
  kind: ChaosOrbKind;
  phase: ChaosOrbPhase;
  landmark: number;
  remaining: number;
  claimerNet?: number;
  claimerName?: string;
}

export interface QueuedFareView {
  destination: number;
  passenger: PassengerKind;
  stops: number;
  role?: FareRole;
  hotPotatoItem?: HotPotatoItem;
}

export interface SelfState {
  net: number;
  timeLeft: number;
  money: number;
  fares: number;
  poaches: number;
  onShift: boolean;
  fare: null | {
    customerId: number;
    destination: number;
    timeLeft: number;
    timeLimit: number;
    tips: number;
    passenger: PassengerKind;
    bonus: number;
    stopsLeft: number;
    role?: FareRole;
    hotPotatoItem?: HotPotatoItem;
  };
  queued?: QueuedFareView[];
  item: ItemId | null;
  effects: ActiveEffect[];
  streak: number;
  tier: CabTier;
  rank: number;
  ranked: number;
  lastInputSeq: number;
  nitro: number;
  boosting: boolean;
  wallet: number;
  combo?: number;
  revengeTarget?: number | null;
  coinBoost?: number;
  bashCooldown?: number;
  tourists?: number;
  tourStops?: TourStopLoad[];
  draft?: number;
  draftLeader?: number;
  mission: null | {
    id: string;
    text: string;
    progress: number;
    target: number;
    reward: number;
    done: boolean;
  };
}

export interface Snapshot {
  tick: number;
  cars: CarView[];
  traffic: TrafficView[];
  customers: CustomerView[];
  parcels: ParcelView[];
  coins: CoinGroupView[];
  board: BoardEntry[];
  crown: CrownView | null;
  liveEvent?: LiveEventView | null;
  chaosOrb?: ChaosOrbView | null;
  traps?: TrapView[];
  self: SelfState;
}

export type CarTuple = [
  net: number,
  x: number,
  y: number,
  z: number,
  heading: number,
  vx: number,
  vy: number,
  flags: number,
  effects: number,
  tier: number,
];
export type TrafficTuple =
  | [id: number, x: number, y: number, heading: number]
  | [id: number, x: number, y: number, heading: number, lift: number, flags: number];

const TRAFFIC_KNOCKED = 1;
const TRAFFIC_DECK = 2;
const CUSTOMER_EVENT_VIP = 1;
const CUSTOMER_ROBBER = 2;
const CUSTOMER_HOT_POTATO = 4;
const CUSTOMER_TOURIST = 8;
const CUSTOMER_HOT_POTATO_BRIEFCASE = 16;
export type CustomerTuple =
  | [id: number, x: number, y: number, destination: number]
  | [id: number, x: number, y: number, destination: number, passenger: number, stops: number]
  | [
      id: number,
      x: number,
      y: number,
      destination: number,
      passenger: number,
      stops: number,
      flags: number,
    ];
export type ParcelTuple = [id: number, x: number, y: number, item: number];
export type TrapTuple = [id: number, x: number, y: number, kind: number];
export type CoinTuple = [site: number, mask: number];
export type BoardTuple = [net: number, money: number];
export type CrownTuple = [net: number, x: number, y: number];
export type SirenTuple = [id: number, x: number, y: number];
export type FugitiveTuple = [net: number, x: number, y: number];
export type HotPotatoTuple = [
  net: number,
  x: number,
  y: number,
  passes: number,
  jackpot: number,
  item: number,
];
export type BusPortalTuple = [id: number, x: number, y: number];
export type TourBusLoadTuple = [net: number, count: number];
export type LiveEventTuple =
  | [kind: number, phase: number, landmark: number, remaining: number]
  | [kind: number, phase: number, landmark: number, remaining: number, sirens: SirenTuple[]]
  | [
      kind: number,
      phase: number,
      landmark: number,
      remaining: number,
      sirens: SirenTuple[],
      fugitives: FugitiveTuple[],
    ]
  | [
      kind: number,
      phase: number,
      landmark: number,
      remaining: number,
      sirens: SirenTuple[],
      fugitives: FugitiveTuple[],
      hotPotatoes: HotPotatoTuple[],
    ]
  | [
      kind: number,
      phase: number,
      landmark: number,
      remaining: number,
      sirens: SirenTuple[],
      fugitives: FugitiveTuple[],
      hotPotatoes: HotPotatoTuple[],
      sites: number[],
    ]
  | [
      kind: number,
      phase: number,
      landmark: number,
      remaining: number,
      sirens: SirenTuple[],
      fugitives: FugitiveTuple[],
      hotPotatoes: HotPotatoTuple[],
      sites: number[],
      busPortals: BusPortalTuple[],
    ]
  | [
      kind: number,
      phase: number,
      landmark: number,
      remaining: number,
      sirens: SirenTuple[],
      fugitives: FugitiveTuple[],
      hotPotatoes: HotPotatoTuple[],
      sites: number[],
      busPortals: BusPortalTuple[],
      tourHubs: number[],
    ]
  | [
      kind: number,
      phase: number,
      landmark: number,
      remaining: number,
      sirens: SirenTuple[],
      fugitives: FugitiveTuple[],
      hotPotatoes: HotPotatoTuple[],
      sites: number[],
      busPortals: BusPortalTuple[],
      tourHubs: number[],
      tourBuses: TourBusLoadTuple[],
    ];
export type ChaosOrbTuple =
  | [kind: number, phase: number, landmark: number, remaining: number]
  | [kind: number, phase: number, landmark: number, remaining: number, claimerNet: number]
  | [
      kind: number,
      phase: number,
      landmark: number,
      remaining: number,
      claimerNet: number,
      claimerName: string,
    ];

export interface SnapshotMessage {
  t: "snapshot";
  k: number;
  c: CarTuple[];
  r: TrafficTuple[];
  u: CustomerTuple[];
  p: ParcelTuple[];
  m: CoinTuple[];
  b: BoardTuple[];
  w: CrownTuple | null;
  e?: LiveEventTuple | null;
  o?: ChaosOrbTuple | null;
  h?: TrapTuple[];
  s: SelfState;
}

const CAR_FLAGS = {
  drifting: 1,
  hasFare: 2,
  onShift: 4,
  parked: 8,
  airborne: 16,
  vip: 32,
  immune: 64,
  boosting: 128,
} as const;
const TIER_NAMES: readonly CabTier[] = CAB_TIERS.map((entry) => entry.tier);
const STUNT_BITS_SHIFT = 28;
const STUNT_BITS_MASK = 0x7;

function encodeStuntBits(stunt: AirStuntKind | undefined): number {
  if (!stunt) return 0;
  const index = AIR_STUNT_KINDS.indexOf(stunt);
  return index >= 0 ? (index + 1) << STUNT_BITS_SHIFT : 0;
}

function decodeStuntBits(bits: number): AirStuntKind | undefined {
  const index = (bits >>> STUNT_BITS_SHIFT) & STUNT_BITS_MASK;
  return index > 0 ? AIR_STUNT_KINDS[index - 1] : undefined;
}

const cm = (value: number) => Math.round(value * 100) / 100;
const mrad = (value: number) => Math.round(value * 1000) / 1000;
const fourDecimals = (value: number) => Math.round(value * 10_000) / 10_000;

export function effectBits(effects: readonly EffectKind[]): number {
  return effects.reduce((bits, kind) => bits | (1 << EFFECT_KINDS.indexOf(kind)), 0);
}

export function effectsFromBits(bits: number): EffectKind[] {
  return EFFECT_KINDS.filter((_, index) => (bits & (1 << index)) !== 0);
}

export function encodeCar(car: CarView): CarTuple {
  const flags =
    (car.drifting ? CAR_FLAGS.drifting : 0) |
    (car.hasFare ? CAR_FLAGS.hasFare : 0) |
    (car.onShift ? CAR_FLAGS.onShift : 0) |
    (car.parked ? CAR_FLAGS.parked : 0) |
    (car.airborne ? CAR_FLAGS.airborne : 0) |
    (car.vip ? CAR_FLAGS.vip : 0) |
    (car.immune ? CAR_FLAGS.immune : 0) |
    (car.boosting ? CAR_FLAGS.boosting : 0);
  return [
    car.net,
    cm(car.x),
    cm(car.y),
    cm(car.z),
    mrad(car.heading),
    cm(car.vx),
    cm(car.vy),
    flags,
    effectBits(car.effects) | encodeStuntBits(car.stunt),
    TIER_NAMES.indexOf(car.tier),
  ];
}

export function decodeCar([
  net,
  x,
  y,
  z,
  heading,
  vx,
  vy,
  flags,
  effects,
  tier,
]: CarTuple): CarView {
  const stunt = decodeStuntBits(effects);
  return {
    net,
    x,
    y,
    z,
    heading,
    vx,
    vy,
    drifting: (flags & CAR_FLAGS.drifting) !== 0,
    hasFare: (flags & CAR_FLAGS.hasFare) !== 0,
    onShift: (flags & CAR_FLAGS.onShift) !== 0,
    parked: (flags & CAR_FLAGS.parked) !== 0,
    airborne: (flags & CAR_FLAGS.airborne) !== 0,
    vip: (flags & CAR_FLAGS.vip) !== 0,
    immune: (flags & CAR_FLAGS.immune) !== 0,
    boosting: (flags & CAR_FLAGS.boosting) !== 0,
    tier: TIER_NAMES[tier] ?? "plain",
    effects: effectsFromBits(effects),
    ...(stunt && { stunt }),
  };
}

export function encodeTraffic(car: TrafficView): TrafficTuple {
  const tuple = [car.id, cm(car.x), cm(car.y), mrad(car.heading)] as const;
  const flags = (car.knocked ? TRAFFIC_KNOCKED : 0) | (car.deck ? TRAFFIC_DECK : 0);
  return flags > 0 ? [...tuple, cm(car.lift), flags] : [...tuple];
}

export function encodeCustomer(customer: CustomerView): CustomerTuple {
  const base: [number, number, number, number] = [
    customer.id,
    cm(customer.x),
    cm(customer.y),
    customer.destination,
  ];
  const flags =
    customer.role === "eventVip"
      ? CUSTOMER_EVENT_VIP
      : customer.role === "robber"
        ? CUSTOMER_ROBBER
        : customer.role === "hotPotato"
          ? CUSTOMER_HOT_POTATO |
            (customer.hotPotatoItem === "briefcase" ? CUSTOMER_HOT_POTATO_BRIEFCASE : 0)
          : customer.role === "tourist"
            ? CUSTOMER_TOURIST
            : 0;
  if (flags === 0 && customer.passenger === "regular" && customer.stops === 1) return base;
  const withKind: [number, number, number, number, number, number] = [
    ...base,
    PASSENGER_KINDS.indexOf(customer.passenger),
    customer.stops,
  ];
  return flags === 0 ? withKind : [...withKind, flags];
}

export function encodeParcel(parcel: ParcelView): ParcelTuple {
  return [parcel.id, cm(parcel.x), cm(parcel.y), ITEM_IDS.indexOf(parcel.item)];
}

export function encodeTrap(trap: TrapView): TrapTuple {
  return [trap.id, cm(trap.x), cm(trap.y), TRAP_KINDS.indexOf(trap.kind)];
}

export function encodeCoins(group: CoinGroupView): CoinTuple {
  return [group.site, group.mask];
}

export function encodeSelf(self: SelfState): SelfState {
  return {
    ...self,
    timeLeft: cm(self.timeLeft),
    nitro: fourDecimals(self.nitro),
    ...(self.bashCooldown !== undefined &&
      self.bashCooldown > 0 && { bashCooldown: cm(self.bashCooldown) }),
    ...(self.draft !== undefined && self.draft > 0 && { draft: cm(self.draft) }),
    ...(self.draftLeader !== undefined && { draftLeader: self.draftLeader }),
    fare: self.fare && {
      ...self.fare,
      timeLeft: cm(self.fare.timeLeft),
      timeLimit: cm(self.fare.timeLimit),
      bonus: cm(self.fare.bonus),
    },
    effects: self.effects.map((effect) => ({ kind: effect.kind, remaining: cm(effect.remaining) })),
  };
}

export function encodeSnapshot(snapshot: Snapshot): SnapshotMessage {
  return {
    t: "snapshot",
    k: snapshot.tick,
    c: snapshot.cars.map(encodeCar),
    r: snapshot.traffic.map(encodeTraffic),
    u: snapshot.customers.map(encodeCustomer),
    p: snapshot.parcels.map(encodeParcel),
    m: snapshot.coins.map(encodeCoins),
    b: snapshot.board.map((entry) => [entry.net, entry.money]),
    w: snapshot.crown && [snapshot.crown.net, cm(snapshot.crown.x), cm(snapshot.crown.y)],
    ...(snapshot.liveEvent !== undefined && {
      e: encodeLiveEvent(snapshot.liveEvent),
    }),
    ...(snapshot.chaosOrb !== undefined && {
      o: encodeChaosOrb(snapshot.chaosOrb),
    }),
    ...(snapshot.traps !== undefined && {
      h: snapshot.traps.map(encodeTrap),
    }),
    s: encodeSelf(snapshot.self),
  };
}

export function encodeLiveEvent(event: LiveEventView | null): LiveEventTuple | null {
  if (!event) return null;
  const base: [number, number, number, number] = [
    LIVE_EVENT_KINDS.indexOf(event.kind),
    LIVE_EVENT_PHASES.indexOf(event.phase),
    event.landmark,
    Math.round(event.remaining * 10) / 10,
  ];
  const sirens: SirenTuple[] =
    event.sirens && event.sirens.length > 0
      ? event.sirens.map((s) => [s.id, cm(s.x), cm(s.y)])
      : [];
  const fugitives: FugitiveTuple[] =
    event.fugitives && event.fugitives.length > 0
      ? event.fugitives.map((f) => [f.net, cm(f.x), cm(f.y)])
      : [];
  const hotPotatoes: HotPotatoTuple[] =
    event.hotPotatoes && event.hotPotatoes.length > 0
      ? event.hotPotatoes.map((hp) => [
          hp.net,
          cm(hp.x),
          cm(hp.y),
          hp.passes,
          Math.round(hp.jackpot),
          Math.max(0, HOT_POTATO_ITEMS.indexOf(hp.item)),
        ])
      : [];
  const sites: number[] = event.sites && event.sites.length > 0 ? [...event.sites] : [];
  const busPortals: BusPortalTuple[] =
    event.busPortals && event.busPortals.length > 0
      ? event.busPortals.map((p) => [p.id, cm(p.x), cm(p.y)])
      : [];
  const tourHubs: number[] = event.tourHubs && event.tourHubs.length > 0 ? [...event.tourHubs] : [];
  const tourBuses: TourBusLoadTuple[] =
    event.tourBuses && event.tourBuses.length > 0
      ? event.tourBuses.map((b) => [b.net, b.count])
      : [];

  if (tourBuses.length > 0) {
    return [...base, sirens, fugitives, hotPotatoes, sites, busPortals, tourHubs, tourBuses];
  }
  if (tourHubs.length > 0) {
    return [...base, sirens, fugitives, hotPotatoes, sites, busPortals, tourHubs];
  }
  if (busPortals.length > 0) {
    return [...base, sirens, fugitives, hotPotatoes, sites, busPortals];
  }
  if (sites.length > 0) {
    return [...base, sirens, fugitives, hotPotatoes, sites];
  }
  if (hotPotatoes.length > 0) {
    return [...base, sirens, fugitives, hotPotatoes];
  }
  if (fugitives.length > 0) {
    return [...base, sirens, fugitives];
  }
  if (sirens.length > 0) {
    return [...base, sirens];
  }
  return base;
}

function encodeChaosOrb(orb: ChaosOrbView | null): ChaosOrbTuple | null {
  if (!orb) return null;
  const base: [number, number, number, number] = [
    CHAOS_ORB_KINDS.indexOf(orb.kind),
    CHAOS_ORB_PHASES.indexOf(orb.phase),
    orb.landmark,
    Math.round(orb.remaining * 10) / 10,
  ];
  if (orb.claimerNet === undefined) return base;
  if (orb.claimerName === undefined) return [...base, orb.claimerNet];
  return [...base, orb.claimerNet, orb.claimerName];
}

export function decodeSnapshot(message: SnapshotMessage): Snapshot {
  return {
    tick: message.k,
    cars: message.c.map(decodeCar),
    traffic: message.r.map(([id, x, y, heading, lift = 0, flags = 0]) => ({
      id,
      x,
      y,
      heading,
      lift,
      knocked: (flags & TRAFFIC_KNOCKED) !== 0,
      deck: (flags & TRAFFIC_DECK) !== 0,
    })),
    customers: message.u.map(([id, x, y, destination, passenger, stops, flags = 0]) => ({
      id,
      x,
      y,
      destination,
      passenger: PASSENGER_KINDS[passenger ?? 0] ?? "regular",
      stops: stops ?? 1,
      ...((flags & CUSTOMER_HOT_POTATO) !== 0
        ? {
            role: "hotPotato" as const,
            hotPotatoItem:
              (flags & CUSTOMER_HOT_POTATO_BRIEFCASE) !== 0
                ? ("briefcase" as const)
                : ("minister" as const),
          }
        : (flags & CUSTOMER_TOURIST) !== 0
          ? { role: "tourist" as const }
          : (flags & CUSTOMER_ROBBER) !== 0
            ? { role: "robber" as const }
            : (flags & CUSTOMER_EVENT_VIP) !== 0
              ? { role: "eventVip" as const }
              : {}),
    })),
    parcels: message.p.map(([id, x, y, item]) => ({
      id,
      x,
      y,
      item: ITEM_IDS[item ?? 0] ?? ITEM_IDS[0],
    })),
    coins: message.m.map(([site, mask]) => ({ site, mask })),
    board: message.b.map(([net, money]) => ({ net, money })),
    crown: message.w && { net: message.w[0], x: message.w[1], y: message.w[2] },
    ...(message.e !== undefined && {
      liveEvent: message.e
        ? {
            kind: LIVE_EVENT_KINDS[message.e[0]] ?? LIVE_EVENT_KINDS[0],
            phase: LIVE_EVENT_PHASES[message.e[1]] ?? LIVE_EVENT_PHASES[0],
            landmark: message.e[2],
            remaining: message.e[3],
            ...(message.e[4] &&
              message.e[4].length > 0 && {
                sirens: message.e[4].map(([id, x, y]) => ({ id, x, y })),
              }),
            ...(message.e[5] &&
              message.e[5].length > 0 && {
                fugitives: message.e[5].map(([net, x, y]) => ({ net, x, y })),
              }),
            ...(message.e[6] &&
              message.e[6].length > 0 && {
                hotPotatoes: message.e[6].map(([net, x, y, passes, jackpot, item]) => ({
                  net,
                  x,
                  y,
                  passes,
                  jackpot,
                  item: HOT_POTATO_ITEMS[item ?? 0] ?? "minister",
                })),
              }),
            ...(message.e[7] && message.e[7].length > 0 && { sites: [...message.e[7]] }),
            ...(message.e[8] &&
              message.e[8].length > 0 && {
                busPortals: message.e[8].map(([id, x, y]) => ({ id, x, y })),
              }),
            ...(message.e[9] && message.e[9].length > 0 && { tourHubs: [...message.e[9]] }),
            ...(message.e[10] &&
              message.e[10].length > 0 && {
                tourBuses: message.e[10].map(([net, count]) => ({ net, count })),
              }),
          }
        : null,
    }),
    ...(message.o !== undefined && {
      chaosOrb: message.o
        ? {
            kind: CHAOS_ORB_KINDS[message.o[0]] ?? CHAOS_ORB_KINDS[0],
            phase: CHAOS_ORB_PHASES[message.o[1]] ?? CHAOS_ORB_PHASES[0],
            landmark: message.o[2],
            remaining: message.o[3],
            ...(message.o[4] !== undefined && { claimerNet: message.o[4] }),
            ...(message.o[5] !== undefined && { claimerName: message.o[5] }),
          }
        : null,
    }),
    ...(message.h !== undefined && {
      traps: message.h.map(([id, x, y, kind]) => ({
        id,
        x,
        y,
        kind: TRAP_KINDS[kind] ?? TRAP_KINDS[0],
      })),
    }),
    self: message.s,
  };
}

export type SpinCause = "royalEscort" | "ankleBite";

export type GameEvent =
  | {
      kind: "pickup";
      net: number;
      customerId: number;
      destination: number;
      passenger: PassengerKind;
      stops: number;
    }
  | {
      kind: "dropoff";
      net: number;
      rating: FareRating;
      earned: number;
      timeBonus: number;
      passenger: PassengerKind;
      tips: number;
      bonus: number;
      stopsLeft: number;
      next: number | null;
      landmark: number;
      comboMult?: number;
      streakBonus?: number;
      speedBonus?: number;
      rushHour?: boolean;
      event?: LiveEventKind;
      role?: FareRole;
      reunionBonus?: number;
    }
  | { kind: "wreck"; net: number; amount: number; bonus: number; combo: number }
  | { kind: "driftStack"; net: number; stacks: number; bonus: number }
  | { kind: "fareFailed"; net: number }
  | {
      kind: "tip";
      net: number;
      tip: TipKind;
      amount: number;
      combo: number;
      shortcut?: string;
      stunts?: number;
    }
  | { kind: "splash"; net: number }
  | {
      kind: "poach";
      net: number;
      victim: number;
      customerId: number;
      tip: number;
      bounty: number;
      cause: "ram";
      instant?: boolean;
      queued?: boolean;
      revenge?: number;
    }
  | { kind: "bashShove"; net: number; victim: number }
  | { kind: "tourSpill"; net: number; victim: number; money: number }
  | { kind: "liveEventStarted"; event: LiveEventKind; landmark: number; sites?: number[] }
  | { kind: "sirenPicked"; net: number; sirenId: number }
  | { kind: "getawayGadget"; net: number; item: ItemId }
  | { kind: "busPortalEntered"; net: number; portalId: number; converted?: number }
  | {
      kind: "tourScoop";
      net: number;
      count: number;
      capacity: number;
      destination: number;
      x?: number;
      y?: number;
    }
  | { kind: "tourSight"; net: number; landmark: number; riders: number; amount: number }
  | {
      kind: "tourUnload";
      net: number;
      landmark?: number;
      riders: number;
      earned: number;
      remaining?: number;
      crowdMult?: number;
      auto?: boolean;
    }
  | {
      kind: "tourSteal";
      net: number;
      victim: number;
      stolen: number;
      total: number;
      tip: number;
    }
  | {
      kind: "arrest";
      net: number;
      victim: number;
      customerId: number;
      tip: number;
      precinct: number;
    }
  | {
      kind: "bash";
      net: number;
      target?: number;
      x: number;
      y: number;
      dx: number;
      dy: number;
      slingshot?: boolean;
    }
  | { kind: "bashClash"; net: number; other: number; x: number; y: number }
  | { kind: "slingshot"; net: number; leader: number; x: number; y: number }
  | {
      kind: "shockwave";
      net: number;
      x: number;
      y: number;
      radius: number;
      cause?: "vault";
    }
  | { kind: "bumperPunt"; net: number; victim: number; x: number; y: number; bonus: number }
  | {
      kind: "ankleBite";
      net: number;
      victim: number;
      x: number;
      y: number;
      money: number;
      coins: number;
    }
  | { kind: "pinballBounce"; net: number; x: number; y: number }
  | { kind: "parcel"; net: number; item: ItemId }
  | { kind: "itemUsed"; net: number; item: ItemId }
  | { kind: "emote"; net: number; emote: QuickChatId }
  | { kind: "midasCash"; net: number; x: number; y: number; money: number }
  | {
      kind: "tubeExpress";
      net: number;
      fromX: number;
      fromY: number;
      toX: number;
      toY: number;
      duration: number;
    }
  | { kind: "escortBurst"; net: number; attacker: number; x: number; y: number }
  | { kind: "trapPlaced"; net: number; trap: TrapKind; x: number; y: number }
  | {
      kind: "trapHit";
      net: number;
      owner: number;
      trap: TrapKind;
      x: number;
      y: number;
      bonus: number;
    }
  | { kind: "driftArc"; net: number; fromX: number; fromY: number; toX: number; toY: number }
  | { kind: "coin"; net: number; site: number; coin: number; amount: number }
  | { kind: "coinTrail"; net: number; site: number; amount: number }
  | { kind: "missionDone"; net: number; mission: string; reward: number }
  | { kind: "spun"; net: number; cause: SpinCause }
  | {
      kind: "shiftOver";
      net: number;
      money: number;
      fares: number;
      poaches: number;
      rank: number;
      ranked: number;
      grade: LicenceGrade;
      payout: number;
      walletEarned: number;
      bonus?: string;
      firstShiftBonus?: number;
      coinBoostBonus?: number;
      testDrive?: boolean;
      repEarned?: number;
      tierBefore?: number;
      tierAfter?: number;
      podium?: PodiumEntry[];
      shiftRef?: string;
      stats?: ShiftStats;
      hotShift?: HotShiftShiftSummary;
    }
  | { kind: "propBroken"; net: number; prop: number }
  | { kind: "propRestored"; prop: number }
  | { kind: "joined"; net: number; player: RosterEntry }
  | { kind: "left"; net: number }
  | { kind: "chaosOrbSpawned"; orb: ChaosOrbKind; landmark: number }
  | {
      kind: "chaosOrbClaimed";
      net: number;
      orb: ChaosOrbKind;
      landmark: number;
      bounty: number;
      windup: number;
      claimerName: string;
    }
  | { kind: "chaosOrbStarted"; orb: ChaosOrbKind; claimerNet: number; duration: number }
  | { kind: "quakeTremor" }
  | {
      kind: "hotPotatoPassed";
      net: number;
      victim: number;
      passes: number;
      jackpot: number;
      item: HotPotatoItem;
    };

export interface WelcomeMessage {
  t: "welcome";
  selfId: string;
  net: number;
  city: string;
  day: string;
  tickRate: number;
  resumed: boolean;
  roster: RosterEntry[];
  plate: string | undefined;
  brokenProps: number[];
  spec: CarSpec;
  ads: AdAssignment[];
  hotDrop?: boolean;
  hotShift?: boolean;
  chargedStart?: ItemId;
  mood?: CityMood;
}

export interface PartyMemberView {
  id: string;
  name: string;
  car: CarId;
  persona: string;
  connected: boolean;
  isHost: boolean;
  inRound: boolean;
  driving: boolean;
  roundMoney: number | null;
  rounds: (number | null)[];
  total: number;
}

export interface PartyStateMessage {
  t: "partyState";
  code: string;
  hostId: string;
  phase: PartyPhase;
  settings: PartySettings;
  members: PartyMemberView[];
  round: number | null;
  map: CityId | null;
  day: string | null;
  nextMap: CityId | null;
  endsInMs: number | null;
}

export interface RoundStartMessage {
  t: "roundStart";
  round: number;
  map: CityId;
  day: string;
  startTick: number;
  roundSeconds: number;
}

export interface RoundStandingView {
  id: string;
  name: string;
  money: number;
  fares: number;
  grade: LicenceGrade;
  total: number;
}

export interface RoundEndMessage {
  t: "roundEnd";
  round: number;
  map: CityId;
  reason: RoundEndReason;
  standings: RoundStandingView[];
}

export interface PartyResultEntry {
  id: string;
  name: string;
  car: CarId;
  place: number;
  total: number;
  rounds: (number | null)[];
}

export interface PartyResultsMessage {
  t: "partyResults";
  standings: PartyResultEntry[];
}

export interface PartyErrorMessage {
  t: "partyError";
  code: PartyErrorCode;
  message: string;
}

export type ServerMessage =
  | WelcomeMessage
  | SnapshotMessage
  | { t: "events"; events: GameEvent[] }
  | { t: "ads"; ads: AdAssignment[] }
  | { t: "error"; code: "unauthorized" | "badMessage" | "carLocked"; message: string }
  | PartyStateMessage
  | RoundStartMessage
  | RoundEndMessage
  | PartyResultsMessage
  | PartyErrorMessage;

export interface AuthUser {
  id: string;
  username: string;
  guest: boolean;
}

export interface AuthResponse {
  token: string;
  user: AuthUser;
}

export interface LeaderboardEntry {
  username: string;
  money: number;
  fares: number;
  grade: LicenceGrade;
  car: CarId;
  playedAt: string;
}
