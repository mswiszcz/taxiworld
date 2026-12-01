import type {
  AdminAdvertiserView,
  AdminCreativeView,
  CreativeStatus,
  UnsentRefundView,
} from "@taxiworld/shared";
import { errorText, type Api } from "../api.ts";
import { pendingRefunds, refundRequestState } from "../adminActions.ts";
import { field, h } from "../dom.ts";
import { formatMicros, formatPence, poundsToPence } from "../money.ts";
import type { Page, PageContext } from "../page.ts";

const TABS = [
  { id: "review", label: "Review queue" },
  { id: "live", label: "Live" },
  { id: "advertisers", label: "Advertisers" },
] as const;
type TabId = (typeof TABS)[number]["id"];

const DEFAULT_TAB: TabId = "review";

const pending = pendingRefunds(() => window.sessionStorage);

function errorLine(message: string): HTMLElement {
  return h("p", { role: "alert", class: "form-error" }, message);
}

function emptyLine(message: string): HTMLElement {
  return h("p", { class: "pa-empty" }, message);
}

async function runAction(
  controls: HTMLButtonElement[],
  alert: HTMLElement,
  action: () => Promise<void>,
): Promise<boolean> {
  alert.textContent = "";
  controls.forEach((control) => (control.disabled = true));
  try {
    await action();
    return true;
  } catch (failure) {
    alert.textContent = errorText(failure);
    controls.forEach((control) => (control.disabled = false));
    return false;
  }
}

function previewImage(api: Api, creative: AdminCreativeView): HTMLImageElement {
  const image = h("img", {
    alt: `Preview of ${creative.name}`,
    class: "pa-preview",
    loading: "lazy",
  });
  api
    .creativePreview(creative.id)
    .then((blob) => {
      image.src = URL.createObjectURL(blob);
    })
    .catch(() => image.replaceWith(h("p", { class: "pa-empty" }, "Preview unavailable.")));
  return image;
}

function reasonField(label: string, note: HTMLTextAreaElement): HTMLLabelElement {
  return h("label", { class: "field" }, h("span", { class: "field-label" }, label), note);
}

function creativeCard(
  ctx: PageContext,
  creative: AdminCreativeView,
  onRemoved: () => void,
  live: boolean,
): HTMLElement {
  const alert = h("p", { role: "alert", class: "form-error" });
  const preview = previewImage(ctx.api, creative);
  const note = h("textarea", {
    name: "note",
    rows: "2",
    required: true,
    maxlength: "500",
    class: "pa-textarea",
  });
  const submit = h("button", { type: "submit", class: "button" }, live ? "Pull" : "Reject");
  const approve = h("button", { type: "button", class: "button primary" }, "Approve");
  const controls = live ? [submit] : [approve, submit];

  const form = h(
    "form",
    { class: "pa-form" },
    reasonField(live ? "Reason for pulling" : "Reason for rejecting", note),
    alert,
    submit,
  );
  const card = h(
    "article",
    { class: "pa-card pa-creative" },
    preview,
    h("h2", {}, creative.name),
    h("p", { class: "pa-meta" }, `${creative.kind} · ${creative.company} · ${creative.email}`),
    ...(live ? [] : [approve]),
    form,
  );

  const removeCard = (): void => {
    if (preview.src.startsWith("blob:")) URL.revokeObjectURL(preview.src);
    card.remove();
    onRemoved();
  };

  approve.addEventListener("click", () =>
    runAction(controls, alert, async () => {
      await ctx.api.approveCreative(creative.id);
      removeCard();
    }),
  );

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    if (live && !confirm("Pull this creative from every city now?")) return;
    const reason = note.value.trim();
    void runAction(controls, alert, async () => {
      if (live) await ctx.api.pullCreative(creative.id, reason);
      else await ctx.api.rejectCreative(creative.id, reason);
      removeCard();
    });
  });

  return card;
}

function creativeQueue(ctx: PageContext, status: CreativeStatus, live: boolean): HTMLElement {
  const list = h("div", { class: "pa-list" });
  const empty = emptyLine(live ? "No live creatives." : "Nothing to review.");

  const onRemoved = (): void => {
    if (list.children.length === 0) list.append(empty);
  };

  void ctx.api
    .adminCreatives(status)
    .then((creatives) => {
      if (creatives.length === 0) list.append(empty);
      for (const creative of creatives) list.append(creativeCard(ctx, creative, onRemoved, live));
    })
    .catch((failure: unknown) => list.append(errorLine(errorText(failure))));

  return list;
}

function refundForm(ctx: PageContext, advertiser: AdminAdvertiserView): HTMLElement {
  const balance = h("span", { class: "pa-balance-value" }, formatMicros(advertiser.balanceMicros));
  const pounds = h("input", {
    type: "text",
    name: "amount",
    inputmode: "decimal",
    autocomplete: "off",
    required: true,
  });
  const alert = h("p", { role: "alert", class: "form-error" });
  const result = h("p", { role: "status", class: "pa-notice" });
  const submit = h("button", { type: "submit", class: "button" }, "Refund");
  const form = h(
    "form",
    { class: "pa-form" },
    field("Refund amount (£)", pounds),
    alert,
    result,
    submit,
  );

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    result.textContent = "";
    const pence = poundsToPence(pounds.value);
    if (pence === null || pence <= 0) {
      alert.textContent = "Enter an amount in pounds, for example 20.50.";
      return;
    }
    if (
      !confirm(
        `Refund ${formatPence(pence)} to ${advertiser.company}? This sends money back through Stripe and cannot be undone.`,
      )
    )
      return;

    const request = refundRequestState(pending.get(advertiser.id), pence, () =>
      crypto.randomUUID(),
    );
    pending.set(advertiser.id, request);
    const { requestId } = request;
    await runAction([submit], alert, async () => {
      const response = await ctx.api.refund(advertiser.id, pence, requestId);
      pending.finish(advertiser.id, requestId);
      balance.textContent = formatMicros(response.balanceMicros);
      result.textContent = `Refunded ${formatPence(response.refundedPence)}.`;
    });
  });

  return h(
    "li",
    { class: "pa-card" },
    h("h2", {}, advertiser.company),
    h(
      "p",
      { class: "pa-meta" },
      `${advertiser.email} · joined ${new Date(advertiser.createdAt).toLocaleDateString("en-GB")}`,
    ),
    h("p", { class: "pa-meta" }, "Balance ", balance),
    form,
  );
}

function unsentRefundRow(
  ctx: PageContext,
  refund: UnsentRefundView,
  onFinished: () => void,
): HTMLElement {
  const alert = h("p", { role: "alert", class: "form-error" });
  const retry = h("button", { type: "button", class: "button" }, "Retry");
  const row = h(
    "li",
    { class: "pa-card" },
    h("h3", {}, refund.company),
    h(
      "p",
      { class: "pa-meta" },
      `${formatPence(refund.amountPence)} refund, ${formatPence(refund.unsentPence)} not yet sent · request ${refund.requestId}`,
    ),
    alert,
    retry,
  );

  retry.addEventListener("click", () => {
    if (
      !confirm(
        `Retry the ${formatPence(refund.amountPence)} refund to ${refund.company}? Only the parts not yet sent go through Stripe.`,
      )
    )
      return;
    void runAction([retry], alert, async () => {
      await ctx.api.refund(refund.advertiserId, refund.amountPence, refund.requestId);
      pending.finish(refund.advertiserId, refund.requestId);
      row.remove();
      onFinished();
    });
  });

  return row;
}

function unsentRefundList(ctx: PageContext): HTMLElement {
  const list = h("ul", { class: "pa-list pa-plain" });
  const empty = emptyLine("No unfinished refunds.");
  const onFinished = (): void => {
    if (list.children.length === 0) list.replaceWith(empty);
  };

  void ctx.api
    .unsentRefunds()
    .then((refunds) => {
      if (refunds.length === 0) list.replaceWith(empty);
      else list.append(...refunds.map((refund) => unsentRefundRow(ctx, refund, onFinished)));
    })
    .catch((failure: unknown) => list.replaceWith(errorLine(errorText(failure))));

  return h("section", { class: "pa-section" }, h("h2", {}, "Unfinished refunds"), list);
}

function advertiserList(ctx: PageContext): HTMLElement {
  const list = h("ul", { class: "pa-list pa-plain" });
  void ctx.api
    .adminAdvertisers()
    .then((advertisers) => {
      if (advertisers.length === 0) list.replaceWith(emptyLine("No advertisers yet."));
      else list.append(...advertisers.map((advertiser) => refundForm(ctx, advertiser)));
    })
    .catch((failure: unknown) => list.replaceWith(errorLine(errorText(failure))));
  return list;
}

function tabPanel(ctx: PageContext, tab: TabId): HTMLElement {
  if (tab === "review") return creativeQueue(ctx, "pending", false);
  if (tab === "live") return creativeQueue(ctx, "approved", true);
  return h("div", {}, unsentRefundList(ctx), advertiserList(ctx));
}

export const adminPage: Page = (root, ctx) => {
  if (ctx.me?.admin !== true) {
    root.append(h("p", {}, "Admins only."));
    return;
  }

  const panel = h("section", { class: "pa-section" });
  const buttons = new Map<TabId, HTMLButtonElement>();
  const show = (tab: TabId): void => {
    for (const [id, button] of buttons) button.setAttribute("aria-pressed", String(id === tab));
    panel.replaceChildren(tabPanel(ctx, tab));
  };

  for (const tab of TABS) {
    const button = h("button", { type: "button", class: "button ghost" }, tab.label);
    button.addEventListener("click", () => show(tab.id));
    buttons.set(tab.id, button);
  }

  root.append(
    h("h1", {}, "Admin"),
    h(
      "div",
      { class: "pa-tabs", role: "group", "aria-label": "Admin sections" },
      ...buttons.values(),
    ),
    panel,
  );
  show(DEFAULT_TAB);
};
