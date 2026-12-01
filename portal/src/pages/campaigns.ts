import { h } from "../dom.ts";
import type { Page } from "../page.ts";

export const campaignsPage: Page = (root) => {
  root.append(h("h1", {}, "Campaigns"));
};
