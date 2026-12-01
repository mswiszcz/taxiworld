import { describe, expect, it } from "vitest";
import { isPublicRoute, parseRoute } from "./router.ts";

describe("with an empty hash", () => {
  it.each(["", "#", "#/"])("opens creatives for %j", (hash) => {
    expect(parseRoute(hash)).toEqual({ page: "creatives" });
  });
});

describe("with a single-segment page", () => {
  it.each(["login", "signup", "terms", "creatives", "campaigns", "billing", "admin"])(
    "parses #/%s",
    (page) => {
      expect(parseRoute(`#/${page}`)).toEqual({ page });
    },
  );
});

describe("with a campaign path", () => {
  it("opens the new campaign form", () => {
    expect(parseRoute("#/campaigns/new")).toEqual({ page: "campaignNew" });
  });

  it("opens a campaign by uuid", () => {
    const id = "6f1c2a9e-3b4d-4e5f-8a7b-9c0d1e2f3a4b";
    expect(parseRoute(`#/campaigns/${id}`)).toEqual({ page: "campaign", id });
  });
});

describe("with a query string", () => {
  it("ignores the query on billing", () => {
    expect(parseRoute("#/billing?paid=1")).toEqual({ page: "billing" });
  });
});

describe("with an unknown page", () => {
  it("returns notFound for #/nope", () => {
    expect(parseRoute("#/nope")).toEqual({ page: "notFound" });
  });

  it("returns notFound for a sub-path", () => {
    expect(parseRoute("#/billing/extra")).toEqual({ page: "notFound" });
  });

  it("returns notFound for too many segments", () => {
    expect(parseRoute("#/campaigns/x/report/extra")).toEqual({ page: "notFound" });
  });
});

describe("when checking if a route is public", () => {
  it.each([
    ["#/login", true],
    ["#/signup", true],
    ["#/terms", true],
    ["#/creatives", false],
    ["#/admin", false],
  ])("treats %s as public: %s", (hash, expected) => {
    expect(isPublicRoute(parseRoute(hash))).toBe(expected);
  });
});
