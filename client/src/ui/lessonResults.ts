import { describeScore, type Lesson } from "@taxiworld/shared";
import { saveLine, type LessonSave } from "../game/school.ts";
import { el, setText } from "./dom.ts";
import { renderStarRow } from "./starRow.ts";
import "./school.css";

export interface LessonResult {
  lesson: Lesson;
  score: number | null;
  stars: number;
}

export interface LessonResultsCallbacks {
  retry: () => void;
  next?: () => void;
  back: () => void;
  saveAgain: () => void;
}

export interface LessonResultsView {
  element: HTMLElement;
  setSave: (save: LessonSave) => void;
  focus: () => void;
}

export function renderLessonResults(
  result: LessonResult,
  callbacks: LessonResultsCallbacks,
): LessonResultsView {
  const { lesson } = result;
  const save = el("p", { class: "school-save ink", "aria-live": "polite" });
  const saveAgain = el(
    "button",
    { type: "button", class: "btn btn-link", hidden: true },
    "Try again",
  );
  saveAgain.addEventListener("click", () => callbacks.saveAgain());

  const retry = el("button", { type: "button", class: "btn btn-primary" }, "Retry");
  retry.addEventListener("click", () => callbacks.retry());
  const next = callbacks.next && el("button", { type: "button", class: "btn" }, "Next");
  next?.addEventListener("click", () => callbacks.next?.());
  const back = el("button", { type: "button", class: "btn btn-link" }, "Back to school");
  back.addEventListener("click", () => callbacks.back());

  const element = el(
    "div",
    {
      class: "school-results panel",
      role: "dialog",
      "aria-modal": "true",
      "aria-label": lesson.name,
    },
    el("h2", { class: "ink" }, lesson.name),
    renderStarRow(result.stars).element,
    el("p", { class: "school-score ink" }, describeScore(lesson, result.score)),
    el("div", { class: "school-save-row" }, save, saveAgain),
    el("div", { class: "school-results-actions" }, retry, next, back),
  );

  return {
    element,
    setSave: (state) => {
      setText(save, saveLine(state));
      saveAgain.hidden = state.status !== "failed";
    },
    focus: () => retry.focus(),
  };
}
