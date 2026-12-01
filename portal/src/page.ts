import type { AdvertiserView } from "@taxiworld/shared";
import type { Api } from "./api.ts";
import type { Route } from "./router.ts";

export interface PageContext {
  api: Api;
  me: AdvertiserView | null;
  navigate(hash: string): void;
  refreshMe(): Promise<AdvertiserView | null>;
}

export type Page = (root: HTMLElement, ctx: PageContext, route: Route) => void | Promise<void>;
