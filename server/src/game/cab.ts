import {
  CAB_SEATS,
  type ActiveEffect,
  type CabBody,
  type CarId,
  type CarSpec,
  type CarState,
  type DriveInput,
  type FareRole,
  type Goal,
  type HotPotatoItem,
  type HotShiftMedalId,
  type Platform,
  type ItemId,
  type Landmark,
  type LiveEventKind,
  type PassengerKind,
  type QuickChatId,
  type ShiftStats,
  type StepResult,
  type TourStopLoad,
  type Vec2,
} from "@taxiworld/shared";
import type { Leg } from "./customers.ts";
import type { InputQueue } from "./inputQueue.ts";
import type { Loadout } from "./progress.ts";
import type { ShortcutTracker } from "./shortcuts.ts";
import type { TipTracker } from "./tips.ts";

export interface CabProfile {
  id: string;
  name: string;
  car: CarId;
  persona: string;
  body: CabBody;
  guest: boolean;
  bot: boolean;
  platform: Platform;
  loadout: Loadout;
  rep?: number;
  testDrive?: boolean;
  firstShiftEligible?: boolean;
  coinBoostShifts?: number;
  startItem?: ItemId;
  binary?: boolean;
  hotShiftMedals?: readonly HotShiftMedalId[];
  ownedEmotes?: readonly QuickChatId[];
}

export interface Fare {
  customerId: number;
  destination: Landmark;
  destinationIndex: number;
  distance: number;
  timeLimit: number;
  timeLeft: number;
  tips: number;
  aboardSeconds: number;
  passenger: PassengerKind;
  bonus: number;
  later: Leg[];
  stops: number;
  driftStacks: number;
  knockedTraffic: Map<number, number>;
  lastDriftSparkAt: Map<number, number>;
  role?: FareRole;
  eventKind?: LiveEventKind;
  hotPotatoItem?: HotPotatoItem;
  hotPotatoPasses?: number;
  hotPotatoLastVictim?: number;
  golden?: boolean;
  dropoffShieldTriggered: boolean;
  dropoffShieldUntil: number;
}

export interface Mission {
  goal: Goal;
  done: boolean;
}

export interface Cab {
  net: number;
  profile: CabProfile;
  spec: CarSpec;
  car: CarState;
  input: DriveInput;
  inputs: InputQueue;
  lastInputSeq: number;
  lastStep: StepResult;
  parked: boolean;
  parkedSeconds: number;
  onShift: boolean;
  timeLeft: number;
  shiftSeconds: number;
  money: number;
  wallet: number;
  stats: ShiftStats;
  mission: Mission | null;
  sessionShift: number;
  carryingSeconds: number;
  contestedPickups: number;
  crowdTotal: number;
  crowdSamples: number;
  streak: number;
  fare: Fare | null;
  fareQueue: Fare[];
  tips: TipTracker;
  shortcuts: ShortcutTracker | null;
  item: ItemId | null;
  itemRequested: boolean;
  bashRequested: boolean;
  bashViewTick: number | undefined;
  bashCooldownUntil: number;
  bashActiveUntil: number;
  bashTargetNet: number | null;
  bashDirX: number;
  bashDirY: number;
  bashSlingshot: boolean;
  draftCharge: number;
  draftLeaderNet: number | null;
  effects: ActiveEffect[];
  vaultSlam: boolean;
  vaultLaunched: boolean;
  lastPinballTipAt: number;
  forcedPinballUntil: number;
  bumperHits: Map<number, number>;
  ankleBiteHits: Map<number, number>;
  lastPoachedAt: number;
  lastPoachAt: number;
  boostAttackUntil: number;
  lastSmashRefillAt: number;
  lastMidasDropAt: number;
  lastDriftArcAt: number;
  lastDriftZapAt: number;
  lastEmoteAt: number;
  tubeExpress: { path: Vec2[]; traveled: number; total: number; speed: number } | null;
  revengeTarget: number | null;
  revengeUntil: number;
  firstShiftEligible: boolean;
  coinBoostShifts: number;
  rep: number;
  hotShiftMedals: Set<HotShiftMedalId>;
  tourDestinations: number[];
  tourSights: Map<number, number>;
}

export function seatsForFare(fare: Pick<Fare, "later">): number {
  return 1 + fare.later.length;
}

export function seatsUsed(cab: Pick<Cab, "fare" | "fareQueue">): number {
  let used = cab.fare ? seatsForFare(cab.fare) : 0;
  for (const queued of cab.fareQueue) used += seatsForFare(queued);
  return used;
}

export function emptySeats(cab: Pick<Cab, "fare" | "fareQueue">): number {
  return Math.max(0, CAB_SEATS - seatsUsed(cab));
}

export function tourStopLoads(destinations: readonly number[]): TourStopLoad[] {
  if (destinations.length === 0) return [];
  const counts = new Map<number, number>();
  for (const landmark of destinations) {
    counts.set(landmark, (counts.get(landmark) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((a, b) => b[1] - a[1] || a[0] - b[0])
    .map(([landmark, count]) => ({ landmark, count }));
}
