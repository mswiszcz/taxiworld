import {
  BoxGeometry,
  Matrix4,
  MeshStandardMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  Texture,
  TextureLoader,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from "three";
import { PARODY_CREATIVES, adCreativeUrl } from "@taxiworld/shared";
import { serverUrl } from "../net/serverUrl.ts";
import type { TextureLoad } from "./adView.ts";
import { InstanceLayer } from "./instanceLayer.ts";

export type BusKind = "traffic" | "decker";

export interface BusAdOptions {
  loader?: TextureLoad;
  creatives?: readonly string[];
}

interface BusSpec {
  frame: readonly [Matrix4, Matrix4];
  face: readonly [Matrix4, Matrix4];
}

const UP = new Vector3(0, 1, 0);
const BUS_POS = new Vector3();
const BUS_ROT = new Quaternion();
const BUS_SCALE = new Vector3();
const FRAME_COLOR = 0x222630;
const PLACEHOLDER_COLOR = 0xf2e8cf;
const WHITE = 0xffffff;
const PANEL_OFFSET = { polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 };
const FACE_DEPTH = 0.03;

const loadCreative: TextureLoad = async (url) => {
  const texture = await new TextureLoader().loadAsync(url);
  texture.colorSpace = SRGBColorSpace;
  texture.anisotropy = 8;
  return texture;
};

function makeSpec(
  width: number,
  height: number,
  centerX: number,
  centerY: number,
  frameZ: number,
  faceZ: number,
): BusSpec {
  const padW = width + 0.08;
  const padH = height + 0.06;
  const rightRot = new Quaternion();
  const leftRot = new Quaternion().setFromAxisAngle(UP, Math.PI);
  const frameSize = new Vector3(padW, padH, FACE_DEPTH);
  const faceSize = new Vector3(width, height, 1);
  return {
    frame: [
      new Matrix4().compose(new Vector3(centerX, centerY, frameZ), rightRot, frameSize),
      new Matrix4().compose(new Vector3(centerX, centerY, -frameZ), leftRot, frameSize),
    ],
    face: [
      new Matrix4().compose(new Vector3(centerX, centerY, faceZ), rightRot, faceSize),
      new Matrix4().compose(new Vector3(centerX, centerY, -faceZ), leftRot, faceSize),
    ],
  };
}

const BUS_SPECS: Readonly<Record<BusKind, BusSpec>> = {
  traffic: makeSpec(4.4, 1.1, -0.3, 2.02, 1.198, 1.216),
  decker: makeSpec(3.12, 0.78, 0, 2.27, 1.216, 1.232),
};

export class BusAdLayer {
  private readonly parent: Object3D;
  private readonly load: TextureLoad;
  private readonly creatives: readonly string[];
  private readonly frameGeometry: BufferGeometry;
  private readonly faceGeometry: BufferGeometry;
  private readonly frameMaterial: MeshStandardMaterial;
  private readonly frames: InstanceLayer;
  private readonly layers = new Map<string, InstanceLayer>();
  private readonly materials = new Map<string, MeshStandardMaterial>();
  private readonly textures = new Map<string, Promise<Texture | undefined>>();
  private readonly ownedTextures: Texture[] = [];
  private readonly scratch = new Matrix4();
  private disposed = false;

  constructor(parent: Object3D, { loader = loadCreative, creatives }: BusAdOptions = {}) {
    this.parent = parent;
    this.load = loader;
    this.creatives = creatives ?? PARODY_CREATIVES.billboard;
    this.frameGeometry = new BoxGeometry(1, 1, 1);
    this.faceGeometry = new PlaneGeometry(1, 1);
    this.frameMaterial = new MeshStandardMaterial({
      color: FRAME_COLOR,
      roughness: 0.75,
      flatShading: true,
    });
    this.frames = new InstanceLayer(parent, this.frameGeometry, this.frameMaterial, {
      initialCapacity: 16,
      name: "bus_ad_frames",
    });
  }

  begin(): void {
    this.frames.begin();
    for (const layer of this.layers.values()) layer.begin();
  }

  push(busMatrix: Matrix4, busId: number, kind: BusKind = "traffic"): void {
    if (this.disposed || this.creatives.length === 0) return;
    const spec = BUS_SPECS[kind];
    for (const local of spec.frame) {
      this.frames.pushMatrix(this.scratch.multiplyMatrices(busMatrix, local));
    }
    const index = ((busId % this.creatives.length) + this.creatives.length) % this.creatives.length;
    const creativeId = this.creatives[index]!;
    const layer = this.creativeLayer(creativeId);
    for (const local of spec.face) {
      layer.pushMatrix(this.scratch.multiplyMatrices(busMatrix, local));
    }
  }

  end(): void {
    this.frames.end();
    for (const layer of this.layers.values()) layer.end();
  }

  dispose(): void {
    this.disposed = true;
    this.frames.dispose();
    for (const layer of this.layers.values()) layer.dispose();
    this.layers.clear();
    this.frameGeometry.dispose();
    this.faceGeometry.dispose();
    this.frameMaterial.dispose();
    for (const material of this.materials.values()) (material as Material).dispose();
    this.materials.clear();
    for (const texture of this.ownedTextures) texture.dispose();
    this.ownedTextures.length = 0;
  }

  private creativeLayer(creativeId: string): InstanceLayer {
    const existing = this.layers.get(creativeId);
    if (existing) return existing;
    const material = new MeshStandardMaterial({
      ...PANEL_OFFSET,
      color: PLACEHOLDER_COLOR,
      roughness: 0.5,
    });
    this.materials.set(creativeId, material);
    const layer = new InstanceLayer(this.parent, this.faceGeometry, material, {
      initialCapacity: 8,
      name: `bus_ad:${creativeId}`,
    });
    layer.begin();
    this.layers.set(creativeId, layer);
    void this.loadTexture(creativeId).then((texture) => {
      if (!texture || this.disposed) return;
      material.map = texture;
      material.color.setHex(WHITE);
      material.needsUpdate = true;
    });
    return layer;
  }

  private loadTexture(creativeId: string): Promise<Texture | undefined> {
    const cached = this.textures.get(creativeId);
    if (cached) return cached;
    const pending = this.load(serverUrl(adCreativeUrl(creativeId))).then(
      (texture) => {
        if (this.disposed) {
          texture.dispose();
          return undefined;
        }
        this.ownedTextures.push(texture);
        return texture;
      },
      () => undefined,
    );
    this.textures.set(creativeId, pending);
    return pending;
  }
}

export function deckerBusMatrix(
  x: number,
  y: number,
  z: number,
  yaw: number,
  target = new Matrix4(),
  scaleXZ = 1,
  scaleY = 1,
): Matrix4 {
  return target.compose(
    BUS_POS.set(x, z, -y),
    BUS_ROT.setFromAxisAngle(UP, yaw),
    BUS_SCALE.set(scaleXZ, scaleY, scaleXZ),
  );
}
