import { createHash } from "node:crypto";
import type { Image } from "./imageDiff.ts";

export const SKIN_WIDTHS = [1024, 512, 256] as const;

export interface SkinStamp {
  source: string;
  textures: Record<string, string>;
}

function encoded(linear: number): number {
  return linear <= 0.0031308 ? linear * 12.92 : 1.055 * linear ** (1 / 2.4) - 0.055;
}

/**
 * The hand-editable skin sheet as the texture the game samples. In the sheet a grey texel is cloth in the item's
 * main colour and a red texel (green and blue below red) is cloth in its second colour; the red channel is the shade
 * of both. The texture keeps the shade in red and blue and the share of the second colour in green, stored so that
 * the sampler's sRGB decoding gives the share back.
 */
export function packSkins(sheet: Image): Image {
  const data = new Uint8Array(sheet.data.length);
  for (let at = 0; at < data.length; at += 4) {
    const shade = sheet.data[at]!;
    const other = Math.max(sheet.data[at + 1]!, sheet.data[at + 2]!);
    const second = shade === 0 ? 0 : Math.max(0, 1 - other / shade);
    data.set([shade, Math.round(255 * encoded(second)), shade, 255], at);
  }
  return { width: sheet.width, height: sheet.height, data };
}

export function hashOf(bytes: Uint8Array): string {
  return createHash("sha256").update(bytes).digest("hex");
}

/** A stamp names the sheet and the textures encoded from it; any of them changed alone since leaves it stale. */
export function checkSkinStamp(sheet: string, stamp: SkinStamp, current: SkinStamp): string[] {
  if (stamp.source !== current.source) {
    return [`${sheet}: the sheet changed since its textures were encoded; run art:skins -- encode`];
  }
  return Object.keys(current.textures)
    .filter((name) => stamp.textures[name] !== current.textures[name])
    .map((name) => `${name}: not the texture encoded from the sheet; run art:skins -- encode`);
}
