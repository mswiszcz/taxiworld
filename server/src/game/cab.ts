import type {
  ActiveEffect,
  CarId,
  CarSpec,
  CarState,
  DriveInput,
  DriverId,
  ItemId,
  Landmark,
  StepResult,
} from "@taxiworld/shared";
import type { TipTracker } from "./tips.ts";

export interface CabProfile {
  id: string;
  name: string;
  car: CarId;
  driver: DriverId;
  guest: boolean;
  bot: boolean;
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
}

export interface Cab {
  net: number;
  profile: CabProfile;
  spec: CarSpec;
  car: CarState;
  input: DriveInput;
  lastInputSeq: number;
  lastStep: StepResult;
  parked: boolean;
  parkedSeconds: number;
  onShift: boolean;
  timeLeft: number;
  shiftSeconds: number;
  money: number;
  fares: number;
  poaches: number;
  streak: number;
  fare: Fare | null;
  tips: TipTracker;
  item: ItemId | null;
  itemRequested: boolean;
  effects: ActiveEffect[];
  lastPoachedAt: number;
  lastPoachAt: number;
}
