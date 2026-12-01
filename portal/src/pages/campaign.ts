import {
  AD_ERRORS,
  AD_FLOOR_CPM_PENCE,
  AD_SLOT_KINDS,
  CAMPAIGN_STATUSES,
  MICROS_PER_PENNY,
  PUBLIC_CITIES,
  type CampaignView,
  type CreativeView,
  type ReportRow,
} from "@taxiworld/shared";
import { errorText, type Api } from "../api.ts";
import {
  campaignInputFrom,
  campaignPatchFrom,
  kindLabel,
  poundsText,
  titleCase,
  type FormValues,
} from "../campaignForm.ts";
import { field, h } from "../dom.ts";
import { formatMicros, formatPence } from "../money.ts";
import type { Page, PageContext } from "../page.ts";

const NO_CHANGES = "No changes to save.";
const SAVED = "Saved.";
const REPORT_NOTE =
  "An impression is counted by the server when a player on a shift sees the ad for at least one second: within view distance, in front of the ad, heading towards it, with no building in between. Each player counts once per ad every 5 minutes, and bots never count.";
const NO_CREATIVES = "Upload a creative first on the Creatives page.";
const NO_ROWS = "No impressions yet.";

export const campaignNewPage: Page = async (root, ctx) => {
  root.append(h("h1", {}, "New campaign"));
  const creatives = await ctx.api.creatives();
  root.append(campaignForm(ctx, creatives, null));
};

export const campaignPage: Page = async (root, ctx, route) => {
  if (route.page !== "campaign") return;
  const [creatives, campaign, rows] = await Promise.all([
    ctx.api.creatives(),
    loadCampaign(ctx.api, route.id),
    ctx.api.campaignReport(route.id),
  ]);
  root.append(
    h("h1", {}, campaign.name),
    campaignForm(ctx, creatives, campaign),
    reportSection(rows),
  );
};

async function loadCampaign(api: Api, id: string): Promise<CampaignView> {
  const campaign = (await api.campaigns()).find((candidate) => candidate.id === id);
  if (campaign === undefined) throw new Error(AD_ERRORS.notFound);
  return campaign;
}

function texts(data: FormData, key: string): string[] {
  return data.getAll(key).filter((value): value is string => typeof value === "string");
}

function text(data: FormData, key: string): string {
  return texts(data, key)[0] ?? "";
}

function readValues(form: HTMLFormElement): FormValues {
  const data = new FormData(form);
  return {
    name: text(data, "name"),
    markets: texts(data, "markets"),
    startsOn: text(data, "startsOn"),
    endsOn: text(data, "endsOn"),
    budgetPounds: text(data, "budgetPounds"),
    dailyBudgetPounds: text(data, "dailyBudgetPounds"),
    cpmPounds: text(data, "cpmPounds"),
    creativeIds: texts(data, "creativeIds"),
    status: text(data, "status"),
  };
}

function poundsFromMicros(micros: number | null | undefined): string {
  return micros === null || micros === undefined
    ? ""
    : poundsText(Math.round(micros / MICROS_PER_PENNY));
}

function control(type: string, name: string, value: string, required = true): HTMLInputElement {
  return h("input", { type, name, value, required });
}

function checkboxGroup(
  legend: string,
  name: string,
  options: readonly { value: string; label: string }[],
  selected: readonly string[],
): HTMLFieldSetElement {
  return h(
    "fieldset",
    { class: "pc-group" },
    h("legend", {}, legend),
    ...options.map((option) =>
      h(
        "label",
        { class: "check pc-check" },
        h("input", {
          type: "checkbox",
          name,
          value: option.value,
          checked: selected.includes(option.value),
        }),
        option.label,
      ),
    ),
  );
}

function creativeGroups(
  creatives: readonly CreativeView[],
  selected: readonly string[],
): HTMLElement[] {
  return AD_SLOT_KINDS.flatMap((kind) => {
    const options = creatives
      .filter((creative) => creative.kind === kind)
      .map((creative) => ({
        value: creative.id,
        label: `${creative.name} (${titleCase(creative.status)})`,
      }));
    return options.length === 0
      ? []
      : [checkboxGroup(kindLabel(kind), "creativeIds", options, selected)];
  });
}

function campaignForm(
  ctx: PageContext,
  creatives: readonly CreativeView[],
  campaign: CampaignView | null,
): HTMLFormElement {
  let current = campaign;
  const error = h("p", { role: "alert", class: "form-error" });
  const notice = h("p", { role: "status", class: "pc-status" });
  const submit = h(
    "button",
    { type: "submit", class: "button primary" },
    campaign === null ? "Create campaign" : "Save changes",
  );
  const marketOptions = PUBLIC_CITIES.map((city) => ({ value: city, label: titleCase(city) }));
  const statusSelect = h(
    "select",
    { name: "status", class: "pc-select" },
    ...CAMPAIGN_STATUSES.map((option) =>
      h(
        "option",
        { value: option, selected: option === (campaign?.status ?? "active") },
        titleCase(option),
      ),
    ),
  );

  const form = h(
    "form",
    { class: "auth-form pc-form" },
    field("Name", control("text", "name", campaign?.name ?? "")),
    checkboxGroup("Markets", "markets", marketOptions, campaign?.markets ?? []),
    h("p", { class: "pc-hint" }, "No market ticked means every market."),
    field("Starts on", control("date", "startsOn", campaign?.startsOn ?? "")),
    field("Ends on (optional)", control("date", "endsOn", campaign?.endsOn ?? "", false)),
    field(
      "Total budget (£)",
      control("text", "budgetPounds", poundsFromMicros(campaign?.budgetMicros)),
    ),
    field(
      "Daily budget (£, optional)",
      control("text", "dailyBudgetPounds", poundsFromMicros(campaign?.dailyBudgetMicros), false),
    ),
    field(
      `CPM (£ per 1,000 impressions, minimum ${formatPence(AD_FLOOR_CPM_PENCE)})`,
      control("text", "cpmPounds", campaign === null ? "" : poundsText(campaign.cpmPence)),
    ),
    h(
      "div",
      { role: "group", "aria-label": "Creatives", class: "pc-groups" },
      ...(creatives.length === 0
        ? [h("p", { class: "pc-hint" }, NO_CREATIVES)]
        : creativeGroups(creatives, campaign?.creativeIds ?? [])),
    ),
    h("label", { class: "field" }, h("span", { class: "field-label" }, "Status"), statusSelect),
    error,
    notice,
    submit,
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    notice.textContent = "";
    const values = readValues(form);
    const checked = campaignInputFrom(values);
    if ("error" in checked) {
      error.textContent = checked.error;
      return;
    }
    submit.disabled = true;
    try {
      if (current === null) {
        const created = await ctx.api.createCampaign(checked.input);
        ctx.navigate(`#/campaigns/${created.id}`);
        return;
      }
      const patch = campaignPatchFrom(current, values);
      if (patch === null) {
        notice.textContent = NO_CHANGES;
        return;
      }
      current = await ctx.api.updateCampaign(current.id, patch);
      notice.textContent = SAVED;
    } catch (failure) {
      error.textContent = errorText(failure);
    } finally {
      submit.disabled = false;
    }
  });

  return form;
}

function reportSection(rows: readonly ReportRow[]): HTMLElement {
  const impressions = rows.reduce((sum, row) => sum + row.impressions, 0);
  const costMicros = rows.reduce((sum, row) => sum + row.costMicros, 0);
  const bodyRows =
    rows.length === 0
      ? [h("tr", {}, h("td", { colspan: "4" }, NO_ROWS))]
      : rows.map((row) =>
          h(
            "tr",
            {},
            h("td", {}, row.day),
            h("td", {}, titleCase(row.market)),
            h("td", {}, String(row.impressions)),
            h("td", {}, formatMicros(row.costMicros)),
          ),
        );
  return h(
    "section",
    { class: "pc-report" },
    h("h2", {}, "Report"),
    h("p", { class: "pc-hint" }, REPORT_NOTE),
    h(
      "div",
      { class: "pc-table-wrap" },
      h(
        "table",
        { class: "pc-table" },
        h(
          "thead",
          {},
          h(
            "tr",
            {},
            h("th", { scope: "col" }, "Day"),
            h("th", { scope: "col" }, "Market"),
            h("th", { scope: "col" }, "Impressions"),
            h("th", { scope: "col" }, "Cost"),
          ),
        ),
        h("tbody", {}, ...bodyRows),
        h(
          "tfoot",
          {},
          h(
            "tr",
            {},
            h("th", { scope: "row", colspan: "2" }, "Total"),
            h("td", {}, String(impressions)),
            h("td", {}, formatMicros(costMicros)),
          ),
        ),
      ),
    ),
  );
}
