import { h } from "../dom.ts";
import type { Page } from "../page.ts";

export const termsPage: Page = (root) => {
  root.append(
    h(
      "article",
      { class: "prose" },
      h("h1", {}, "Advertiser terms"),
      h(
        "p",
        {},
        "Every creative is reviewed by Taxiworld before it can appear in the game. Nothing goes live until it is approved.",
      ),
      h("h2", {}, "Content policy"),
      h("p", {}, "The following are not allowed in any creative:"),
      h(
        "ul",
        {},
        h("li", {}, "gambling"),
        h("li", {}, "alcohol"),
        h("li", {}, "tobacco and vaping"),
        h("li", {}, "adult content"),
        h("li", {}, "political content"),
        h("li", {}, "weapons"),
        h("li", {}, "anything aimed at children"),
      ),
      h("h2", {}, "Payment"),
      h(
        "p",
        {},
        "Advertising is prepaid at a cost per thousand impressions (CPM). Your balance can be refunded on request.",
      ),
      h("h2", {}, "Impressions"),
      h(
        "p",
        {},
        "The server counts impressions according to the published methodology. Its counts are the figures we bill on.",
      ),
      h(
        "p",
        {},
        h("a", { href: "#/signup" }, "Back to sign up"),
        " · ",
        h("a", { href: "#/login" }, "Log in"),
      ),
    ),
  );
};
