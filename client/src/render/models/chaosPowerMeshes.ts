import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  DoubleSide,
  IcosahedronGeometry,
  MeshBasicMaterial,
  MeshStandardMaterial,
  Vector3,
} from "three";
import { ITEMS } from "@taxiworld/shared";
import { REFLECTION, reflectSky } from "./parts.ts";
import { MeshBuilder, frameRings, mergeTwo, type Point3 } from "./powerMeshes.ts";

function regularPolygon(sides: number, radius: number, y: number, offset = 0): Point3[] {
  return Array.from({ length: sides }, (_, i) => {
    const angle = (i / sides) * Math.PI * 2 + offset;
    return [Math.cos(angle) * radius, y, -Math.sin(angle) * radius] as Point3;
  });
}

function addPrism(
  builder: MeshBuilder,
  sides: number,
  rBot: number,
  rTop: number,
  yBot: number,
  yTop: number,
  sideColor: (side: number) => Color,
  topColor: Color,
  botColor = topColor,
  offset = 0,
): void {
  const bot = regularPolygon(sides, rBot, yBot, offset);
  const top = regularPolygon(sides, rTop, yTop, offset);
  const cBot: Point3 = [0, yBot, 0];
  const cTop: Point3 = [0, yTop, 0];
  for (let i = 0; i < sides; i++) {
    const next = (i + 1) % sides;
    // Outward side quad: bot[i] -> bot[next] -> top[next] -> top[i] (CCW in XZ viewed from +Y means bot[i]->bot[next] goes +CCW around +Y!)
    builder.quad(bot[i]!, bot[next]!, top[next]!, top[i]!, sideColor(i));
    builder.triangle(cTop, top[i]!, top[next]!, topColor);
    builder.triangle(cBot, bot[next]!, bot[i]!, botColor);
  }
}

// ---------------------------------------------------------------------------
// 9. ROCKET SPRING (Road Trap) — 3D coiled spring pad + floating upward arrow
// ---------------------------------------------------------------------------

const SPRING_DARK = new Color("#1f2937");
const SPRING_HAZARD = new Color("#facc15");
const SPRING_COIL = new Color("#e2e8f0");
const SPRING_COIL_SHADE = new Color("#94a3b8");
const SPRING_ORANGE = new Color("#f97316");
const SPRING_ORANGE_BRIGHT = new Color("#fb923c");
const SPRING_ARROW_BRIGHT = new Color("#fef08a");

export function rocketSpringGeometry(): BufferGeometry {
  const body = new MeshBuilder();
  const glow = new MeshBuilder();
  const s = ITEMS.rocketSpring.radius / 2.6;

  // 1. Chunky octagonal hazard-striped baseplate scaled to match the larger 3.2 m trigger radius.
  addPrism(
    body,
    8,
    2.15 * s,
    1.95 * s,
    0,
    0.18,
    (side) => (side % 2 === 0 ? SPRING_HAZARD : SPRING_DARK),
    SPRING_DARK,
  );

  // 2. Sculpted 3D helical coiled metal spring (2.75 turns spiraling from base to bumper cap).
  const turns = 2.75;
  const steps = 28;
  const coilRadius = 1.05 * s;
  const coilPath: Point3[] = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    return [Math.cos(angle) * coilRadius, 0.18 + t * 0.66, Math.sin(angle) * coilRadius] as Point3;
  });
  const coilRadii: [number, number][] = coilPath.map(() => [0.13, 0.13]);
  const coilRings = frameRings(coilPath, coilRadii, 5, new Vector3(0, 1, 0));
  body.tube(
    coilRings,
    (seg) => (seg % 2 === 0 ? SPRING_COIL : SPRING_COIL_SHADE),
    { center: coilPath[0]!, color: SPRING_COIL },
    { center: coilPath[coilPath.length - 1]!, color: SPRING_COIL },
  );

  // 3. Chunky octagonal bouncing orange top launch cap + glowing yellow bullseye center.
  addPrism(
    body,
    8,
    1.62 * s,
    1.72 * s,
    0.82,
    1.04,
    () => SPRING_ORANGE,
    SPRING_ORANGE_BRIGHT,
    SPRING_DARK,
  );
  addPrism(glow, 8, 0.92 * s, 0.85 * s, 1.03, 1.11, () => SPRING_HAZARD, SPRING_ARROW_BRIGHT);

  return mergeTwo(body, glow, "rocketSpring");
}

export function rocketSpringMaterials(): [MeshStandardMaterial, MeshStandardMaterial] {
  const body = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.3,
      metalness: 0.42,
      emissive: "#c2410c",
      emissiveIntensity: 0.22,
      flatShading: true,
    }),
    REFLECTION.paint,
  );
  const glow = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.2,
    metalness: 0.15,
    emissive: "#fb923c",
    emissiveIntensity: 1.4,
    flatShading: true,
  });
  return [body, glow];
}

export function rocketSpringArrowGeometry(): BufferGeometry {
  const builder = new MeshBuilder();
  // Chunky 3D rotationally-symmetric upward launch arrow (never disappears edge-on from any viewing angle!).
  // Hexagonal bright orange shaft
  addPrism(
    builder,
    6,
    0.18,
    0.18,
    -0.38,
    0.04,
    (side) => (side % 2 === 0 ? SPRING_ORANGE_BRIGHT : SPRING_ORANGE),
    SPRING_ORANGE,
  );
  // Bold flared 6-sided arrowhead cone pointing straight up (+Y)
  addPrism(
    builder,
    6,
    0.48,
    0.04,
    0.04,
    0.62,
    (side) => (side % 2 === 0 ? SPRING_ARROW_BRIGHT : SPRING_ORANGE_BRIGHT),
    SPRING_ARROW_BRIGHT,
    SPRING_ORANGE,
  );

  const geometry = builder.build();
  geometry.computeBoundingSphere();
  return geometry;
}

export function rocketSpringArrowMaterial(): MeshStandardMaterial {
  return new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.2,
    metalness: 0.15,
    emissive: "#f97316",
    emissiveIntensity: 1.55,
    flatShading: true,
  });
}

// ---------------------------------------------------------------------------
// 10. OIL SLICK (Road Trap + Oiled Tyres) — Pitch-black mirror-glossy crude oil
// ---------------------------------------------------------------------------

const OIL_PITCH = new Color("#020204");
const OIL_CRUDE = new Color("#06050a");
const OIL_PETROL_TEAL = new Color("#081c24");
const OIL_PETROL_VIOLET = new Color("#170a24");
const OIL_PETROL_STEEL = new Color("#0b1320");
const OIL_DROP_TOP = new Color("#1d192c");
const OIL_DROP_BOT = new Color("#030305");

export function oilSlickGeometry(): BufferGeometry {
  const builder = new MeshBuilder();
  const segments = 24;
  const baseR = ITEMS.oilSlick.radius;
  const inner: Point3[] = [];
  const mid: Point3[] = [];
  const outer: Point3[] = [];
  const sheenPalette = [
    OIL_PITCH,
    OIL_CRUDE,
    OIL_PETROL_TEAL,
    OIL_PITCH,
    OIL_PETROL_VIOLET,
    OIL_PETROL_STEEL,
  ];

  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const lobe = 0.86 + 0.12 * Math.sin(angle * 3 + 0.5) + 0.08 * Math.cos(angle * 5 - 0.7);
    const ripple = Math.sin(angle * 4 + 0.3) * 0.022;
    const r = baseR * lobe;
    const cx = Math.cos(angle);
    const cz = -Math.sin(angle);
    inner.push([cx * r * 0.44, 0.118 + ripple, cz * r * 0.44]);
    mid.push([cx * r * 0.78, 0.098 - ripple * 0.7, cz * r * 0.78]);
    outer.push([cx * r, 0.062, cz * r]);
  }

  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    const innerColor = sheenPalette[i % sheenPalette.length]!;
    const midColor = i % 4 === 0 ? OIL_PETROL_TEAL : i % 4 === 2 ? OIL_PETROL_VIOLET : OIL_PITCH;
    const outerColor = i % 3 === 0 ? OIL_CRUDE : OIL_PITCH;
    builder.triangle([0, 0.132, 0], inner[i]!, inner[next]!, innerColor);
    builder.quad(inner[i]!, mid[i]!, mid[next]!, inner[next]!, midColor);
    builder.quad(mid[i]!, outer[i]!, outer[next]!, mid[next]!, outerColor);
    // Thin bottom closure so the spill mesh is cleanly closed.
    builder.triangle([0, 0.006, 0], outer[next]!, outer[i]!, OIL_PITCH);
  }
  const geometry = builder.build();
  geometry.computeBoundingSphere();
  return geometry;
}

export function oilSlickMaterial(): MeshStandardMaterial {
  return reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.12,
      emissive: "#000000",
      emissiveIntensity: 0,
      flatShading: true,
      transparent: true,
      opacity: 0.98,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    }),
    0.18,
  );
}

export function oilBubbleGeometry(): BufferGeometry {
  const flat = new IcosahedronGeometry(0.36, 1);
  flat.deleteAttribute("uv");
  const position = flat.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const c = new Color();
  for (let i = 0; i < position.count; i += 3) {
    const cy = (position.getY(i) + position.getY(i + 1) + position.getY(i + 2)) / 3;
    const t = Math.max(0, Math.min(1, (cy + 0.36) / 0.72));
    c.copy(OIL_DROP_BOT).lerp(OIL_DROP_TOP, t);
    for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
  }
  flat.setAttribute("color", new BufferAttribute(colors, 3));
  flat.computeVertexNormals();
  return flat;
}

export function oilBubbleMaterial(): MeshStandardMaterial {
  return reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.1,
      metalness: 0.22,
      emissive: "#100d18",
      emissiveIntensity: 0.08,
      flatShading: true,
    }),
    0.45,
  );
}

// ---------------------------------------------------------------------------
// 11. SOAP STORM (`soapy`) — Orbiting & rising 3D iridescent soap bubbles
// ---------------------------------------------------------------------------

const SOAP_CYAN = new Color("#7dd3fc");
const SOAP_PINK = new Color("#f9a8d4");
const SOAP_WHITE = new Color("#f0f9ff");

export function soapBubbleGeometry(): BufferGeometry {
  const flat = new IcosahedronGeometry(0.36, 1);
  flat.deleteAttribute("uv");
  const position = flat.getAttribute("position");
  const colors = new Float32Array(position.count * 3);
  const c = new Color();
  for (let i = 0; i < position.count; i += 3) {
    const cx = (position.getX(i) + position.getX(i + 1) + position.getX(i + 2)) / 3;
    const cy = (position.getY(i) + position.getY(i + 1) + position.getY(i + 2)) / 3;
    if (cy > 0.16) c.copy(SOAP_WHITE);
    else if (cx > 0.06) c.copy(SOAP_PINK);
    else c.copy(SOAP_CYAN);
    for (let k = 0; k < 3; k++) c.toArray(colors, (i + k) * 3);
  }
  flat.setAttribute("color", new BufferAttribute(colors, 3));
  flat.computeVertexNormals();
  return flat;
}

export function soapBubbleMaterial(): MeshStandardMaterial {
  return reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.06,
      metalness: 0.25,
      emissive: "#38bdf8",
      emissiveIntensity: 0.72,
      flatShading: true,
      transparent: true,
      opacity: 0.76,
    }),
    REFLECTION.chrome,
  );
}

// ---------------------------------------------------------------------------
// 12. PINBALL LONDON (`pinball`) — 4 orbiting 3D arcade mushroom pop-bumpers
// ---------------------------------------------------------------------------

const PINBALL_PINK = new Color("#ec4899");
const PINBALL_HOT = new Color("#ff5db1");
const PINBALL_WHITE = new Color("#ffffff");
const PINBALL_CHROME = new Color("#cbd5e1");
const PINBALL_YELLOW = new Color("#fde047");

export function pinballBumperGeometry(): BufferGeometry {
  const body = new MeshBuilder();
  const glow = new MeshBuilder();

  // 1. Metallic chrome stem skirt underneath the pop-bumper cap.
  addPrism(body, 8, 0.2, 0.26, -0.34, -0.02, () => PINBALL_CHROME, PINBALL_CHROME);

  // 2. Chunky scalloped mushroom dome cap (alternating hot pink and bright white segments).
  addPrism(
    body,
    8,
    0.46,
    0.42,
    -0.02,
    0.16,
    (side) => (side % 2 === 0 ? PINBALL_PINK : PINBALL_WHITE),
    PINBALL_PINK,
    PINBALL_CHROME,
  );
  addPrism(
    body,
    8,
    0.42,
    0.24,
    0.16,
    0.28,
    (side) => (side % 2 === 0 ? PINBALL_HOT : PINBALL_WHITE),
    PINBALL_WHITE,
  );

  // 3. Glowing neon-pink outer bumper ring + bright yellow star jewel on top!
  addPrism(glow, 8, 0.49, 0.49, 0.01, 0.09, () => PINBALL_HOT, PINBALL_HOT);
  glow.octahedron(0, 0.32, 0, 0.2, 0.09, 0.2, PINBALL_YELLOW, PINBALL_HOT);

  return mergeTwo(body, glow, "pinballBumper");
}

export function pinballBumperMaterials(): [MeshStandardMaterial, MeshStandardMaterial] {
  const body = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.22,
      metalness: 0.4,
      emissive: "#be185d",
      emissiveIntensity: 0.35,
      flatShading: true,
    }),
    REFLECTION.paint,
  );
  const glow = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.16,
      metalness: 0.3,
      emissive: "#ff2d95",
      emissiveIntensity: 1.5,
      flatShading: true,
    }),
    REFLECTION.chrome,
  );
  return [body, glow];
}

// ---------------------------------------------------------------------------
// 14. SIREN PLOW (`sirenPlow`) — Holographic crimson energy ram-wedge + strobes
// ---------------------------------------------------------------------------

const SIREN_CRIMSON = new Color("#ef4444");
const SIREN_HOT = new Color("#ff8a8a");
const SIREN_WHITE = new Color("#ffffff");

export function sirenWedgeGeometry(): BufferGeometry {
  const shell = new MeshBuilder();
  const ribs = new MeshBuilder();

  // Aggressive V-shaped holographic crimson energy snowplow projecting ahead of the front bumper (+X).
  const tipBot: Point3 = [4.15, 0.14, 0];
  const tipTop: Point3 = [3.75, 1.08, 0];
  for (const side of [-1, 1] as const) {
    const wingBot: Point3 = [1.85, 0.14, side * 2.15];
    const wingTop: Point3 = [1.65, 1.24, side * 2.02];
    const backWing: Point3 = [1.35, 0.48, side * 1.92];

    if (side > 0) {
      shell.quad(tipBot, wingBot, wingTop, tipTop, SIREN_CRIMSON);
      shell.quad(wingTop, wingBot, backWing, [1.55, 0.92, side * 1.65], SIREN_HOT);
    } else {
      shell.quad(wingBot, tipBot, tipTop, wingTop, SIREN_CRIMSON);
      shell.quad(wingBot, wingTop, [1.55, 0.92, side * 1.65], backWing, SIREN_HOT);
    }
  }

  // Bold glowing ram-edge framing ribs along top, bottom, and central vertical spine.
  const topRib: Point3[] = [
    [1.65, 1.24, -2.02],
    [2.72, 1.16, -1.0],
    tipTop,
    [2.72, 1.16, 1.0],
    [1.65, 1.24, 2.02],
  ];
  const topRings = frameRings(
    topRib,
    topRib.map(() => [0.065, 0.065]),
    4,
    new Vector3(0, 1, 0),
  );
  ribs.tube(
    topRings,
    () => SIREN_HOT,
    { center: topRib[0]!, color: SIREN_HOT },
    { center: topRib[topRib.length - 1]!, color: SIREN_HOT },
  );

  const spineRib: Point3[] = [tipBot, tipTop];
  const spineRings = frameRings(
    spineRib,
    [
      [0.075, 0.075],
      [0.075, 0.075],
    ],
    4,
    new Vector3(0, 0, 1),
  );
  ribs.tube(
    spineRings,
    () => SIREN_WHITE,
    { center: tipBot, color: SIREN_WHITE },
    { center: tipTop, color: SIREN_WHITE },
  );

  return mergeTwo(shell, ribs, "sirenWedge");
}

export function sirenWedgeMaterials(): [MeshBasicMaterial, MeshStandardMaterial] {
  const shell = new MeshBasicMaterial({
    vertexColors: true,
    transparent: true,
    opacity: 0.48,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    forceSinglePass: true,
  });
  const ribs = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.16,
    metalness: 0.25,
    emissive: "#ff2a2a",
    emissiveIntensity: 1.65,
    flatShading: true,
  });
  return [shell, ribs];
}

export function sirenStrobeGeometry(): BufferGeometry {
  const builder = new MeshBuilder();
  // Chunky faceted roof siren beacon dome + flanking horizontal holographic light cones!
  addPrism(builder, 6, 0.22, 0.16, 0, 0.26, () => SIREN_WHITE, SIREN_WHITE);
  // Swept horizontal flash flare cones left & right (+Z / -Z)
  const coneF: Point3[] = [
    [0, 0.14, 0.16],
    [0, 0.14, 1.05],
  ];
  const coneB: Point3[] = [
    [0, 0.14, -0.16],
    [0, 0.14, -1.05],
  ];
  builder.tube(
    frameRings(
      coneF,
      [
        [0.08, 0.08],
        [0.24, 0.24],
      ],
      4,
      new Vector3(1, 0, 0),
    ),
    () => SIREN_WHITE,
    { center: coneF[0]!, color: SIREN_WHITE },
    { center: coneF[1]!, color: SIREN_WHITE },
  );
  builder.tube(
    frameRings(
      coneB,
      [
        [0.08, 0.08],
        [0.24, 0.24],
      ],
      4,
      new Vector3(1, 0, 0),
    ),
    () => SIREN_WHITE,
    { center: coneB[0]!, color: SIREN_WHITE },
    { center: coneB[1]!, color: SIREN_WHITE },
  );
  const geometry = builder.build();
  geometry.computeBoundingSphere();
  return geometry;
}

export function sirenStrobeMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.78,
    depthWrite: false,
    blending: AdditiveBlending,
  });
}

// ---------------------------------------------------------------------------
// 15. HYPER LONDON (`hyper` / `hyperGrip`) — Holographic sonic-boom Mach cone
// ---------------------------------------------------------------------------

const HYPER_WHITE = new Color("#ffffff");

export function hyperWingGeometry(): BufferGeometry {
  const builder = new MeshBuilder();
  // Sleek translucent holographic Mach-cone shock ribs + swept sonic wing fins (+X forward).
  const tip: Point3 = [3.35, 0.78, 0];
  for (const side of [-1, 1] as const) {
    // Swept horizontal delta speed-fin flanking each side of the cab
    const finMid: Point3 = [1.25, 0.82, side * 1.45];
    const finOuter: Point3 = [-1.65, 0.96, side * 2.45];
    const finInner: Point3 = [-0.75, 0.78, side * 1.28];
    // Angled upper Mach-cone shock rib rising slightly over the flank
    const ribTop: Point3 = [-1.15, 1.52, side * 1.85];
    const ribInner: Point3 = [0.65, 1.24, side * 0.85];

    if (side > 0) {
      builder.quad(tip, finMid, finOuter, finInner, HYPER_WHITE);
      builder.quad(tip, ribInner, ribTop, finOuter, HYPER_WHITE);
    } else {
      builder.quad(finMid, tip, finInner, finOuter, HYPER_WHITE);
      builder.quad(ribInner, tip, finOuter, ribTop, HYPER_WHITE);
    }
  }
  const geometry = builder.build();
  geometry.computeBoundingSphere();
  return geometry;
}

export function hyperWingMaterial(): MeshBasicMaterial {
  return new MeshBasicMaterial({
    color: "#ffffff",
    transparent: true,
    opacity: 0.56,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    forceSinglePass: true,
  });
}

// ---------------------------------------------------------------------------
// 16. LOW-GRAV QUAKE (`lowGrav`) — Floating street asphalt rocks & amber shards
// ---------------------------------------------------------------------------

const QUAKE_STONE = new Color("#9b958e");
const QUAKE_STONE_DARK = new Color("#65605a");
const QUAKE_AMBER = new Color("#fbbf24");
const QUAKE_GLOW = new Color("#fef08a");

export function quakeRockGeometry(): BufferGeometry {
  const rock = new MeshBuilder();
  const crystal = new MeshBuilder();

  // Chunky asymmetric low-poly pavement stone chunk.
  rock.octahedron(0, 0, 0, 0.3, 0.24, 0.26, QUAKE_STONE, QUAKE_STONE_DARK);
  rock.octahedron(0.15, -0.06, 0.1, 0.2, 0.16, 0.18, QUAKE_STONE, QUAKE_STONE_DARK);

  // Glowing amber quake crystal jutting out the top of the floating rock!
  crystal.octahedron(-0.04, 0.26, -0.02, 0.14, 0.3, 0.14, QUAKE_GLOW, QUAKE_AMBER);

  return mergeTwo(rock, crystal, "quakeRock");
}

export function quakeRockMaterials(): [MeshStandardMaterial, MeshStandardMaterial] {
  const rock = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.78,
      metalness: 0.08,
      flatShading: true,
    }),
    REFLECTION.baked,
  );
  const crystal = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.18,
      metalness: 0.3,
      emissive: "#d97706",
      emissiveIntensity: 1.5,
      flatShading: true,
    }),
    REFLECTION.chrome,
  );
  return [rock, crystal];
}

// ---------------------------------------------------------------------------
// 17. SUPER BUMPER (`superBumper`) — Front-180° inflatable neon bumper half-ring
// ---------------------------------------------------------------------------

const BUMPER_PINK = new Color("#ff2d95");
const BUMPER_MAGENTA = new Color("#ff5cb8");
const BUMPER_YELLOW = new Color("#fde047");
const BUMPER_CREAM = new Color("#fef9c3");
const BUMPER_CYAN = new Color("#67e8f9");

export function superBumperGeometry(): BufferGeometry {
  const body = new MeshBuilder();
  const glow = new MeshBuilder();

  // Snug ribbed inflatable neon bumper-car collar wrapping the front 180° nose & front fenders.
  const centerX = 0.32;
  const centerY = 0.58;
  const rx = 2.15;
  const rz = 1.26;
  const arcSegs = 14;

  const path: Point3[] = [[centerX - 0.42, centerY, -rz]];
  const radii: [number, number][] = [[0.22, 0.2]];
  for (let i = 0; i <= arcSegs; i++) {
    const a = -Math.PI / 2 + (i / arcSegs) * Math.PI;
    path.push([centerX + Math.cos(a) * rx, centerY, Math.sin(a) * rz]);
    if (i % 2 === 1) {
      // Pillowy inflated rib bulge
      radii.push([0.33, 0.28]);
    } else {
      // Subtle seam pinch between inflated pillows
      radii.push([0.25, 0.22]);
    }
  }
  path.push([centerX - 0.42, centerY, rz]);
  radii.push([0.22, 0.2]);

  const rings = frameRings(path, radii, 8, new Vector3(0, 1, 0));
  const totalSegs = path.length - 1;
  const mid = totalSegs / 2;
  body.tube(
    rings,
    (seg, side) => {
      // Symmetric neon yellow racing stripes at the nose & front corners, hot-pink pillows between
      const distFromMid = Math.abs(seg + 0.5 - mid);
      if (distFromMid < 1.1) return side < 5 ? BUMPER_YELLOW : BUMPER_PINK;
      if (distFromMid > 3.9 && distFromMid < 5.6) return BUMPER_YELLOW;
      return seg % 2 === 0 ? BUMPER_PINK : BUMPER_MAGENTA;
    },
    { center: [centerX - 0.56, centerY, -rz], color: BUMPER_PINK },
    { center: [centerX - 0.56, centerY, rz], color: BUMPER_PINK },
  );

  // Glowing front impact bumper strip hugging the outer leading face of the front arc.
  const railSegs = 10;
  const railSpan = Math.PI * 0.82;
  const railPath: Point3[] = [];
  const railRadii: [number, number][] = [];
  for (let i = 0; i <= railSegs; i++) {
    const a = -railSpan / 2 + (i / railSegs) * railSpan;
    railPath.push([centerX + Math.cos(a) * (rx + 0.3), centerY + 0.04, Math.sin(a) * (rz + 0.3)]);
    const endTaper = i === 0 || i === railSegs ? 0.045 : 0.07;
    railRadii.push([endTaper, endTaper]);
  }
  const railRings = frameRings(railPath, railRadii, 4, new Vector3(0, 1, 0));
  glow.tube(
    railRings,
    (seg) => (seg % 2 === 0 ? BUMPER_CREAM : BUMPER_CYAN),
    { center: railPath[0]!, color: BUMPER_CYAN },
    { center: railPath[railPath.length - 1]!, color: BUMPER_CYAN },
  );

  // Three glowing front impact studs at -38°, 0° (nose), +38° for instant arcade pop.
  for (const deg of [-38, 0, 38]) {
    const a = (deg * Math.PI) / 180;
    const sx = centerX + Math.cos(a) * (rx + 0.36);
    const sz = Math.sin(a) * (rz + 0.36);
    const size = deg === 0 ? 0.19 : 0.15;
    glow.octahedron(sx, centerY + 0.05, sz, size, size * 0.9, size, BUMPER_CREAM, BUMPER_YELLOW);
  }

  return mergeTwo(body, glow, "superBumper");
}

export function superBumperMaterials(): [MeshStandardMaterial, MeshStandardMaterial] {
  const body = reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.2,
      metalness: 0.16,
      emissive: "#be185d",
      emissiveIntensity: 0.45,
      flatShading: true,
    }),
    REFLECTION.paint,
  );
  const glow = new MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.12,
    metalness: 0.1,
    emissive: "#facc15",
    emissiveIntensity: 1.55,
    flatShading: true,
  });
  return [body, glow];
}
