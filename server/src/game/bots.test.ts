import { describe, expect, it } from "vitest";
import { join, ofKind, run, setup } from "../test/simulation.ts";

describe("bots", () => {
  it("fills the world up to the target", () => {
    const { sim } = setup({ botTarget: 3 });
    const bots = [...sim.cabs()].filter((cab) => cab.profile.bot);
    expect(bots).toHaveLength(3);
    expect(sim.roster().every((entry) => entry.bot)).toBe(true);
  });

  it("makes room for each human", () => {
    const { sim } = setup({ botTarget: 3 });
    join(sim, "a");
    join(sim, "b");
    expect(sim.roster().filter((entry) => entry.bot)).toHaveLength(1);
  });

  it("returns when a human leaves", () => {
    const { sim } = setup({ botTarget: 3 });
    join(sim, "a");
    sim.leave("a");
    expect(sim.roster().filter((entry) => entry.bot)).toHaveLength(3);
  });

  it("picks up and delivers a fare", () => {
    const { sim, recorded } = setup({ botTarget: 1 });
    const [bot] = [...sim.cabs()];
    const events = run(sim, 120);
    expect(ofKind(events, "pickup").some((event) => event.net === bot!.net)).toBe(true);
    expect(ofKind(events, "dropoff").some((event) => event.net === bot!.net)).toBe(true);
    expect(recorded).toEqual([]);
  });
});
