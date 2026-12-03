import { describe, expect, it } from "vitest";
import { isOriginPattern, originMatcher, socketOriginAllowed } from "./origins.ts";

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
  });
});

describe("socketOriginAllowed", () => {
  const allows = originMatcher(["https://*.crazygames.com"]);

  it("allows a request without an Origin", () => {
    expect(socketOriginAllowed(undefined, "play.example.com", allows)).toBe(true);
  });

  it("allows the server's own host", () => {
    expect(socketOriginAllowed("https://play.example.com", "play.example.com", allows)).toBe(true);
  });

  it("allows a listed foreign origin", () => {
    expect(socketOriginAllowed("https://www.crazygames.com", "play.example.com", allows)).toBe(
      true,
    );
  });

  it("rejects an unlisted foreign origin", () => {
    expect(socketOriginAllowed("https://evil.io", "play.example.com", allows)).toBe(false);
  });

  it("rejects the same host on another port", () => {
    expect(socketOriginAllowed("https://play.example.com:8443", "play.example.com", allows)).toBe(
      false,
    );
  });

  it("rejects a malformed Origin", () => {
    expect(socketOriginAllowed("null", "play.example.com", allows)).toBe(false);
  });
});
