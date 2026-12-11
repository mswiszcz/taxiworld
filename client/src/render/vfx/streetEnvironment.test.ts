import { describe, expect, it } from "vitest";
import { StreetEnvironment, streetParticleBudget } from "./streetEnvironment.ts";

describe("streetParticleBudget", () => {
  it("gives desktop reactive litter, GPU dust motes, and GPU rain streaks", () => {
    expect(streetParticleBudget("desktop", false)).toEqual({
      litter: 64,
      dust: 110,
      rain: 360,
      radius: 46,
      wakeRange: 52,
    });
  });

  it("gives phone reduced litter and rain streaks with no dust motes", () => {
    expect(streetParticleBudget("phone", false)).toEqual({
      litter: 28,
      dust: 0,
      rain: 180,
      radius: 38,
      wakeRange: 44,
    });
  });

  it("turns off completely on low quality", () => {
    expect(streetParticleBudget("low", false)).toEqual({
      litter: 0,
      dust: 0,
      rain: 0,
      radius: 0,
      wakeRange: 0,
    });
  });

  it("turns off completely when reducedMotion is enabled", () => {
    expect(streetParticleBudget("desktop", true)).toEqual({
      litter: 0,
      dust: 0,
      rain: 0,
      radius: 0,
      wakeRange: 0,
    });
    expect(streetParticleBudget("phone", true)).toEqual({
      litter: 0,
      dust: 0,
      rain: 0,
      radius: 0,
      wakeRange: 0,
    });
  });
});

describe("StreetEnvironment", () => {
  const env = new StreetEnvironment(
    {
      roads: [
        {
          kind: "major",
          width: 10,
          bridge: false,
          points: [
            [-100, 0],
            [100, 0],
          ],
        },
        {
          kind: "minor",
          width: 6,
          bridge: false,
          points: [
            [-100, 120],
            [100, 120],
          ],
        },
      ],
      areas: [
        {
          kind: "park",
          polygon: [
            [20, 40],
            [70, 40],
            [70, 90],
            [20, 90],
          ],
        },
        {
          kind: "plaza",
          polygon: [
            [-80, 40],
            [-40, 40],
            [-40, 80],
            [-80, 80],
          ],
        },
      ],
    },
    [
      { kind: "tree_round", position: [0, 60] },
      { kind: "tree_autumn", position: [-20, 60] },
      { kind: "cafe_set", position: [0, 120] },
      { kind: "lamp_post", position: [50, 120] },
    ],
  );

  it("returns leaves inside parks and within 10 m of trees only", () => {
    expect(env.leafContext(45, 65)).toBe("green");
    expect(env.leafContext(3, 63)).toBe("green");
    expect(env.leafContext(-18, 62)).toBe("autumn");
    expect(env.leafContext(0, 0)).toBeUndefined();
    expect(env.leafContext(-60, 60)).toBeUndefined();
    expect(env.leafContext(50, 120)).toBeUndefined();
  });

  it("gives full commercial weight on major roads, plazas, and near commercial furniture", () => {
    expect(env.commercialWeight(0, 0)).toBe(1);
    expect(env.commercialWeight(0, 9)).toBe(1);
    expect(env.commercialWeight(-60, 60)).toBe(1);
    expect(env.commercialWeight(5, 122)).toBe(1);

    const quiet = env.commercialWeight(50, 120);
    expect(quiet).toBeGreaterThan(0);
    expect(quiet).toBeLessThan(1);
  });

  it("handles school-like plaza and service road cities with no parks or trees", () => {
    const school = new StreetEnvironment(
      {
        roads: [
          {
            kind: "service",
            width: 4,
            bridge: false,
            points: [
              [0, 0],
              [50, 0],
            ],
          },
        ],
        areas: [
          {
            kind: "plaza",
            polygon: [
              [-10, -10],
              [60, -10],
              [60, 10],
              [-10, 10],
            ],
          },
        ],
      },
      [],
    );
    expect(school.leafContext(10, 0)).toBeUndefined();
    expect(school.commercialWeight(10, 0)).toBe(1);
    expect(school.commercialWeight(10, 40)).toBeLessThan(1);
  });
});
