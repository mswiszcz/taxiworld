import { wrapAngle } from "@taxiworld/shared";
import { TELEPORT_DISTANCE, type Pose } from "./interpolation.ts";
import {
  TRAFFIC_CONTACT,
  trafficAhead,
  type TrafficBody,
  type TrafficContact,
} from "./prediction.ts";

export const TRAFFIC_LEAD = { near: 30, far: 60, handover: 0.2 } as const;
const SETTLE_SECONDS = 0.15;
const HOLD_DISTANCE = 0.5;

export interface LeadFrame<T extends Pose> {
  delayed: ReadonlyMap<number, T>;
  bodies: readonly TrafficBody[];
  knocked: Pick<ReadonlySet<number>, "has">;
  own: Pick<Pose, "x" | "y"> | undefined;
  lead: number;
  dt: number;
}

interface Placed {
  x: number;
  y: number;
  heading: number;
}

interface Led extends Placed {
  ux: number;
  uy: number;
}

interface Glide {
  x: number;
  y: number;
  vx: number;
  vy: number;
  heading: number | undefined;
  age: number;
  fresh: boolean;
}

interface Stale {
  body: TrafficBody;
  vx: number;
  vy: number;
}

export class TrafficLead<T extends Pose> {
  private readonly led = new Map<number, Led>();
  private readonly flights = new Map<number, Glide>();
  private readonly handovers = new Map<number, Glide>();
  private readonly stale = new Map<number, Stale>();
  private readonly headings = new Map<number, number>();
  private readonly offsets = new Map<number, Placed>();

  knock(contact: TrafficContact): void {
    const { x, y, vx, vy } = contact.after;
    const heading = this.headings.get(contact.id);
    this.flights.set(contact.id, { x, y, vx, vy, heading, age: 0, fresh: true });
    this.handovers.delete(contact.id);
  }

  update(frame: LeadFrame<T>): ReadonlyMap<number, T> {
    const { delayed, own, dt } = frame;
    const result = new Map<number, T>();
    if (!own) {
      for (const [id, pose] of delayed) result.set(id, { ...pose });
      return result;
    }
    const bodies = new Map(frame.bodies.map((body) => [body.id, body]));
    const ahead = Math.min(Math.max(frame.lead, 0), TRAFFIC_CONTACT.lead);
    const keep = Math.exp(-dt / SETTLE_SECONDS);
    for (const [id, pose] of delayed) {
      const placed = this.place(id, pose, bodies.get(id), own, frame.knocked, ahead, keep, dt);
      this.headings.set(id, placed.heading);
      this.offsets.set(id, {
        x: placed.x - pose.x,
        y: placed.y - pose.y,
        heading: wrapAngle(placed.heading - pose.heading),
      });
      result.set(id, { ...pose, ...placed });
    }
    this.forget(delayed);
    return result;
  }

  clear(): void {
    this.led.clear();
    this.flights.clear();
    this.handovers.clear();
    this.stale.clear();
    this.headings.clear();
    this.offsets.clear();
  }

  private place(
    id: number,
    pose: T,
    body: TrafficBody | undefined,
    own: Pick<Pose, "x" | "y">,
    knocked: LeadFrame<T>["knocked"],
    ahead: number,
    keep: number,
    dt: number,
  ): Placed {
    const flight = this.flights.get(id);
    const confirmed = body?.knocked ?? true;
    if (flight && (confirmed || !knocked.has(id) || flight.age >= TRAFFIC_CONTACT.memory)) {
      this.land(id, flight, body, pose);
    }
    const led = body && this.follow(id, body, ahead, keep, dt);
    if (!body) this.led.delete(id);
    const settled = this.settle(id, pose, led, own);

    const flying = this.flights.get(id);
    if (flying) {
      advance(flying, dt);
      flying.heading ??= settled.heading;
      return { x: flying.x, y: flying.y, heading: flying.heading };
    }
    const handover = this.handovers.get(id);
    if (!handover) return { x: settled.x, y: settled.y, heading: settled.heading };
    advance(handover, dt);
    const share = Math.min(1, handover.age / TRAFFIC_LEAD.handover);
    if (share >= 1) this.handovers.delete(id);
    return blend({ ...handover, heading: handover.heading ?? settled.heading }, settled, share);
  }

  private settle(id: number, pose: T, led: Led | undefined, own: Pick<Pose, "x" | "y">): Placed {
    const apart = !led || Math.hypot(led.x - pose.x, led.y - pose.y) > TELEPORT_DISTANCE;
    if (!apart) return blend(pose, led, weight(led, own));
    const kept = this.offsets.get(id);
    if (!kept) return pose;
    return { x: pose.x + kept.x, y: pose.y + kept.y, heading: pose.heading + kept.heading };
  }

  private land(id: number, flight: Glide, body: TrafficBody | undefined, pose: T): void {
    this.flights.delete(id);
    const heading = flight.heading ?? pose.heading;
    this.handovers.set(id, { ...flight, heading, age: 0, fresh: false });
    if (!body?.knocked) return;
    this.stale.set(id, { body, vx: flight.vx, vy: flight.vy });
    this.led.delete(id);
  }

  private follow(id: number, body: TrafficBody, ahead: number, keep: number, dt: number): Led {
    const moving = this.motion(id, body);
    const { x: tx, y: ty } = trafficAhead(moving, ahead);
    const heading = body.heading + body.turn * ahead;
    const led = this.led.get(id);
    if (!led || Math.hypot(led.x - tx, led.y - ty) > TELEPORT_DISTANCE) {
      const fresh = { x: tx, y: ty, heading, ux: 0, uy: 0 };
      this.led.set(id, fresh);
      return fresh;
    }
    const before = trafficAhead(moving, Math.max(0, ahead - dt));
    const x = tx + (led.x - before.x) * keep;
    const y = ty + (led.y - before.y) * keep;
    const speed = Math.hypot(moving.vx, moving.vy);
    if (speed > 0) {
      led.ux = moving.vx / speed;
      led.uy = moving.vy / speed;
    }
    let dx = x - led.x;
    let dy = y - led.y;
    const along = dx * led.ux + dy * led.uy;
    if (along < 0 && Math.hypot(x - tx, y - ty) <= HOLD_DISTANCE) {
      dx -= along * led.ux;
      dy -= along * led.uy;
    }
    led.x += dx;
    led.y += dy;
    led.heading = heading + wrapAngle(led.heading - heading) * keep;
    return led;
  }

  private motion(id: number, body: TrafficBody): TrafficBody {
    const stale = this.stale.get(id);
    if (stale?.body === body) return { ...body, vx: stale.vx, vy: stale.vy, slowing: 0 };
    this.stale.delete(id);
    return body;
  }

  private forget(delayed: ReadonlyMap<number, T>): void {
    for (const states of [
      this.led,
      this.flights,
      this.handovers,
      this.stale,
      this.headings,
      this.offsets,
    ]) {
      for (const id of states.keys()) if (!delayed.has(id)) states.delete(id);
    }
  }
}

function weight(at: Pick<Pose, "x" | "y">, own: Pick<Pose, "x" | "y">): number {
  const distance = Math.hypot(at.x - own.x, at.y - own.y);
  const share = (TRAFFIC_LEAD.far - distance) / (TRAFFIC_LEAD.far - TRAFFIC_LEAD.near);
  return Math.min(1, Math.max(0, share));
}

function blend(from: Placed, to: Placed, share: number): Placed {
  return {
    x: from.x + (to.x - from.x) * share,
    y: from.y + (to.y - from.y) * share,
    heading: from.heading + wrapAngle(to.heading - from.heading) * share,
  };
}

function advance(glide: Glide, dt: number): void {
  if (glide.fresh) {
    glide.fresh = false;
    return;
  }
  glide.x += glide.vx * dt;
  glide.y += glide.vy * dt;
  glide.age += dt;
}
