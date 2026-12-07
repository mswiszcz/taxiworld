export interface Frame {
  data: Uint8Array | Uint8ClampedArray;
  width: number;
  height: number;
}

export interface ScreenBox {
  left: number;
  top: number;
  width: number;
  height: number;
}

export type ProbeBox = readonly [x: number, y: number, width: number, height: number];

export interface ProbeColour {
  hex: string;
  luma: number;
}

export interface LookStats {
  medianLuma: number;
  p95Luma: number;
  darkShare: number;
  brightShare: number;
  saturatedShare: number;
}

const CROP: ScreenBox = { left: 0.1, top: 0.12, width: 0.8, height: 0.88 };
const DARK = 0.15;
const BRIGHT = 0.85;
const SATURATED = 0.5;

export function luma(r: number, g: number, b: number): number {
  return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255;
}

export function saturation(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  return max === 0 ? 0 : (max - Math.min(r, g, b)) / max;
}

export function topDown({ data, width, height }: Frame): Frame {
  const row = width * 4;
  const flipped = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) {
    flipped.set(data.subarray((height - 1 - y) * row, (height - y) * row), y * row);
  }
  return { data: flipped, width, height };
}

function pixelRange(size: number, start: number, extent: number): [number, number] {
  return [Math.floor(size * start), Math.floor(size * (start + extent))];
}

export function lookStats({ data, width, height }: Frame): LookStats {
  const [x0, x1] = pixelRange(width, CROP.left, CROP.width);
  const [y0, y1] = pixelRange(height, CROP.top, CROP.height);
  const lumas = new Float64Array((x1 - x0) * (y1 - y0));
  if (lumas.length === 0) throw new Error("frame is too small to crop");
  let n = 0;
  let dark = 0;
  let bright = 0;
  let saturated = 0;
  for (let y = y0; y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const k = (y * width + x) * 4;
      const r = data[k]!;
      const g = data[k + 1]!;
      const b = data[k + 2]!;
      const value = luma(r, g, b);
      lumas[n++] = value;
      if (value < DARK) dark++;
      if (value > BRIGHT) bright++;
      if (saturation(r, g, b) > SATURATED) saturated++;
    }
  }
  lumas.sort();
  return {
    medianLuma: lumas[Math.floor(n / 2)]!,
    p95Luma: lumas[Math.floor(n * 0.95)]!,
    darkShare: dark / n,
    brightShare: bright / n,
    saturatedShare: saturated / n,
  };
}

export function screenBox({ data, width, height }: Frame): ScreenBox | undefined {
  let left = width;
  let right = -1;
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3] === 0) continue;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
    }
  }
  if (right < 0) return undefined;
  return {
    left: left / width,
    top: top / height,
    width: (right - left + 1) / width,
    height: (bottom - top + 1) / height,
  };
}

export function maskCover({ data, width, height }: Frame): number {
  let opaque = 0;
  for (let k = 3; k < data.length; k += 4) if (data[k] !== 0) opaque++;
  return opaque / (width * height);
}

export function probeColour(
  { data, width, height }: Frame,
  [x, y, w, h]: ProbeBox,
  reference: { width: number; height: number },
): ProbeColour {
  const [x0, x1] = pixelRange(width, x / reference.width, w / reference.width);
  const [y0, y1] = pixelRange(height, y / reference.height, h / reference.height);
  if (x0 < 0 || y0 < 0 || x1 > width || y1 > height || x1 <= x0 || y1 <= y0) {
    throw new Error(`probe ${x},${y} ${w}×${h} is outside the frame`);
  }
  const sum = [0, 0, 0];
  for (let row = y0; row < y1; row++) {
    for (let column = x0; column < x1; column++) {
      const k = (row * width + column) * 4;
      for (let channel = 0; channel < 3; channel++) sum[channel]! += data[k + channel]!;
    }
  }
  const count = (x1 - x0) * (y1 - y0);
  const [r, g, b] = sum.map((total) => Math.round(total / count)) as [number, number, number];
  const hex = `#${[r, g, b].map((value) => value.toString(16).padStart(2, "0")).join("")}`;
  return { hex: hex.toUpperCase(), luma: luma(r, g, b) };
}
