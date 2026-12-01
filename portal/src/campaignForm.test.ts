import type { CampaignView } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { campaignInputFrom, campaignPatchFrom, type FormValues } from "./campaignForm.ts";

function formValues(overrides: Partial<FormValues> = {}): FormValues {
  return {
    name: "Spring push",
    markets: ["london"],
    startsOn: "2027-01-01",
    endsOn: "2027-01-31",
    budgetPounds: "500",
    dailyBudgetPounds: "20",
    cpmPounds: "2.50",
    creativeIds: ["creative-a", "creative-b"],
    status: "active",
    ...overrides,
  };
}

function campaignView(overrides: Partial<CampaignView> = {}): CampaignView {
  return {
    id: "3f9d2c1e-8a7b-4c6d-9e5f-1a2b3c4d5e6f",
    name: "Spring push",
    markets: ["london"],
    startsOn: "2027-01-01",
    endsOn: "2027-01-31",
    budgetMicros: 500_000_000,
    dailyBudgetMicros: 20_000_000,
    cpmPence: 250,
    spentMicros: 0,
    status: "active",
    creativeIds: ["creative-a", "creative-b"],
    createdAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

describe("when building campaign input from a valid form", () => {
  it("converts pounds to pence", () => {
    expect(campaignInputFrom(formValues())).toEqual({
      input: {
        name: "Spring push",
        markets: ["london"],
        startsOn: "2027-01-01",
        endsOn: "2027-01-31",
        budgetPence: 50_000,
        dailyBudgetPence: 2_000,
        cpmPence: 250,
        creativeIds: ["creative-a", "creative-b"],
        status: "active",
      },
    });
  });

  it("nulls the daily budget when left empty", () => {
    const result = campaignInputFrom(formValues({ dailyBudgetPounds: "" }));
    expect(result).toMatchObject({ input: { dailyBudgetPence: null } });
  });

  it("nulls the end date when left empty", () => {
    const result = campaignInputFrom(formValues({ endsOn: "" }));
    expect(result).toMatchObject({ input: { endsOn: null } });
  });
});

describe("when building campaign input from an invalid form", () => {
  it("rejects a budget that is not pounds", () => {
    expect(campaignInputFrom(formValues({ budgetPounds: "£5" }))).toEqual({
      error: "Enter the total budget in pounds, such as 500 or 12.50",
    });
  });

  it("rejects a daily budget not in pounds", () => {
    expect(campaignInputFrom(formValues({ dailyBudgetPounds: "ten" }))).toEqual({
      error: "Enter the daily budget in pounds, such as 20, or leave it empty",
    });
  });

  it("rejects a CPM that is not pounds", () => {
    expect(campaignInputFrom(formValues({ cpmPounds: "" }))).toEqual({
      error: "Enter the CPM in pounds, such as 2.50",
    });
  });

  it("reports end date before start", () => {
    expect(campaignInputFrom(formValues({ startsOn: "2027-02-01", endsOn: "2027-01-31" }))).toEqual(
      { error: "End date must not be before start date" },
    );
  });

  it("reports a CPM below the floor", () => {
    expect(campaignInputFrom(formValues({ cpmPounds: "1.99" }))).toHaveProperty("error");
  });

  it("reports a campaign without creatives", () => {
    expect(campaignInputFrom(formValues({ creativeIds: [] }))).toEqual({
      error: "Pick at least one creative",
    });
  });
});

describe("when building a patch from an unchanged form", () => {
  it("returns null", () => {
    expect(campaignPatchFrom(campaignView(), formValues())).toBeNull();
  });

  it("ignores the order of creatives", () => {
    const values = formValues({ creativeIds: ["creative-b", "creative-a"] });
    expect(campaignPatchFrom(campaignView(), values)).toBeNull();
  });
});

describe("when building a patch from a changed form", () => {
  it("sends only the changed fields", () => {
    const values = formValues({ name: "Summer push", budgetPounds: "750" });
    expect(campaignPatchFrom(campaignView(), values)).toEqual({
      name: "Summer push",
      budgetPence: 75_000,
    });
  });

  it("sends creatives when one is swapped", () => {
    const values = formValues({ creativeIds: ["creative-a", "creative-c"] });
    expect(campaignPatchFrom(campaignView(), values)).toEqual({
      creativeIds: ["creative-a", "creative-c"],
    });
  });

  it("nulls the end date when cleared", () => {
    expect(campaignPatchFrom(campaignView(), formValues({ endsOn: "" }))).toEqual({
      endsOn: null,
    });
  });

  it("nulls the daily budget when cleared", () => {
    expect(campaignPatchFrom(campaignView(), formValues({ dailyBudgetPounds: "" }))).toEqual({
      dailyBudgetPence: null,
    });
  });

  it("returns null when form is unreadable", () => {
    expect(campaignPatchFrom(campaignView(), formValues({ cpmPounds: "x" }))).toBeNull();
  });
});
