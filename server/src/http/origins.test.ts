import { describe, expect, it } from "vitest";
import { classifySocketOrigin, isOriginPattern, originMatcher } from "./origins.ts";

describe("originMatcher", () => {
  const allows = originMatcher(["https://play.example.com", "https://*.crazygames.com"]);

  it("allows an exact origin", () => {
    expect(allows("https://play.example.com")).toBe(true);
  });

  it("allows any subdomain depth", () => {
    expect(allows("https://www.crazygames.com")).toBe(true);
    expect(allows("https://a.b.crazygames.com")).toBe(true);
  });

  it("rejects the apex for a wildcard", () => {
    expect(allows("https://crazygames.com")).toBe(false);
  });

  it("rejects a lookalike host", () => {
    expect(allows("https://evilcrazygames.com")).toBe(false);
    expect(allows("https://crazygames.com.evil.io")).toBe(false);
    expect(allows("https://play.example.com.evil.io")).toBe(false);
  });

  it("rejects a scheme mismatch", () => {
    expect(allows("http://play.example.com")).toBe(false);
    expect(allows("http://www.crazygames.com")).toBe(false);
  });

  it("rejects a different port", () => {
    expect(allows("https://play.example.com:8443")).toBe(false);
    expect(allows("https://www.crazygames.com:8443")).toBe(false);
  });

  it("rejects malformed and opaque origins", () => {
    expect(allows("null")).toBe(false);
    expect(allows("")).toBe(false);
    expect(allows(undefined)).toBe(false);
    expect(allows("https://play.example.com/path")).toBe(false);
  });

  describe("with ports in the list", () => {
    const local = originMatcher(["http://localhost:5173", "https://*.example.com:8443"]);

    it("matches only the listed port", () => {
      expect(local("http://localhost:5173")).toBe(true);
      expect(local("http://localhost:3000")).toBe(false);
      expect(local("https://a.example.com:8443")).toBe(true);
      expect(local("https://a.example.com")).toBe(false);
    });
  });

  describe("with a default port in the list", () => {
    it("matches the origin without it", () => {
      expect(originMatcher(["https://play.example.com:443"])("https://play.example.com")).toBe(
        true,
      );
    });
  });

  describe("with an empty list", () => {
    it("allows nothing", () => {
      expect(originMatcher([])("https://play.example.com")).toBe(false);
    });
  });
});

describe("isOriginPattern", () => {
  it("accepts origins and leading wildcards", () => {
    expect(isOriginPattern("https://play.example.com")).toBe(true);
    expect(isOriginPattern("http://localhost:5173")).toBe(true);
    expect(isOriginPattern("https://*.crazygames.com")).toBe(true);
  });

  it("rejects anything that is not an origin", () => {
    expect(isOriginPattern("play.example.com")).toBe(false);
    expect(isOriginPattern("https://play.example.com/")).toBe(false);
    expect(isOriginPattern("ftp://play.example.com")).toBe(false);
    expect(isOriginPattern("*")).toBe(false);
    expect(isOriginPattern("https://*")).toBe(false);
    expect(isOriginPattern("https://a.*.example.com")).toBe(false);
    expect(isOriginPattern("https://*example.com")).toBe(false);
    expect(isOriginPattern("https://*.com")).toBe(false);
    expect(isOriginPattern("https://*.com:8443")).toBe(false);
  });
});

describe("classifySocketOrigin", () => {
  const allows = originMatcher(["https://*.crazygames.com", "https://play.example.com"]);
  const HOST = "play.example.com";

  it("treats a request without an Origin as direct", () => {
    expect(classifySocketOrigin(undefined, HOST, { allows })).toBe("direct");
  });

  it("treats a listed foreign origin as a portal", () => {
    expect(classifySocketOrigin("https://www.crazygames.com", HOST, { allows })).toBe("portal");
  });

  it("refuses an unlisted foreign origin", () => {
    expect(classifySocketOrigin("https://evil.io", HOST, { allows })).toBe("refused");
  });

  it("refuses a malformed Origin", () => {
    expect(classifySocketOrigin("null", HOST, { allows })).toBe("refused");
  });

  describe("without a public URL", () => {
    it("treats the Host's origin as direct", () => {
      expect(classifySocketOrigin("https://play.example.com", HOST, { allows })).toBe("direct");
    });

    it("refuses the same host on another port", () => {
      const origin = "https://play.example.com:8443";
      expect(classifySocketOrigin(origin, HOST, { allows })).toBe("refused");
    });
  });

  describe("with a public URL", () => {
    const origins = { allows, publicOrigin: "https://play.example.com" };

    it("treats the public origin as direct", () => {
      expect(classifySocketOrigin("https://play.example.com", "10.0.0.5:3000", origins)).toBe(
        "direct",
      );
    });

    it("ignores the Host header", () => {
      const origin = "https://internal.example.net";
      expect(classifySocketOrigin(origin, "internal.example.net", origins)).toBe("refused");
    });
  });

  describe("without allowed origins", () => {
    it("treats any origin as direct", () => {
      expect(classifySocketOrigin("https://evil.io", HOST, { allows: null })).toBe("direct");
    });
  });
});
