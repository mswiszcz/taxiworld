type PageLocation = Pick<Location, "protocol" | "host">;

const SERVER = import.meta.env.VITE_SERVER_URL ?? "";

export function withServer(base: string, path: string): string {
  return `${base.replace(/\/+$/, "")}${path}`;
}

export function socketUrlFor(base: string, page: PageLocation, path: string): string {
  const origin = base === "" ? `${page.protocol}//${page.host}` : base;
  return withServer(origin, path).replace(/^http/, "ws");
}

export function serverUrl(path: string): string {
  return withServer(SERVER, path);
}

export function gameSocketUrl(path = "/ws"): string {
  return socketUrlFor(SERVER, window.location, path);
}
