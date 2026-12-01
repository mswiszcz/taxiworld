import {
  AD_ERRORS,
  AD_FACES,
  AD_SLOT_KINDS,
  type AdSlotKind,
  type CreativeStatus,
  type CreativeView,
} from "@taxiworld/shared";
import { errorText, type Api } from "../api.ts";
import { kindLabel } from "../campaignForm.ts";
import { field, h } from "../dom.ts";
import type { Page } from "../page.ts";

const EMPTY_TEXT = "No creatives yet. Upload one to start a campaign.";
const STATUS_LABELS: Record<CreativeStatus, string> = {
  pending: "Pending review",
  approved: "Approved",
  rejected: "Rejected",
  pulled: "Pulled",
};
const NOTE_STATUSES: readonly CreativeStatus[] = ["rejected", "pulled"];

export const creativesPage: Page = (root, ctx) => {
  const list = h("div", { class: "pc-cards" });
  const reload = () => void showCreatives(list, ctx.api);
  root.append(h("h1", {}, "Creatives"), uploadForm(ctx.api, reload), list);
  reload();
};

async function showCreatives(list: HTMLElement, api: Api): Promise<void> {
  try {
    const creatives = await api.creatives();
    const nodes =
      creatives.length === 0
        ? [h("p", { class: "auth-switch" }, EMPTY_TEXT)]
        : creatives.map((creative) => creativeCard(api, creative));
    list.replaceChildren(...nodes);
  } catch (failure) {
    list.replaceChildren(h("p", { role: "alert", class: "form-error" }, errorText(failure)));
  }
}

function kindOption(kind: AdSlotKind): string {
  const face = AD_FACES[kind];
  const [width, height] = face.pixels;
  return `${kindLabel(kind)}: ${width}×${height} px, ${face.width} m × ${face.height} m`;
}

function uploadForm(api: Api, onUploaded: () => void): HTMLFormElement {
  const name = h("input", { type: "text", name: "name", required: true, maxlength: "80" });
  const kind = h(
    "select",
    { name: "kind", class: "pc-select" },
    ...AD_SLOT_KINDS.map((option) => h("option", { value: option }, kindOption(option))),
  );
  const file = h("input", { type: "file", name: "file", accept: "image/png", required: true });
  const error = h("p", { role: "alert", class: "form-error" });
  const submit = h("button", { type: "submit", class: "button primary" }, "Upload creative");
  const form = h(
    "form",
    { class: "auth-form pc-form" },
    field("Name", name),
    h("label", { class: "field" }, h("span", { class: "field-label" }, "Kind"), kind),
    h("label", { class: "field" }, h("span", { class: "field-label" }, "PNG file"), file),
    error,
    submit,
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    const picked = file.files?.[0];
    const chosen = AD_SLOT_KINDS.find((option) => option === kind.value);
    if (picked === undefined || chosen === undefined) {
      error.textContent = "Choose a PNG file to upload";
      return;
    }
    submit.disabled = true;
    try {
      const problem = await sizeProblem(picked, chosen);
      if (problem !== null) {
        error.textContent = problem;
        return;
      }
      await api.uploadCreative(chosen, name.value, picked);
      form.reset();
      onUploaded();
    } catch (failure) {
      error.textContent = errorText(failure);
    } finally {
      submit.disabled = false;
    }
  });

  return form;
}

async function sizeProblem(file: File, kind: AdSlotKind): Promise<string | null> {
  if (file.type !== "image/png") return AD_ERRORS.notPng;
  const size = await pngSize(file);
  if (size === null) return AD_ERRORS.notPng;
  const [width, height] = AD_FACES[kind].pixels;
  if (size.width === width && size.height === height) return null;
  return AD_ERRORS.wrongSize
    .replace("{width}", String(width))
    .replace("{height}", String(height))
    .replace("{kind}", kind);
}

async function pngSize(file: Blob): Promise<{ width: number; height: number } | null> {
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    return { width: image.naturalWidth, height: image.naturalHeight };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url);
  }
}

function creativeCard(api: Api, creative: CreativeView): HTMLElement {
  const thumb = h("img", { class: "pc-thumb", alt: `Preview of ${creative.name}` });
  void attachPreview(api, creative.id, thumb);
  const showNote = NOTE_STATUSES.includes(creative.status) && creative.reviewNote !== null;
  return h(
    "article",
    { class: "pc-card" },
    thumb,
    h(
      "div",
      { class: "pc-card-body" },
      h("h2", {}, creative.name),
      h(
        "div",
        { class: "pc-meta" },
        h("span", {}, kindLabel(creative.kind)),
        h(
          "span",
          { class: `pc-badge pc-badge-${creative.status}` },
          STATUS_LABELS[creative.status],
        ),
      ),
      showNote ? h("p", { class: "pc-note" }, `Reviewer note: ${creative.reviewNote ?? ""}`) : null,
    ),
  );
}

async function attachPreview(api: Api, id: string, image: HTMLImageElement): Promise<void> {
  try {
    const url = URL.createObjectURL(await api.creativePreview(id));
    const release = () => URL.revokeObjectURL(url);
    image.addEventListener("load", release, { once: true });
    image.addEventListener("error", release, { once: true });
    image.src = url;
  } catch {
    image.alt = "Preview unavailable";
  }
}
