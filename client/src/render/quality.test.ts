import { describe, expect, it } from "vitest";
import { selectQuality } from "./quality.ts";

describe("selectQuality", () => {
  describe("with a fine pointer", () => {
    it("picks desktop even on few cores", () => {
      expect(selectQuality({ coarsePointer: false, memoryGb: 2, cores: 2 }).name).toBe("desktop");
    });
  });

  describe("with a coarse pointer", () => {
    it("picks phone on a capable device", () => {
      expect(selectQuality({ coarsePointer: true, memoryGb: 8, cores: 8 }).name).toBe("phone");
    });

    it("picks low on little memory", () => {
      expect(selectQuality({ coarsePointer: true, memoryGb: 2, cores: 8 }).name).toBe("low");
    });

    it("picks low on few cores", () => {
      expect(selectQuality({ coarsePointer: true, memoryGb: 8, cores: 4 }).name).toBe("low");
    });
  });

  describe("without memory or core hints", () => {
    it("assumes a capable phone", () => {
      const traits = { coarsePointer: true, memoryGb: undefined, cores: undefined };
      expect(selectQuality(traits).name).toBe("phone");
    });
  });
});
