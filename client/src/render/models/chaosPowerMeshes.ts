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

  // 1. Chunky octagonal hazard-striped baseplate sitting cleanly on asphalt.
  addPrism(
    body,
    8,
    2.15,
    1.95,
    0,
    0.16,
    (side) => (side % 2 === 0 ? SPRING_HAZARD : SPRING_DARK),
    SPRING_DARK,
  );

  // 2. Sculpted 3D helical coiled metal spring (2.75 turns spiraling from base to bumper cap).
  const turns = 2.75;
  const steps = 28;
  const coilRadius = 1.05;
  const coilPath: Point3[] = Array.from({ length: steps + 1 }, (_, i) => {
    const t = i / steps;
    const angle = t * turns * Math.PI * 2;
    return [Math.cos(angle) * coilRadius, 0.16 + t * 0.56, Math.sin(angle) * coilRadius] as Point3;
  });
  const coilRadii: [number, number][] = coilPath.map(() => [0.11, 0.11]);
  const coilRings = frameRings(coilPath, coilRadii, 5, new Vector3(0, 1, 0));
  body.tube(
    coilRings,
    (seg) => (seg % 2 === 0 ? SPRING_COIL : SPRING_COIL_SHADE),
    { center: coilPath[0]!, color: SPRING_COIL },
    { center: coilPath[coilPath.length - 1]!, color: SPRING_COIL },
  );

  // 3. Chunky octagonal bouncing orange top launch cap + glowing yellow bullseye center.
  addPrism(body, 8, 1.62, 1.72, 0.7, 0.9, () => SPRING_ORANGE, SPRING_ORANGE_BRIGHT, SPRING_DARK);
  addPrism(glow, 8, 0.92, 0.85, 0.89, 0.96, () => SPRING_HAZARD, SPRING_ARROW_BRIGHT);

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
// 10. OIL SLICK (Road Trap) — Multi-lobe glossy iridescent spill + 3D bubbles
// ---------------------------------------------------------------------------

const OIL_DARK = new Color("#1d0d30");
const OIL_PURPLE = new Color("#5b21b6");
const OIL_MAGENTA = new Color("#a21caf");
const OIL_TEAL = new Color("#0d7377");
const OIL_BUBBLE_TOP = new Color("#d8b4fe");
const OIL_BUBBLE_BOT = new Color("#4c1d95");

export function oilSlickGeometry(): BufferGeometry {
  const builder = new MeshBuilder();
  const segments = 24;
  const baseR = ITEMS.oilSlick.radius;
  const centerTop: Point3 = [0, 0.12, 0];
  const centerBot: Point3 = [0, 0.01, 0];
  const outer: Point3[] = [];
  const inner: Point3[] = [];
  const sheenPalette = [OIL_DARK, OIL_PURPLE, OIL_DARK, OIL_TEAL, OIL_MAGENTA, OIL_PURPLE];

  for (let i = 0; i < segments; i++) {
    const angle = (i / segments) * Math.PI * 2;
    const lobe = 0.84 + 0.15 * Math.sin(angle * 3 + 0.5) + 0.09 * Math.cos(angle * 5 - 0.7);
    const r = baseR * lobe;
    outer.push([Math.cos(angle) * r, 0.06, -Math.sin(angle) * r]);
    inner.push([Math.cos(angle) * r * 0.58, 0.105, -Math.sin(angle) * r * 0.58]);
  }

  for (let i = 0; i < segments; i++) {
    const next = (i + 1) % segments;
    const innerColor = sheenPalette[i % sheenPalette.length]!;
    const outerColor = i % 3 === 0 ? OIL_PURPLE : OIL_DARK;
    builder.triangle(centerTop, inner[i]!, inner[next]!, innerColor);
    builder.quad(inner[i]!, outer[i]!, outer[next]!, inner[next]!, outerColor);
    // Thin bottom closure so the spill mesh is cleanly closed.
    builder.triangle(centerBot, outer[next]!, outer[i]!, OIL_DARK);
  }
  const geometry = builder.build();
  geometry.computeBoundingSphere();
  return geometry;
}

export function oilSlickMaterial(): MeshStandardMaterial {
  return reflectSky(
    new MeshStandardMaterial({
      vertexColors: true,
      roughness: 0.1,
      metalness: 0.55,
      emissive: "#4c1d95",
      emissiveIntensity: 0.32,
      flatShading: true,
      transparent: true,
      opacity: 0.94,
    }),
    REFLECTION.chrome,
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
    c.copy(OIL_BUBBLE_BOT).lerp(OIL_BUBBLE_TOP, t);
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
      roughness: 0.08,
      metalness: 0.45,
      emissive: "#9333ea",
      emissiveIntensity: 0.65,
      flatShading: true,
    }),
    REFLECTION.chrome,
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
