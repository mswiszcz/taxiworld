import { LESSON_ORDER, SCHOOL, type LessonId, type LessonStars } from "@taxiworld/shared";
import { totalStars } from "../game/school.ts";
import { el, setText } from "./dom.ts";
import { renderStarRow, type StarRow } from "./starRow.ts";
import "./school.css";

export interface SchoolScreenCallbacks {
  drive: (lesson: LessonId) => void;
  back: () => void;
}

export interface SchoolScreen {
  element: HTMLElement;
  setStars: (stars: LessonStars) => void;
}

const MAX_TOTAL = LESSON_ORDER.length * SCHOOL.maxStars;

function totalText(stars: LessonStars | null): string {
  const count = stars ? totalStars(stars) : "–";
  return `★ ${count} / ${MAX_TOTAL}`;
}

export function renderSchoolScreen(
  stars: LessonStars | null,
  callbacks: SchoolScreenCallbacks,
): SchoolScreen {
  const total = el("span", { class: "school-total ink" }, totalText(stars));
  const rows = new Map<LessonId, StarRow>();

  const cards = LESSON_ORDER.map((lesson) => {
    const row = renderStarRow(stars?.[lesson.id] ?? 0);
    rows.set(lesson.id, row);
    const drive = el("button", { type: "button", class: "btn btn-primary" }, "Drive");
    drive.addEventListener("click", () => callbacks.drive(lesson.id));
    return el(
      "article",
      { class: "school-card panel" },
      el("h2", { class: "ink" }, lesson.name),
      row.element,
      el("p", { class: "school-instruction" }, lesson.instruction),
      drive,
    );
  });

  const back = el("button", { type: "button", class: "btn btn-link" }, "Back");
  back.addEventListener("click", () => callbacks.back());

  const element = el(
    "main",
    { class: "screen school-screen" },
    el("header", { class: "school-head" }, el("h1", { class: "ink" }, "Driving School"), total),
    el("div", { class: "school-cards" }, ...cards),
    back,
  );

  const setStars = (next: LessonStars) => {
    for (const lesson of LESSON_ORDER) rows.get(lesson.id)?.set(next[lesson.id] ?? 0);
    setText(total, totalText(next));
  };

  return { element, setStars };
}
