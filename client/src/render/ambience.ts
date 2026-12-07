import {
  BatchedMesh,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Euler,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Quaternion,
  Scene,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Object3D,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { projectLatLon, type CityData, type LatLon, type Vec2 } from "@taxiworld/shared";
import { cumulativeLengths, hash2, pointAlong, tangentAt } from "./cityMath.ts";
import { WATER_LIFT } from "./cityGeometry.ts";
import type { RiverPath } from "./river.ts";
import { batchFor } from "./streetLife.ts";
import { withVertexAo } from "./vertexAo.ts";
import { wallHaze } from "./fogTint.ts";
import { horizonSilhouettes, silhouetteGeometry } from "./skyline.ts";

export interface AmbienceOptions {
  boats: number;
  flocks: number;
  horizon: number;
}

const BOAT_KINDS = [
  "boat_tour",
  "boat_small",
  "boat_tour",
  "boat_small",
  "boat_tour",
  "boat_small",
] as const;
const GULLS_PER_FLOCK = 7;
const SILHOUETTE_COUNT = 90;
const HAZE_RISE = 0.07;
const BACKDROP_DEPTH = 0.99999;

const FAR_LANDMARKS: readonly { at: LatLon; build: () => BufferGeometry }[] = [
  { at: { lat: 51.5138, lon: -0.0984 }, build: dome },
  { at: { lat: 51.5045, lon: -0.0865 }, build: shard },
  { at: { lat: 51.5215, lon: -0.1389 }, build: mast },
];

function dome(): BufferGeometry {
  const parts = [
    new CylinderGeometry(34, 38, 40, 10),
    new CylinderGeometry(20, 20, 22, 10).translate(0, 31, 0),
    new SphereGeometry(21, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 42, 0),
    new CylinderGeometry(3, 4, 18, 6).translate(0, 69, 0),
  ];
  return mergeGeometries(
    parts.map((part) => part.toNonIndexed().deleteAttribute("uv")),
    false,
  )!.translate(0, 20, 0);
}

function shard(): BufferGeometry {
  return new ConeGeometry(30, 310, 4).toNonIndexed().deleteAttribute("uv").translate(0, 155, 0);
}

function mast(): BufferGeometry {
  const parts = [
    new CylinderGeometry(9, 11, 150, 8).translate(0, 75, 0),
    new CylinderGeometry(14, 14, 18, 8).translate(0, 140, 0),
    new CylinderGeometry(3, 5, 40, 6).translate(0, 168, 0),
  ];
  return mergeGeometries(
    parts.map((part) => part.toNonIndexed().deleteAttribute("uv")),
    false,
  )!;
}

interface Boat {
  id: number;
  offset: number;
  speed: number;
  start: number;
  reverse: boolean;
}

interface Flock {
  centre: Vec2;
  height: number;
  radius: number;
  speed: number;
  ids: number[];
}

export class Ambience {
  readonly root = new Group();
  private readonly mesh: BatchedMesh;
  private readonly boats: Boat[] = [];
  private readonly flocks: Flock[] = [];
  private readonly river: RiverPath;
  private readonly riverLengths: number[];
  private readonly waterLevel: number;
  private readonly horizon: Mesh;
  private readonly far: Mesh[] = [];
  private readonly farPositions: Vec2[];
  private readonly farRadius: number;
  private readonly hazeMaterial = new MeshBasicMaterial({
    color: "#9cc6e6",
    fog: false,
    toneMapped: false,
    side: DoubleSide,
  });
  private scene: Scene | undefined;
  private readonly matrix = new Matrix4();
  private readonly position = new Vector3();
  private readonly rotation = new Quaternion();
  private readonly euler = new Euler();
  private readonly scale = new Vector3();

  constructor(
    city: Pick<CityData, "landmarks" | "origin" | "terrain">,
    models: ReadonlyMap<string, BufferGeometry>,
    river: RiverPath,
    groundAt: (x: number, y: number) => number,
    options: AmbienceOptions,
  ) {
    this.river = river;
    this.riverLengths = cumulativeLengths(river.points);
    this.waterLevel = city.terrain.waterLevel + WATER_LIFT;
    const boats = river.points.length > 1 ? options.boats : 0;
    const total = boats + options.flocks * GULLS_PER_FLOCK;
    const material = withVertexAo(
      new MeshStandardMaterial({
        vertexColors: true,
        roughness: 0.9,
        flatShading: true,
      }),
    );
    const { mesh, ids } = batchFor(models, total, material);
    this.mesh = mesh;
    this.mesh.frustumCulled = false;
    this.mesh.perObjectFrustumCulled = true;
    this.root.add(this.mesh);

    const length = this.riverLengths.at(-1) ?? 0;
    for (let i = 0; i < boats; i++) {
      const kind = ids.get(BOAT_KINDS[i % BOAT_KINDS.length]!);
      if (kind === undefined) break;
      this.boats.push({
        id: this.mesh.addInstance(kind),
        offset: (i % 2 === 0 ? 1 : -1) * (0.3 + hash2(i, 6, 96) * 0.15),
        speed: 4 + hash2(i, 7, 97) * 3,
        start: (i / boats) * length,
        reverse: i % 2 === 1,
      });
    }

    const gull = ids.get("gull");
    const anchors = this.flockAnchors(city);
    for (let f = 0; f < options.flocks && gull !== undefined; f++) {
      const centre = anchors[f % anchors.length]!;
      this.flocks.push({
        centre,
        height: groundAt(...centre) + 28 + hash2(f, 1, 98) * 18,
        radius: 22 + hash2(f, 2, 99) * 20,
        speed: 0.25 + hash2(f, 3, 100) * 0.15,
        ids: Array.from({ length: GULLS_PER_FLOCK }, () => this.mesh.addInstance(gull)),
      });
    }

    this.horizon = new Mesh(
      silhouetteGeometry(
        horizonSilhouettes(SILHOUETTE_COUNT),
        options.horizon - 40,
        city.terrain.waterLevel - 10,
      ),
      this.hazeMaterial,
    );
    this.hazeMaterial.customProgramCacheKey = () => `ambient-haze-${wallHaze().toFixed(3)}`;
    this.hazeMaterial.onBeforeCompile = (shader) => {
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSight;")
        .replace(
          "#include <project_vertex>",
          [
            "#include <project_vertex>",
            `gl_Position.z = gl_Position.w * ${BACKDROP_DEPTH};`,
            "vSight = (modelMatrix * vec4(transformed, 1.0)).xyz - cameraPosition;",
          ].join("\n"),
        );
      shader.fragmentShader = shader.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vSight;")
        .replace(
          "#include <color_fragment>",
          [
            "#include <color_fragment>",
            `diffuseColor.rgb *= mix(1.0, ${wallHaze().toFixed(3)}, smoothstep(0.0, ${HAZE_RISE}, normalize(vSight).y));`,
          ].join("\n"),
        );
    };
    this.horizon.frustumCulled = false;
    this.horizon.onBeforeRender = (_renderer, _scene, camera) => {
      this.horizon.position.set(camera.position.x, 0, camera.position.z);
      this.horizon.updateMatrixWorld();
    };
    this.root.add(this.horizon);
    this.farPositions = FAR_LANDMARKS.map(({ at }) => projectLatLon(city.origin, at));
    this.farRadius = options.horizon - 60;
    FAR_LANDMARKS.forEach(({ build }, i) => {
      const mesh = new Mesh(build(), this.hazeMaterial);
      mesh.frustumCulled = false;
      mesh.onBeforeRender = (_renderer, _scene, camera) => this.placeFar(mesh, i, camera.position);
      this.far.push(mesh);
      this.root.add(mesh);
    });
  }

  update(time: number): void {
    this.syncHaze();
    this.updateBoats(time);
    this.updateGulls(time);
  }

  dispose(): void {
    this.mesh.dispose();
    (this.mesh.material as MeshStandardMaterial).dispose();
    this.horizon.geometry.dispose();
    for (const mesh of this.far) mesh.geometry.dispose();
    this.hazeMaterial.dispose();
    this.root.clear();
  }

  private placeFar(mesh: Mesh, index: number, camera: Vector3): void {
    const [x, y] = this.farPositions[index]!;
    const dx = x - camera.x;
    const dz = -y - camera.z;
    const distance = Math.hypot(dx, dz) || 1;
    mesh.position.set(
      camera.x + (dx / distance) * this.farRadius,
      this.waterLevel - 10,
      camera.z + (dz / distance) * this.farRadius,
    );
    mesh.updateMatrixWorld();
  }

  private syncHaze(): void {
    if (!this.scene) {
      let node: Object3D | null = this.root;
      while (node && !(node instanceof Scene)) node = node.parent;
      if (node instanceof Scene) this.scene = node;
    }
    const fog = this.scene?.fog;
    if (fog) this.hazeMaterial.color.copy(fog.color as Color);
  }

  private flockAnchors(city: Pick<CityData, "landmarks">): Vec2[] {
    const anchors: Vec2[] = [];
    const { points } = this.river;
    if (points.length > 1) {
      for (const t of [0.3, 0.65]) {
        anchors.push(pointAlong(points, this.riverLengths, (this.riverLengths.at(-1) ?? 0) * t));
      }
    }
    for (const id of [
      "trafalgar-square",
      "parliament-square",
      "leicester-square",
      "covent-garden-market",
    ]) {
      const landmark = city.landmarks.find((entry) => entry.id === id);
      if (landmark) anchors.push(landmark.position);
    }
    if (anchors.length === 0) anchors.push([0, 0]);
    return anchors;
  }

  private updateBoats(time: number): void {
    const { points, halfWidths } = this.river;
    const length = this.riverLengths.at(-1) ?? 0;
    if (length <= 0) return;
    for (const boat of this.boats) {
      const travelled = (boat.start + boat.speed * time) % length;
      const s = boat.reverse ? length - travelled : travelled;
      const [x, y] = pointAlong(points, this.riverLengths, s);
      const [tx, ty] = tangentAt(points, this.riverLengths, s);
      const index = Math.min(
        halfWidths.length - 1,
        Math.round((s / length) * (halfWidths.length - 1)),
      );
      const lateral = boat.offset * (halfWidths[index] ?? 0);
      const heading = Math.atan2(ty, tx) + (boat.reverse ? Math.PI : 0);
      const bob = Math.sin(time * 1.3 + boat.start) * 0.08;
      this.position.set(x - ty * lateral, this.waterLevel + bob, -(y + tx * lateral));
      this.rotation.setFromEuler(
        this.euler.set(0, heading, Math.sin(time * 0.9 + boat.start) * 0.02),
      );
      this.matrix.compose(this.position, this.rotation, this.scale.setScalar(1));
      this.mesh.setMatrixAt(boat.id, this.matrix);
    }
  }

  private updateGulls(time: number): void {
    for (const flock of this.flocks) {
      flock.ids.forEach((id, i) => {
        const phase = (i / flock.ids.length) * Math.PI * 2;
        const angle = time * flock.speed + phase;
        const wobble = Math.sin(time * 0.7 + i) * 4;
        const radius = flock.radius + wobble;
        const x = flock.centre[0] + Math.cos(angle) * radius;
        const y = flock.centre[1] + Math.sin(angle) * radius;
        this.position.set(x, flock.height + Math.sin(time * 1.1 + i * 1.7) * 2, -y);
        this.rotation.setFromEuler(this.euler.set(0, angle + Math.PI / 2, 0.25));
        const flap = Math.cos(time * 9 + i * 2.1);
        this.matrix.compose(this.position, this.rotation, this.scale.set(1.4, 1.4 * flap, 1.4));
        this.mesh.setMatrixAt(id, this.matrix);
      });
    }
  }
}
