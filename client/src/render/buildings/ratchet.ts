import { describe, expect, it } from "vitest";
import type { CityId } from "@taxiworld/shared";
import baseline from "./checkBaseline.json" with { type: "json" };
import { INVARIANTS, type ProfileInvariant } from "./check.ts";
import {
  PROFILES,
  checkProfile,
  drawStreets,
  loadScene,
  type CityScene,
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

const scenes = new Map<CityId, CityScene>();
const drawings = new Map<string, StreetDrawing>();

function sceneOf(id: CityId): CityScene {
  let scene = scenes.get(id);
  if (!scene) {
    scene = loadScene(id);
    scenes.set(id, scene);
  }
  return scene;
}

function streetsOf(id: CityId, profile: ProfileName): StreetDrawing {
  const key = `${id}/${profile}`;
  let streets = drawings.get(key);
  if (!streets) {
    streets = drawStreets(sceneOf(id), profile);
    drawings.set(key, streets);
  }
  return streets;
}

export function ratchetProfiles(id: CityId, profiles: readonly ProfileName[]): void {
  describe(`building check on ${id}`, () => {
    for (const profile of profiles) {
      describe(`with the ${profile} profile`, () => {
        it(
          "adds no defects",
          () => {
            const defects = checkProfile(sceneOf(id), profile, streetsOf(id, profile));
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
}

export function ratchetShapes(id: CityId): void {
  describe(`building shapes on ${id}`, () => {
    describe("across the profiles", () => {
      it(
        "adds no differences",
        () => {
          const shapes = PROFILES.map((profile): [string, StreetDrawing] => [
            profile,
            streetsOf(id, profile),
          ]);
          expect({ I8: profileDefects(shapes).length }, LOWER).toEqual(BASELINE[id]!.profiles);
        },
        TIMEOUT,
      );
    });
  });
}
