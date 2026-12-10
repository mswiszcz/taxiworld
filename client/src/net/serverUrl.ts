import { adCreativeUrl } from "@taxiworld/shared";

type PageLocation = Pick<Location, "protocol" | "host">;

const SERVER = import.meta.env.VITE_SERVER_URL ?? "";
const ASSET_CDN = import.meta.env.VITE_ASSET_CDN_URL ?? "";
const POKI_PROD = import.meta.env.VITE_PLATFORM === "poki" && import.meta.env.PROD;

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

export function assetCdnUrl(path: string): string | null {
  return ASSET_CDN ? withServer(ASSET_CDN, path) : null;
}

export function adAssetUrlFor(
  creativeId: string,
  opts: { pokiProd: boolean; server: string; assetCdn: string },
): string {
  if (opts.pokiProd && creativeId.startsWith("parody-")) return `./ads/${creativeId}.webp`;
  const path = adCreativeUrl(creativeId);
  if (opts.assetCdn) return withServer(opts.assetCdn, path);
  return withServer(opts.server, path);
}

export function adAssetUrl(creativeId: string): string {
  return adAssetUrlFor(creativeId, { pokiProd: POKI_PROD, server: SERVER, assetCdn: ASSET_CDN });
}

export function gameSocketUrl(path = "/ws"): string {
  return socketUrlFor(SERVER, window.location, path);
}
