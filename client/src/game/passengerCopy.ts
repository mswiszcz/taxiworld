import {
  PASSENGERS,
  type CustomerRole,
  type FareRole,
  type HotPotatoItem,
  type PassengerKind,
  type QueuedFareView,
} from "@taxiworld/shared";

export function knownPassenger(passenger: PassengerKind): PassengerKind {
  return Object.hasOwn(PASSENGERS, passenger) ? passenger : "regular";
}

export function passengerLabel(
  passenger: PassengerKind,
  role?: FareRole | CustomerRole,
  hotPotatoItem?: HotPotatoItem,
): string {
  if (role === "hotPotato") {
    if (hotPotatoItem === "briefcase") return "Red Briefcase";
    if (hotPotatoItem === "minister") return "The Minister";
    return "Hot Potato";
  }
  if (role === "tourist") return "Tourist";
  if (role === "robber") return "Getaway";
  if (role === "arrested") return "Suspect";
  if (role === "eventVip") return "Event VIP";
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
  const label = passengerLabel(next.passenger, next.role, next.hotPotatoItem);
  const place = landmarkName?.(next.destination);
  const tag = label ? `${label} ` : "";
  return place
    ? `+${count} queued · Next: ${tag}${place}`
    : `+${count} queued${label ? ` (${label})` : ""}`;
}

export function fareReadout(
  fare: {
    passenger: PassengerKind;
    bonus: number;
    stopsLeft: number;
    role?: FareRole;
    hotPotatoItem?: HotPotatoItem;
  },
  money: (amount: number) => string,
  queued?: readonly QueuedFareView[],
  landmarkName?: (index: number) => string | undefined,
): string | undefined {
  const kind = knownPassenger(fare.passenger);
  let base: string | undefined;
  if (fare.role === "hotPotato") {
    const hasBoth = Boolean(queued?.some((q) => q.role === "hotPotato"));
    if (hasBoth) {
      base = `🔥🔥 MINISTER + BRIEFCASE · REUNION 2× JACKPOT!`;
    } else if (fare.hotPotatoItem === "briefcase") {
      base = `💼 RED BRIEFCASE · ${money(fare.bonus)} jackpot`;
    } else if (fare.hotPotatoItem === "minister") {
      base = `🎩 THE MINISTER · ${money(fare.bonus)} jackpot`;
    } else {
      base = `HOT POTATO · ${money(fare.bonus)} jackpot`;
    }
  } else if (fare.role === "robber") {
    base = "3.5× Getaway · Outrun the cops!";
  } else if (fare.role === "arrested") {
    base = "Locked in · Haul to precinct!";
  } else if (fare.role === "eventVip") {
    base = "3× Event VIP";
  } else {
    switch (kind) {
      case "regular":
        base = undefined;
        break;
      case "menace":
        base = fare.bonus > 0 ? `Wrecking +${money(fare.bonus)}` : PASSENGERS.menace.pitch;
        break;
      case "drifter":
        base = fare.bonus > 0 ? `Drift bonus +${money(fare.bonus)}` : PASSENGERS.drifter.pitch;
        break;
      case "group":
        base = groupReadout(fare.stopsLeft);
        break;
      default:
        base = PASSENGERS[kind].pitch;
        break;
    }
  }
  if (!queued || queued.length === 0) return base;
  const suffix = queueSummary(queued, landmarkName);
  return base ? `${base} · ${suffix}` : suffix;
}

const BONUS_LABELS: Partial<Record<PassengerKind, string>> = {
  group: "Group bonus",
  menace: "Wrecking bonus",
  drifter: "Drift bonus",
};

export function bonusLabel(passenger: PassengerKind): string | undefined {
  return BONUS_LABELS[knownPassenger(passenger)];
}
