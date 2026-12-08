import type { MixStore } from "../audio/mix.ts";
import { MAX_DB, MIN_DB } from "../audio/mixFile.ts";
import { el, setText } from "../ui/dom.ts";
import { clampDb, mixGroups, saveMix, type MixRow, type Previews } from "./mixerRows.ts";

const STEP_DB = 0.5;

function rowElement(row: MixRow): { element: HTMLElement; refresh(): void } {
  const range = el("input", {
    type: "range",
    min: MIN_DB,
    max: MAX_DB,
    step: STEP_DB,
    "aria-label": row.label,
  });
  const number = el("input", {
    type: "number",
    min: MIN_DB,
    max: MAX_DB,
    step: STEP_DB,
    "aria-label": `${row.label}, dB`,
  });
  const refresh = (): void => {
    range.value = String(row.level());
    number.value = String(row.level());
  };
  range.addEventListener("input", () => row.setLevel(range.valueAsNumber));
  number.addEventListener("change", () => {
    const db = clampDb(number.valueAsNumber);
    if (db === undefined) refresh();
    else row.setLevel(db);
  });
  const play = row.preview
    ? el(
        "button",
        { type: "button", class: "dev-mixer__play", "aria-label": `Play ${row.label}` },
        "▶",
      )
    : el("span", { class: "dev-mixer__play" });
  if (row.preview) play.addEventListener("click", row.preview);
  refresh();
  return {
    element: el("div", { class: "dev-mixer__row" }, el("span", {}, row.label), range, number, play),
    refresh,
  };
}

export function audioMixerPanel(store: MixStore, previews: Previews): HTMLElement {
  const status = el("p", { class: "dev-mixer__status", role: "status" });
  const save = el("button", { type: "button" }, "Save");
  const revert = el("button", { type: "button" }, "Revert");
  const rows: ReturnType<typeof rowElement>[] = [];
  const sections = mixGroups(store, previews).map((group) => {
    const built = group.rows.map(rowElement);
    rows.push(...built);
    return el(
      "section",
      { class: "dev-mixer__group" },
      el("h3", {}, group.title),
      ...built.map((row) => row.element),
    );
  });

  store.onChange(() => {
    for (const row of rows) row.refresh();
  });
  save.addEventListener("click", async () => {
    setText(status, "Saving…");
    const outcome = await saveMix(store);
    status.dataset.ok = String(outcome.ok);
    setText(status, outcome.message);
  });
  revert.addEventListener("click", () => {
    store.revert();
    delete status.dataset.ok;
    setText(status, "Back to the saved levels.");
  });

  return el(
    "div",
    { class: "dev-mixer" },
    el("div", { class: "dev-mixer__actions" }, save, revert, status),
    el(
      "p",
      { class: "dev-mixer__note" },
      "Levels in dB from client/src/audio/mix.json. Recorded events: target LUFS before the trim. Synth-only events and buses: gain, 0 = as built.",
    ),
    ...sections,
  );
}
