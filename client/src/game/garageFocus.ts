export const GARAGE_FOCI = [
  "whole",
  "front",
  "rear",
  "side",
  "wheel",
  "roof",
  "plate",
  "underglow",
  "hood",
] as const;
export type GarageFocus = (typeof GARAGE_FOCI)[number];
