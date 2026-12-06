import { CUSTOMER_COLORS, type CustomerView, type LessonRun } from "@taxiworld/shared";

export interface LessonPeople {
  waiting: CustomerView | undefined;
  riding: CustomerView | undefined;
}

export const NOBODY: LessonPeople = { waiting: undefined, riding: undefined };

function lessonCustomer(index: number, [x, y]: readonly [number, number]): CustomerView {
  return {
    id: index,
    x,
    y,
    color: CUSTOMER_COLORS[(index * 2) % CUSTOMER_COLORS.length]!,
    destination: 0,
    passenger: "regular",
    stops: 1,
  };
}

export function lessonPeople(run: Readonly<LessonRun>): LessonPeople {
  const { lesson } = run;
  if (lesson.kind !== "fares") return NOBODY;
  const index = Math.floor(run.step / 2);
  const fare = lesson.fares[index];
  if (!fare) return NOBODY;
  if (run.step % 2 === 0) return { waiting: lessonCustomer(index, fare.pickup), riding: undefined };
  return { waiting: undefined, riding: lessonCustomer(index, fare.pickup) };
}
