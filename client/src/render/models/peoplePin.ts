import {
  BufferAttribute,
  BufferGeometry,
  ExtrudeGeometry,
  MeshBasicMaterial,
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

function glyph(): BufferGeometry[] {
  const body = polygon([
    [-0.36, -0.12],
    [-0.36, 0.06],
    [-0.22, 0.1],
    [-0.14, 0.26],
    [0.14, 0.26],
    [0.22, 0.1],
    [0.36, 0.06],
    [0.36, -0.12],
  ]);
  const sign = polygon([
    [-0.08, 0.26],
    [-0.08, 0.34],
    [0.08, 0.34],
    [0.08, 0.26],
  ]);
  const window = polygon([
    [-0.1, 0.08],
    [-0.06, 0.21],
    [0.06, 0.21],
    [0.1, 0.08],
  ]);
  const wheels = [hexagon(-0.2, -0.13, 0.085), hexagon(0.2, -0.13, 0.085)];
  const layers: [Shape, number, number][] = [
    [body, 0, 1],
    [sign, 0, 1],
    [window, 1, DARK],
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

export function customerMarkerMaterial(): MeshBasicMaterial {
  const material = new MeshBasicMaterial({ vertexColors: true });
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      "vColor.rgb *= instanceColor.rgb;",
      "vColor.rgb *= mix( vec3( 1.0 ), instanceColor.rgb, vColor.a );",
    );
  };
  material.customProgramCacheKey = () => "customer-marker";
  return material;
}
