import { Color, ShaderChunk, SRGBColorSpace } from "three";

export const EXPOSURE = 1.1;

const CUSTOM_STUB = "vec3 CustomToneMapping( vec3 color ) { return color; }";
const NEUTRAL_START = 0.76;
const NEUTRAL_DESATURATION = 0.15;
const GAMMA = 2.2;
const LUMA = [0.2126, 0.7152, 0.0722] as const;
const SATURATION = 1.18;
const CONTRAST = 1.06;
const SHADOWS = { tint: "#5C6BFF", amount: 0.08 } as const;
const HIGHLIGHTS = { tint: "#FFC98A", amount: 0.06 } as const;

export type Rgb = [number, number, number];

const luma = ([r, g, b]: Rgb): number => r * LUMA[0] + g * LUMA[1] + b * LUMA[2];

function unitLumaTint(hex: string): Rgb {
  const { r, g, b } = new Color(hex).getRGB({ r: 0, g: 0, b: 0 }, SRGBColorSpace);
  const weight = luma([r, g, b]);
  return [r / weight, g / weight, b / weight];
}

const SHADOW_TINT = unitLumaTint(SHADOWS.tint);
const HIGHLIGHT_TINT = unitLumaTint(HIGHLIGHTS.tint);

function neutral(color: Rgb): Rgb {
  const low = Math.min(...color);
  const offset = low < 0.08 ? low - 6.25 * low * low : 0.04;
  const mapped = color.map((value) => value - offset) as Rgb;
  const peak = Math.max(...mapped);
  if (peak < NEUTRAL_START) return mapped;
  const range = 1 - NEUTRAL_START;
  const newPeak = 1 - (range * range) / (peak + range - NEUTRAL_START);
  const grey = 1 - 1 / (NEUTRAL_DESATURATION * (peak - newPeak) + 1);
  return mapped.map((value) => {
    const compressed = (value * newPeak) / peak;
    return compressed + (newPeak - compressed) * grey;
  }) as Rgb;
}

function toward(tone: Rgb, tint: Rgb, weight: number): Rgb {
  const level = luma(tone);
  return tone.map((value, i) => value + (level * tint[i]! - value) * weight) as Rgb;
}

function grade(linear: Rgb): Rgb {
  let tone = linear.map((value) => Math.max(value, 0) ** (1 / GAMMA)) as Rgb;
  const level = luma(tone);
  tone = tone.map((value) => (level + (value - level) * SATURATION - 0.5) * CONTRAST + 0.5) as Rgb;
  const graded = luma(tone);
  tone = toward(tone, SHADOW_TINT, SHADOWS.amount * (1 - graded) ** 2);
  tone = toward(tone, HIGHLIGHT_TINT, HIGHLIGHTS.amount * graded ** 2);
  return tone.map((value) => Math.min(Math.max(value, 0), 1) ** GAMMA) as Rgb;
}

export function gradedToneMapped(color: Color): Color {
  const exposed: Rgb = [color.r * EXPOSURE, color.g * EXPOSURE, color.b * EXPOSURE];
  return new Color().fromArray(grade(neutral(exposed)));
}

const vec3 = (rgb: Rgb): string => `vec3( ${rgb.map((value) => value.toFixed(4)).join(", ")} )`;

export function gradedCurve(chunk: string): string {
  if (!chunk.includes(CUSTOM_STUB)) {
    throw new Error("Tone-mapping chunk no longer has the custom stub this patch expects");
  }
  return chunk.replace(
    CUSTOM_STUB,
    `vec3 CustomToneMapping( vec3 color ) {
      const vec3 lumaWeights = ${vec3([...LUMA])};
      vec3 lin = max( NeutralToneMapping( color ), 0.0 );
      vec3 v1 = sqrt( sqrt( lin ) );
      vec3 tone = v1 * ( 0.039858 + v1 * ( 1.204953 + v1 * ( -0.355189 + v1 * 0.110377 ) ) );
      float level = dot( tone, lumaWeights );
      tone = ( mix( vec3( level ), tone, ${SATURATION.toFixed(3)} ) - 0.5 ) * ${CONTRAST.toFixed(3)} + 0.5;
      level = dot( tone, lumaWeights );
      float shadow = ${SHADOWS.amount.toFixed(3)} * ( 1.0 - level ) * ( 1.0 - level );
      tone = mix( tone, level * ${vec3(SHADOW_TINT)}, shadow );
      tone = mix( tone, level * ${vec3(HIGHLIGHT_TINT)}, ${HIGHLIGHTS.amount.toFixed(3)} * level * level );
      vec3 clamped = saturate( tone );
      vec3 v2 = sqrt( sqrt( clamped ) );
      return clamped * clamped * v2 * ( 1.351324 + v2 * ( -0.504736 + v2 * 0.153412 ) );
    }`,
  );
}

ShaderChunk.tonemapping_pars_fragment = gradedCurve(ShaderChunk.tonemapping_pars_fragment);
