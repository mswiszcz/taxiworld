import { dayKey } from "@taxiworld/shared";

const DAY_MS = 86_400_000;

export type Today = () => string;

export function todayFrom(fixedDay: string | undefined): Today {
  return fixedDay ? () => fixedDay : () => dayKey(new Date());
}

export function isAcceptedDay(day: string, today: string): boolean {
  return day === today || day === dayKey(new Date(Date.parse(today) - DAY_MS));
}
