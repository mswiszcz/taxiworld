import { PASSENGERS, type PassengerKind } from "@taxiworld/shared";

export function knownPassenger(passenger: PassengerKind): PassengerKind {
  return Object.hasOwn(PASSENGERS, passenger) ? passenger : "regular";
}

export function passengerLabel(passenger: PassengerKind): string {
  const kind = knownPassenger(passenger);
  return kind === "regular" ? "" : PASSENGERS[kind].label;
}

export function pickupPitch(passenger: PassengerKind, stops: number): string {
  const kind = knownPassenger(passenger);
  if (kind === "regular") return "";
  if (kind === "group") return `${stops} drop-offs`;
  return PASSENGERS[kind].pitch;
}

function groupReadout(stopsLeft: number): string {
  if (stopsLeft >= 2) return `${stopsLeft} more stops`;
  if (stopsLeft === 1) return "1 more stop";
  return "Last stop";
}

export function fareReadout(
  fare: { passenger: PassengerKind; bonus: number; stopsLeft: number },
  money: (amount: number) => string,
): string | undefined {
  const kind = knownPassenger(fare.passenger);
  switch (kind) {
    case "regular":
      return undefined;
    case "nervous":
      return `Calm bonus ${money(fare.bonus)}`;
    case "tourist":
      return `Sightseeing ${money(fare.bonus)}`;
    case "group":
      return groupReadout(fare.stopsLeft);
    default:
      return PASSENGERS[kind].pitch;
  }
}

export function scareToast(bonus: number, money: (amount: number) => string): string {
  if (bonus > 0) return `Careful! Calm bonus down to ${money(bonus)}.`;
  return "Your passenger is rattled. Calm bonus gone.";
}

export function sightToast(
  amount: number,
  landmark: string,
  money: (amount: number) => string,
): string {
  return `Sightseeing +${money(amount)}: ${landmark}`;
}

const BONUS_LABELS: Partial<Record<PassengerKind, string>> = {
  nervous: "Smooth ride",
  tourist: "Sightseeing",
  group: "Group bonus",
};

export function bonusLabel(passenger: PassengerKind): string | undefined {
  return BONUS_LABELS[knownPassenger(passenger)];
}
