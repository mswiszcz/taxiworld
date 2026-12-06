import { describe, expect, it } from "vitest";
import { PASSENGER_KINDS, type PassengerKind } from "@taxiworld/shared";
import { EMBLEM_KINDS, emblemFor } from "./passengerEmblems.ts";

const PASSENGER_EMBLEM_KINDS = PASSENGER_KINDS.filter((kind) => kind !== "regular");

describe("emblemFor", () => {
  it("has no emblem for a regular passenger", () => {
    expect(emblemFor("regular")).toBeUndefined();
  });

  it("has no emblem for a kind the client does not know", () => {
    expect(emblemFor("hologram" as PassengerKind)).toBeUndefined();
  });

  it("never returns stamp for a passenger", () => {
    expect(PASSENGER_KINDS.map((kind) => emblemFor(kind))).not.toContain("stamp");
  });

  it.each(PASSENGER_EMBLEM_KINDS)("returns %s for itself", (kind) => {
    expect(emblemFor(kind)).toBe(kind);
  });
});

describe("EMBLEM_KINDS", () => {
  it("lists passengers then the stamp badge", () => {
    expect(EMBLEM_KINDS).toEqual([...PASSENGER_EMBLEM_KINDS, "stamp"]);
  });
});
