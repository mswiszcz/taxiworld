import {
  type CustomerView,
  type Landmark,
  type PartySettings,
  type RoadGraph,
  type SelfState,
  type Vec2,
} from "@taxiworld/shared";
import { cumulativeLengths, dedupe, pointAlong, sliceLine } from "../render/cityMath.ts";

export const OFF_ROUTE = 25;
export const REPLAN_SECONDS = 1.5;
export const RETRY_SECONDS = 0.5;
export const LOOK_AHEAD = 32;
export const CLOSE_RANGE = 40;
export interface NavigationTarget {
  position: Vec2;
  landmark: Landmark;
}

export interface Route {
  target: NavigationTarget;
  points: Vec2[];
  lengths: number[];
  plannedAt: number;
}

export interface RouteProgress {
  along: number;
  offset: number;
}

export interface Guidance {
  target: NavigationTarget;
  route: Route | undefined;
  aim: Vec2;
  along: number;
}

export function gpsOn(personal: boolean, party: PartySettings | undefined): boolean {
  return personal && (party?.gps ?? true);
}

export function bearingTo(from: Vec2, to: Vec2): number {
  return Math.atan2(to[1] - from[1], to[0] - from[0]);
}

function distanceBetween(a: Vec2, b: Vec2): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function nearestCustomer(
  position: Vec2,
  customers: readonly CustomerView[],
): CustomerView | undefined {
  let nearest: CustomerView | undefined;
  let best = Infinity;
  for (const customer of customers) {
    const gap = distanceBetween(position, [customer.x, customer.y]);
    if (gap < best) {
      best = gap;
      nearest = customer;
    }
  }
  return nearest;
}

export function unheldCustomers(
  customers: readonly CustomerView[],
  holdsUntil: ReadonlyMap<number, number>,
  now: number,
): CustomerView[] {
  return customers.filter((customer) => (holdsUntil.get(customer.id) ?? 0) <= now);
}

export function navigationTarget(
  self: Pick<SelfState, "fare">,
  landmarks: readonly Landmark[],
  dropoffs: readonly Vec2[],
): NavigationTarget | undefined {
  if (!self.fare) return undefined;
  const landmark = landmarks[self.fare.destination];
  const position = dropoffs[self.fare.destination];
  return landmark && position && { position, landmark };
}

export function planRoute(
  graph: Pick<RoadGraph, "path">,
  position: Vec2,
  target: NavigationTarget,
  time: number,
): Route | undefined {
  const path = graph.path(position, target.position);
  if (!path) return undefined;
  const points = dedupe([...path, target.position]);
  return { target, points, lengths: cumulativeLengths(points), plannedAt: time };
}

export function progressOn(
  route: Pick<Route, "points" | "lengths">,
  position: Vec2,
): RouteProgress {
  const { points, lengths } = route;
  if (points.length < 2) {
    return { along: 0, offset: points[0] ? distanceBetween(points[0], position) : Infinity };
  }
  let best: RouteProgress = { along: 0, offset: Infinity };
  for (let i = 1; i < points.length; i++) {
    const [ax, ay] = points[i - 1]!;
    const [bx, by] = points[i]!;
    const dx = bx - ax;
    const dy = by - ay;
    const span = dx * dx + dy * dy;
    const t =
      span > 0
        ? Math.max(0, Math.min(1, ((position[0] - ax) * dx + (position[1] - ay) * dy) / span))
        : 0;
    const offset = Math.hypot(position[0] - (ax + dx * t), position[1] - (ay + dy * t));
    if (offset < best.offset) best = { along: lengths[i - 1]! + t * Math.sqrt(span), offset };
  }
  return best;
}

export function replanDue(route: Route, progress: RouteProgress, time: number): boolean {
  const age = time - route.plannedAt;
  return age >= REPLAN_SECONDS || (progress.offset > OFF_ROUTE && age >= RETRY_SECONDS);
}

export function aimPoint(
  route: Pick<Route, "points" | "lengths">,
  progress: RouteProgress,
  position: Vec2,
  target: Vec2,
): Vec2 {
  if (distanceBetween(position, target) < CLOSE_RANGE) return target;
  return pointAlong(route.points, route.lengths, progress.along + LOOK_AHEAD);
}

export function remainingRoute(route: Pick<Route, "points" | "lengths">, along: number): Vec2[] {
  return sliceLine(route.points, route.lengths, along, route.lengths.at(-1) ?? 0);
}

export function metresLeft(
  guidance: Pick<Guidance, "target" | "route" | "along">,
  position: Vec2,
): number {
  const { target, route, along } = guidance;
  if (route) return Math.max(0, (route.lengths.at(-1) ?? 0) - along);
  return distanceBetween(position, target.position);
}

export class Navigator {
  private graph: Pick<RoadGraph, "path"> | undefined;
  private current: Route | undefined;
  private version = 0;

  get route(): Route | undefined {
    return this.current;
  }

  get revision(): number {
    return this.version;
  }

  useGraph(graph: Pick<RoadGraph, "path">): void {
    this.graph = graph;
  }

  update(
    time: number,
    position: Vec2,
    self: Pick<SelfState, "fare">,
    landmarks: readonly Landmark[],
    dropoffs: readonly Vec2[],
    routed: boolean,
  ): Guidance | undefined {
    const target = navigationTarget(self, landmarks, dropoffs);
    if (!target || !this.graph || !routed) {
      this.setRoute(undefined);
      return target && { target, route: undefined, aim: target.position, along: 0 };
    }
    const kept = this.current?.target.landmark.id === target.landmark.id;
    let progress = this.current && progressOn(this.current, position);
    if (!kept || !this.current || !progress || replanDue(this.current, progress, time)) {
      this.setRoute(planRoute(this.graph, position, target, time));
      progress = this.current && progressOn(this.current, position);
    }
    const route = this.current;
    if (!route || !progress) {
      return { target, route: undefined, aim: target.position, along: 0 };
    }
    return {
      target,
      route,
      aim: aimPoint(route, progress, position, target.position),
      along: progress.along,
    };
  }

  private setRoute(route: Route | undefined): void {
    if (route === this.current) return;
    this.current = route;
    this.version++;
  }
}
