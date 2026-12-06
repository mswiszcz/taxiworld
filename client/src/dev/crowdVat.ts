export const MORPH_KEYS = ["cheer", "fist_l", "fist_r"] as const;
export const CLIP_FRAMES = [24, 32] as const;
export const LOOP_SECONDS = 1.6;
const TEXEL_FLOATS = 4;

function wave(cycle: number, offset: number): number {
  return 0.5 - 0.5 * Math.cos(2 * Math.PI * (cycle + offset));
}

export function clipWeights(clip: number, cycle: number): number[] {
  if (clip !== 0 && clip !== 1) throw new Error(`Unknown crowd clip ${clip}`);
  const speed = clip + 1;
  return MORPH_KEYS.map((_, key) => wave(cycle * speed, key / MORPH_KEYS.length));
}

export function blendMorph(
  base: Float32Array,
  targets: readonly Float32Array[],
  weights: readonly number[],
  out: Float32Array = new Float32Array(base),
): Float32Array {
  if (targets.length !== weights.length) {
    throw new Error(`${targets.length} morph targets but ${weights.length} weights`);
  }
  out.set(base);
  targets.forEach((target, key) => {
    const weight = weights[key]!;
    for (let i = 0; i < out.length; i += 1) out[i]! += target[i]! * weight;
  });
  return out;
}

export interface VatLayout {
  width: number;
  height: number;
  clipStart: readonly number[];
  clipFrames: readonly number[];
}

export function vatLayout(
  vertexCount: number,
  clipFrames: readonly number[],
  maxTextureSize: number,
): VatLayout {
  if (
    clipFrames.length === 0 ||
    clipFrames.some((frames) => !Number.isInteger(frames) || frames < 2)
  ) {
    throw new Error("Each clip needs at least 2 whole frames");
  }
  const height = clipFrames.reduce((sum, frames) => sum + frames, 0);
  if (vertexCount > maxTextureSize || height > maxTextureSize) {
    throw new Error(
      `A ${vertexCount} × ${height} vertex texture exceeds the GPU limit of ${maxTextureSize}`,
    );
  }
  const clipStart = clipFrames.map((_, clip) =>
    clipFrames.slice(0, clip).reduce((sum, frames) => sum + frames, 0),
  );
  return { width: vertexCount, height, clipStart, clipFrames };
}

export function bakeVat(
  layout: VatLayout,
  targets: readonly Float32Array[],
  weightsAt: (clip: number, cycle: number) => readonly number[],
): Float32Array {
  const data = new Float32Array(layout.width * layout.height * TEXEL_FLOATS);
  const delta = new Float32Array(layout.width * 3);
  const rest = new Float32Array(layout.width * 3);
  layout.clipFrames.forEach((frames, clip) => {
    for (let frame = 0; frame < frames; frame += 1) {
      blendMorph(rest, targets, weightsAt(clip, frame / frames), delta);
      const row = (layout.clipStart[clip]! + frame) * layout.width;
      for (let vertex = 0; vertex < layout.width; vertex += 1) {
        const texel = (row + vertex) * TEXEL_FLOATS;
        data.set(delta.subarray(vertex * 3, vertex * 3 + 3), texel);
      }
    }
  });
  return data;
}

export type VatInstance = readonly [startRow: number, frames: number, phase: number];

export function vatInstance(layout: VatLayout, clip: number, phase: number): VatInstance {
  const start = layout.clipStart[clip];
  const frames = layout.clipFrames[clip];
  if (start === undefined || frames === undefined) throw new Error(`Unknown crowd clip ${clip}`);
  return [start, frames, phase - Math.floor(phase)];
}
