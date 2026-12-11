export type LandingChoice = "drive" | "solo" | "friends" | "school" | "hotShift";

export function chosenAction<A>(
  actions: { drive: A; solo?: A; friends?: A; school?: A; hotShift?: A },
  choice: LandingChoice,
): A {
  return actions[choice] ?? actions.drive;
}
