import { describe, expect, it } from "vitest";
import type { CityId } from "@taxiworld/shared";
import baseline from "./checkBaseline.json" with { type: "json" };
import { INVARIANTS, type Invariant } from "./check.ts";
import { PROFILES, checkProfile, loadScene, type ProfileName } from "./checkCity.ts";

const BASELINE: Record<string, Record<ProfileName, Record<Invariant, number>>> = baseline;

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
          expect(counts, "counts may only fall: lower checkBaseline.json when they do").toEqual(
            BASELINE[id]![profile],
          );
        }, 60_000);
      });
    }
  });
}
