import {
  CanvasTexture,
  CircleGeometry,
  DataTexture,
  LatheGeometry,
  NearestFilter,
  NoColorSpace,
  RGBAFormat,
  SphereGeometry,
  SRGBColorSpace,
  TorusGeometry,
  UnsignedByteType,
  Vector2,
  type BufferGeometry,
  type Texture,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { COINS } from "@taxiworld/shared";

const COIN_RADIUS = 0.62;
const HOOP_BULBS = 12;
const COIN_SEGMENTS = 16;
const FACE_FIELD = 0.09;
const FACE_LIP = 0.11;
const RIM_EDGE = 0.055;
const FIELD_RADIUS = 0.47;
const LIP_RADIUS = 0.54;
const HOOP_TUBE = 0.16;
const HOOP_GAP = 0.2;
const HOOP_RADIUS = COINS.ringRadius + COIN_RADIUS + HOOP_GAP;
const BULB_RADIUS = 0.32;
const FACE_TEXTURE_SIZE = 128;
const TUBE_TEXEL = 0.25;
const BULB_TEXEL = 0.75;

const profile = (points: [number, number][]): Vector2[] =>
  points.map(([radius, height]) => new Vector2(radius, height));

export function coinGeometry(): { rim: BufferGeometry; faces: BufferGeometry } {
  const rim = new LatheGeometry(
    profile([
      [LIP_RADIUS, -FACE_LIP],
      [COIN_RADIUS, -RIM_EDGE],
      [COIN_RADIUS, RIM_EDGE],
      [LIP_RADIUS, FACE_LIP],
    ]),
    COIN_SEGMENTS,
  );
  const front = new LatheGeometry(
    profile([
      [LIP_RADIUS, FACE_LIP],
      [FIELD_RADIUS, FACE_FIELD],
    ]),
    COIN_SEGMENTS,
  );
  const back = new LatheGeometry(
    profile([
      [FIELD_RADIUS, -FACE_FIELD],
      [LIP_RADIUS, -FACE_LIP],
    ]),
    COIN_SEGMENTS,
  );
  const frontField = new CircleGeometry(FIELD_RADIUS, COIN_SEGMENTS).rotateX(-Math.PI / 2);
  frontField.translate(0, FACE_FIELD, 0);
  const backField = new CircleGeometry(FIELD_RADIUS, COIN_SEGMENTS).rotateX(Math.PI / 2);
  backField.translate(0, -FACE_FIELD, 0);
  const parts = [front, frontField, back, backField];
  const faces = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  rim.rotateX(Math.PI / 2);
  faces.rotateX(Math.PI / 2);
  const position = faces.getAttribute("position");
  const uv = faces.getAttribute("uv");
  for (let vertex = 0; vertex < position.count; vertex++) {
    const facing = Math.sign(position.getZ(vertex));
    uv.setXY(
      vertex,
      0.5 + (facing * position.getX(vertex)) / (2 * COIN_RADIUS),
      0.5 + position.getY(vertex) / (2 * COIN_RADIUS),
    );
  }
  return { rim, faces };
}

export function hoopGeometry(): BufferGeometry {
  const tube = new TorusGeometry(HOOP_RADIUS, HOOP_TUBE, 6, 40);
  const bulbs = Array.from({ length: HOOP_BULBS }, (_, index) => {
    const angle = (index / HOOP_BULBS) * Math.PI * 2;
    return new SphereGeometry(BULB_RADIUS, 4, 2).translate(
      Math.cos(angle) * HOOP_RADIUS,
      Math.sin(angle) * HOOP_RADIUS,
      0,
    );
  });
  const texel = (geometry: BufferGeometry, u: number) => {
    const uv = geometry.getAttribute("uv");
    for (let vertex = 0; vertex < uv.count; vertex++) uv.setXY(vertex, u, 0.5);
  };
  texel(tube, TUBE_TEXEL);
  for (const bulb of bulbs) texel(bulb, BULB_TEXEL);
  const hoop = mergeGeometries([tube, ...bulbs], false);
  tube.dispose();
  for (const bulb of bulbs) bulb.dispose();
  return hoop;
}

export function hoopBulbOffsets(): { right: number; up: number }[] {
  return Array.from({ length: HOOP_BULBS }, (_, index) => {
    const angle = (index / HOOP_BULBS) * Math.PI * 2;
    return { right: Math.cos(angle) * HOOP_RADIUS, up: Math.sin(angle) * HOOP_RADIUS };
  });
}

export function hoopTexture(): Texture {
  const texture = new DataTexture(
    new Uint8Array([120, 82, 0, 255, 255, 244, 190, 255]),
    2,
    1,
    RGBAFormat,
    UnsignedByteType,
  );
  texture.colorSpace = SRGBColorSpace;
  texture.magFilter = NearestFilter;
  texture.minFilter = NearestFilter;
  texture.needsUpdate = true;
  return texture;
}

function drawFace(background: string, ink: string, ring: string, glyph: string): Texture {
  const canvas = document.createElement("canvas");
  canvas.width = FACE_TEXTURE_SIZE;
  canvas.height = FACE_TEXTURE_SIZE;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Canvas 2D is not available");
  const middle = FACE_TEXTURE_SIZE / 2;
  const field = (FIELD_RADIUS / (2 * COIN_RADIUS)) * FACE_TEXTURE_SIZE;
  context.fillStyle = background;
  context.fillRect(0, 0, FACE_TEXTURE_SIZE, FACE_TEXTURE_SIZE);
  context.strokeStyle = ring;
  context.lineWidth = 5;
  context.beginPath();
  context.arc(middle, middle, field * 0.88, 0, Math.PI * 2);
  context.stroke();
  context.fillStyle = ink;
  context.font = `bold ${Math.round(field * 1.15)}px system-ui, sans-serif`;
  context.textAlign = "center";
  context.textBaseline = "middle";
  context.fillText(glyph, middle, middle + 4);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}

export function coinFaceTextures(): { colour: Texture; relief: Texture } {
  const relief = drawFace("#303030", "#ffffff", "#ffffff", "£");
  relief.colorSpace = NoColorSpace;
  return { colour: drawFace("#ffc21a", "#9a5a00", "#b86a00", "£"), relief };
}
