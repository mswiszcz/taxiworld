export interface PodiumSlot {
  rank: 1 | 2 | 3;
  x: number;
  z: number;
  height: number;
  yaw: number;
  color: string;
  spotColor: string;
  medal: "1ST" | "2ND" | "3RD";
}

export interface PodiumCameraFrame {
  fov: number;
  position: [number, number, number];
  target: [number, number, number];
}

/** Rank 1 center, Rank 2 left, Rank 3 right. Car geometry faces +X, so -PI/2 points toward +Z camera. */
export const PODIUM_SLOTS: readonly [PodiumSlot, PodiumSlot, PodiumSlot] = [
  {
    rank: 1,
    x: 0,
    z: 0,
    height: 1.15,
    yaw: -Math.PI / 2 + 0.34,
    color: "#ffc21a",
    spotColor: "#ffe066",
    medal: "1ST",
  },
  {
    rank: 2,
    x: -4.2,
    z: 0.65,
    height: 0.72,
    yaw: -Math.PI / 2 + 0.56,
    color: "#cbd5e1",
    spotColor: "#bae6fd",
    medal: "2ND",
  },
  {
    rank: 3,
    x: 4.2,
    z: 0.75,
    height: 0.44,
    yaw: -Math.PI / 2 - 0.56,
    color: "#d97706",
    spotColor: "#fdba74",
    medal: "3RD",
  },
];

const VISUAL_RANK_ORDER: readonly (1 | 2 | 3)[] = [2, 1, 3];

/** Maps rank-sorted top-3 entries ([1st, 2nd, 3rd]) into visual left-to-right order (#2, #1, #3). */
export function podiumDisplayOrder<T>(entries: readonly T[]): { entry: T; rank: 1 | 2 | 3 }[] {
  const ordered: { entry: T; rank: 1 | 2 | 3 }[] = [];
  for (const rank of VISUAL_RANK_ORDER) {
    const entry = entries[rank - 1];
    if (entry !== undefined) ordered.push({ entry, rank });
  }
  return ordered;
}

/** Frames the 3 podium cars in the upper portion of the viewport above the bottom Results Card. */
export function podiumCameraFrame(width: number, height: number): PodiumCameraFrame {
  const safeHeight = Math.max(1, height);
  const aspect = Math.max(0.4, width / safeHeight);
  if (aspect < 1.2) {
    const distance = Math.min(24, 15.5 / Math.max(0.55, aspect));
    return {
      fov: 44,
      position: [0, 5.0, distance],
      target: [0, -1.0, 0],
    };
  }
  if (safeHeight <= 500 && aspect >= 1.7) {
    return {
      fov: 42,
      position: [0, 4.3, 14.8],
      target: [0, -0.1, 0],
    };
  }
  return {
    fov: 40,
    position: [0, 4.1, 13.8],
    target: [0, 0.35, 0],
  };
}
