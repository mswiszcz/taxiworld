import { isShutEvent, type CityEvent, type CityEventKind } from "@taxiworld/shared";

const LABELS: Record<CityEventKind, string> = {
  protest: "protest",
  collapse: "road collapse",
  roadworks: "roadworks",
};
const PHRASES_SHOWN = 3;

function phrase(event: CityEvent): string {
  const label = LABELS[event.kind];
  return event.street ? `${label} on ${event.street}` : label;
}

export function cityEventsLine(place: string, events: readonly CityEvent[]): string | null {
  if (events.length === 0) return null;
  const ordered = [...events.filter(isShutEvent), ...events.filter((event) => !isShutEvent(event))];
  const phrases = [...new Set(ordered.map(phrase))];
  const shown = phrases.slice(0, PHRASES_SHOWN);
  const hidden = phrases.length - shown.length;
  if (hidden > 0) shown.push(`and ${hidden} more`);
  return `Today in ${place}: ${shown.join(", ")}`;
}
