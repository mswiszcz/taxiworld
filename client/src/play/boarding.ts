import type { CollisionWorld, CustomerView, Vec2 } from "@taxiworld/shared";
import {
  riderArc,
  riderDoor,
  riderSide,
  type CabHeading,
  type RiderTransfer,
} from "../game/riderMotion.ts";
import { PASSENGER_HEX } from "../render/models/people.ts";
import { Riders, riderIds } from "../render/passengers.ts";
import type { Jumper as JumperPose } from "../render/worldView.ts";

const JUMP_SECONDS = 0.6;
const JUMP_HEIGHT = 3;
const POACH_JUMP_DISTANCE = 4;
const BOARD_SECONDS = 0.55;
const BOARD_HEIGHT = 0.9;
const ALIGHT_SECONDS = 0.45;
const ALIGHT_HEIGHT = 0.75;
const ALIGHT_DISTANCE = 2.3;
const ALIGHT_CHEER = 1.5;
const ALIGHT_SPACING = 0.8;
const RIDER_STAGGER = 0.15;
const RIDER_TINT = "#ffd23f";
const TOURIST_TINT = "#06b6d4";
const TOUR_HOP_ON_SECONDS = 0.48;
const TOUR_HOP_ON_HEIGHT = 2.1;
const TOUR_HOP_OFF_SECONDS = 0.45;
const TOUR_HOP_OFF_HEIGHT = 1.6;
const TOUR_HOP_OFF_STAGGER = 0.09;

interface BoardingDeps {
  world: Pick<CollisionWorld, "isInWater" | "insideBuilding" | "isBlocked">;
  kerbSpots: (customer: CustomerView) => Vec2[];
  cabPose: (net: number) => CabHeading | undefined;
  swingDoor: (net: number) => void;
}

interface Jumping {
  figures: JumperPose[];
  hidden: Set<number>;
}

interface Jumper {
  customerId: number;
  from: Vec2;
  to: () => Vec2 | undefined;
  started: number;
  seconds: number;
  height: number;
  linger: number;
  tint: string;
  transfer?: RiderTransfer;
}

export class Boarding {
  readonly riders = new Riders();
  private jumpers: Jumper[] = [];
  private tourJumperSeq = 1;

  constructor(private readonly deps: BoardingDeps) {}

  board(
    net: number,
    customerId: number,
    stops: number,
    customer: CustomerView | undefined,
    time: number,
  ): void {
    const tint = customer ? PASSENGER_HEX[customer.passenger] : RIDER_TINT;
    const passengers = riderIds(customerId, stops).map((id) => ({ customerId: id, tint }));
    this.riders.board(net, passengers);
    const cab = this.deps.cabPose(net);
    if (!customer || !cab) return;
    const spots = this.deps.kerbSpots(customer);
    const side = riderSide(cab, spots[0]!);
    if (side === 1) this.deps.swingDoor(net);
    passengers.forEach((passenger, index) => {
      this.jumpers.push({
        customerId: passenger.customerId,
        from: spots[index] ?? spots[0]!,
        to: () => {
          const moving = this.deps.cabPose(net);
          return moving && riderDoor(moving, side);
        },
        started: time + index * RIDER_STAGGER,
        seconds: BOARD_SECONDS,
        height: BOARD_HEIGHT,
        linger: 0,
        tint,
        transfer: "board",
      });
    });
  }

  alight(net: number, time: number, stopsLeft: number): void {
    const count = this.riders.aboard(net) - stopsLeft;
    const leaving =
      count > 0 ? this.riders.leave(net, count) : [{ customerId: net, tint: RIDER_TINT }];
    const cab = this.deps.cabPose(net);
    if (!cab) return;
    const { world } = this.deps;
    const clear = ([x, y]: Vec2) =>
      !world.isInWater(x, y) && !world.insideBuilding(x, y) && !world.isBlocked(x, y, 0.35);
    const port = riderDoor(cab, 1, ALIGHT_DISTANCE);
    const side = clear(port) ? 1 : -1;
    const landing = side === 1 ? port : riderDoor(cab, side, ALIGHT_DISTANCE);
    if (side === -1 && !clear(landing)) return;
    if (side === 1) this.deps.swingDoor(net);
    const back: Vec2 = [
      -Math.cos(cab.heading) * ALIGHT_SPACING,
      -Math.sin(cab.heading) * ALIGHT_SPACING,
    ];
    leaving.forEach((rider, index) => {
      const spot: Vec2 = [landing[0] + back[0] * index, landing[1] + back[1] * index];
      this.jumpers.push({
        customerId: rider.customerId,
        from: riderDoor(cab, side),
        to: () => spot,
        started: time + index * RIDER_STAGGER,
        seconds: ALIGHT_SECONDS,
        height: ALIGHT_HEIGHT,
        linger: ALIGHT_CHEER,
        tint: rider.tint,
        transfer: "alight",
      });
    });
  }

  poach(victim: number, attacker: number, customerId: number, time: number, instant = false): void {
    const riders = this.riders.poach(victim, attacker, { customerId, tint: RIDER_TINT }, instant);
    const from = this.deps.cabPose(victim);
    if (!from) return;
    if (instant) {
      this.deps.swingDoor(attacker);
      riders.forEach((rider, index) => {
        this.jumpers.push({
          customerId: rider.customerId,
          from: [from.x, from.y],
          to: () => {
            const moving = this.deps.cabPose(attacker);
            return moving && riderDoor(moving, 1);
          },
          started: time + index * RIDER_STAGGER,
          seconds: BOARD_SECONDS,
          height: JUMP_HEIGHT,
          linger: 0,
          tint: rider.tint,
          transfer: "board",
        });
      });
      return;
    }
    const to = this.deps.cabPose(attacker);
    const dx = (to?.x ?? from.x + 1) - from.x;
    const dy = (to?.y ?? from.y) - from.y;
    const length = Math.hypot(dx, dy) || 1;
    const landing: Vec2 = [
      from.x + (dx / length) * POACH_JUMP_DISTANCE,
      from.y + (dy / length) * POACH_JUMP_DISTANCE,
    ];
    riders.forEach((rider, index) => {
      this.jumpers.push({
        customerId: rider.customerId,
        from: [from.x, from.y],
        to: () => landing,
        started: time + index * RIDER_STAGGER,
        seconds: JUMP_SECONDS,
        height: JUMP_HEIGHT,
        linger: 0,
        tint: rider.tint,
      });
    });
  }

  tourHopOn(net: number, from: Vec2, time: number): void {
    const cab = this.deps.cabPose(net);
    if (!cab) return;
    const side = riderSide(cab, from);
    const id = -(this.tourJumperSeq++ * 10);
    this.jumpers.push({
      customerId: id,
      from: [from[0], from[1]],
      to: () => {
        const moving = this.deps.cabPose(net);
        return moving && riderDoor(moving, side);
      },
      started: time,
      seconds: TOUR_HOP_ON_SECONDS,
      height: TOUR_HOP_ON_HEIGHT,
      linger: 0,
      tint: TOURIST_TINT,
      transfer: "board",
    });
  }

  tourHopOff(net: number, count: number, time: number): void {
    const cab = this.deps.cabPose(net);
    if (!cab || count <= 0) return;
    const { world } = this.deps;
    const clear = ([x, y]: Vec2) =>
      !world.isInWater(x, y) && !world.insideBuilding(x, y) && !world.isBlocked(x, y, 0.35);
    const port = riderDoor(cab, 1, ALIGHT_DISTANCE + 0.6);
    const starboard = riderDoor(cab, -1, ALIGHT_DISTANCE + 0.6);
    const side = clear(port) ? 1 : clear(starboard) ? -1 : 1;
    const landing = side === 1 ? port : starboard;
    const back: Vec2 = [
      -Math.cos(cab.heading) * ALIGHT_SPACING,
      -Math.sin(cab.heading) * ALIGHT_SPACING,
    ];
    const shown = Math.min(4, Math.max(1, Math.floor(count)));
    const baseId = this.tourJumperSeq++ * 10;
    for (let index = 0; index < shown; index++) {
      const spot: Vec2 = [landing[0] + back[0] * index, landing[1] + back[1] * index];
      this.jumpers.push({
        customerId: -(baseId + index + 1),
        from: riderDoor(cab, side),
        to: () => spot,
        started: time + index * TOUR_HOP_OFF_STAGGER,
        seconds: TOUR_HOP_OFF_SECONDS,
        height: TOUR_HOP_OFF_HEIGHT,
        linger: ALIGHT_CHEER,
        tint: TOURIST_TINT,
        transfer: "alight",
      });
    }
  }

  clear(): void {
    this.jumpers = [];
    this.riders.clear();
  }

  animate(time: number): Jumping {
    this.jumpers = this.jumpers.filter(
      (jumper) => time - jumper.started < jumper.seconds + jumper.linger,
    );
    const hidden = new Set(this.jumpers.map((jumper) => jumper.customerId));
    const figures = this.jumpers.flatMap((jumper): JumperPose[] => {
      const target = jumper.to();
      if (!target) return [];
      const t = Math.max(0, Math.min(1, (time - jumper.started) / jumper.seconds));
      const [fromX, fromY] = jumper.from;
      return [
        {
          id: jumper.customerId,
          ...riderArc(jumper.from, target, t, jumper.height, jumper.transfer),
          yaw: Math.atan2(target[1] - fromY, target[0] - fromX),
          mood: t < 1 ? "leap" : "cheer",
          progress: t,
          tint: jumper.tint,
        },
      ];
    });
    return { figures, hidden };
  }
}
