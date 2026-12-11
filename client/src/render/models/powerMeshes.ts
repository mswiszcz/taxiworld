import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  MeshBasicMaterial,
  MeshStandardMaterial,
  RingGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { REFLECTION, reflectSky } from "./parts.ts";

export type Point3 = readonly [x: number, y: number, z: number];

export class MeshBuilder {
  private readonly positions: number[] = [];
  private readonly colors: number[] = [];

  triangle(a: Point3, b: Point3, c: Point3, color: Color): void {
    this.positions.push(a[0], a[1], a[2], b[0], b[1], b[2], c[0], c[1], c[2]);
    this.colors.push(
      color.r,
      color.g,
      color.b,
      color.r,
      color.g,
      color.b,
      color.r,
      color.g,
      color.b,
    );
  }

  quad(a: Point3, b: Point3, c: Point3, d: Point3, color: Color): void {
    this.triangle(a, b, c, color);
    this.triangle(a, c, d, color);
  }

  box(cx: number, cy: number, cz: number, sx: number, sy: number, sz: number, color: Color): void {
    const x0 = cx - sx / 2;
    const x1 = cx + sx / 2;
    const y0 = cy - sy / 2;
    const y1 = cy + sy / 2;
    const z0 = cz - sz / 2;
    const z1 = cz + sz / 2;
    // +Z front, -Z back, +X right, -X left, +Y top, -Y bottom
    this.quad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], color);
    this.quad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], color);
    this.quad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], color);
    this.quad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], color);
    this.quad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], color);
    this.quad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], color);
  }

  octahedron(
    cx: number,
    cy: number,
    cz: number,
    rx: number,
    ry: number,
    rz: number,
    topColor: Color,
    botColor = topColor,
  ): void {
    const top: Point3 = [cx, cy + ry, cz];
    const bot: Point3 = [cx, cy - ry, cz];
    const ring: Point3[] = [
      [cx + rx, cy, cz],
      [cx, cy, cz - rz],
      [cx - rx, cy, cz],
      [cx, cy, cz + rz],
    ];
    for (let i = 0; i < 4; i++) {
      const next = (i + 1) % 4;
      this.triangle(top, ring[i]!, ring[next]!, topColor);
      this.triangle(bot, ring[next]!, ring[i]!, botColor);
    }
  }

  /**
   * Sweeps an outward-wound closed faceted tube along a 3D polyline.
   * `rings` are consecutive cross-section rings ordered CCW when looking back along the sweep tangent.
   */
  tube(
    rings: readonly (readonly Point3[])[],
    segmentColor: (segmentIndex: number, sideIndex: number) => Color,
    startCap?: { center: Point3; color: Color },
    endCap?: { center: Point3; color: Color },
  ): void {
    const stations = rings.length;
    if (stations < 2) return;
    const sides = rings[0]!.length;
    for (let s = 0; s < stations - 1; s++) {
      const a = rings[s]!;
      const b = rings[s + 1]!;
      for (let j = 0; j < sides; j++) {
        const next = (j + 1) % sides;
        this.quad(a[j]!, a[next]!, b[next]!, b[j]!, segmentColor(s, j));
      }
    }
    if (startCap) {
      const first = rings[0]!;
      for (let j = 0; j < sides; j++) {
        const next = (j + 1) % sides;
        this.triangle(startCap.center, first[next]!, first[j]!, startCap.color);
      }
    }
    if (endCap) {
      const last = rings[stations - 1]!;
      for (let j = 0; j < sides; j++) {
        const next = (j + 1) % sides;
        this.triangle(endCap.center, last[j]!, last[next]!, endCap.color);
      }
    }
  }

  build(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(this.positions), 3));
    geometry.setAttribute("color", new BufferAttribute(new Float32Array(this.colors), 3));
    geometry.computeVertexNormals();
    return geometry;
  }
}

export function mergeTwo(a: MeshBuilder, b: MeshBuilder, label: string): BufferGeometry {
  const ga = a.build();
  const gb = b.build();
  const merged = mergeGeometries([ga, gb], true);
  ga.dispose();
  gb.dispose();
  if (!merged) throw new Error(`Failed to merge ${label} geometry`);
  merged.computeBoundingSphere();
  return merged;
}

export function frameRings(
  points: readonly Point3[],
  radii: readonly [number, number][],
  sides: number,
  referenceUp = new Vector3(0, 0, 1),
): Point3[][] {
  const t = new Vector3();
  const right = new Vector3();
  const binormal = new Vector3();
  const prev = new Vector3();
  const curr = new Vector3();
  const next = new Vector3();
  const fallbackUp = new Vector3(0, 1, 0);

  return points.map((pt, i) => {
    curr.set(pt[0], pt[1], pt[2]);
    if (i === 0) {
      const p1 = points[1]!;
      t.set(p1[0] - pt[0], p1[1] - pt[1], p1[2] - pt[2]).normalize();
    } else if (i === points.length - 1) {
      const p0 = points[i - 1]!;
      t.set(pt[0] - p0[0], pt[1] - p0[1], pt[2] - p0[2]).normalize();
    } else {
      const p0 = points[i - 1]!;
      const p2 = points[i + 1]!;
      prev.set(pt[0] - p0[0], pt[1] - p0[1], pt[2] - p0[2]).normalize();
      next.set(p2[0] - pt[0], p2[1] - pt[1], p2[2] - pt[2]).normalize();
      t.addVectors(prev, next).normalize();
    }
    const up = Math.abs(t.dot(referenceUp)) > 0.92 ? fallbackUp : referenceUp;
    // right x binormal = +tangent
    right.crossVectors(up, t).normalize();
    binormal.crossVectors(t, right).normalize();
    const [rx, ry] = radii[i]!;
    return Array.from({ length: sides }, (_, j) => {
      const phi = (j / sides) * Math.PI * 2 + Math.PI / sides;
      const c = Math.cos(phi) * rx;
      const s = Math.sin(phi) * ry;
      return [
        pt[0] + right.x * c + binormal.x * s,
        pt[1] + right.y * c + binormal.y * s,
        pt[2] + right.z * c + binormal.z * s,
      ] as Point3;
    });
  });
}

// ---------------------------------------------------------------------------
// 1. MAGNET — Chunky 3D U-shaped horseshoe roof beacon + contracting cyan rings
// ---------------------------------------------------------------------------

const MAGNET_RED = new Color("#ef233c");
const MAGNET_RED_DARK = new Color("#b5172d");
const MAGNET_SILVER = new Color("#e6eef8");
const MAGNET_SILVER_SHADE = new Color("#9fb2c9");
const MAGNET_CYAN = new Color("#67e8f9");
const MAGNET_SPARK = new Color("#e0fcff");

export function magnetBeaconGeometry(): BufferGeometry {
  const body = new MeshBuilder();
  const glow = new MeshBuilder();

  // U-arch swept from left pole tip up around semicircular crown to right pole tip.
  const archR = 0.36;
  const archY = 0.08;
  const path: Point3[] = [
    [-archR, -0.44, 0], // 0: left pole tip
    [-archR, -0.16, 0], // 1: silver/cyan collar start
    [-archR, -0.07, 0], // 2: cyan collar end / red body start
    [-archR, archY, 0], // 3: arch start (180 deg)
    [-archR * Math.cos(Math.PI / 4), archY + archR * Math.sin(Math.PI / 4), 0], // 4: 135 deg
    [0, archY + archR, 0], // 5: 90 deg crown
    [archR * Math.cos(Math.PI / 4), archY + archR * Math.sin(Math.PI / 4), 0], // 6: 45 deg
    [archR, archY, 0], // 7: arch end (0 deg)
    [archR, -0.07, 0], // 8: red body end / cyan collar start
    [archR, -0.16, 0], // 9: cyan collar end / silver tip start
    [archR, -0.44, 0], // 10: right pole tip
  ];

  // Bevelled octagonal cross-section; collars bulge slightly for toy-chunky relief.
  const radii: [number, number][] = path.map((_, i) =>
    i === 1 || i === 2 || i === 8 || i === 9 ? [0.145, 0.16] : [0.13, 0.145],
  );
  const rings = frameRings(path, radii, 6, new Vector3(0, 0, 1));

  // Build segments split between metallic/red body and glowing cyan collar rings.
  for (let s = 0; s < rings.length - 1; s++) {
    const isCollar = s === 1 || s === 8;
    const isSilver = s === 0 || s === 9;
    const target = isCollar ? glow : body;
    const a = rings[s]!;
    const b = rings[s + 1]!;
    for (let j = 0; j < 6; j++) {
      const next = (j + 1) % 6;
      const shade = j % 2 === 0;
      const color = isCollar
        ? MAGNET_CYAN
        : isSilver
          ? shade
            ? MAGNET_SILVER
            : MAGNET_SILVER_SHADE
          : shade
            ? MAGNET_RED
            : MAGNET_RED_DARK;
      target.quad(a[j]!, a[next]!, b[next]!, b[j]!, color);
    }
  }
  // End caps on both pole tips (outward-wound).
  const leftTip = rings[0]!;
  const rightTip = rings[rings.length - 1]!;
  for (let j = 0; j < 6; j++) {
    const next = (j + 1) % 6;
    body.triangle(path[0]!, leftTip[next]!, leftTip[j]!, MAGNET_SILVER);
    body.triangle(path[path.length - 1]!, rightTip[j]!, rightTip[next]!, MAGNET_SILVER);
  }

  // Crackling cyan magnetic spark jumping between the two pole tips.
  const sparkPath: Point3[] = [
    [-0.25, -0.32, 0],
    [-0.1, -0.25, 0.04],
    [0, -0.37, -0.04],
    [0.11, -0.26, 0.03],
    [0.25, -0.32, 0],
  ];
  const sparkRadii: [number, number][] = [
    [0.018, 0.018],
    [0.042, 0.042],
    [0.046, 0.046],
    [0.042, 0.042],
    [0.018, 0.018],
  ];
  const sparkRings = frameRings(sparkPath, sparkRadii, 4, new Vector3(0, 1, 0));
  glow.tube(
    sparkRings,
    () => MAGNET_SPARK,
    { center: sparkPath[0]!, color: MAGNET_SPARK },
    { center: sparkPath[sparkPath.length - 1]!, color: MAGNET_SPARK },
  );

  return mergeTwo(body, glow, "magnetBeacon");
}

export function magnetBeaconMaterials(): [MeshStandardMaterial, MeshStandardMaterial] {
  const body = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.26,
      metalness: 0.38,
      emissive: "#a01628",
      emissiveIntensity: 0.25,
      flatShading: true,
    }),
    REFLECTION.paint,
  );
  const glow = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.35,
      emissive: "#22d3ee",
      emissiveIntensity: 1.5,
      flatShading: true,
    }),
    REFLECTION.chrome,
  );
  return [body, glow];
}

export function magnetWaveRingGeometry(): BufferGeometry {
  const ring = new RingGeometry(0.978, 1.0, 64);
  ring.rotateX(-Math.PI / 2);
  return ring;
}

export function magnetWaveRingMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    forceSinglePass: true,
  });
}

// ---------------------------------------------------------------------------
// 2. MIDAS SMASH — Sparkling 3D gold diamond glints (+ streaming particle dust)
// ---------------------------------------------------------------------------

const MIDAS_BRIGHT = new Color("#fff5b8");
const MIDAS_GOLD = new Color("#ffd029");
const MIDAS_DEEP = new Color("#f59e0b");

export function midasSparkGeometry(): BufferGeometry {
  const builder = new MeshBuilder();
  // Elongated vertical diamond star + horizontal cross-glint rays for crisp arcade sparkle.
  builder.octahedron(0, 0, 0, 0.12, 0.28, 0.12, MIDAS_BRIGHT, MIDAS_GOLD);
  builder.octahedron(0, 0, 0, 0.26, 0.09, 0.09, MIDAS_GOLD, MIDAS_DEEP);
  builder.octahedron(0, 0, 0, 0.09, 0.09, 0.26, MIDAS_GOLD, MIDAS_DEEP);
  const geometry = builder.build();
  geometry.computeBoundingSphere();
  return geometry;
}

export function midasSparkMaterial(): MeshStandardMaterial {
  return reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.55,
      emissive: "#ffbe0b",
      emissiveIntensity: 1.55,
      flatShading: true,
    }),
    REFLECTION.chrome,
  );
}

// ---------------------------------------------------------------------------
// 3. DRIFT STORM — Jagged 3D neon-lime Tesla lightning bolt arcs
// ---------------------------------------------------------------------------

const STORM_CORE = new Color("#f4ffab");
const STORM_LIME = new Color("#a3e635");
const STORM_EDGE = new Color("#4d7c0f");

export function teslaArcGeometry(): BufferGeometry {
  const builder = new MeshBuilder();
  const spine: Point3[] = [
    [-0.78, 0, 0],
    [-0.36, 0.26, 0.08],
    [-0.1, -0.14, -0.06],
    [0.24, 0.28, 0.06],
    [0.48, -0.1, -0.05],
    [0.78, 0.08, 0],
  ];
  const radii: [number, number][] = [
    [0.018, 0.018],
    [0.072, 0.052],
    [0.082, 0.058],
    [0.078, 0.054],
    [0.062, 0.045],
    [0.018, 0.018],
  ];
  const rings = frameRings(spine, radii, 4, new Vector3(0, 0, 1));
  builder.tube(
    rings,
    (seg, side) => (side === 0 ? STORM_CORE : seg % 2 === 0 ? STORM_LIME : STORM_EDGE),
    { center: spine[0]!, color: STORM_CORE },
    { center: spine[spine.length - 1]!, color: STORM_CORE },
  );
  const geometry = builder.build();
  geometry.computeBoundingSphere();
  return geometry;
}

export function teslaArcMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.2,
    metalness: 0.15,
    emissive: "#a3e635",
    emissiveIntensity: 1.65,
    flatShading: true,
  });
}

// ---------------------------------------------------------------------------
// 4. OVERDRIVE GHOST — Translucent orange-amber phase afterimage material
// ---------------------------------------------------------------------------

export function overdriveGhostMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.62,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

// ---------------------------------------------------------------------------
// 5. TUBE EXPRESS — Holographic bullet-train cowcatcher nose + glowing twin rails
// ---------------------------------------------------------------------------

const TUBE_INDIGO = new Color("#6366f1");
const TUBE_GLOW = new Color("#a5b4fc");
const TUBE_RED = new Color("#ef4444");

export function tubeNoseGeometry(): BufferGeometry {
  const shell = new MeshBuilder();
  const ribs = new MeshBuilder();

  // Sculpted aerodynamic holographic bullet-train nose cone wrapping the front half of the cab (+X forward).
  const tip: Point3 = [3.75, 0.56, 0];
  const midRing: Point3[] = [
    [2.75, 1.26, 0], // top center
    [2.6, 1.02, -1.06], // top-left
    [2.6, 0.22, -1.24], // bottom-left
    [2.75, 0.14, 0], // bottom-center
    [2.6, 0.22, 1.24], // bottom-right
    [2.6, 1.02, 1.06], // top-right
  ];
  const backRing: Point3[] = [
    [-0.1, 1.92, 0], // upper brow reaching past windshield
    [-0.25, 1.48, -1.48], // upper-left flank
    [-0.35, 0.22, -1.58], // lower-left flank
    [1.35, 0.12, 0], // under-bumper keel
    [-0.35, 0.22, 1.58], // lower-right flank
    [-0.25, 1.48, 1.48], // upper-right flank
  ];

  // Open-backed sleek translucent bullet shell (6 sides around X axis).
  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const isBottom = i === 2 || i === 3;
    const color = isBottom ? TUBE_INDIGO : TUBE_GLOW;
    shell.triangle(tip, midRing[i]!, midRing[next]!, color);
    shell.quad(midRing[i]!, backRing[i]!, backRing[next]!, midRing[next]!, TUBE_INDIGO);
  }

  // Crisp glowing London Underground red accent bar wrapping around the prow and flanks.
  const barPath: Point3[] = [
    [0.0, 0.82, -1.52],
    [2.35, 0.68, -1.22],
    [2.95, 0.68, -0.64],
    [3.42, 0.62, 0],
    [2.95, 0.68, 0.64],
    [2.35, 0.68, 1.22],
    [0.0, 0.82, 1.52],
  ];
  const barRadii: [number, number][] = barPath.map(() => [0.065, 0.085]);
  const barRings = frameRings(barPath, barRadii, 4, new Vector3(0, 1, 0));
  ribs.tube(
    barRings,
    () => TUBE_RED,
    { center: barPath[0]!, color: TUBE_RED },
    { center: barPath[barPath.length - 1]!, color: TUBE_RED },
  );

  // Dorsal energy spine rib along top center of the bullet cone.
  const spinePath: Point3[] = [tip, [2.78, 1.29, 0], [-0.05, 1.94, 0]];
  const spineRadii: [number, number][] = [
    [0.035, 0.035],
    [0.065, 0.065],
    [0.045, 0.045],
  ];
  const spineRings = frameRings(spinePath, spineRadii, 4, new Vector3(0, 0, 1));
  ribs.tube(
    spineRings,
    () => TUBE_GLOW,
    { center: spinePath[0]!, color: TUBE_GLOW },
    { center: spinePath[spinePath.length - 1]!, color: TUBE_GLOW },
  );

  return mergeTwo(shell, ribs, "tubeNose");
}

export function tubeNoseMaterials(): [MeshBasicMaterial, MeshStandardMaterial] {
  const shell = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.46,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    forceSinglePass: true,
  });
  const ribs = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.18,
    metalness: 0.3,
    emissive: "#818cf8",
    emissiveIntensity: 1.45,
    flatShading: true,
  });
  return [shell, ribs];
}

export function tubeRailsGeometry(): BufferGeometry {
  const builder = new MeshBuilder();
  const railZ = 0.92;
  const xMin = -4.6;
  const xMax = 5.4;
  // Twin glowing longitudinal express rails.
  for (const side of [-1, 1] as const) {
    builder.box((xMin + xMax) / 2, 0.08, side * railZ, xMax - xMin, 0.06, 0.14, TUBE_GLOW);
  }
  // Glowing holographic cross-ties spaced cleanly along the track.
  for (let x = -4.0; x <= 4.8; x += 1.45) {
    builder.box(x, 0.05, 0, 0.18, 0.035, railZ * 2 + 0.35, TUBE_INDIGO);
  }
  const geometry = builder.build();
  geometry.computeBoundingSphere();
  return geometry;
}

export function tubeRailsMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.72,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

// ---------------------------------------------------------------------------
// 6. ROYAL ESCORT — Motorcade V-prow chevron + fluttering 3D wing pennants
// ---------------------------------------------------------------------------

const ESCORT_CHROME = new Color("#e2e8f0");
const ESCORT_GOLD = new Color("#ffd029");
const ESCORT_BLUE = new Color("#2563eb");
const ESCORT_RED = new Color("#ef4444");
const ESCORT_WHITE = new Color("#f8fafc");

export function escortProwGeometry(): BufferGeometry {
  const builder = new MeshBuilder();
  // Crisp V-shaped motorcade energy chevron pointing forward along +X.
  const tipX = 4.35;
  const wingX = 2.25;
  const wingZ = 2.95;
  const thick = 0.42;
  const yBot = 0.22;
  const yTop = 0.68;

  for (const side of [-1, 1] as const) {
    const sz = side * wingZ;
    const outerFront: Point3 = [tipX, yBot, 0];
    const outerTop: Point3 = [tipX - 0.18, yTop, 0];
    const outerWingBot: Point3 = [wingX, yBot, sz];
    const outerWingTop: Point3 = [wingX - 0.15, yTop, sz];

    const innerFront: Point3 = [tipX - thick, yBot, 0];
    const innerTop: Point3 = [tipX - thick - 0.18, yTop, 0];
    const innerWingBot: Point3 = [wingX - thick, yBot, sz * 0.88];
    const innerWingTop: Point3 = [wingX - thick - 0.15, yTop, sz * 0.88];

    // Leading inclined shield face + top bevel + rear face (DoubleSide additive holo).
    if (side > 0) {
      builder.quad(outerFront, outerWingBot, outerWingTop, outerTop, ESCORT_WHITE);
      builder.quad(outerTop, outerWingTop, innerWingTop, innerTop, ESCORT_WHITE);
      builder.quad(innerWingBot, innerFront, innerTop, innerWingTop, ESCORT_WHITE);
    } else {
      builder.quad(outerWingBot, outerFront, outerTop, outerWingTop, ESCORT_WHITE);
      builder.quad(outerWingTop, outerTop, innerTop, innerWingTop, ESCORT_WHITE);
      builder.quad(innerFront, innerWingBot, innerWingTop, innerTop, ESCORT_WHITE);
    }
  }
  const geometry = builder.build();
  geometry.computeBoundingSphere();
  return geometry;
}

export function escortProwMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.58,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    forceSinglePass: true,
  });
}

export function escortPennantGeometry(): BufferGeometry {
  const builder = new MeshBuilder();
  // Vertical chrome mast (0..0.72 m) with gold finial orb at top.
  const polePath: Point3[] = [
    [0, 0, 0],
    [0, 0.72, 0],
  ];
  const poleRings = frameRings(
    polePath,
    [
      [0.026, 0.026],
      [0.02, 0.02],
    ],
    6,
    new Vector3(1, 0, 0),
  );
  builder.tube(
    poleRings,
    () => ESCORT_CHROME,
    { center: polePath[0]!, color: ESCORT_CHROME },
    { center: polePath[1]!, color: ESCORT_CHROME },
  );
  builder.octahedron(0, 0.77, 0, 0.055, 0.055, 0.055, ESCORT_GOLD);

  // Chunky 3D fluttering royal pennant streaming backward along -X (Union-inspired blue/white/red stripes).
  const halfT = 0.018;
  const bands: readonly [y0: number, y1: number, x1: number, color: Color][] = [
    [0.68, 0.57, -0.58, ESCORT_BLUE],
    [0.57, 0.48, -0.64, ESCORT_WHITE],
    [0.48, 0.39, -0.58, ESCORT_RED],
  ];
  for (const [yTop, yBot, tipX, color] of bands) {
    const midX = tipX * 0.52;
    const wave = 0.035;
    // Slight wavy S-curve thickness so both sides look crisp & sculptural.
    const a: Point3 = [0, yTop, halfT];
    const b: Point3 = [0, yBot, halfT];
    const c: Point3 = [midX, (yTop + yBot) / 2 - 0.03, halfT + wave];
    const d: Point3 = [midX, yTop - 0.02, halfT + wave];
    const e: Point3 = [tipX, (yTop + yBot) / 2, 0];

    const a2: Point3 = [0, yTop, -halfT];
    const b2: Point3 = [0, yBot, -halfT];
    const c2: Point3 = [midX, (yTop + yBot) / 2 - 0.03, -halfT + wave];
    const d2: Point3 = [midX, yTop - 0.02, -halfT + wave];

    // +Z outward side (a -> d -> c -> b is CCW viewed from +Z since midX < 0)
    builder.quad(a, d, c, b, color);
    builder.triangle(d, e, c, color);
    // -Z outward side
    builder.quad(b2, c2, d2, a2, color);
    builder.triangle(c2, e, d2, color);
    // Top, bottom, and hoist (+X) edges closing the stripe cleanly
    builder.quad(a, a2, d2, d, color);
    builder.quad(b2, b, c, c2, color);
    builder.quad(a, b, b2, a2, color);
  }
  const geometry = builder.build();
  geometry.computeBoundingSphere();
  return geometry;
}

export function escortPennantMaterial(): MeshStandardMaterial {
  return reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.32,
      metalness: 0.25,
      emissive: "#1e3a8a",
      emissiveIntensity: 0.28,
      flatShading: true,
    }),
    REFLECTION.paint,
  );
}

// ---------------------------------------------------------------------------
// 7. MICRO CAB (RC) — Tall 3D RC whip antenna with glowing tip + radio wave rings
// ---------------------------------------------------------------------------

const RC_BASE = new Color("#27272a");
const RC_MAST = new Color("#52525b");
const RC_TIP_BRIGHT = new Color("#bbf7d0");
const RC_TIP_GREEN = new Color("#22c55e");

export function rcAntennaGeometry(): BufferGeometry {
  const body = new MeshBuilder();
  const tip = new MeshBuilder();

  // Chunky spring coil base + tall tapered whip mast rising 1.9 m above the shrunken roof.
  const mastPath: Point3[] = [
    [0, 0, 0],
    [0, 0.14, 0],
    [0, 0.22, 0],
    [-0.04, 0.9, 0],
    [-0.14, 1.55, 0],
    [-0.24, 1.9, 0],
  ];
  const mastRadii: [number, number][] = [
    [0.095, 0.095],
    [0.085, 0.085],
    [0.048, 0.048],
    [0.032, 0.032],
    [0.024, 0.024],
    [0.018, 0.018],
  ];
  const rings = frameRings(mastPath, mastRadii, 6, new Vector3(1, 0, 0));
  body.tube(
    rings,
    (seg) => (seg < 2 ? RC_BASE : RC_MAST),
    { center: mastPath[0]!, color: RC_BASE },
    { center: mastPath[mastPath.length - 1]!, color: RC_MAST },
  );

  // Glowing chunky faceted transmitter orb perched on the whip tip.
  tip.octahedron(-0.24, 1.98, 0, 0.16, 0.16, 0.16, RC_TIP_BRIGHT, RC_TIP_GREEN);

  return mergeTwo(body, tip, "rcAntenna");
}

export function rcAntennaMaterials(): [MeshStandardMaterial, MeshStandardMaterial] {
  const body = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.35,
      metalness: 0.55,
      flatShading: true,
    }),
    REFLECTION.chrome,
  );
  const tip = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.2,
      emissive: "#22c55e",
      emissiveIntensity: 1.55,
      flatShading: true,
    }),
    REFLECTION.paint,
  );
  return [body, tip];
}

export function rcWaveRingGeometry(): BufferGeometry {
  const ring = new RingGeometry(0.16, 0.28, 28);
  ring.rotateX(-Math.PI / 2);
  return ring;
}

export function rcWaveRingMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.92,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    forceSinglePass: true,
  });
}
