import {
  createCarState,
  type CarState,
  type CollisionWorld,
  type TrafficView,
} from "@taxiworld/shared";
import type { LaneEntry, RoadNetwork } from "./roadNetwork.ts";

export const TRAFFIC_MIN_SPEED = 8;
export const TRAFFIC_MAX_SPEED = 14;
export const TRAFFIC_BODY = { radius: 2.2, mass: 1000 } as const;
const MAX_LANE_OFFSET = 2;

export interface TrafficCar {
  id: number;
  lane: number;
  forward: boolean;
  segment: number;
  travelled: number;
  speed: number;
  state: CarState;
}

export class Traffic {
  readonly cars: TrafficCar[] = [];

  constructor(
    private readonly network: RoadNetwork,
    count: number,
    private readonly random: () => number,
    private readonly world: CollisionWorld,
  ) {
    if (network.lanes.length === 0) return;
    for (let id = 0; id < count; id++) this.cars.push(this.spawn(id));
    for (const car of this.cars) this.place(car);
  }

  step(dt: number): void {
    for (const car of this.cars) {
      car.travelled += car.speed * dt;
      for (let guard = 0; guard < 64 && car.travelled >= this.segmentLength(car); guard++) {
        car.travelled -= this.segmentLength(car);
        this.advanceSegment(car);
      }
      this.place(car);
    }
  }

  snapshot(): TrafficView[] {
    return this.cars.map((car) => ({
      id: car.id,
      x: car.state.x,
      y: car.state.y,
      heading: car.state.heading,
    }));
  }

  private spawn(id: number): TrafficCar {
    const lane = Math.floor(this.random() * this.network.lanes.length);
    const segments = this.network.lanes[lane]!.points.length - 1;
    const car: TrafficCar = {
      id,
      lane,
      forward: this.random() < 0.5,
      segment: Math.floor(this.random() * segments),
      travelled: 0,
      speed: TRAFFIC_MIN_SPEED + this.random() * (TRAFFIC_MAX_SPEED - TRAFFIC_MIN_SPEED),
      state: createCarState([0, 0]),
    };
    car.travelled = this.random() * this.segmentLength(car);
    return car;
  }

  private advanceSegment(car: TrafficCar): void {
    const lastSegment = this.network.lanes[car.lane]!.points.length - 2;
    if (car.forward && car.segment < lastSegment) {
      car.segment++;
      return;
    }
    if (!car.forward && car.segment > 0) {
      car.segment--;
      return;
    }
    const exits = this.network
      .exitsFrom(car.lane, car.forward ? "end" : "start")
      .filter((exit) => exit.lane !== car.lane || exit.forward === car.forward);
    const exit = exits[Math.floor(this.random() * exits.length)];
    this.enter(car, exit ?? { lane: car.lane, forward: !car.forward });
  }

  private enter(car: TrafficCar, entry: LaneEntry): void {
    car.lane = entry.lane;
    car.forward = entry.forward;
    car.segment = entry.forward ? 0 : this.network.lanes[entry.lane]!.points.length - 2;
  }

  private segmentEnds(car: TrafficCar) {
    const points = this.network.lanes[car.lane]!.points;
    const a = points[car.segment]!;
    const b = points[car.segment + 1]!;
    return car.forward ? { from: a, to: b } : { from: b, to: a };
  }

  private segmentLength(car: TrafficCar): number {
    const { from, to } = this.segmentEnds(car);
    return Math.hypot(to[0] - from[0], to[1] - from[1]);
  }

  private place(car: TrafficCar): void {
    const { from, to } = this.segmentEnds(car);
    const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const dx = (to[0] - from[0]) / length;
    const dy = (to[1] - from[1]) / length;
    const offset = Math.min(this.network.lanes[car.lane]!.width / 4, MAX_LANE_OFFSET);
    car.state.x = from[0] + dx * car.travelled - dy * offset;
    car.state.y = from[1] + dy * car.travelled + dx * offset;
    const { x, y } = car.state;
    const lane = this.network.lanes[car.lane]!;
    car.state.z = lane.bridge ? this.world.groundHeight(x, y) : this.world.terrainHeight(x, y);
    car.state.heading = Math.atan2(dy, dx);
    car.state.vx = dx * car.speed;
    car.state.vy = dy * car.speed;
  }
}
