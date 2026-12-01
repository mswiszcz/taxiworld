export type Route =
  | {
      page:
        | "login"
        | "signup"
        | "terms"
        | "creatives"
        | "campaigns"
        | "campaignNew"
        | "billing"
        | "admin";
    }
  | { page: "campaign"; id: string }
  | { page: "notFound" };

export const PUBLIC_PAGES = ["login", "signup", "terms"] as const;

export function isPublicRoute(route: Route): boolean {
  return PUBLIC_PAGES.some((page) => page === route.page);
}

const SIMPLE_PAGES = [
  "login",
  "signup",
  "terms",
  "creatives",
  "campaigns",
  "billing",
  "admin",
] as const;
const NOT_FOUND: Route = { page: "notFound" };

export function parseRoute(hash: string): Route {
  const path = hash.replace(/^#/, "").split("?", 1)[0] ?? "";
  const segments = path.split("/").filter((segment) => segment.length > 0);
  const [head, tail, extra] = segments;

  if (extra !== undefined) return NOT_FOUND;
  if (head === undefined) return { page: "creatives" };
  if (head === "campaigns" && tail !== undefined) {
    return tail === "new" ? { page: "campaignNew" } : { page: "campaign", id: tail };
  }
  if (tail !== undefined) return NOT_FOUND;

  const page = SIMPLE_PAGES.find((name) => name === head);
  return page === undefined ? NOT_FOUND : { page };
}
