import { describe, expect, it } from "vitest";
import { CROWD_DEFAULTS, crowdSearch, parseCrowdParams } from "./crowdParams.ts";

describe("parseCrowdParams", () => {
  it("returns defaults for an empty query", () => {
    expect(parseCrowdParams("")).toEqual(CROWD_DEFAULTS);
  });

  it("reads every parameter", () => {
    expect(parseCrowdParams("?variant=vat&count=160&shadows=off&profile=low")).toEqual({
      variant: "vat",
      count: 160,
      shadows: false,
      profile: "low",
    });
  });

  it("round-trips through crowdSearch", () => {
    const params = { variant: "static", count: 60, shadows: true, profile: "phone" } as const;
    expect(parseCrowdParams(crowdSearch(params))).toEqual(params);
  });

  it("rejects an unknown variant", () => {
    expect(() => parseCrowdParams("?variant=skinned")).toThrow(/"variant" must be one of/);
  });

  it("rejects a count off the profile limits", () => {
    expect(() => parseCrowdParams("?count=80")).toThrow(/"count" must be one of 60, 100, 160/);
  });

  it("rejects an unknown shadows value", () => {
    expect(() => parseCrowdParams("?shadows=1")).toThrow(/"shadows" must be one of/);
  });

  it("rejects an unknown profile", () => {
    expect(() => parseCrowdParams("?profile=ultra")).toThrow(/"profile" must be one of/);
  });
});
