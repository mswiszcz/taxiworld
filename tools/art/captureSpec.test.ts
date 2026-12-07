import { describe, expect, it } from "vitest";
import { captureName, captureQuery, parseSize, type CaptureSpec } from "./captureSpec.ts";

const plain: CaptureSpec = {
  shot: "corner",
  fx: "none",
  car: "cabbie",
  exhaust: "0",
  blur: "0",
  profile: "desktop",
  query: "",
  tag: "",
};

describe("captureName", () => {
  describe("with defaults", () => {
    it("is the shot and the profile", () => {
      expect(captureName(plain)).toBe("corner-desktop");
    });
  });

  describe("with every option set", () => {
    it("lists them in order", () => {
      const spec = { ...plain, fx: "boost", car: "icecream", exhaust: "1", blur: "1", tag: "far" };
      expect(captureName(spec)).toBe("corner-boost-icecream-exhaust1-blur1-far-desktop");
    });
  });
});

describe("captureQuery", () => {
  describe("with defaults", () => {
    it("carries only the shot and the profile", () => {
      expect(captureQuery(plain).toString()).toBe("shot=corner&profile=desktop");
    });
  });

  describe("with a blur", () => {
    it("passes it to the page", () => {
      expect(captureQuery({ ...plain, blur: "1" }).get("blur")).toBe("1");
    });
  });

  describe("with an extra query", () => {
    it("overrides the camera and keeps the rest", () => {
      const query = captureQuery({ ...plain, fx: "dropoff", query: "x=97&y=-425&yaw=180" });
      expect(Object.fromEntries(query)).toEqual({
        shot: "corner",
        profile: "desktop",
        fx: "dropoff",
        x: "97",
        y: "-425",
        yaw: "180",
      });
    });
  });
});

describe("parseSize", () => {
  it("reads width and height", () => {
    expect(parseSize("390x844")).toEqual({ width: 390, height: 844 });
  });

  it("rejects anything else", () => {
    expect(() => parseSize("390")).toThrow("--size");
  });
});
