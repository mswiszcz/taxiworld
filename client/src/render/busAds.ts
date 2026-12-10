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
  type Object3D,
} from "three";
import { PARODY_CREATIVES, adCreativeUrl } from "@taxiworld/shared";
import { serverUrl } from "../net/serverUrl.ts";
import { AdAtlas, applyAtlasUv } from "./adAtlas.ts";
import type { TextureLoad } from "./adView.ts";
import { InstanceLayer } from "./instanceLayer.ts";

export interface BusAdOptions {
  loader?: TextureLoad;
  creatives?: readonly string[];
  lowQuality?: boolean;
}

interface BusSpec {
  frame: readonly [Matrix4, Matrix4];
  face: readonly [Matrix4, Matrix4];
}

const UP = new Vector3(0, 1, 0);
const FRAME_COLOR = 0x222630;
const PLACEHOLDER_HEX = "#f2e8cf";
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

const BUS_AD_SPEC = makeSpec(4.4, 1.1, -0.3, 2.02, 1.198, 1.216);

export class BusAdLayer {
  private readonly load: TextureLoad;
  private readonly creatives: readonly string[];
  private readonly atlas: AdAtlas;
  private readonly frameGeometry: BufferGeometry;
  private readonly faceGeometry: BufferGeometry;
  private readonly frameMaterial: MeshStandardMaterial;
  private readonly faceMaterial: MeshStandardMaterial;
  private readonly frames: InstanceLayer;
  private readonly faces: InstanceLayer;
  private readonly textures = new Map<string, Promise<void>>();
  private readonly scratch = new Matrix4();
  private disposed = false;

  constructor(
    parent: Object3D,
    { loader = loadCreative, creatives, lowQuality = false }: BusAdOptions = {},
  ) {
    this.load = loader;
    this.creatives = creatives ?? PARODY_CREATIVES.billboard;
    this.atlas = new AdAtlas({
      cols: 4,
      rows: 8,
      width: lowQuality ? 1024 : 2048,
      height: lowQuality ? 512 : 1024,
      placeholderColor: PLACEHOLDER_HEX,
      anisotropy: lowQuality ? 2 : 8,
    });
    this.frameGeometry = new BoxGeometry(1, 1, 1);
    this.faceGeometry = new PlaneGeometry(1, 1);
    this.frameMaterial = new MeshStandardMaterial({
      color: FRAME_COLOR,
      roughness: 0.75,
      flatShading: true,
    });
    this.faceMaterial = applyAtlasUv(
      new MeshStandardMaterial({
        ...PANEL_OFFSET,
        color: WHITE,
        roughness: 0.5,
        map: this.atlas.texture,
      }),
    );
    this.frames = new InstanceLayer(parent, this.frameGeometry, this.frameMaterial, {
      initialCapacity: 16,
      name: "bus_ad_frames",
    });
    this.faces = new InstanceLayer(parent, this.faceGeometry, this.faceMaterial, {
      initialCapacity: 16,
      uvRect: true,
      name: "bus_ad_faces",
    });
  }

  begin(): void {
    this.frames.begin();
    this.faces.begin();
  }

  push(busMatrix: Matrix4, busId: number): void {
    if (this.disposed || this.creatives.length === 0) return;
    const spec = BUS_AD_SPEC;
    for (const local of spec.frame) {
      this.frames.pushMatrix(this.scratch.multiplyMatrices(busMatrix, local));
    }
    const index = ((busId % this.creatives.length) + this.creatives.length) % this.creatives.length;
    const creativeId = this.creatives[index]!;
    this.ensureTexture(creativeId);
    const rect = this.atlas.rectOf(creativeId);
    for (const local of spec.face) {
      this.faces.pushUvRect(this.scratch.multiplyMatrices(busMatrix, local), rect);
    }
  }

  end(): void {
    this.frames.end();
    this.faces.end();
  }

  dispose(): void {
    this.disposed = true;
    this.frames.dispose();
    this.faces.dispose();
    this.frameGeometry.dispose();
    this.faceGeometry.dispose();
    this.frameMaterial.dispose();
    this.faceMaterial.dispose();
    this.atlas.dispose();
  }

  private ensureTexture(creativeId: string): void {
    if (this.textures.has(creativeId)) return;
    const pending = this.load(serverUrl(adCreativeUrl(creativeId))).then(
      (texture: Texture) => {
        if (this.disposed) {
          texture.dispose();
          return;
        }
        this.atlas.draw(creativeId, texture.image);
        texture.dispose();
      },
      () => undefined,
    );
    this.textures.set(creativeId, pending);
  }
}
