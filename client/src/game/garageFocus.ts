export const GARAGE_FOCI = ["whole", "front", "rear", "side", "wheel", "roof", "plate"] as const;
export type GarageFocus = (typeof GARAGE_FOCI)[number];
