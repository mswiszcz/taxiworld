import type { CampaignView } from "@taxiworld/shared";
import { errorText } from "../api.ts";
import { titleCase } from "../campaignForm.ts";
import { h } from "../dom.ts";
import { formatMicros, formatPence } from "../money.ts";
import type { Page } from "../page.ts";

const EMPTY_TEXT = "No campaigns yet. Create one to start showing ads.";
const ALL_MARKETS = "All markets";

export const campaignsPage: Page = async (root, ctx) => {
  root.append(
    h(
      "div",
      { class: "pc-heading" },
      h("h1", {}, "Campaigns"),
      h("a", { href: "#/campaigns/new", class: "button primary" }, "New campaign"),
    ),
  );
  try {
    const campaigns = await ctx.api.campaigns();
    if (campaigns.length === 0) root.append(h("p", { class: "auth-switch" }, EMPTY_TEXT));
    else root.append(h("ul", { class: "pc-list" }, ...campaigns.map(campaignItem)));
  } catch (failure) {
    root.append(h("p", { role: "alert", class: "form-error" }, errorText(failure)));
  }
};

function campaignItem(campaign: CampaignView): HTMLElement {
  const markets =
    campaign.markets.length === 0 ? ALL_MARKETS : campaign.markets.map(titleCase).join(", ");
  const dates = `${campaign.startsOn} to ${campaign.endsOn ?? "open-ended"}`;
  return h(
    "li",
    { class: "pc-card pc-card-wide" },
    h("h2", {}, h("a", { href: `#/campaigns/${campaign.id}` }, campaign.name)),
    h(
      "dl",
      { class: "pc-facts" },
      fact("Status", titleCase(campaign.status)),
      fact("CPM", formatPence(campaign.cpmPence)),
      fact(
        "Spent / budget",
        `${formatMicros(campaign.spentMicros)} / ${formatMicros(campaign.budgetMicros)}`,
      ),
      fact("Markets", markets),
      fact("Dates", dates),
    ),
  );
}

function fact(label: string, value: string): HTMLElement {
  return h(
    "div",
    { class: "pc-meta" },
    h("dt", { class: "field-label" }, label),
    h("dd", {}, value),
  );
}
