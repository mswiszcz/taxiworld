import { SCHOOL } from "@taxiworld/shared";
import { el } from "./dom.ts";
import "./school.css";

export interface StarRow {
  element: HTMLElement;
  set: (stars: number) => void;
}

export function renderStarRow(stars: number): StarRow {
  const items = Array.from({ length: SCHOOL.maxStars }, () =>
    el("span", { class: "school-star" }, "★"),
  );
  const element = el("div", { class: "school-stars", role: "img" }, ...items);
  const set = (count: number) => {
    items.forEach((item, index) => item.classList.toggle("is-on", index < count));
    element.setAttribute("aria-label", `${count} of ${SCHOOL.maxStars} stars`);
  };
  set(stars);
  return { element, set };
}
