export const OPEN_SKY = { near: 60, far: 120, roof: 0.15, pavement: 0.12 } as const;

export function openSkyShade(drop: string): string {
  return `(1.0 - (${drop}) * smoothstep(${OPEN_SKY.near.toFixed(1)}, ${OPEN_SKY.far.toFixed(1)}, length(vViewPosition)))`;
}
