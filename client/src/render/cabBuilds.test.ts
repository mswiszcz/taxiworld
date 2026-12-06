import { describe, expect, it } from "vitest";
import { BUILD_TTL_SECONDS, fullBuilds, staleBuilds } from "./cabBuilds.ts";

function cab(full: string, distance: number, paint = "teal") {
  return { full, paint, distance };
}

describe("fullBuilds", () => {
  it("keeps the nearest distinct builds", () => {
    const cabs = [cab("far", 90), cab("near", 5), cab("mid", 40)];
    expect(fullBuilds(cabs, 2)).toEqual(new Set(["near", "mid"]));
  });

  it("ranks a build by its nearest cab", () => {
    const cabs = [cab("shared", 80), cab("solo", 20), cab("shared", 10)];
    expect(fullBuilds(cabs, 1)).toEqual(new Set(["shared"]));
  });

  it("does not spend the limit on stock builds", () => {
    const cabs = [cab("teal", 1), cab("stock", 2, "stock"), cab("custom", 50)];
    expect(fullBuilds(cabs, 1)).toEqual(new Set(["teal", "stock", "custom"]));
  });

  describe("with a limit of zero", () => {
    it("keeps only stock builds", () => {
      expect(fullBuilds([cab("custom", 1), cab("teal", 3)], 0)).toEqual(new Set(["teal"]));
    });
  });

  describe("without cabs", () => {
    it("chooses nothing", () => {
      expect(fullBuilds([], 10)).toEqual(new Set());
    });
  });
});

describe("staleBuilds", () => {
  const seen = new Map([
    ["fresh", 100],
    ["edge", 100 - BUILD_TTL_SECONDS],
    ["old", 100 - BUILD_TTL_SECONDS - 0.1],
  ]);

  it("names builds unseen past the limit", () => {
    expect(staleBuilds(seen, 100)).toEqual(["old"]);
  });

  describe("without history", () => {
    it("names nothing", () => {
      expect(staleBuilds(new Map(), 100)).toEqual([]);
    });
  });
});
