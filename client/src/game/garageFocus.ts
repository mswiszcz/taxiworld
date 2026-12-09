export const PERSONA_FOCI = [
  "persona",
  "personaHead",
  "personaTop",
  "personaBottom",
  "personaShoes",
] as const;
export type PersonaFocus = (typeof PERSONA_FOCI)[number];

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
  ...PERSONA_FOCI,
] as const;
export type GarageFocus = (typeof GARAGE_FOCI)[number];

export function isPersonaFocus(focus: GarageFocus): focus is PersonaFocus {
  return (PERSONA_FOCI as readonly string[]).includes(focus);
}
