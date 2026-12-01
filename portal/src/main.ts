import type { AdvertiserView } from "@taxiworld/shared";
import { createApi, errorText, localTokenStore } from "./api.ts";
import { h } from "./dom.ts";
import { formatMicros } from "./money.ts";
import type { Page, PageContext } from "./page.ts";
import { isPublicRoute, parseRoute, type Route } from "./router.ts";
import { adminPage } from "./pages/admin.ts";
import { billingPage } from "./pages/billing.ts";
import { campaignNewPage, campaignPage } from "./pages/campaign.ts";
import { campaignsPage } from "./pages/campaigns.ts";
import { creativesPage } from "./pages/creatives.ts";
import { loginPage } from "./pages/login.ts";
import { signupPage } from "./pages/signup.ts";
import { termsPage } from "./pages/terms.ts";

const PAGES: Record<Exclude<Route["page"], "notFound">, Page> = {
  login: loginPage,
  signup: signupPage,
  terms: termsPage,
  creatives: creativesPage,
  campaigns: campaignsPage,
  campaignNew: campaignNewPage,
  campaign: campaignPage,
  billing: billingPage,
  admin: adminPage,
};

const NAV_ITEMS: { hash: string; label: string; page: Route["page"] }[] = [
  { hash: "#/creatives", label: "Creatives", page: "creatives" },
  { hash: "#/campaigns", label: "Campaigns", page: "campaigns" },
  { hash: "#/billing", label: "Billing", page: "billing" },
  { hash: "#/admin", label: "Admin", page: "admin" },
];

const app = document.getElementById("app") ?? document.body.appendChild(h("div", { id: "app" }));

const api = createApi(
  fetch,
  localTokenStore(() => window.localStorage),
);
let me: AdvertiserView | null = null;
let renderId = 0;
let balanceLabel: HTMLElement | null = null;

function navigate(hash: string): void {
  location.hash = hash;
}

async function refreshMe(): Promise<AdvertiserView | null> {
  me = await api.me().catch(() => null);
  if (me && balanceLabel) balanceLabel.textContent = formatMicros(me.balanceMicros);
  return me;
}

function logOut(): void {
  void api.logout().catch(() => undefined);
  me = null;
  navigate("#/login");
  void render();
}

function navItem(item: (typeof NAV_ITEMS)[number], route: Route): HTMLAnchorElement {
  const current = route.page === item.page ? "page" : undefined;
  return h("a", { href: item.hash, class: "nav-link", "aria-current": current }, item.label);
}

function topbar(route: Route): HTMLElement {
  const brand = h("a", { href: "#/creatives", class: "brand" }, "Taxiworld Ads");
  balanceLabel = null;
  if (me === null) return h("header", { class: "topbar" }, brand);

  const logout = h("button", { type: "button", class: "button ghost" }, "Log out");
  logout.addEventListener("click", logOut);
  const navItems = NAV_ITEMS.filter((item) => item.page !== "admin" || me?.admin === true);

  return h(
    "header",
    { class: "topbar" },
    brand,
    h(
      "nav",
      { class: "nav", "aria-label": "Main" },
      ...navItems.map((item) => navItem(item, route)),
    ),
    (balanceLabel = h("span", { class: "balance" }, formatMicros(me.balanceMicros))),
    logout,
  );
}

function redirectTarget(route: Route): string | null {
  if (me === null) return isPublicRoute(route) ? null : "#/login";
  if (route.page === "login" || route.page === "signup") return "#/creatives";
  if (route.page === "admin" && me.admin !== true) return "#/creatives";
  return null;
}

function context(): PageContext {
  return { api, me, navigate, refreshMe };
}

async function render(): Promise<void> {
  const id = ++renderId;
  const route = parseRoute(location.hash);
  const target = redirectTarget(route);
  if (target !== null) {
    navigate(target);
    return;
  }

  const outlet = h("main", { class: "outlet" });
  app.replaceChildren(topbar(route), outlet);
  try {
    if (route.page === "notFound") outlet.append(h("h1", {}, "Page not found"));
    else await PAGES[route.page](outlet, context(), route);
  } catch (error) {
    if (id === renderId)
      outlet.replaceChildren(h("p", { role: "alert", class: "form-error" }, errorText(error)));
  }
}

window.addEventListener("hashchange", () => void render());

void refreshMe().then(render);
