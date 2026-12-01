import { AD_MAX_TOPUP_PENCE, AD_MIN_TOPUP_PENCE, type LedgerEntryView } from "@taxiworld/shared";
import { ApiError, errorText } from "../api.ts";
import { field, h } from "../dom.ts";
import { ledgerLabel } from "../adminActions.ts";
import { formatMicros, formatPence, poundsToPence } from "../money.ts";
import type { Page, PageContext } from "../page.ts";

const PAID_DELAY_MS = 3_000;
const PAYMENTS_OFF_TEXT = "Payments are not available yet.";
const PAID_TEXT = "Payment received. Your balance updates as soon as Stripe confirms it.";

function paidFlag(): boolean {
  const query = location.hash.split("?")[1] ?? "";
  return new URLSearchParams(query).get("paid") === "1";
}

function signedAmount(micros: number): string {
  return micros > 0 ? `+${formatMicros(micros)}` : formatMicros(micros);
}

function ledgerTable(entries: LedgerEntryView[]): HTMLElement {
  if (entries.length === 0) return h("p", { class: "pa-empty" }, "No transactions yet.");

  return h(
    "div",
    { class: "pa-scroll" },
    h(
      "table",
      { class: "pa-table" },
      h(
        "thead",
        {},
        h(
          "tr",
          {},
          h("th", { scope: "col" }, "Date"),
          h("th", { scope: "col" }, "Reason"),
          h("th", { scope: "col" }, "Amount"),
        ),
      ),
      h(
        "tbody",
        {},
        ...entries.map((entry) =>
          h(
            "tr",
            {},
            h("td", {}, new Date(entry.at).toLocaleDateString("en-GB")),
            h("td", {}, ledgerLabel(entry.reason)),
            h("td", { class: "pa-amount" }, signedAmount(entry.deltaMicros)),
          ),
        ),
      ),
    ),
  );
}

export const billingPage: Page = (root, ctx) => {
  const balance = h("strong", { class: "pa-balance-value" }, "");
  const ledgerArea = h("div", {});
  const notice = h("p", { role: "status", class: "pa-notice" }, paidFlag() ? PAID_TEXT : "");

  const pounds = h("input", {
    type: "text",
    name: "amount",
    inputmode: "decimal",
    autocomplete: "off",
    required: true,
    "aria-describedby": "pa-topup-hint",
  });
  const hint = h(
    "p",
    { id: "pa-topup-hint", class: "pa-hint" },
    `Between ${formatPence(AD_MIN_TOPUP_PENCE)} and ${formatPence(AD_MAX_TOPUP_PENCE)}.`,
  );
  const error = h("p", { role: "alert", class: "form-error" });
  const submit = h("button", { type: "submit", class: "button primary" }, "Add funds");
  const topup = h(
    "form",
    { class: "pa-card auth-form" },
    h("h2", {}, "Add funds"),
    field("Amount (£)", pounds),
    hint,
    error,
    submit,
  );

  topup.addEventListener("submit", async (event) => {
    event.preventDefault();
    error.textContent = "";
    const pence = poundsToPence(pounds.value);
    if (pence === null || pence < AD_MIN_TOPUP_PENCE || pence > AD_MAX_TOPUP_PENCE) {
      error.textContent = `Enter an amount between ${formatPence(AD_MIN_TOPUP_PENCE)} and ${formatPence(AD_MAX_TOPUP_PENCE)}.`;
      return;
    }
    submit.disabled = true;
    try {
      const { url } = await ctx.api.checkout(pence);
      window.location.assign(url);
    } catch (failure) {
      error.textContent =
        failure instanceof ApiError && failure.status === 503
          ? PAYMENTS_OFF_TEXT
          : errorText(failure);
      submit.disabled = false;
    }
  });

  root.append(
    h("h1", {}, "Billing"),
    notice,
    h("section", { class: "pa-card" }, h("h2", {}, "Balance"), balance),
    topup,
    h("section", { class: "pa-section" }, h("h2", {}, "Ledger"), ledgerArea),
  );

  void loadBalance(ctx, balance);
  void loadLedger(ctx, ledgerArea);
  if (paidFlag()) setTimeout(() => void loadBalance(ctx, balance), PAID_DELAY_MS);
};

async function loadBalance(ctx: PageContext, balance: HTMLElement): Promise<void> {
  const me = await ctx.refreshMe();
  balance.textContent = me ? formatMicros(me.balanceMicros) : "Balance unavailable";
}

async function loadLedger(ctx: PageContext, area: HTMLElement): Promise<void> {
  try {
    area.replaceChildren(ledgerTable(await ctx.api.ledger()));
  } catch (failure) {
    area.replaceChildren(h("p", { role: "alert", class: "form-error" }, errorText(failure)));
  }
}
