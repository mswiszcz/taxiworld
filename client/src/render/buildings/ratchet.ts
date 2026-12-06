import { describe, expect, it } from "vitest";
import type { CityId } from "@taxiworld/shared";
import baseline from "./checkBaseline.json" with { type: "json" };
import { INVARIANTS, type ProfileInvariant } from "./check.ts";
import {
  PROFILES,
  checkProfile,
  drawStreets,
  loadScene,
  type ProfileName,
  type StreetDrawing,
} from "./checkCity.ts";
import { profileDefects } from "./checkProfiles.ts";

type CityBaseline = Record<ProfileName, Record<ProfileInvariant, number>> & {
  profiles: { I8: number };
};

const BASELINE: Record<string, CityBaseline> = baseline;
const LOWER = "counts may only fall: lower checkBaseline.json when they do";
const TIMEOUT = 120_000;

export function ratchet(id: CityId): void {
  const scene = loadScene(id);
  const memo = new Map<ProfileName, StreetDrawing>();
  const streetsFor = (profile: ProfileName): StreetDrawing => {
    let streets = memo.get(profile);
    if (!streets) {
      streets = drawStreets(scene, profile);
      memo.set(profile, streets);
    }
    return streets;
  };
  describe(`building check on ${id}`, () => {
    for (const profile of PROFILES) {
      describe(`with the ${profile} profile`, () => {
        it(
          "adds no defects",
          () => {
            const defects = checkProfile(scene, profile, streetsFor(profile));
            const counts = Object.fromEntries(
              INVARIANTS.map((invariant) => [
                invariant,
                defects.filter((defect) => defect.invariant === invariant).length,
              ]),
            );
            expect(counts, LOWER).toEqual(BASELINE[id]![profile]);
          },
          TIMEOUT,
        );
      });
    }
  });
  describe(`building shapes on ${id}`, () => {
    describe("across the profiles", () => {
      it(
        "adds no differences",
        () => {
          const drawings = PROFILES.map((profile): [string, StreetDrawing] => [
            profile,
            streetsFor(profile),
          ]);
          expect({ I8: profileDefects(drawings).length }, LOWER).toEqual(BASELINE[id]!.profiles);
        },
        TIMEOUT,
      );
    });
  });
}
