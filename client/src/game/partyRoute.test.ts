import { describe, expect, it } from "vitest";
import { parseRoute, partyPath, rejoinSession } from "./partyRoute.ts";

describe("parseRoute", () => {
  it("reads the landing page", () => {
    expect(parseRoute("/")).toEqual({ kind: "landing" });
  });

  it("normalises a party code", () => {
    expect(parseRoute("/p/k7qx")).toEqual({ kind: "party", code: "K7QX" });
  });

  it("accepts a trailing slash", () => {
    expect(parseRoute("/p/K7QX/")).toEqual({ kind: "party", code: "K7QX" });
  });

  it("treats other paths as the landing page", () => {
    expect(parseRoute("/p/K7QX/extra")).toEqual({ kind: "landing" });
    expect(parseRoute("/party")).toEqual({ kind: "landing" });
  });

  describe("with an invalid code", () => {
    it("keeps the party route without a code", () => {
      expect(parseRoute("/p/K7Q")).toEqual({ kind: "party", code: null });
      expect(parseRoute("/p/K0QX")).toEqual({ kind: "party", code: null });
      expect(parseRoute("/p/")).toEqual({ kind: "party", code: null });
    });

    it("survives malformed escapes", () => {
      expect(parseRoute("/p/%E0%A4%A")).toEqual({ kind: "party", code: null });
    });
  });
});

describe("partyPath", () => {
  it("builds the share path", () => {
    expect(partyPath("K7QX")).toBe("/p/K7QX");
  });
});

describe("rejoinSession", () => {
  const session = { token: "t" };
  const facts = { code: "K7QX", session, lastParty: "K7QX", notice: undefined };

  it("rejoins the party I was last in", () => {
    expect(rejoinSession(facts)).toBe(session);
  });

  describe("without a saved session", () => {
    it("asks for the join step", () => {
      expect(rejoinSession({ ...facts, session: undefined })).toBeUndefined();
    });
  });

  describe("with a first visit", () => {
    it("asks for the join step", () => {
      expect(rejoinSession({ ...facts, lastParty: undefined })).toBeUndefined();
      expect(rejoinSession({ ...facts, lastParty: "ABCD" })).toBeUndefined();
    });
  });

  describe("with a notice to show", () => {
    it("asks for the join step", () => {
      expect(rejoinSession({ ...facts, notice: "expired" })).toBeUndefined();
    });
  });
});
