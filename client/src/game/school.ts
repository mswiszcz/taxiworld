import { LESSON_ORDER, type LessonId, type LessonStars } from "@taxiworld/shared";

export type LessonSave =
  | { status: "none" }
  | { status: "saving" }
  | { status: "saved"; paid: number }
  | { status: "failed" };

export function totalStars(stars: LessonStars): number {
  return Object.values(stars).reduce((sum, count) => sum + count, 0);
}

export function nextLessonId(id: LessonId): LessonId | null {
  const index = LESSON_ORDER.findIndex((lesson) => lesson.id === id);
  return LESSON_ORDER[index + 1]?.id ?? null;
}

export function saveLine(save: LessonSave): string {
  switch (save.status) {
    case "none":
      return "";
    case "saving":
      return "Saving…";
    case "saved":
      return save.paid > 0 ? `+${save.paid} Cab Coins` : "";
    case "failed":
      return "Couldn't save your stars";
  }
}
