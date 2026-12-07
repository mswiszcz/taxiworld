import {
  BufferAttribute,
  BufferGeometry,
  ExtrudeGeometry,
  MeshBasicMaterial,
  ShaderChunk,
  Shape,
  ShapeGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

const HEAD_RADIUS = 0.62;
const HEAD_CENTRE = 0.42;
const TIP = -0.88;
const DEPTH = 0.34;
const BEVEL = 0.1;
const FACE = DEPTH / 2 + BEVEL;
const BACKING_OUTSET = 0.2;
const BACKING_DEPTH = 0.19;
const GLYPH_LIFT = 0.012;
const LIGHT = new Vector3(-0.35, 0.8, 0.5).normalize();
const SHADE = { floor: 0.55, range: 0.45 };
const DARK = 0.08;

type Tint = "fare" | "fixed";

function outline(outset: number): Shape {
  const radius = HEAD_RADIUS + outset;
  const tip = TIP - outset * 1.5;
  const tangent = Math.acos(radius / (HEAD_CENTRE - tip));
  const shape = new Shape();
  shape.absarc(0, HEAD_CENTRE, radius, tangent - Math.PI / 2, (3 * Math.PI) / 2 - tangent, false);
  shape.lineTo(0, tip);
  shape.closePath();
  return shape;
}

function polygon(points: readonly [number, number][]): Shape {
  const shape = new Shape();
  points.forEach(([x, y], index) => (index === 0 ? shape.moveTo(x, y) : shape.lineTo(x, y)));
  shape.closePath();
  return shape;
}

function hexagon(x: number, y: number, radius: number): Shape {
  return polygon(
    Array.from({ length: 6 }, (_, i) => {
      const angle = (i * Math.PI) / 3;
      return [x + Math.cos(angle) * radius, y + Math.sin(angle) * radius];
    }),
  );
}

function paint(geometry: BufferGeometry, tint: Tint, grey: number, lit: boolean): BufferGeometry {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  if (flat !== geometry) geometry.dispose();
  flat.deleteAttribute("uv");
  flat.computeVertexNormals();
  const normals = flat.getAttribute("normal");
  const count = flat.getAttribute("position").count;
  const colors = new Float32Array(count * 4);
  const normal = new Vector3();
  for (let i = 0; i < count; i++) {
    normal.fromBufferAttribute(normals, i);
    const shade = lit ? SHADE.floor + SHADE.range * Math.max(0, normal.dot(LIGHT)) : 1;
    colors.fill(grey * shade, i * 4, i * 4 + 3);
    colors[i * 4 + 3] = tint === "fare" ? 1 : 0;
  }
  flat.deleteAttribute("normal");
  flat.setAttribute("color", new BufferAttribute(colors, 4));
  return flat;
}

function plates(shape: Shape, z: number, tint: Tint, grey: number): BufferGeometry[] {
  return [1, -1].map((side) => {
    const plate = new ShapeGeometry(shape, 2);
    if (side < 0) plate.rotateY(Math.PI);
    plate.translate(0, 0, side * z);
    return paint(plate, tint, grey, false);
  });
}

const GLYPH = { scale: 1.25, centre: HEAD_CENTRE, discRadius: 0.5 };
const WHITE = 1;

function place(points: readonly [number, number][]): [number, number][] {
  return points.map(([x, y]) => [x * GLYPH.scale, GLYPH.centre + y * GLYPH.scale]);
}

function glyph(): BufferGeometry[] {
  const disc = polygon(
    Array.from({ length: 14 }, (_, i) => {
      const angle = (i / 14) * Math.PI * 2;
      return [
        Math.cos(angle) * GLYPH.discRadius,
        GLYPH.centre + Math.sin(angle) * GLYPH.discRadius,
      ];
    }),
  );
  const body = polygon(
    place([
      [-0.32, -0.1],
      [-0.32, 0.04],
      [-0.2, 0.08],
      [-0.12, 0.22],
      [0.12, 0.22],
      [0.2, 0.08],
      [0.32, 0.04],
      [0.32, -0.1],
    ]),
  );
  const sign = polygon(
    place([
      [-0.07, 0.22],
      [-0.07, 0.3],
      [0.07, 0.3],
      [0.07, 0.22],
    ]),
  );
  const window = polygon(
    place([
      [-0.09, 0.06],
      [-0.05, 0.18],
      [0.05, 0.18],
      [0.09, 0.06],
    ]),
  );
  const wheels = [-0.18, 0.18].map((x) =>
    hexagon(x * GLYPH.scale, GLYPH.centre - 0.11 * GLYPH.scale, 0.075 * GLYPH.scale),
  );
  const layers: [Shape, number, number][] = [
    [disc, 0, WHITE],
    [body, 1, DARK],
    [sign, 1, DARK],
    [window, 2, WHITE],
    ...wheels.map((wheel): [Shape, number, number] => [wheel, 1, DARK]),
  ];
  return [1, -1].flatMap((side) =>
    layers.map(([shape, layer, grey]) => {
      const piece = new ShapeGeometry(shape);
      if (side < 0) piece.rotateY(Math.PI);
      piece.translate(0, 0, side * (FACE + GLYPH_LIFT * (1 + layer)));
      return paint(piece, "fixed", grey, false);
    }),
  );
}

export function customerMarkerGeometry(): BufferGeometry {
  const body = new ExtrudeGeometry(outline(0), {
    depth: DEPTH,
    bevelEnabled: true,
    bevelSize: BEVEL,
    bevelThickness: BEVEL,
    bevelSegments: 1,
    curveSegments: 6,
  });
  body.translate(0, 0, -DEPTH / 2);
  const parts = [
    paint(body, "fare", 1, true),
    ...plates(outline(BACKING_OUTSET), BACKING_DEPTH, "fixed", DARK),
    ...glyph(),
  ];
  const whole = mergeGeometries(parts, false);
  for (const part of parts) part.dispose();
  return whole;
}

const COLOR_INCLUDE = "#include <color_vertex>";
const INSTANCE_TINT = "vColor.rgb *= instanceColor.rgb;";

export function customerMarkerMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    const chunk = ShaderChunk.color_vertex;
    if (!chunk.includes(INSTANCE_TINT) || !shader.vertexShader.includes(COLOR_INCLUDE)) {
      throw new Error("color_vertex no longer matches the anchors the customer pin patches");
    }
    const masked = chunk.replace(
      INSTANCE_TINT,
      "vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, vColor.a );",
    );
    shader.vertexShader = shader.vertexShader.replace(COLOR_INCLUDE, masked);
  };
  material.customProgramCacheKey = () => "customer-marker";
  return material;
}

export function facingYaw(eye: { x: number; z: number }, x: number, z: number): number {
  return Math.atan2(eye.x - x, eye.z - z);
}
