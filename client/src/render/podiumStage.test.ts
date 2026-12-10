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
  it("mounts standing players on Westminster plinths, drifts driverless cars in staggered order, and disposes cleanly", () => {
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

    const podium = new PodiumStage(
      [
        entry(1, "Ace", "roadster", 240),
        entry(2, "Bea", "limo", 180),
        entry(3, "Cal", "hatch", 120),
      ],
      anchor,
      undefined,
      false,
    );
    cityScene.add(podium.root);

    expect(podium.winners).toHaveLength(3);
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

    // Advance so #1 and #2 are active before #3 starts
    podium.update(0.2, camera, 1280, 720);
    expect(podium.winners[1]!.carRoot.visible).toBe(true);
    expect(podium.winners[2]!.carRoot.visible).toBe(false);
    expect(podium.driftSlip).toBeGreaterThan(0);

    // Advance past all drifts so all 3 cars park behind the players
    podium.update(1.4, camera, 844, 390);
    expect(camera.fov).toBe(58);
    expect(podium.driftSlip).toBe(0);
    podium.winners.forEach((winner) => {
      expect(winner.carRoot.visible).toBe(true);
      expect(winner.carRoot.position.x).toBeCloseTo(winner.slot.carX);
      expect(winner.carRoot.position.z).toBeCloseTo(winner.slot.carZ);
    });

    // Camera should face the podium & landmark ahead along local -Z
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
  });
});
