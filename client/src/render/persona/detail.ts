export type PersonaDetail = "full" | "cab" | "rival" | "none";

type DrawnDetail = Exclude<PersonaDetail, "none">;

/** Projected figure height in pixels at which each level starts. Tuned by driving. */
export const DETAIL_PIXELS: Readonly<Record<DrawnDetail, number>> = {
  full: 220,
  cab: 60,
  rival: 14,
};

/** A level is kept until the figure shrinks this fraction below the level's own threshold. */
export const DETAIL_BAND = 0.1;

const LEVELS: readonly DrawnDetail[] = ["full", "cab", "rival"];
const RANK: Record<PersonaDetail, number> = { full: 3, cab: 2, rival: 1, none: 0 };

export function projectedHeight(
  distance: number,
  fovDegrees: number,
  viewportHeight: number,
  figureHeight: number,
): number {
  const tan = Math.tan((fovDegrees * Math.PI) / 360);
  return (figureHeight * viewportHeight) / (2 * distance * tan);
}

export function selectDetail(pixels: number, previous: PersonaDetail = "none"): PersonaDetail {
  if (!Number.isFinite(pixels)) return "none";
  const level = LEVELS.find((candidate) => {
    const threshold = DETAIL_PIXELS[candidate];
    const held = RANK[candidate] <= RANK[previous];
    return pixels >= (held ? threshold * (1 - DETAIL_BAND) : threshold);
  });
  return level ?? "none";
}
