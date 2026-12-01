import {
  campaignInputSchema,
  campaignPatchSchema,
  MICROS_PER_PENNY,
  type AdSlotKind,
  type CampaignInput,
  type CampaignPatch,
  type CampaignView,
} from "@taxiworld/shared";
import { poundsToPence } from "./money.ts";

export interface FormValues {
  name: string;
  markets: readonly string[];
  startsOn: string;
  endsOn: string;
  budgetPounds: string;
  dailyBudgetPounds: string;
  cpmPounds: string;
  creativeIds: readonly string[];
  status: string;
}

interface Fields {
  name: string;
  markets: readonly string[];
  startsOn: string;
  endsOn: string | null;
  budgetPence: number;
  dailyBudgetPence: number | null;
  cpmPence: number;
  creativeIds: readonly string[];
  status: string;
}

type FieldValue = string | number | null | readonly string[];

const BAD_BUDGET = "Enter the total budget in pounds, such as 500 or 12.50";
const BAD_DAILY = "Enter the daily budget in pounds, such as 20, or leave it empty";
const BAD_CPM = "Enter the CPM in pounds, such as 2.50";
const INVALID = "Campaign is not valid";

export function poundsText(pence: number): string {
  return (pence / 100).toFixed(2);
}

export function titleCase(id: string): string {
  return id.charAt(0).toUpperCase() + id.slice(1);
}

export function kindLabel(kind: AdSlotKind): string {
  return titleCase(kind);
}

function fieldsFrom(values: FormValues): Fields | { error: string } {
  const budgetPence = poundsToPence(values.budgetPounds);
  if (budgetPence === null) return { error: BAD_BUDGET };

  const dailyText = values.dailyBudgetPounds.trim();
  let dailyBudgetPence: number | null = null;
  if (dailyText !== "") {
    dailyBudgetPence = poundsToPence(dailyText);
    if (dailyBudgetPence === null) return { error: BAD_DAILY };
  }

  const cpmPence = poundsToPence(values.cpmPounds);
  if (cpmPence === null) return { error: BAD_CPM };

  return {
    name: values.name.trim(),
    markets: values.markets,
    startsOn: values.startsOn,
    endsOn: values.endsOn === "" ? null : values.endsOn,
    budgetPence,
    dailyBudgetPence,
    cpmPence,
    creativeIds: values.creativeIds,
    status: values.status,
  };
}

export function campaignInputFrom(
  values: FormValues,
): { input: CampaignInput } | { error: string } {
  const fields = fieldsFrom(values);
  if ("error" in fields) return fields;
  const parsed = campaignInputSchema.safeParse(fields);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? INVALID };
  return { input: parsed.data };
}

function fieldsOf(campaign: CampaignView): Fields {
  return {
    name: campaign.name,
    markets: campaign.markets,
    startsOn: campaign.startsOn,
    endsOn: campaign.endsOn,
    budgetPence: Math.round(campaign.budgetMicros / MICROS_PER_PENNY),
    dailyBudgetPence:
      campaign.dailyBudgetMicros === null
        ? null
        : Math.round(campaign.dailyBudgetMicros / MICROS_PER_PENNY),
    cpmPence: campaign.cpmPence,
    creativeIds: campaign.creativeIds,
    status: campaign.status,
  };
}

function sortedJoin(values: readonly string[]): string {
  return [...values].sort().join("\n");
}

function sameField(a: FieldValue, b: FieldValue): boolean {
  if (Array.isArray(a) && Array.isArray(b)) return sortedJoin(a) === sortedJoin(b);
  return a === b;
}

export function campaignPatchFrom(
  original: CampaignView,
  values: FormValues,
): CampaignPatch | null {
  const fields = fieldsFrom(values);
  if ("error" in fields) return null;
  const before = fieldsOf(original);
  const changed: Partial<Record<keyof Fields, FieldValue>> = {};
  for (const key of Object.keys(fields) as (keyof Fields)[]) {
    if (!sameField(fields[key], before[key])) changed[key] = fields[key];
  }
  const parsed = campaignPatchSchema.safeParse(changed);
  return parsed.success ? parsed.data : null;
}
