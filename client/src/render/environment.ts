import { Color } from "three";

export interface SkyPalette {
  top: Color;
  horizon: Color;
  ground: Color;
}

const SKY_CURVE = 0.45;
const GROUND_FADE = 0.12;

export function outdoorSky(): SkyPalette {
  return {
    top: new Color("#1463E6"),
    horizon: new Color("#A8D1FD"),
    ground: new Color("#6E6052"),
  };
}

export function skyColorAt(up: number, palette: SkyPalette, target: Color): Color {
  if (up >= 0) return target.lerpColors(palette.horizon, palette.top, up ** SKY_CURVE);
  return target.lerpColors(palette.horizon, palette.ground, Math.min(1, -up / GROUND_FADE));
}
