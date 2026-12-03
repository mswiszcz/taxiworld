import { describe, expect, it } from "vitest";
import type { CityId } from "@taxiworld/shared";
import baseline from "./checkBaseline.json" with { type: "json" };
import { INVARIANTS, type CheckInput, type ProfileInvariant } from "./check.ts";
import { PROFILES, checkProfile, drawStreets, loadScene, type ProfileName } from "./checkCity.ts";
import { profileDefects } from "./checkProfiles.ts";

type CityBaseline = Record<ProfileName, Record<ProfileInvariant, number>> & {
  profiles: { I8: number };
};

const BASELINE: Record<string, CityBaseline> = baseline;
const LOWER = "counts may only fall: lower checkBaseline.json when they do";

export function ratchet(id: CityId, profiles: readonly ProfileName[] = PROFILES): void {
  const scene = loadScene(id);
  describe(`building check on ${id}`, () => {
    for (const profile of profiles) {
      describe(`with the ${profile} profile`, () => {
        it("adds no defects", () => {
          const defects = checkProfile(scene, profile);
          const counts = Object.fromEntries(
            INVARIANTS.map((invariant) => [
              invariant,
              defects.filter((defect) => defect.invariant === invariant).length,
            ]),
          );
          expect(counts, LOWER).toEqual(BASELINE[id]![profile]);
        }, 60_000);
      });
    }
  });
}

export function ratchetProfiles(id: CityId): void {
  const scene = loadScene(id);
  describe(`building shapes on ${id}`, () => {
    describe("across the profiles", () => {
      it("adds no differences", () => {
        const drawings = PROFILES.map((profile): [string, CheckInput] => [
          profile,
          drawStreets(scene, profile),
        ]);
        expect({ I8: profileDefects(drawings).length }, LOWER).toEqual(BASELINE[id]!.profiles);
      }, 60_000);
    });
  });
}
