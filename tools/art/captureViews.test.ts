import { describe, expect, it } from "vitest";
import { parseViews } from "./captureViews.ts";

describe("parseViews", () => {
  describe("with two valid views", () => {
    it("reads every camera field as a number", () => {
      expect(parseViews("row:-91.2/638.4/2.6/-174/-5/62;cafe:1/2/3/4/5/6")).toEqual([
        { name: "row", x: -91.2, y: 638.4, h: 2.6, yaw: -174, pitch: -5, fov: 62 },
        { name: "cafe", x: 1, y: 2, h: 3, yaw: 4, pitch: 5, fov: 6 },
      ]);
    });
  });

  describe("with an empty string", () => {
    it("returns no views", () => {
      expect(parseViews("")).toEqual([]);
    });
  });

  describe("with a trailing separator", () => {
    it("ignores the empty entry", () => {
      expect(parseViews("a:1/2/3/4/5/6;")).toHaveLength(1);
    });
  });

  describe("with a name that could leave the folder", () => {
    it("rejects it with a usage error", () => {
      expect(() => parseViews("../x:1/2/3/4/5/6")).toThrow(/name/);
      expect(() => parseViews("a/b:1/2/3/4/5/6")).toThrow(/name/);
    });
  });

  describe("with a missing field", () => {
    it("rejects it with a usage error", () => {
      expect(() => parseViews("a:1/2/3/4/5")).toThrow(/name:x\/y\/h\/yaw\/pitch\/fov/);
    });
  });

  describe("with an extra field", () => {
    it("rejects it with a usage error", () => {
      expect(() => parseViews("a:1/2/3/4/5/6/7")).toThrow(/name:x\/y\/h\/yaw\/pitch\/fov/);
    });
  });

  describe("with a field that is not a number", () => {
    it("rejects it with a usage error", () => {
      expect(() => parseViews("a:1/2/three/4/5/6")).toThrow(/number/);
      expect(() => parseViews("a:1/2//4/5/6")).toThrow(/number/);
    });
  });

  describe("with no camera at all", () => {
    it("rejects it with a usage error", () => {
      expect(() => parseViews("a")).toThrow(/name:x\/y\/h\/yaw\/pitch\/fov/);
    });
  });
});
