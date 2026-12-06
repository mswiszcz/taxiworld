import { describe, expect, it } from "vitest";
import { chosenAction } from "./landingChoice.ts";

const ALL = { drive: "drive", friends: "friends", school: "school" };

describe("chosenAction", () => {
  it("drives by default", () => {
    expect(chosenAction(ALL, "drive")).toBe("drive");
  });

  it("opens the driving school", () => {
    expect(chosenAction(ALL, "school")).toBe("school");
  });

  it("plays with friends", () => {
    expect(chosenAction(ALL, "friends")).toBe("friends");
  });

  describe("without the chosen action", () => {
    it("falls back to driving", () => {
      expect(chosenAction({ drive: "drive" }, "school")).toBe("drive");
    });
  });
});
