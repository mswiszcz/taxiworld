import { h } from "../dom.ts";
import type { Page } from "../page.ts";

export const campaignPage: Page = (root) => {
  root.append(h("h1", {}, "Campaign"));
};

export const campaignNewPage: Page = (root) => {
  root.append(h("h1", {}, "New campaign"));
};
