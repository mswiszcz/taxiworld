import { describe, expect, it } from "vitest";
import { PASSENGER_KINDS, type PassengerKind } from "@taxiworld/shared";
import { EMBLEM_KINDS, emblemFor } from "./passengerEmblems.ts";

describe("emblemFor", () => {
  it("has no emblem for a regular passenger", () => {
    expect(emblemFor("regular")).toBeUndefined();
  });

  it("has no emblem for a kind the client does not know", () => {
    expect(emblemFor("hologram" as PassengerKind)).toBeUndefined();
  });

  it.each(EMBLEM_KINDS)("returns %s for itself", (kind) => {
    expect(emblemFor(kind)).toBe(kind);
  });
});

describe("EMBLEM_KINDS", () => {
  it("lists the passenger kinds without regular, in wire order", () => {
    expect(EMBLEM_KINDS).toEqual(PASSENGER_KINDS.filter((kind) => kind !== "regular"));
  });
});
