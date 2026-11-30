import type { CustomerView, Landmark, RoadGraph, SelfState, Vec2 } from "@taxiworld/shared";
import { cumulativeLengths, dedupe, pointAlong, sliceLine } from "../render/cityMath.ts";

export const CANDIDATES = 3;
export const OFF_ROUTE = 25;
export const REPLAN_SECONDS = 1.5;
export const RETRY_SECONDS = 0.5;
export const LOOK_AHEAD = 32;
export const CLOSE_RANGE = 40;

export type NavigationTarget =
  | { kind: "destination"; position: Vec2; landmark: Landmark }
  | { kind: "customer"; position: Vec2; customer: CustomerView };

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

export function bearingTo(from: Vec2, to: Vec2): number {
  return Math.atan2(to[1] - from[1], to[0] - from[0]);
}

function distanceBetween(a: Vec2, b: Vec2): number {
  return Math.hypot(b[0] - a[0], b[1] - a[1]);
}

export function pickableCustomers(customers: readonly CustomerView[], net: number): CustomerView[] {
  return customers.filter(
    (customer) => customer.reservedFor === null || customer.reservedFor === net,
  );
}

export function nearestCustomers(
  position: Vec2,
  customers: readonly CustomerView[],
  count: number,
): CustomerView[] {
  return customers
    .map((customer) => ({
      customer,
      distance: distanceBetween(position, [customer.x, customer.y]),
    }))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, count)
    .map(({ customer }) => customer);
}

function customerTarget(customer: CustomerView): NavigationTarget {
  return { kind: "customer", position: [customer.x, customer.y], customer };
}

export function navigationTarget(
  position: Vec2,
  self: Pick<SelfState, "fare">,
  customers: readonly CustomerView[],
  landmarks: readonly Landmark[],
): NavigationTarget | undefined {
  if (self.fare) {
    const landmark = landmarks[self.fare.destination];
    return landmark && { kind: "destination", position: landmark.position, landmark };
  }
  const [customer] = nearestCustomers(position, customers, 1);
  return customer && customerTarget(customer);
}

export function sameTarget(a: NavigationTarget, b: NavigationTarget): boolean {
  if (a.kind === "customer" && b.kind === "customer") return a.customer.id === b.customer.id;
  if (a.kind === "destination" && b.kind === "destination") return a.landmark.id === b.landmark.id;
  return false;
}

export function planRoute(
  graph: Pick<RoadGraph, "path">,
  position: Vec2,
  candidates: readonly NavigationTarget[],
  time: number,
): Route | undefined {
  let best: Route | undefined;
  for (const target of candidates) {
    const path = graph.path(position, target.position);
    if (!path) continue;
    const points = dedupe([...path, target.position]);
    const lengths = cumulativeLengths(points);
    if (best && lengths.at(-1)! >= best.lengths.at(-1)!) continue;
    best = { target, points, lengths, plannedAt: time };
  }
  return best;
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
    customers: readonly CustomerView[],
    landmarks: readonly Landmark[],
  ): Guidance | undefined {
    const fallback = navigationTarget(position, self, customers, landmarks);
    if (!fallback || !this.graph) {
      this.setRoute(undefined);
      return fallback && { target: fallback, route: undefined, aim: fallback.position, along: 0 };
    }
    const kept = this.keptTarget(self, fallback, customers);
    let progress = this.current && progressOn(this.current, position);
    if (!kept || !this.current || !progress || replanDue(this.current, progress, time)) {
      const candidates = self.fare
        ? [fallback]
        : nearestCustomers(position, customers, CANDIDATES).map(customerTarget);
      this.setRoute(planRoute(this.graph, position, candidates, time));
      progress = this.current && progressOn(this.current, position);
    } else {
      this.current.target = kept;
    }
    const route = this.current;
    if (!route || !progress) {
      return { target: fallback, route: undefined, aim: fallback.position, along: 0 };
    }
    return {
      target: route.target,
      route,
      aim: aimPoint(route, progress, position, route.target.position),
      along: progress.along,
    };
  }

  private keptTarget(
    self: Pick<SelfState, "fare">,
    fallback: NavigationTarget,
    customers: readonly CustomerView[],
  ): NavigationTarget | undefined {
    const planned = this.current?.target;
    if (!planned) return undefined;
    if (self.fare) return sameTarget(planned, fallback) ? fallback : undefined;
    if (planned.kind !== "customer") return undefined;
    const customer = customers.find((candidate) => candidate.id === planned.customer.id);
    return customer && customerTarget(customer);
  }

  private setRoute(route: Route | undefined): void {
    if (route === this.current) return;
    this.current = route;
    this.version++;
  }
}
