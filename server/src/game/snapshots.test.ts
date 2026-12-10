import { INTEREST_RADIUS } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { join, park, setup } from "../test/simulation.ts";
import { SnapshotFrame } from "./snapshots.ts";

describe("SnapshotFrame spatial interest filtering", () => {
  it("filters cars, customers, and parcels strictly to INTEREST_RADIUS and always includes self", () => {
    const { sim } = setup();
    const viewer = join(sim, "viewer");
    const near = join(sim, "near");
    const far = join(sim, "far");

    park(viewer, [-100, 50]);
    park(near, [-100 + INTEREST_RADIUS - 1, 50]);
    park(far, [-100 + INTEREST_RADIUS + 2, 50]);

    // Position deterministic customers/parcels across the boundary.
    const cNear = sim.customers.all[0]!;
    cNear.position = [-100, 50 + INTEREST_RADIUS - 0.5];
    cNear.passenger = "regular";
    const cFar = sim.customers.all[1]!;
    cFar.position = [-100, 50 + INTEREST_RADIUS + 1];
    cFar.passenger = "regular";

    const frame = new SnapshotFrame(sim);
    const msg = frame.messageFor(viewer);

    const carNets = new Set(msg.c.map((c) => c[0]));
    expect(carNets.has(viewer.net)).toBe(true);
    expect(carNets.has(near.net)).toBe(true);
    expect(carNets.has(far.net)).toBe(false);

    const customerIds = new Set(msg.u.map((u) => u[0]));
    expect(customerIds.has(cNear.id)).toBe(true);
    expect(customerIds.has(cFar.id)).toBe(false);

    // Every parcel returned must satisfy squared distance <= INTEREST_RADIUS^2.
    for (const [, px, py] of msg.p) {
      expect((px + 100) ** 2 + (py - 50) ** 2).toBeLessThanOrEqual(INTEREST_RADIUS ** 2 + 0.05);
    }
  });
});
