import { describe, expect, it, vi } from "vitest";
import { PerspectiveCamera, Scene, Vector3 } from "three";
import {
  cabBuild,
  defaultPersona,
  encodeBuild,
  encodePersona,
  type PodiumEntry,
} from "@taxiworld/shared";
import { PODIUM_SLOTS, resolvePodiumAnchor } from "../game/podiumLayout.ts";
import { PodiumStage } from "./podiumStage.ts";

vi.mock(import("./models/library.ts"), async (original) => ({
  ...(await original()),
  isModelLoaded: () => true,
  loadModelFile: async () => undefined,
  modelNode: () => undefined,
}));

function entry(net: number, name: string, car: PodiumEntry["car"], money: number): PodiumEntry {
  return {
    net,
    name,
    money,
    car,
    build: encodeBuild(cabBuild(car, "hackney", {}, "LDN1")),
    persona: encodePersona(defaultPersona("male")),
  };
}

describe("PodiumStage", () => {
  it("mounts Westminster ceremony with crown, fireworks, drift sparks, shock rings, halos, and horn cues", () => {
    const cityScene = new Scene();
    const camera = new PerspectiveCamera(65, 16 / 9, 1, 600);
    const anchor = resolvePodiumAnchor(
      {
        origin: { lat: 51.50599, lon: -0.12599 },
        landmarks: [{ id: "big-ben", name: "Big Ben", position: [100.2, -560.5] }],
        spawnPoints: [[0, 0]],
      },
      () => 2.3,
    );

    const driftStarts: number[] = [];
    const settledEvents: { rank: number; horn: string }[] = [];
    let fireworks = 0;

    const podium = new PodiumStage(
      [
        entry(1, "Ace", "roadster", 240),
        entry(2, "Bea", "limo", 180),
        entry(3, "Cal", "hatch", 120),
      ],
      anchor,
      undefined,
      false,
      cityScene,
      {
        onDriftStart: (rank) => driftStarts.push(rank),
        onCarSettle: (rank, horn) => settledEvents.push({ rank, horn }),
        onFirework: () => fireworks++,
      },
    );
    cityScene.add(podium.root);
    const initialWorldChildren = cityScene.children.length;

    expect(podium.winners).toHaveLength(3);
    expect(podium.crown).toBeDefined();
    expect(podium.crown!.position.x).toBe(PODIUM_SLOTS[0].x);
    expect(podium.crown!.position.y).toBeGreaterThan(PODIUM_SLOTS[0].height + 2);

    podium.winners.forEach((winner, index) => {
      const slot = PODIUM_SLOTS[index]!;
      expect(winner.playerRoot.position.x).toBe(slot.x);
      expect(winner.playerRoot.position.y).toBe(slot.height);
      expect(winner.playerRoot.position.z).toBe(slot.z);
      expect(winner.rig).toBeDefined();
      expect(winner.rig?.driver).toBeUndefined();
      expect(winner.carRoot.visible).toBe(false);
    });

    // Advance into #1 drift while #3 hasn't started yet
    podium.update(0.15, camera, 1280, 720);
    expect(podium.winners[0]!.carRoot.visible).toBe(true);
    expect(podium.winners[1]!.carRoot.visible).toBe(false);
    expect(podium.winners[2]!.carRoot.visible).toBe(false);
    expect(driftStarts).toEqual([1]);

    // Advance into #1 + #2 drifts so sparks, slip, and staggered entries activate
    podium.update(0.2, camera, 1280, 720);
    podium.update(0.05, camera, 1280, 720);
    expect(driftStarts).toEqual([1, 2]);
    expect(podium.winners[2]!.carRoot.visible).toBe(false);
    expect(podium.driftSlip).toBeGreaterThan(0);
    expect(podium.sparks.count).toBeGreaterThan(0);

    // Step up to right before #1 settles (t=1.10s), then across settle (t=1.18s)
    podium.update(0.7, camera, 1280, 720);
    podium.update(0.08, camera, 1280, 720);
    expect(settledEvents.map((e) => e.rank)).toContain(1);
    expect(podium.rings.count).toBeGreaterThan(0);
    expect(fireworks).toBeGreaterThanOrEqual(1);

    // Next frame advances the victory hop above the #1 plinth
    podium.update(0.08, camera, 1280, 720);
    expect(podium.winners[0]!.playerRoot.position.y).toBeGreaterThan(PODIUM_SLOTS[0].height);

    // Advance past #3 settle (t=1.54s) so FOV punch triggers, then decay back to 58
    podium.update(0.28, camera, 844, 390);
    expect(driftStarts).toEqual([1, 2, 3]);
    expect(settledEvents.map((e) => e.rank)).toEqual([1, 2, 3]);
    expect(settledEvents[0]!.horn).toBe("classic");
    expect(camera.fov).toBeGreaterThan(58);
    podium.update(0.8, camera, 844, 390);
    expect(camera.fov).toBeCloseTo(58, 1);
    expect(podium.driftSlip).toBe(0);
    podium.winners.forEach((winner) => {
      expect(winner.carRoot.visible).toBe(true);
      expect(winner.carRoot.position.x).toBeCloseTo(winner.slot.carX);
      expect(winner.carRoot.position.z).toBeCloseTo(winner.slot.carZ);
      expect(winner.playerRoot.position.y).toBe(winner.slot.height);
    });

    // Camera should face the podium & Big Ben along local -Z
    const forward = new Vector3();
    camera.getWorldDirection(forward);
    const toLandmark = new Vector3(
      anchor.landmark[0] - podium.worldOrigin.x,
      0,
      -anchor.landmark[1] - podium.worldOrigin.z,
    ).normalize();
    expect(forward.dot(toLandmark)).toBeGreaterThan(0.85);

    podium.dispose();
    expect(podium.winners).toEqual([]);
    expect(podium.root.parent).toBeNull();
    expect(cityScene.children.length).toBeLessThan(initialWorldChildren);
  });
});
