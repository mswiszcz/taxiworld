import { BufferAttribute, BufferGeometry, Points, ShaderMaterial } from "three";

export interface FountainPlacement {
  x: number;
  y: number;
  z: number;
  scale: number;
}

export interface FountainSpray {
  points: Points;
  update(time: number): void;
  dispose(): void;
}

const PLUME_DROPS = 48;
const UPPER_RIM_DROPS = 36;
const LOWER_POOL_DROPS = 48;
const MIST_PUFFS = 24;
const PARTICLES_PER_FOUNTAIN = PLUME_DROPS + UPPER_RIM_DROPS + LOWER_POOL_DROPS + MIST_PUFFS;

function seeded(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Single-draw-call GPU-animated spray droplets and soft mist puffs across all fountains.
 */
export function createFountainSpray(
  placements: readonly FountainPlacement[],
): FountainSpray | undefined {
  if (placements.length === 0) return undefined;

  const total = placements.length * PARTICLES_PER_FOUNTAIN;
  const positions = new Float32Array(total * 3);
  const velocities = new Float32Array(total * 3);
  const params = new Float32Array(total * 4); // (phase, period, baseSize, kind: 0=drop, 1=mist)

  let cursor = 0;
  const push = (
    px: number,
    py: number,
    pz: number,
    vx: number,
    vy: number,
    vz: number,
    phase: number,
    period: number,
    baseSize: number,
    kind: number,
  ): void => {
    const p3 = cursor * 3;
    const p4 = cursor * 4;
    positions[p3] = px;
    positions[p3 + 1] = py;
    positions[p3 + 2] = pz;
    velocities[p3] = vx;
    velocities[p3 + 1] = vy;
    velocities[p3 + 2] = vz;
    params[p4] = phase;
    params[p4 + 1] = period;
    params[p4 + 2] = baseSize;
    params[p4 + 3] = kind;
    cursor++;
  };

  placements.forEach((spot, index) => {
    const rand = seeded(0x9e3779b9 ^ (index * 2654435761));
    const s = spot.scale;

    // 1. Top plume crown burst (high sparkling upward + outward cascade)
    for (let i = 0; i < PLUME_DROPS; i++) {
      const a = rand() * Math.PI * 2;
      const radial = (0.65 + rand() * 1.15) * s;
      const r0 = rand() * 0.25 * s;
      push(
        spot.x + Math.cos(a) * r0,
        spot.y + (8.05 + rand() * 0.35) * s,
        spot.z - Math.sin(a) * r0,
        Math.cos(a) * radial,
        (2.6 + rand() * 1.7) * s,
        -Math.sin(a) * radial,
        rand() * 1.2,
        0.72 + rand() * 0.34,
        (0.24 + rand() * 0.16) * s,
        0,
      );
    }

    // 2. Upper bowl cascade splash where 12 upper jets impact the middle rim
    for (let i = 0; i < UPPER_RIM_DROPS; i++) {
      const jet = i % 12;
      const a = (jet * Math.PI * 2) / 12 + Math.PI / 12 + (rand() - 0.5) * 0.18;
      const r = (2.42 + (rand() - 0.5) * 0.32) * s;
      const vr = (0.35 + rand() * 0.6) * s;
      push(
        spot.x + Math.cos(a) * r,
        spot.y + 2.82 * s,
        spot.z - Math.sin(a) * r,
        Math.cos(a) * vr,
        (1.05 + rand() * 0.95) * s,
        -Math.sin(a) * vr,
        rand() * 0.8,
        0.42 + rand() * 0.26,
        (0.2 + rand() * 0.14) * s,
        0,
      );
    }

    // 3. Dolphin & lower jet basin splash bursts (4 dolphins + 12 lower jets)
    for (let i = 0; i < LOWER_POOL_DROPS; i++) {
      const isDolphin = i % 4 === 0;
      const a = isDolphin
        ? (Math.floor(i / 4) % 4) * (Math.PI / 2) + Math.PI / 4 + (rand() - 0.5) * 0.22
        : (i % 12) * ((Math.PI * 2) / 12) + (rand() - 0.5) * 0.18;
      const r = (isDolphin ? 4.75 : 3.9) * s + (rand() - 0.5) * 0.35 * s;
      const vr = (0.45 + rand() * 0.72) * s;
      push(
        spot.x + Math.cos(a) * r,
        spot.y + 0.34 * s,
        spot.z - Math.sin(a) * r,
        Math.cos(a) * vr,
        (1.2 + rand() * 1.25) * s,
        -Math.sin(a) * vr,
        rand() * 0.9,
        0.46 + rand() * 0.28,
        (0.22 + rand() * 0.16) * s,
        0,
      );
    }

    // 4. Soft rising mist puffs around crown, bowl rim, and dolphin splash ring
    for (let i = 0; i < MIST_PUFFS; i++) {
      const tier = i % 3;
      const a = rand() * Math.PI * 2;
      const r = tier === 0 ? rand() * 0.5 * s : tier === 1 ? 2.5 * s : (4.0 + rand() * 0.85) * s;
      const y0 = tier === 0 ? 7.8 * s : tier === 1 ? 2.95 * s : 0.42 * s;
      const drift = (0.2 + rand() * 0.35) * s;
      push(
        spot.x + Math.cos(a) * r,
        spot.y + y0,
        spot.z - Math.sin(a) * r,
        Math.cos(a) * drift,
        (0.55 + rand() * 0.45) * s,
        -Math.sin(a) * drift,
        rand() * 1.6,
        1.1 + rand() * 0.6,
        (1.5 + rand() * 1.1) * s,
        1,
      );
    }
  });

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(positions, 3));
  geometry.setAttribute("aVelocity", new BufferAttribute(velocities, 3));
  geometry.setAttribute("aParams", new BufferAttribute(params, 4));
  geometry.computeBoundingSphere();

  const uTime = { value: 0 };
  const material = new ShaderMaterial({
    uniforms: {
      uTime,
      uScale: { value: 420 },
    },
    vertexShader: `
      attribute vec3 aVelocity;
      attribute vec4 aParams;
      uniform float uTime;
      uniform float uScale;
      varying float vAlpha;
      varying float vKind;
      void main() {
        float period = max(0.1, aParams.y);
        float t = mod(uTime + aParams.x, period);
        float age = t / period;
        float kind = aParams.w;
        float g = kind > 0.5 ? 0.6 : 9.0;
        vec3 worldPos = position + aVelocity * t - vec3(0.0, 0.5 * g * t * t, 0.0);
        float curve = sin(age * 3.14159265);
        vAlpha = kind > 0.5 ? curve * 0.24 : curve * 0.82;
        vKind = kind;
        float sizeScale = kind > 0.5 ? (0.85 + age * 1.1) : (1.05 - age * 0.35);
        vec4 mvPosition = modelViewMatrix * vec4(worldPos, 1.0);
        gl_PointSize = clamp(aParams.z * sizeScale * uScale / max(1.0, -mvPosition.z), 1.5, 42.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: `
      varying float vAlpha;
      varying float vKind;
      void main() {
        float d = length(gl_PointCoord - vec2(0.5)) * 2.0;
        if (d > 1.0) discard;
        float edge = 1.0 - d;
        float falloff = vKind > 0.5 ? edge * edge : pow(edge, 1.25);
        vec3 aqua = vec3(0.68, 0.93, 1.0);
        vec3 foam = vec3(0.96, 0.99, 1.0);
        vec3 col = mix(aqua, foam, clamp(edge * 0.75 + (1.0 - vKind) * 0.25, 0.0, 1.0));
        gl_FragColor = vec4(col, falloff * vAlpha);
        if (gl_FragColor.a < 0.01) discard;
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    depthWrite: false,
  });

  const points = new Points(geometry, material);
  points.renderOrder = 3;
  points.frustumCulled = false;

  return {
    points,
    update: (time: number) => {
      uTime.value = time;
    },
    dispose: () => {
      geometry.dispose();
      material.dispose();
    },
  };
}
