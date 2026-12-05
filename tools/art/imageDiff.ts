export interface Image {
  width: number;
  height: number;
  data: Uint8Array;
}

export interface Difference {
  rmse: number;
  changedShare: number;
}

const BLANK = 64;
const NOISE_LEVELS = 3;

export function difference(before: Image, after: Image): Difference {
  if (before.width !== after.width || before.height !== after.height) {
    throw new Error(
      `sizes differ: ${before.width}×${before.height} vs ${after.width}×${after.height}`,
    );
  }
  const pixels = before.width * before.height;
  let squares = 0;
  let changed = 0;
  for (let k = 0; k < pixels * 4; k += 4) {
    let moved = false;
    for (let channel = 0; channel < 3; channel++) {
      const delta = before.data[k + channel]! - after.data[k + channel]!;
      squares += delta * delta;
      moved ||= Math.abs(delta) > NOISE_LEVELS;
    }
    if (moved) changed++;
  }
  return { rmse: Math.sqrt(squares / (pixels * 3)) / 255, changedShare: changed / pixels };
}

export function resize(image: Image, width: number, height: number): Image {
  if (width < 1 || height < 1) throw new Error(`cannot resize to ${width}×${height}`);
  const data = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const from = Math.floor(((y + 0.5) * image.height) / height);
    for (let x = 0; x < width; x++) {
      const column = Math.floor(((x + 0.5) * image.width) / width);
      const k = (from * image.width + column) * 4;
      data.set(image.data.subarray(k, k + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}

export function contactSheet(
  panels: readonly (Image | undefined)[],
  width: number,
  height: number,
): Image {
  const sheet = { width: width * panels.length, height, data: new Uint8Array() };
  sheet.data = new Uint8Array(sheet.width * height * 4).map((_, i) => (i % 4 === 3 ? 255 : BLANK));
  panels.forEach((panel, index) => {
    if (!panel) return;
    const fitted = resize(panel, width, height);
    for (let y = 0; y < height; y++) {
      const row = fitted.data.subarray(y * width * 4, (y + 1) * width * 4);
      sheet.data.set(row, (y * sheet.width + index * width) * 4);
    }
  });
  return sheet;
}
