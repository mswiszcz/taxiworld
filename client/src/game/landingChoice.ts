export type LandingChoice = "drive" | "solo" | "friends" | "school";

export function chosenAction<A>(
  actions: { drive: A; solo?: A; friends?: A; school?: A },
  choice: LandingChoice,
): A {
  return actions[choice] ?? actions.drive;
}
