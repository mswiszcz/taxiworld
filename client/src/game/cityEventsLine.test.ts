import { describe, expect, it } from "vitest";
import type { CityEvent, CityEventKind } from "@taxiworld/shared";
import { cityEventsLine } from "./cityEventsLine.ts";

function event(kind: CityEventKind, street: string | null = null): CityEvent {
  const end = {
    kind: "blockade" as const,
    position: [0, 0] as [number, number],
    heading: 0,
    width: 6,
  };
  return { kind, street, path: [], roadWidth: 6, ends: [end, end], obstacles: [] };
}

describe("cityEventsLine", () => {
  it("returns null with no events", () => {
    expect(cityEventsLine("London", [])).toBeNull();
  });

  it("names a protest with its street", () => {
    expect(cityEventsLine("London", [event("protest", "Wardour Street")])).toBe(
      "Today in London: protest on Wardour Street",
    );
  });

  it("lists the shut protest before the roadworks", () => {
    expect(
      cityEventsLine("London", [event("roadworks", "Strand"), event("protest", "Wardour Street")]),
    ).toBe("Today in London: protest on Wardour Street, roadworks on Strand");
  });

  it("drops repeated phrases and names streetless events by type", () => {
    expect(
      cityEventsLine("London", [event("collapse"), event("roadworks"), event("roadworks")]),
    ).toBe("Today in London: road collapse, roadworks");
  });

  it("caps the phrases at three and counts the rest", () => {
    expect(
      cityEventsLine("London", [
        event("protest", "A"),
        event("collapse", "B"),
        event("roadworks", "C"),
        event("roadworks", "D"),
        event("roadworks", "E"),
      ]),
    ).toBe("Today in London: protest on A, road collapse on B, roadworks on C, and 2 more");
  });
});
