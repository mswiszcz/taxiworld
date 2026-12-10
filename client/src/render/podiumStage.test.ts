import { describe, expect, it, vi } from "vitest";
import {
  cabBuild,
  defaultPersona,
  encodeBuild,
  encodePersona,
  type PodiumEntry,
} from "@taxiworld/shared";
import { PodiumStage } from "./podiumStage.ts";
import { PODIUM_SLOTS } from "../game/podiumLayout.ts";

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
  it("mounts top 3 winners at podium slot coordinates, updates smoothly, and disposes cleanly", () => {
    const podium = new PodiumStage(
      [
        entry(1, "Ace", "roadster", 240),
        entry(2, "Bea", "limo", 180),
        entry(3, "Cal", "hatch", 120),
      ],
      undefined,
      false,
    );

    expect(podium.winners).toHaveLength(3);
    podium.winners.forEach((winner, index) => {
      const slot = PODIUM_SLOTS[index]!;
      expect(winner.root.position.x).toBe(slot.x);
      expect(winner.root.position.y).toBe(slot.height);
      expect(winner.root.position.z).toBe(slot.z);
      expect(winner.rig).toBeDefined();
    });

    podium.update(1 / 60, 1.5, 1280, 720);
    expect(Number.isFinite(podium.camera.position.x)).toBe(true);
    podium.update(1 / 60, 2.5, 844, 390);
    expect(podium.camera.fov).toBe(42);

    podium.dispose();
    expect(podium.winners).toEqual([]);
  });
});
