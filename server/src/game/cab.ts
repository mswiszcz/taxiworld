import type {
  ActiveEffect,
  CabBody,
  CarId,
  CarSpec,
  CarState,
  DriveInput,
  Goal,
  HotShiftMedalId,
  Platform,
  ItemId,
  Landmark,
  PassengerKind,
  QuickChatId,
  ShiftStats,
  StampView,
  StepResult,
  Vec2,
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
  passport: StampView[] | null;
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
  lastScareAt: number;
  seen: Set<number>;
  surge: boolean;
  megaSurge?: boolean;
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
  tips: TipTracker;
  shortcuts: ShortcutTracker | null;
  item: ItemId | null;
  itemRequested: boolean;
  effects: ActiveEffect[];
  vaultSlam: boolean;
  vaultLaunched: boolean;
  lastPinballTipAt: number;
  lastPoachedAt: number;
  lastPoachAt: number;
  boostAttackUntil: number;
  lastSmashRefillAt: number;
  lastMidasDropAt: number;
  lastDriftArcAt: number;
  lastEmoteAt: number;
  tubeExpress: { path: Vec2[]; traveled: number; total: number; speed: number } | null;
  revengeTarget: number | null;
  revengeUntil: number;
  firstShiftEligible: boolean;
  coinBoostShifts: number;
  passport: Map<string, boolean> | null;
  stamps: Map<string, boolean>;
  rep: number;
  hotShiftMedals: Set<HotShiftMedalId>;
}
