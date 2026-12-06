import type {
  ActiveEffect,
  CabBody,
  CarId,
  CarSpec,
  CarState,
  DriveInput,
  DriverId,
  Goal,
  Platform,
  ItemId,
  Landmark,
  PassengerKind,
  ShiftStats,
  StampView,
  StepResult,
} from "@taxiworld/shared";
import type { Leg } from "./customers.ts";
import type { InputQueue } from "./inputQueue.ts";
import type { Loadout } from "./progress.ts";
import type { TipTracker } from "./tips.ts";

export interface CabProfile {
  id: string;
  name: string;
  car: CarId;
  driver: DriverId;
  body: CabBody;
  guest: boolean;
  bot: boolean;
  platform: Platform;
  loadout: Loadout;
  passport: StampView[] | null;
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
  item: ItemId | null;
  itemRequested: boolean;
  effects: ActiveEffect[];
  lastPoachedAt: number;
  lastPoachAt: number;
  passport: Map<string, boolean> | null;
  stamps: Map<string, boolean>;
}
