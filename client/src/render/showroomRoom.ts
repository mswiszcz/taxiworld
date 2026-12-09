import {
  AdditiveBlending,
  BackSide,
  BoxGeometry,
  BufferAttribute,
  Color,
  DataTexture,
  DirectionalLight,
  Euler,
  Group,
  HemisphereLight,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshStandardMaterial,
  PMREMGenerator,
  PlaneGeometry,
  Quaternion,
  RepeatWrapping,
  RingGeometry,
  Scene,
  SpotLight,
  SRGBColorSpace,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
  type Texture,
  type WebGLRenderer,
} from "three";
import type { TextureLoad } from "./adView.ts";
import { atlasMaterial } from "./closures.ts";
import {
  GARAGE_LAYOUT,
  placeSet,
  type GarageFitting,
  type GarageItem,
  type GarageSet,
} from "./garageSet.ts";
import { loadKtx2 } from "./ktx2.ts";
import { bakeModel } from "./modelBake.ts";
import type { QualityProfile } from "./quality.ts";
import { ROOM } from "./showroomShots.ts";

type Spot = [number, number, number];

export interface Fitting {
  item: GarageFitting;
  spot: Spot;
  turn: number;
  warm: boolean;
}

const PACK_MAX = 512;
const NEUTRAL = 128;
const BLOCKS = 1;
const SHUTTER = 2;
const FLOOR_TILE = 0;
const DADO_TILE = 0;
const CEILING_TILE = 1;
const STEEL_TILE = 2;
const HAZARD_TILE = 0;
const BAY_TILE = 1;

const PALETTE = {
  floor: "#64676e",
  wall: "#596273",
  dado: "#3d4453",
  trim: "#232833",
  ceiling: "#4b525f",
  steel: "#47505e",
  shutter: "#d84334",
  frame: "#2b2f38",
  hazard: "#ffbe26",
  bay: "#ffbe26",
};

const GLOW = { cool: "#dce9ff", warm: "#ffb258", strength: 3.4 } as const;
const STRIP_Y = ROOM.height - 0.78;
const BAY_STRIPS = [-0.7, 0.7];
const SIDE_STRIPS = [-8, 8];
const ROW_STRIPS = [-9, -4.5, 0, 4.5, 9];
const STRIP_ROWS = [-6, 6];
const STRIPS: Fitting[] = [
  ...[...BAY_STRIPS, ...SIDE_STRIPS].map((x) => strip(x, 0)),
  ...STRIP_ROWS.flatMap((z) => ROW_STRIPS.map((x) => strip(x, z))),
];
const SHUTTER_AT = -1.5;
const DADO_HEIGHT = 1.3;
const LAMP_Y = 3.7;
const LAMP_OUT = 0.22;
const DOOR_LAMP = { y: 5, along: 2.6 } as const;

const KEY = {
  colour: "#eef3ff",
  intensity: 85,
  angle: 0.8,
  penumbra: 1,
  at: [0, STRIP_Y - 0.05, 0] as Spot,
} as const;
const RIM = { colour: "#e4ecff", intensity: 1.4, across: 8.7, up: 5 } as const;
const SHADOW = { size: 1024, bias: -0.0005, radius: 4, near: 1, far: 8 } as const;

const EYE = 1.2;
const ENVIRONMENT_PANELS: [string, number, Spot, Spot][] = [
  ["#454e5e", 1.1, [0, ROOM.height / 2 - EYE, 0], [26, ROOM.height, 22]],
  ["#333a47", 1, [0, DADO_HEIGHT / 2 - EYE, 0], [25.8, DADO_HEIGHT, 21.8]],
  ["#626672", 1.1, [0, -EYE, 0], [26, 0.1, 22]],
  [PALETTE.shutter, 1.5, [0.1 - ROOM.halfLength, 2.2 - EYE, SHUTTER_AT], [0.1, 4.4, 7]],
  ...STRIPS.map(({ spot: [x, , z] }): [string, number, Spot, Spot] => [
    GLOW.cool,
    11,
    [x, STRIP_Y - EYE, z],
    [2.4, 0.1, 0.7],
  ]),
];
export const ENVIRONMENT_STRENGTH = 1.0;
const ENVIRONMENT_BLUR = 0.05;
const PILLAR_SPACING = 4.4;
const BLOB = { length: 3.3, width: 1.7, darkness: 0.42 } as const;
const DISC_RINGS = 10;
const FALLOFF = { near: 3.5, far: 13, depth: 0.38, edge: 1.5, edgeDepth: 0.35 } as const;
const WALL_POOL = { peak: 0.4, wide: 1.5, tall: 1.9, drop: 0.15, offWall: 0.02 } as const;
const FLOOR_POOL = { peak: 0.2, wide: 1.7, tall: 1.15, out: 0.65 } as const;

export interface LampPool {
  at: Spot;
  yaw: number;
  wide: number;
  tall: number;
  warm: boolean;
}

export function lampPools(fittings: readonly Fitting[]): { wall: LampPool[]; floor: LampPool[] } {
  const wall: LampPool[] = [];
  const floor: LampPool[] = [];
  for (const { item, spot, turn, warm } of fittings) {
    if (item !== "wall_lamp") continue;
    const inward = [Math.sin(turn), Math.cos(turn)] as const;
    const alongX = Math.abs(inward[0]) >= Math.abs(inward[1]);
    const dist = alongX
      ? Math.abs(spot[0] + Math.sign(inward[0]) * ROOM.halfLength)
      : Math.abs(spot[2] + Math.sign(inward[1]) * ROOM.halfWidth);
    const back = dist - WALL_POOL.offWall;
    wall.push({
      at: [spot[0] - inward[0] * back, spot[1] - WALL_POOL.drop, spot[2] - inward[1] * back],
      yaw: turn,
      wide: WALL_POOL.wide,
      tall: WALL_POOL.tall,
      warm,
    });
    floor.push({
      at: [spot[0] + inward[0] * FLOOR_POOL.out, 0.004, spot[2] + inward[1] * FLOOR_POOL.out],
      yaw: turn - Math.PI / 2,
      wide: FLOOR_POOL.wide,
      tall: FLOOR_POOL.tall,
      warm,
    });
  }
  return { wall, floor };
}

function strip(x: number, z: number): Fitting {
  return { item: "strip_light", spot: [x, STRIP_Y, z], turn: 0, warm: false };
}

function neutralPack(): Texture {
  const texture = new DataTexture(new Uint8Array([NEUTRAL, NEUTRAL, NEUTRAL, NEUTRAL]), 1, 1);
  texture.needsUpdate = true;
  return texture;
}

function disc(peak: number, shade: number): RingGeometry {
  const geometry = new RingGeometry(0, 1, 40, DISC_RINGS);
  const position = geometry.getAttribute("position");
  const colours = new Float32Array(position.count * 4).fill(shade);
  for (let i = 0; i < position.count; i++) {
    const fade = Math.max(0, 1 - Math.hypot(position.getX(i), position.getY(i)));
    colours[i * 4 + 3] = peak * fade ** 1.4;
  }
  geometry.setAttribute("color", new BufferAttribute(colours, 4));
  return geometry;
}

export function loadGaragePosters(
  { groundTexture, anisotropy }: Pick<QualityProfile, "groundTexture" | "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture | undefined> {
  const size = groundTexture >= 1024 ? 1024 : 512;
  const url = `${import.meta.env.BASE_URL}textures/garage_posters-${size}.ktx2`;
  return load(url)
    .then((texture) => {
      texture.colorSpace = SRGBColorSpace;
      texture.flipY = false;
      texture.anisotropy = anisotropy;
      return texture;
    })
    .catch(() => undefined);
}
async function loadSurfacePack(
  group: string,
  { groundTexture, anisotropy }: Pick<QualityProfile, "groundTexture" | "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  const size = Math.min(groundTexture, PACK_MAX);
  const url = `${import.meta.env.BASE_URL}textures/surface/${group}-${size}.ktx2`;
  const texture = await load(url).catch(() => neutralPack());
  texture.wrapS = RepeatWrapping;
  texture.wrapT = RepeatWrapping;
  texture.anisotropy = anisotropy;
  return texture;
}

export function loadGaragePack(
  quality: Pick<QualityProfile, "groundTexture" | "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  return loadSurfacePack("garage", quality, load);
}

export function loadGarage2Pack(
  quality: Pick<QualityProfile, "groundTexture" | "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  return loadSurfacePack("garage2", quality, load);
}

export function loadGarageMarkingsPack(
  quality: Pick<QualityProfile, "groundTexture" | "anisotropy">,
  load: TextureLoad = loadKtx2,
): Promise<Texture> {
  return loadSurfacePack("garage_markings", quality, load);
}

export interface GarageLights {
  key: SpotLight;
  front: DirectionalLight;
  rim: DirectionalLight;
  fill: HemisphereLight;
}

export function garageLights(shadows: boolean): GarageLights {
  const key = new SpotLight(KEY.colour, KEY.intensity, 0, KEY.angle, KEY.penumbra, 2);
  key.position.set(...KEY.at);
  key.castShadow = shadows;
  if (shadows) {
    key.shadow.mapSize.set(SHADOW.size, SHADOW.size);
    key.shadow.bias = SHADOW.bias;
    key.shadow.radius = SHADOW.radius;
    Object.assign(key.shadow.camera, { near: SHADOW.near, far: SHADOW.far });
  }
  const front = new DirectionalLight("#fff2df", 0.9);
  front.position.set(5, 4, 7);
  const rim = new DirectionalLight(RIM.colour, RIM.intensity);
  const fill = new HemisphereLight("#cdd9ee", "#6b6257", 1.35);
  return { key, front, rim, fill };
}

export function rimSpot({ x, z }: Vector3, out: Vector3): Vector3 {
  const reach = Math.hypot(x, z);
  if (reach < 1e-6) return out.set(0, RIM.up, -RIM.across);
  return out.set((-x / reach) * RIM.across, RIM.up, (-z / reach) * RIM.across);
}

interface PackHolder {
  value: Texture | null;
}

interface SurfacePack {
  holder: PackHolder;
  channel: number;
  metres: number;
  strength: number;
}

export class ShowroomRoom {
  readonly root = new Group();
  readonly environment: Texture;
  private readonly resources: { dispose(): void }[] = [];
  private readonly pack: PackHolder = { value: null };
  private readonly pack2: PackHolder = { value: neutralPack() };
  private readonly markings: PackHolder = { value: neutralPack() };
  private readonly fittings: Fitting[] = [...STRIPS];
  private readonly rim: DirectionalLight;

  constructor(
    renderer: WebGLRenderer,
    pack: Promise<Texture>,
    set: Promise<GarageSet>,
    shadows: boolean,
    posters?: Promise<Texture | undefined>,
    pack2?: Promise<Texture>,
    markings?: Promise<Texture>,
  ) {
    this.environment = this.reflections(renderer);
    this.root.name = "showroom";
    this.root.visible = false;
    const lights = garageLights(shadows);
    this.rim = lights.rim;
    this.root.add(...Object.values(lights));
    this.resources.push(...Object.values(lights));
    this.shell();
    this.shadow();
    void set.then((pieces) => this.dress(pieces)).catch(() => undefined);
    void posters?.then((texture) => texture && this.posters(texture)).catch(() => undefined);
    void pack.then((texture) => {
      this.pack.value = texture;
      this.resources.push(texture);
      this.root.visible = true;
    });
    this.resources.push(this.pack2.value!, this.markings.value!);
    if (pack2)
      void pack2.then((texture) => {
        this.pack2.value = texture;
        this.resources.push(texture);
      });
    if (markings)
      void markings.then((texture) => {
        this.markings.value = texture;
        this.resources.push(texture);
      });
  }

  private posters(atlas: Texture): void {
    this.resources.push(atlas);
    const frameMat = this.material(PALETTE.trim);
    const canvasMat = new MeshBasicMaterial({ map: atlas, toneMapped: true });
    this.resources.push(canvasMat);
    const spots: readonly { x: number; half: 0 | 1 }[] = [
      { x: -0.5, half: 0 },
      { x: 3.9, half: 1 },
    ];
    for (const { x, half } of spots) {
      const z = -ROOM.halfWidth + 0.08;
      this.block([2.55, 2.55, 0.06], frameMat, [x, 2.75, z]);
      const art = new PlaneGeometry(2.35, 2.35);
      const uv = art.getAttribute("uv");
      const u0 = half * 0.5;
      for (let i = 0; i < uv.count; i++) {
        uv.setXY(i, u0 + uv.getX(i) * 0.5, 1 - uv.getY(i));
      }
      this.piece(art, canvasMat, [x, 2.75, z + 0.04]);
    }
  }

  private reflections(renderer: WebGLRenderer): Texture {
    const backdrop = new Scene();
    const made: { dispose(): void }[] = [];
    for (const [colour, glow, spot, size] of ENVIRONMENT_PANELS) {
      const geometry = new BoxGeometry(...size);
      const material = new MeshBasicMaterial({
        color: new Color(colour).multiplyScalar(glow),
        side: BackSide,
      });
      const panel = new Mesh(geometry, material);
      panel.position.set(...spot);
      backdrop.add(panel);
      made.push(geometry, material);
    }
    const generator = new PMREMGenerator(renderer);
    const environment = generator.fromScene(backdrop, ENVIRONMENT_BLUR).texture;
    generator.dispose();
    for (const resource of made) resource.dispose();
    this.resources.push(environment);
    return environment;
  }

  follow(eye: Vector3): void {
    rimSpot(eye, this.rim.position);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const resource of this.resources) resource.dispose();
  }

  private material(color: string, pack?: SurfacePack): MeshLambertMaterial {
    const material = new MeshLambertMaterial({ color, flatShading: true, dithering: true });
    this.resources.push(material);
    this.injectPack(material, pack, "garage-room");
    return material;
  }

  private injectPack(material: Material, pack: SurfacePack | undefined, key: string): void {
    const mask = new Vector3();
    if (pack) mask.setComponent(pack.channel, pack.strength * 2);
    const tile = pack ? 1 / pack.metres : 0;
    material.customProgramCacheKey = () => key;
    material.onBeforeCompile = (shader) => {
      shader.uniforms.garagePack = pack ? pack.holder : this.pack;
      shader.uniforms.garageMask = { value: mask };
      shader.uniforms.garageTile = { value: tile };
      shader.vertexShader = shader.vertexShader
        .replace(
          "#include <common>",
          `#include <common>
          varying vec3 vGaragePos;
          varying vec3 vGarageNormal;`,
        )
        .replace(
          "#include <begin_vertex>",
          `#include <begin_vertex>
          vGaragePos = (modelMatrix * vec4(transformed, 1.0)).xyz;
          vGarageNormal = mat3(modelMatrix) * objectNormal;`,
        );
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          `#include <common>
          uniform sampler2D garagePack;
          uniform vec3 garageMask;
          uniform float garageTile;
          varying vec3 vGaragePos;
          varying vec3 vGarageNormal;`,
        )
        .replace(
          "#include <color_fragment>",
          `#include <color_fragment>
          vec3 garageAxis = abs(vGarageNormal);
          vec2 garageUv = garageAxis.y > 0.5 ? vGaragePos.xz
            : garageAxis.x > garageAxis.z ? vec2(vGaragePos.z, -vGaragePos.y)
            : vec2(vGaragePos.x, -vGaragePos.y);
          diffuseColor.rgb *= 1.0 + dot(texture2D(garagePack, garageUv * garageTile).rgb - 0.5, garageMask);
          float garageLight = 1.0 - ${FALLOFF.depth.toFixed(2)}
            * smoothstep(${FALLOFF.near.toFixed(1)}, ${FALLOFF.far.toFixed(1)}, length(vGaragePos.xz));
          if (vGarageNormal.y > 0.5) {
            float garageEdge = min(${ROOM.halfLength.toFixed(1)} - abs(vGaragePos.x),
              ${ROOM.halfWidth.toFixed(1)} - abs(vGaragePos.z));
            garageLight *= 1.0 - ${FALLOFF.edgeDepth.toFixed(2)}
              * (1.0 - smoothstep(0.0, ${FALLOFF.edge.toFixed(1)}, garageEdge));
          }
          diffuseColor.rgb *= garageLight;`,
        );
    };
  }

  private piece(
    geometry: BufferGeometry,
    material: Material,
    [x, y, z]: Spot,
    turn = 0,
    parent: Object3D = this.root,
  ): Mesh {
    this.resources.push(geometry);
    const mesh = new Mesh(geometry, material);
    mesh.position.set(x, y, z);
    mesh.rotation.y = turn;
    parent.add(mesh);
    return mesh;
  }

  private block(size: Spot, material: Material, spot: Spot, turn = 0, parent?: Object3D): Mesh {
    return this.piece(new BoxGeometry(...size), material, spot, turn, parent);
  }

  private shell(): void {
    const { halfLength, halfWidth, height } = ROOM;
    const floorMat = new MeshStandardMaterial({
      color: PALETTE.floor,
      roughness: 0.34,
      metalness: 0.14,
      flatShading: true,
    });
    this.resources.push(floorMat);
    this.injectPack(
      floorMat,
      { holder: this.pack, channel: FLOOR_TILE, metres: 4, strength: 0.3 },
      "garage-floor",
    );
    const floor = this.piece(new PlaneGeometry(halfLength * 2, halfWidth * 2), floorMat, [0, 0, 0]);
    floor.rotation.x = -Math.PI / 2;
    floor.receiveShadow = true;

    const wall = this.material(PALETTE.wall, {
      holder: this.pack,
      channel: BLOCKS,
      metres: 2,
      strength: 0.22,
    });
    const dado = this.material(PALETTE.dado, {
      holder: this.pack2,
      channel: DADO_TILE,
      metres: 2,
      strength: 0.4,
    });
    const steelPack: SurfacePack = {
      holder: this.pack2,
      channel: STEEL_TILE,
      metres: 2,
      strength: 0.3,
    };
    const trim = this.material(PALETTE.trim, steelPack);
    const steel = this.material(PALETTE.steel, steelPack);
    const walls: [number, number, number, number][] = [
      [-halfLength, 0, Math.PI / 2, halfWidth * 2],
      [halfLength, 0, -Math.PI / 2, halfWidth * 2],
      [0, -halfWidth, 0, halfLength * 2],
      [0, halfWidth, Math.PI, halfLength * 2],
    ];
    for (const [x, z, turn, width] of walls) {
      this.piece(new PlaneGeometry(width, height), wall, [x, height / 2, z], turn);
      const inward = 0.03;
      const along: Spot = [x + Math.sin(turn) * inward, 0, z + Math.cos(turn) * inward];
      this.block([width, DADO_HEIGHT, 0.04], dado, [along[0], DADO_HEIGHT / 2, along[2]], turn);
      this.block([width, 0.12, 0.08], trim, [along[0], DADO_HEIGHT, along[2]], turn);
      this.block([width, 0.4, 0.3], steel, [along[0], height - 0.2, along[2]], turn);
      const tangent = [Math.cos(turn), -Math.sin(turn)] as const;
      for (let u = -width / 2 + 1.5; u < width / 2 - 1; u += PILLAR_SPACING) {
        const px = along[0] + tangent[0] * u;
        const pz = along[2] + tangent[1] * u;
        if (Math.abs(px + halfLength) < 1 && Math.abs(pz - SHUTTER_AT) < 4.5) continue;
        this.block([0.5, height, 0.3], steel, [px, height / 2, pz], turn);
        this.fittings.push({
          item: "wall_lamp",
          spot: [px + Math.sin(turn) * LAMP_OUT, LAMP_Y, pz + Math.cos(turn) * LAMP_OUT],
          turn,
          warm: false,
        });
      }
    }
    const ceiling = this.piece(
      new PlaneGeometry(halfLength * 2, halfWidth * 2),
      this.material(PALETTE.ceiling, {
        holder: this.pack2,
        channel: CEILING_TILE,
        metres: 3,
        strength: 0.4,
      }),
      [0, height, 0],
    );
    ceiling.rotation.x = Math.PI / 2;

    this.door();
    const bay = this.material(PALETTE.bay, {
      holder: this.markings,
      channel: BAY_TILE,
      metres: 0.6,
      strength: 0.3,
    });
    for (const z of [-2.2, 2.2]) this.block([8.2, 0.012, 0.14], bay, [0, 0.006, z]);
    for (const x of [-4.1, 4.1]) this.block([0.14, 0.012, 4.54], bay, [x, 0.006, 0]);
  }

  private door(): void {
    const { halfLength } = ROOM;
    const frame = this.material(PALETTE.frame, {
      holder: this.pack2,
      channel: STEEL_TILE,
      metres: 2,
      strength: 0.3,
    });
    const shutter = new Group();
    shutter.position.set(-halfLength + 0.08, 0, SHUTTER_AT);
    shutter.rotation.y = Math.PI / 2;
    this.root.add(shutter);
    const width = 7;
    const height = 4.4;
    this.block(
      [width, height, 0.06],
      this.material(PALETTE.shutter, {
        holder: this.pack,
        channel: SHUTTER,
        metres: 2.2,
        strength: 0.3,
      }),
      [0, height / 2, 0],
      0,
      shutter,
    );
    this.block([width + 0.6, 0.5, 0.4], frame, [0, height + 0.25, 0.1], 0, shutter);
    for (const side of [-1, 1]) {
      this.block(
        [0.3, height, 0.25],
        frame,
        [side * (width / 2 + 0.15), height / 2, 0.05],
        0,
        shutter,
      );
      this.fittings.push({
        item: "wall_lamp",
        spot: [-halfLength + 0.1, DOOR_LAMP.y, SHUTTER_AT + side * DOOR_LAMP.along],
        turn: Math.PI / 2,
        warm: true,
      });
    }
    const hazard = this.material(PALETTE.hazard, {
      holder: this.markings,
      channel: HAZARD_TILE,
      metres: 1.2,
      strength: 0.5,
    });
    this.block([width, 0.14, 0.08], hazard, [0, 0.07, 0.06], 0, shutter);
  }

  private shadow(): void {
    const material = new MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      depthWrite: false,
    });
    this.resources.push(material);
    const blob = this.piece(disc(BLOB.darkness, 0), material, [0, 0.003, 0]);
    blob.rotation.x = -Math.PI / 2;
    blob.scale.set(BLOB.length, BLOB.width, 1);
    blob.renderOrder = 1;
  }

  private dress({ model, atlas }: GarageSet): void {
    const material = atlasMaterial(atlas);
    this.resources.push(material);
    const shapes = new Map<GarageItem, BufferGeometry>();
    for (const { item, x, y, z, turn } of placeSet(GARAGE_LAYOUT)) {
      let shape = shapes.get(item);
      if (!shape) {
        const node = model.getObjectByName(item);
        shape = node && bakeModel(node, { local: true, glowSplit: false }).solid;
        if (!shape) continue;
        shapes.set(item, shape);
        this.resources.push(shape);
      }
      const mesh = new Mesh(shape, material);
      mesh.position.set(x, y, z);
      mesh.rotation.y = turn;
      this.root.add(mesh);
    }
    this.light(model, material);
  }

  private light(model: Object3D, material: Material): void {
    const glow = new MeshBasicMaterial({
      color: new Color("#ffffff").multiplyScalar(GLOW.strength),
    });
    this.resources.push(glow);
    const tint = { cool: new Color(GLOW.cool), warm: new Color(GLOW.warm) };
    const matrix = new Matrix4();
    const items = new Set(this.fittings.map(({ item }) => item));
    for (const item of items) {
      const node = model.getObjectByName(item);
      if (!node) continue;
      const fittings = this.fittings.filter((fitting) => fitting.item === item);
      const baked = bakeModel(node, { local: true });
      for (const [shape, look] of [
        [baked.solid, material],
        [baked.glow, glow],
      ] as const) {
        if (!shape) continue;
        const mesh = new InstancedMesh(shape, look, fittings.length);
        fittings.forEach(({ spot, turn, warm }, i) => {
          mesh.setMatrixAt(i, matrix.makeRotationY(turn).setPosition(...spot));
          if (look === glow) mesh.setColorAt(i, warm ? tint.warm : tint.cool);
        });
        this.resources.push(shape, mesh);
        this.root.add(mesh);
      }
    }
    if (items.has("wall_lamp")) this.bakePools(this.fittings);
  }

  private bakePools(fittings: readonly Fitting[]): void {
    const { wall, floor } = lampPools(fittings);
    const sets = [
      { list: wall, peak: WALL_POOL.peak, flat: false },
      { list: floor, peak: FLOOR_POOL.peak, flat: true },
    ];
    const matrix = new Matrix4();
    const quat = new Quaternion();
    const euler = new Euler();
    for (const { list, peak, flat } of sets) {
      const geometry = disc(peak, 1);
      if (flat) geometry.rotateX(-Math.PI / 2);
      this.resources.push(geometry);
      for (const warm of [false, true]) {
        const group = list.filter((pool) => pool.warm === warm);
        if (!group.length) continue;
        const material = new MeshBasicMaterial({
          color: warm ? GLOW.warm : GLOW.cool,
          vertexColors: true,
          transparent: true,
          depthWrite: false,
          blending: AdditiveBlending,
        });
        const mesh = new InstancedMesh(geometry, material, group.length);
        group.forEach((pool, i) => {
          quat.setFromEuler(euler.set(0, pool.yaw, 0));
          const scale = flat
            ? new Vector3(pool.wide, 1, pool.tall)
            : new Vector3(pool.wide, pool.tall, 1);
          matrix.compose(new Vector3(...pool.at), quat, scale);
          mesh.setMatrixAt(i, matrix);
        });
        mesh.renderOrder = 1;
        mesh.frustumCulled = false;
        this.resources.push(material, mesh);
        this.root.add(mesh);
      }
    }
  }
}
