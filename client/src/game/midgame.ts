export type MidgameAt = "shiftEnd" | "nextShift";
export type MidgameMoment =
  "shiftEnd" | "partyResults" | "nextShift" | "partyInterlude" | "partyRoom";

const MOMENTS: Readonly<Record<MidgameAt, readonly MidgameMoment[]>> = {
  shiftEnd: ["shiftEnd", "partyResults"],
  nextShift: ["nextShift", "partyInterlude", "partyRoom"],
};

export function midgameDue(at: MidgameAt, moment: MidgameMoment): boolean {
  return MOMENTS[at].includes(moment);
}
