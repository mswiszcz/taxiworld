import { PASSENGERS, type PassengerKind, type QueuedFareView } from "@taxiworld/shared";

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
  if (kind === "group") return stops === 1 ? "Last drop-off" : `${stops} drop-offs`;
  return PASSENGERS[kind].pitch;
}

const NEXT_STOP_FALLBACK = "the next stop";

export function dropoffFollowUp(
  event: { stopsLeft: number; next: number | null },
  landmarkName: (index: number) => string | undefined,
): { resetCombo: boolean; toast: string | undefined } {
  if (event.stopsLeft === 0) return { resetCombo: true, toast: undefined };
  if (event.next === null) return { resetCombo: false, toast: undefined };
  const name = landmarkName(event.next) ?? NEXT_STOP_FALLBACK;
  return { resetCombo: false, toast: `Next stop: ${name}` };
}

function groupReadout(stopsLeft: number): string {
  if (stopsLeft >= 2) return `${stopsLeft} more stops`;
  if (stopsLeft === 1) return "1 more stop";
  return "Last stop";
}

function queueSummary(
  queued: readonly QueuedFareView[],
  landmarkName?: (index: number) => string | undefined,
): string {
  const count = queued.length;
  const next = queued[0]!;
  const label = passengerLabel(next.passenger);
  const place = landmarkName?.(next.destination);
  const tag = label ? `${label} ` : "";
  return place
    ? `+${count} queued · Next: ${tag}${place}`
    : `+${count} queued${label ? ` (${label})` : ""}`;
}

export function fareReadout(
  fare: { passenger: PassengerKind; bonus: number; stopsLeft: number },
  money: (amount: number) => string,
  queued?: readonly QueuedFareView[],
  landmarkName?: (index: number) => string | undefined,
): string | undefined {
  const kind = knownPassenger(fare.passenger);
  let base: string | undefined;
  switch (kind) {
    case "regular":
      base = undefined;
      break;
    case "nervous":
      base = `Calm bonus ${money(fare.bonus)}`;
      break;
    case "tourist":
      base = `Sightseeing ${money(fare.bonus)}`;
      break;
    case "group":
      base = groupReadout(fare.stopsLeft);
      break;
    default:
      base = PASSENGERS[kind].pitch;
      break;
  }
  if (!queued || queued.length === 0) return base;
  const suffix = queueSummary(queued, landmarkName);
  return base ? `${base} · ${suffix}` : suffix;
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
