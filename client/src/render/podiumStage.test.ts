import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it, vi } from "vitest";
import {
  BoxGeometry,
  Group,
  Light,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  PerspectiveCamera,
  Scene,
  Vector3,
} from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import {
  cabBuild,
  defaultPersona,
  encodeBuild,
  encodePersona,
  type PodiumEntry,
} from "@taxiworld/shared";
import {
  createPodiumStreetFlight,
  podiumWorldCameraPose,
  ZERO_PODIUM_FLIGHT_FX,
} from "../game/podiumFlight.ts";
import {
  PODIUM_AUDIENCE_TOTAL,
  PODIUM_SLOTS,
  podiumCameraFrame,
  resolvePodiumAnchor,
} from "../game/podiumLayout.ts";
import type { EmoteTarget } from "../play/playerEmotes.ts";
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
  it("flies camera to Westminster, fires onArrive, and mounts ceremony with crown, fireworks, sparks, rings, and horns", () => {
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
    let arrived = 0;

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
      {
        start: {
          position: [220, 6, -150],
          target: [220, 3, -170],
          fov: 52,
        },
        onArrive: () => arrived++,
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

    // Mid aerial flight: camera climbs high over London rooftops before arriving
    podium.update(0.85, camera, 1280, 720);
    expect(arrived).toBe(0);
    expect(camera.position.y).toBeGreaterThan(20);

    // Dive into Westminster right as ceremony overlap starts, then touch down
    podium.update(0.8, camera, 1280, 720);
    expect(arrived).toBe(0);
    podium.update(0.21, camera, 1280, 720);
    expect(arrived).toBe(1);
    expect(podium.winners[0]!.carRoot.visible).toBe(true);
    expect(driftStarts).toEqual([1]);

    // Step across #2 drift so #1 + #2 are active while #3 has not started yet
    podium.update(0.1, camera, 1280, 720);
    expect(driftStarts).toEqual([1, 2]);
    expect(podium.winners[2]!.carRoot.visible).toBe(false);
    expect(podium.driftSlip).toBeGreaterThan(0);
    expect(podium.sparks.count).toBeGreaterThan(0);

    // Step up to right before #1 settles, then across settle so shock ring + hop + fireworks trigger
    podium.update(0.7, camera, 1280, 720);
    podium.update(0.1, camera, 1280, 720);
    expect(settledEvents.map((e) => e.rank)).toContain(1);
    expect(podium.rings.count).toBeGreaterThan(0);
    expect(fireworks).toBeGreaterThanOrEqual(1);

    // Next frame advances the victory hop above the #1 plinth
    podium.update(0.08, camera, 1280, 720);
    expect(podium.winners[0]!.playerRoot.position.y).toBeGreaterThan(PODIUM_SLOTS[0].height);

    // Advance past #3 settle so FOV punch triggers, then decay back to 58
    podium.update(0.34, camera, 844, 390);
    expect(arrived).toBe(1);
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

  it("mounts podium_set GLB assets with stylized AO materials, animates crown_halo, brightens pads, and preserves shared geometries on dispose", () => {
    const sharedGeometries: BoxGeometry[] = [];
    const stoneMat = new MeshStandardMaterial({
      name: "stone_cream",
      color: "#ece0ca",
      metalness: 0.04,
    });
    const highMetalMat = new MeshStandardMaterial({
      name: "gold_bright",
      color: "#ffc82e",
      metalness: 0.9,
    });
    const ledMat = new MeshStandardMaterial({
      name: "led_gold",
      color: "#ffe066",
      emissive: "#ffd12a",
    });

    function makeNode(name: string, mats: MeshStandardMaterial[]): Group {
      const group = new Group();
      group.name = name;
      mats.forEach((mat, idx) => {
        const geo = new BoxGeometry(1, 1, 1);
        sharedGeometries.push(geo);
        const mesh = new Mesh(geo, mat);
        mesh.name = `${name}_part_${idx}`;
        group.add(mesh);
      });
      return group;
    }

    const syntheticSet = new Group();
    syntheticSet.add(makeNode("podium_deck", [stoneMat, ledMat]));
    for (const rank of [1, 2, 3]) {
      const plinth = makeNode(`podium_plinth_${rank}`, [stoneMat, highMetalMat]);
      const anchor = new Object3D();
      anchor.name = `plaque_anchor_${rank}`;
      plinth.add(anchor);
      syntheticSet.add(plinth);
    }
    syntheticSet.add(makeNode("podium_stanchion_run", [highMetalMat]));
    syntheticSet.add(makeNode("podium_truss_left", [stoneMat, ledMat]));
    syntheticSet.add(makeNode("podium_truss_right", [stoneMat, ledMat]));
    const crown = makeNode("podium_crown", [highMetalMat]);
    const haloGeo = new BoxGeometry(0.9, 0.05, 0.9);
    sharedGeometries.push(haloGeo);
    const crownHalo = new Mesh(haloGeo, ledMat);
    crownHalo.name = "crown_halo";
    crown.add(crownHalo);
    syntheticSet.add(crown);
    syntheticSet.add(makeNode("podium_car_pad", [stoneMat, ledMat]));

    const disposeSpies = sharedGeometries.map((geo) => vi.spyOn(geo, "dispose"));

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
      undefined,
      undefined,
      undefined,
      syntheticSet,
    );

    const mountedNames = new Map<string, number>();
    podium.root.traverse((obj) => {
      if (obj.name) mountedNames.set(obj.name, (mountedNames.get(obj.name) ?? 0) + 1);
    });
    expect(mountedNames.get("podium_deck")).toBe(1);
    expect(mountedNames.get("podium_plinth_1")).toBe(1);
    expect(mountedNames.get("podium_plinth_2")).toBe(1);
    expect(mountedNames.get("podium_plinth_3")).toBe(1);
    expect(mountedNames.get("podium_stanchion_run")).toBe(2);
    expect(mountedNames.get("podium_truss_left")).toBe(1);
    expect(mountedNames.get("podium_truss_right")).toBe(1);
    expect(mountedNames.get("podium_crown")).toBe(1);
    expect(mountedNames.get("podium_car_pad")).toBe(3);

    const standardMaterials: MeshStandardMaterial[] = [];
    podium.root.traverse((obj) => {
      if (obj instanceof Mesh && obj.material instanceof MeshStandardMaterial) {
        standardMaterials.push(obj.material);
      }
    });
    expect(standardMaterials.length).toBeGreaterThan(0);
    for (const mat of standardMaterials) {
      expect(mat.flatShading).toBe(true);
      expect(mat.defines?.USE_VERTEX_AO).toBe("");
      expect(mat.metalness).toBeLessThanOrEqual(0.25);
    }

    const lights: Light[] = [];
    podium.root.traverse((obj) => {
      if (obj instanceof Light) lights.push(obj);
    });
    expect(lights).toEqual([]);

    const cloneMaterialSets = (targetName: string): Set<MeshStandardMaterial>[] =>
      podium.root.children
        .filter((child) => child.name === targetName)
        .map((child) => {
          const mats = new Set<MeshStandardMaterial>();
          child.traverse((obj) => {
            if (obj instanceof Mesh && obj.material instanceof MeshStandardMaterial) {
              mats.add(obj.material);
            }
          });
          return mats;
        });

    for (const sets of [
      cloneMaterialSets("podium_car_pad"),
      cloneMaterialSets("podium_stanchion_run"),
    ]) {
      expect(sets.length).toBeGreaterThan(1);
      const [first, ...others] = sets;
      for (const next of others) {
        expect(next.size).toBe(first!.size);
        for (const mat of next) expect(first!.has(mat)).toBe(true);
      }
    }

    const camera = new PerspectiveCamera(65, 16 / 9, 1, 600);
    const haloMounted = podium.crown!.getObjectByName("crown_halo")!;
    const initialHaloYaw = haloMounted.rotation.y;
    const initialPadBrightness = podium.winners[0]!.spotPadMat.color.r;

    podium.update(1.3, camera, 1280, 720);
    expect(haloMounted.rotation.y).not.toBe(initialHaloYaw);
    expect(podium.winners[0]!.spotPadMat.color.r).toBeGreaterThan(initialPadBrightness);

    podium.dispose();
    for (const spy of disposeSpies) {
      expect(spy).not.toHaveBeenCalled();
    }
    for (const geo of sharedGeometries) geo.dispose();
    stoneMat.dispose();
    highMetalMat.dispose();
    ledMat.dispose();
  });

  it("ships podium_set.glb with 9 roots, camera-facing plaque_anchor_{1,2,3}, and low-metalness stylized materials", async () => {
    const glbPath = fileURLToPath(new URL("../../public/models/podium_set.glb", import.meta.url));
    const bytes = readFileSync(glbPath);
    const ab = bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
    const gltf = await new GLTFLoader().parseAsync(ab, "");
    gltf.scene.updateMatrixWorld(true);

    for (const name of [
      "podium_deck",
      "podium_plinth_1",
      "podium_plinth_2",
      "podium_plinth_3",
      "podium_stanchion_run",
      "podium_truss_left",
      "podium_truss_right",
      "podium_crown",
      "podium_car_pad",
    ]) {
      expect(gltf.scene.getObjectByName(name)).toBeDefined();
    }
    expect(gltf.scene.getObjectByName("crown_halo")).toBeDefined();

    for (const rank of [1, 2, 3] as const) {
      const plinth = gltf.scene.getObjectByName(`podium_plinth_${rank}`)!;
      const plaqueAnchor = plinth.getObjectByName(`plaque_anchor_${rank}`);
      expect(plaqueAnchor).toBeDefined();
      const fwd = new Vector3(0, 0, 1).applyQuaternion(plaqueAnchor!.quaternion);
      expect(fwd.z).toBeGreaterThan(0.9);
      expect(Math.abs(fwd.x)).toBeLessThan(1e-4);
      if (rank === 3) {
        expect(fwd.y).toBeGreaterThan(0.3);
      } else {
        expect(Math.abs(fwd.y)).toBeLessThan(1e-4);
      }
    }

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
      undefined,
      undefined,
      undefined,
      gltf.scene,
    );

    const standardMaterials: MeshStandardMaterial[] = [];
    podium.root.traverse((obj) => {
      if (obj instanceof Mesh && obj.material instanceof MeshStandardMaterial) {
        standardMaterials.push(obj.material);
      }
    });
    expect(standardMaterials.length).toBeGreaterThan(0);
    for (const mat of standardMaterials) {
      expect(mat.flatShading).toBe(true);
      expect(mat.defines?.USE_VERTEX_AO).toBe("");
      expect(mat.metalness).toBeLessThanOrEqual(0.25);
    }

    const lights: Light[] = [];
    podium.root.traverse((obj) => {
      if (obj instanceof Light) lights.push(obj);
    });
    expect(lights).toEqual([]);

    const cloneMaterialSets = (targetName: string): Set<MeshStandardMaterial>[] =>
      podium.root.children
        .filter((child) => child.name === targetName)
        .map((child) => {
          const mats = new Set<MeshStandardMaterial>();
          child.traverse((obj) => {
            if (obj instanceof Mesh && obj.material instanceof MeshStandardMaterial) {
              mats.add(obj.material);
            }
          });
          return mats;
        });

    for (const sets of [
      cloneMaterialSets("podium_car_pad"),
      cloneMaterialSets("podium_stanchion_run"),
    ]) {
      expect(sets.length).toBeGreaterThan(1);
      const [first, ...others] = sets;
      for (const next of others) {
        expect(next.size).toBe(first!.size);
        for (const mat of next) expect(first!.has(mat)).toBe(true);
      }
    }

    podium.dispose();
  });

  it("mounts non-top-3 players as spectators plus clapping street crowd seated on local ground", () => {
    const anchor = resolvePodiumAnchor(
      {
        origin: { lat: 51.50599, lon: -0.12599 },
        landmarks: [{ id: "big-ben", name: "Big Ben", position: [100.2, -560.5] }],
        spawnPoints: [[0, 0]],
      },
      () => 2.3,
    );

    const spectators = [
      { net: 4, name: "Dan", persona: encodePersona(defaultPersona("male")) },
      { net: 5, name: "Eva", persona: encodePersona(defaultPersona("female")) },
      { net: 6, name: "Fox", persona: encodePersona(defaultPersona("male")), bot: true },
      { net: 7, name: "Gus", persona: encodePersona(defaultPersona("male")), bot: true },
      { net: 8, name: "Hana", persona: encodePersona(defaultPersona("female")), bot: true },
      { net: 9, name: "Ian", persona: encodePersona(defaultPersona("male")), bot: true },
      { net: 10, name: "Jax", persona: encodePersona(defaultPersona("male")), bot: true },
    ];

    const podium = new PodiumStage(
      [
        entry(1, "Ace", "roadster", 240),
        entry(2, "Bea", "limo", 180),
        entry(3, "Cal", "hatch", 120),
      ],
      anchor,
      undefined,
      false,
      undefined,
      undefined,
      undefined,
      undefined,
      {
        spectators,
        groundAt: (x) => (x < -30 ? 2.55 : 4.0),
      },
    );

    expect(podium.spectators).toHaveLength(6);
    expect(podium.crowdCount).toBe(PODIUM_AUDIENCE_TOTAL - 6);
    expect(podium.spectators.length + podium.crowdCount).toBe(PODIUM_AUDIENCE_TOTAL);
    for (const spectator of podium.spectators) {
      expect(spectator.root.position.y).toBeGreaterThanOrEqual(-0.5);
      expect(spectator.root.position.y).toBeLessThanOrEqual(0.6);
    }

    const camera = new PerspectiveCamera(65, 16 / 9, 1, 600);
    podium.update(0.25, camera, 1280, 720);
    podium.update(1.4, camera, 1280, 720);

    const lights: Light[] = [];
    podium.root.traverse((obj) => {
      if (obj instanceof Light) lights.push(obj);
    });
    expect(lights).toEqual([]);

    podium.dispose();
    expect(podium.spectators).toEqual([]);
    expect(podium.crowdCount).toBe(0);
  });

  it("drives streetFlight nitro FX, world visibility handoff, and resets camera up/FX on arrival", () => {
    const anchor = resolvePodiumAnchor(
      {
        origin: { lat: 51.50599, lon: -0.12599 },
        landmarks: [{ id: "big-ben", name: "Big Ben", position: [100.2, -560.5] }],
        spawnPoints: [[0, 0]],
      },
      () => 2.3,
    );
    const dest = podiumWorldCameraPose(anchor, podiumCameraFrame(1280, 720));
    const start = {
      position: [300, 5, 100] as [number, number, number],
      target: [300, 3, 120] as [number, number, number],
      fov: 60,
    };
    const streetFlight = createPodiumStreetFlight({
      start,
      car: { x: 300, y: -100, z: 2.3, heading: -Math.PI / 2, speed: 30 },
      dest,
      anchor,
      roadPath: [
        [300, -100],
        [150, -300],
        [anchor.x, anchor.y],
      ],
      groundAt: () => 2.3,
      reducedMotion: false,
    });
    let arrived = 0;
    const podium = new PodiumStage(
      [entry(1, "Ace", "roadster", 240)],
      anchor,
      undefined,
      false,
      undefined,
      undefined,
      { start, streetFlight, onArrive: () => arrived++ },
    );

    const camera = new PerspectiveCamera(60, 16 / 9, 1, 600);
    expect(podium.isFlying).toBe(true);
    podium.update(streetFlight.duration * 0.45, camera, 1280, 720);
    expect(podium.isFlying).toBe(true);
    expect(podium.shouldHideWorld).toBe(false);
    expect(podium.flightFx.blur).toBeGreaterThan(0.8);
    expect(podium.flightFx.boost).toBe(true);

    // Advance right to arrival, then one frame past arrival to verify zero abrupt camera jump
    podium.update(streetFlight.duration * 0.6, camera, 1280, 720);
    expect(arrived).toBe(1);
    expect(podium.isFlying).toBe(false);
    expect(podium.shouldHideWorld).toBe(true);
    expect(podium.flightFx).toEqual(ZERO_PODIUM_FLIGHT_FX);

    const arrivalPos = camera.position.clone();
    const arrivalFov = camera.fov;
    podium.update(1 / 60, camera, 1280, 720);
    expect(camera.position.distanceTo(arrivalPos)).toBeLessThan(0.05);
    expect(Math.abs(camera.fov - arrivalFov)).toBeLessThan(0.1);

    podium.dispose();
  });

  it("exposes top-3 winner checks, stereo pan, hop reaction, and world emote targets", () => {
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
        entry(11, "Ace", "roadster", 240),
        entry(22, "Bea", "limo", 180),
        entry(33, "Cal", "hatch", 120),
      ],
      anchor,
      undefined,
      false,
    );

    expect(podium.hasWinner(11)).toBe(true);
    expect(podium.hasWinner(22)).toBe(true);
    expect(podium.hasWinner(33)).toBe(true);
    expect(podium.hasWinner(44)).toBe(false);

    expect(podium.winnerPan(22)).toBe(-0.35);
    expect(podium.winnerPan(11)).toBe(0);
    expect(podium.winnerPan(33)).toBe(0.35);
    expect(podium.winnerPan(44)).toBe(0);

    podium.reactEmote(44);
    expect(podium.winners.every((winner) => winner.hopTimer === 0)).toBe(true);
    podium.reactEmote(22);
    expect(podium.winners[0]!.hopTimer).toBe(0);
    expect(podium.winners[1]!.hopTimer).toBeGreaterThan(0);
    expect(podium.winners[2]!.hopTimer).toBe(0);

    const targets: EmoteTarget[] = [];
    podium.collectEmoteTargets(targets);
    expect(targets).toHaveLength(3);
    expect(targets.map((target) => target.net)).toEqual([11, 22, 33]);
    expect(targets.map((target) => target.side)).toEqual(["right", "left", "right"]);
    expect(targets.every((target) => target.scale === 0.72)).toBe(true);

    podium.dispose();
  });
});
