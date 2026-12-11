import { cityPackFilename, levelDataId, packLevelId } from "@taxiworld/shared";
import type {
  AdBonusResponse,
  AdCoinBoostResponse,
  AdPerksState,
  AdTestDriveResponse,
  PodiumBoostResponse,
  AuthResponse,
  CarId,
  ChallengesResponse,
  CityData,
  CityEventsResponse,
  CityId,
  CityPackQuality,
  DataLevelId,
  LessonId,
  LevelId,
  LessonResultRequest,
  LessonResultResponse,
  PartSlot,
  SchoolState,
  StyleKind,
  CreatePartyResponse,
  HotShiftLeaderboardEntry,
  HotShiftStatus,
  LeaderboardEntry,
  LeaderboardPeriod,
  PartyLookupResponse,
  PassportResponse,
  QuickChatId,
  RushPassClaimResponse,
  RushPassState,
  RushPassTrack,
  ShopItemId,
  ShopState,
  StreakClaimResponse,
  StreakState,
  WheelSpinMode,
  WheelSpinResponse,
  WheelState,
} from "@taxiworld/shared";
import { assetCdnUrl, serverUrl } from "../net/serverUrl.ts";
import { ApiError } from "./apiError.ts";
import { maybeGunzip } from "./gunzip.ts";
import { LocalProfileStore } from "./localProfile.ts";

export { ApiError };

export const pokiProfile = new LocalProfileStore();

const isLocalPoki = (): boolean => import.meta.env.VITE_PLATFORM === "poki";

function fallbackMessage(status: number): string {
  if (status >= 500) return "The game server is having trouble. Try again shortly.";
  return `Request failed (${status}).`;
}

async function request<T>(path: string, init: RequestInit = {}, token?: string): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body) headers.set("Content-Type", "application/json");
  if (token) headers.set("Authorization", `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(serverUrl(path), { ...init, headers });
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as { error?: unknown } | undefined;
    const message = typeof body?.error === "string" ? body.error : fallbackMessage(response.status);
    throw new ApiError(response.status, message);
  }
  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

function postMetricEvent(
  ownerId: string,
  kind:
    | "firstDrive"
    | "rookieToLive"
    | "ad:podiumBoost"
    | "ad:doubleCoins"
    | "ad:testDrive"
    | "ad:coinBoost"
    | "ad:wheel",
  valueMs = 0,
  meta?: string,
): void {
  fetch(serverUrl("/api/metrics/event"), {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ownerId,
      kind,
      valueMs: Math.round(valueMs),
      ...(meta ? { meta } : {}),
    }),
    keepalive: true,
  }).catch(() => undefined);
}

export type AuthMode = "login" | "register";

export function authenticate(
  mode: AuthMode,
  username: string,
  password: string,
  guestToken?: string,
): Promise<AuthResponse> {
  return request(
    `/api/auth/${mode}`,
    { method: "POST", body: JSON.stringify({ username, password }) },
    guestToken,
  );
}

export function createGuest(name: string, previousToken?: string): Promise<AuthResponse> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.createGuest(name));
  return request(
    "/api/auth/guest",
    { method: "POST", body: JSON.stringify({ name }) },
    previousToken,
  );
}

export function logout(token: string): Promise<void> {
  if (isLocalPoki()) return Promise.resolve();
  return request("/api/auth/logout", { method: "POST" }, token);
}

export function fetchMe(token: string): Promise<unknown> {
  if (isLocalPoki()) {
    return Promise.resolve({
      user: { id: pokiProfile.id, username: pokiProfile.name, guest: true },
      best: [],
      wallet: pokiProfile.shopState().balance,
    });
  }
  return request("/api/me", {}, token);
}

const cityHashes = new Map<LevelId, string>();
const cachedLandmarks = new Map<DataLevelId, readonly { id: string; name: string }[]>();

interface PokiDataManifest {
  hashes?: Partial<Record<DataLevelId, string>>;
  packs?: Partial<Record<string, string>>;
}

let manifestPromise: Promise<PokiDataManifest | null> | undefined;

function loadPokiManifest(): Promise<PokiDataManifest | null> {
  if (!isLocalPoki()) return Promise.resolve(null);
  manifestPromise ??= fetch("./data/manifest.json")
    .then((response) => (response.ok ? (response.json() as Promise<PokiDataManifest>) : null))
    .catch(() => null);
  return manifestPromise;
}

function rememberCityHash(level: LevelId, etag: string | null | undefined): void {
  if (!etag) return;
  const clean = etag.replace(/^W\//, "").replaceAll('"', "");
  if (!clean) return;
  const dataId = levelDataId(level);
  cityHashes.set(dataId, clean);
  try {
    localStorage.setItem(`taxiworld:city-hash:${dataId}`, clean);
  } catch {
    // Ignore storage unavailability (SSR / private mode).
  }
}

export function cityHashOf(level: LevelId): string | undefined {
  const dataId = levelDataId(level);
  const known = cityHashes.get(dataId);
  if (known) return known;
  try {
    return localStorage.getItem(`taxiworld:city-hash:${dataId}`) ?? undefined;
  } catch {
    return undefined;
  }
}

export async function fetchCity(level: LevelId): Promise<CityData> {
  const dataId = levelDataId(level);
  if (isLocalPoki()) {
    const manifest = await loadPokiManifest();
    try {
      const local = await fetch(`./data/${dataId}.json`);
      if (local.ok) {
        const data = (await local.json()) as CityData;
        rememberCityHash(level, manifest?.hashes?.[dataId] ?? local.headers.get("etag"));
        cachedLandmarks.set(dataId, data.landmarks);
        return data;
      }
    } catch {
      // Fall back to server in dev mode when ./data is not bundled.
    }
  }
  let response: Response;
  try {
    response = await fetch(serverUrl(`/api/cities/${dataId}`));
  } catch {
    throw new ApiError(0, "Can't reach the server. Check your connection and try again.");
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => undefined)) as { error?: unknown } | undefined;
    const message = typeof body?.error === "string" ? body.error : fallbackMessage(response.status);
    throw new ApiError(response.status, message);
  }
  rememberCityHash(level, response.headers.get("etag"));
  const data = (await response.json()) as CityData;
  cachedLandmarks.set(dataId, data.landmarks);
  return data;
}

export async function fetchCityPack(
  level: LevelId,
  quality: CityPackQuality,
  hash?: string,
): Promise<ArrayBuffer | null> {
  const packId = packLevelId(level);
  if (isLocalPoki()) {
    const manifest = await loadPokiManifest();
    const bundled = manifest?.packs?.[`${packId}:${quality}`];
    const dataHash = manifest?.hashes?.[levelDataId(level)];
    if (bundled && (!hash || !dataHash || dataHash === hash)) {
      try {
        const local = await fetch(`./data/${bundled}`);
        if (local.ok) return await maybeGunzip(await local.arrayBuffer());
      } catch {
        // Fall through to remote fetch.
      }
    }
  }
  if (hash) {
    const cdnGz = assetCdnUrl(`/${cityPackFilename(packId, hash, quality)}.gz`);
    if (cdnGz) {
      try {
        const cdnResponse = await fetch(cdnGz);
        if (cdnResponse.ok) return await maybeGunzip(await cdnResponse.arrayBuffer());
      } catch {
        // Fall through to game server fetch.
      }
    }
  }
  const query = hash ? `?v=${encodeURIComponent(hash)}` : "";
  let response: Response;
  try {
    response = await fetch(serverUrl(`/api/cities/${packId}/pack/${quality}${query}`));
  } catch {
    return null;
  }
  if (!response.ok) return null;
  return response.arrayBuffer();
}

export function fetchCityEvents(city: CityId, day?: string): Promise<CityEventsResponse> {
  const query = day ? `?day=${day}` : "";
  return request(`/api/cities/${city}/events${query}`);
}

export function fetchLeaderboard(
  city: CityId,
  period: LeaderboardPeriod,
  limit = 20,
): Promise<LeaderboardEntry[]> {
  return request(`/api/leaderboard?city=${city}&period=${period}&limit=${limit}`);
}

function post<T>(path: string, token: string, body?: unknown): Promise<T> {
  return request(path, { method: "POST", body: JSON.stringify(body) }, token);
}

export function createParty(token: string): Promise<CreatePartyResponse> {
  if (isLocalPoki()) return post("/api/parties", token, { name: pokiProfile.name });
  return post("/api/parties", token);
}

export function lookupParty(code: string): Promise<PartyLookupResponse> {
  return request(`/api/parties/${encodeURIComponent(code)}`);
}

export function fetchShop(token: string): Promise<ShopState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.shopState());
  return request("/api/shop", {}, token);
}

export function buyItem(token: string, item: ShopItemId): Promise<ShopState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.buy(item));
  return post("/api/shop/buy", token, { item });
}

export function savePersona(token: string, persona: string): Promise<ShopState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.setPersona(persona));
  return request("/api/persona", { method: "PUT", body: JSON.stringify({ persona }) }, token);
}

export function saveEmoteWheel(token: string, slots: readonly QuickChatId[]): Promise<ShopState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.setEmoteWheel(slots));
  return request("/api/emotes/wheel", { method: "PUT", body: JSON.stringify({ slots }) }, token);
}

export function equipItem(token: string, item: ShopItemId, car: CarId): Promise<ShopState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.equip(item, car));
  return post("/api/shop/equip", token, { item, car });
}

export function unequipCosmetic(token: string, kind: StyleKind, car: CarId): Promise<ShopState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.unequip({ kind, car }));
  return post("/api/shop/unequip", token, { kind, car });
}

export function unequipPart(token: string, part: PartSlot, car: CarId): Promise<ShopState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.unequip({ part, car }));
  return post("/api/shop/unequip", token, { part, car });
}

export function fetchChallenges(token: string): Promise<ChallengesResponse> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.challenges());
  return request("/api/challenges", {}, token);
}

export async function fetchPassport(token: string, city: CityId): Promise<PassportResponse> {
  if (isLocalPoki()) {
    const dataId = levelDataId(city);
    const landmarks = cachedLandmarks.get(dataId) ?? (await fetchCity(city)).landmarks;
    return pokiProfile.passport(city, landmarks);
  }
  return request(`/api/passport?city=${city}`, {}, token);
}

export function fetchSchool(token: string): Promise<SchoolState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.school());
  return request("/api/school", {}, token);
}

export function postLessonResult(
  token: string,
  lesson: LessonId,
  score: number,
): Promise<LessonResultResponse> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.recordSchoolResult(lesson, score));
  return post("/api/school/results", token, { lesson, score } satisfies LessonResultRequest);
}

export function claimAdBonus(token: string, bonus: string): Promise<AdBonusResponse> {
  if (isLocalPoki()) {
    const result = pokiProfile.claimAdBonus(bonus);
    postMetricEvent(pokiProfile.id, "ad:doubleCoins", result.wallet);
    return Promise.resolve(result);
  }
  return post("/api/wallet/ad-bonus", token, { bonus });
}

export function claimPodiumBoost(token: string, bonus: string): Promise<PodiumBoostResponse> {
  if (isLocalPoki()) {
    const result = pokiProfile.claimPodiumBoost(bonus);
    postMetricEvent(pokiProfile.id, "ad:podiumBoost", result.wallet);
    return Promise.resolve(result);
  }
  return post("/api/wallet/podium-boost", token, { bonus });
}

export function fetchPerks(token: string): Promise<AdPerksState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.perks());
  return request("/api/wallet/perks", {}, token);
}

export function claimAdTestDrive(token: string, car: CarId): Promise<AdTestDriveResponse> {
  if (isLocalPoki()) {
    const result = pokiProfile.claimAdTestDrive(car);
    postMetricEvent(pokiProfile.id, "ad:testDrive", 0, car);
    return Promise.resolve(result);
  }
  return post("/api/wallet/ad-test-drive", token, { car });
}

export function claimAdCoinBoost(token: string): Promise<AdCoinBoostResponse> {
  if (isLocalPoki()) {
    const result = pokiProfile.claimAdCoinBoost();
    postMetricEvent(pokiProfile.id, "ad:coinBoost", result.shiftsLeft);
    return Promise.resolve(result);
  }
  return post("/api/wallet/ad-coin-boost", token, {});
}

export function fetchWheel(token: string): Promise<WheelState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.wheel());
  return request("/api/wheel", {}, token);
}

export function spinWheel(token: string, mode: WheelSpinMode): Promise<WheelSpinResponse> {
  if (isLocalPoki()) {
    const result = pokiProfile.spinWheel(mode);
    if (mode === "ad") postMetricEvent(pokiProfile.id, "ad:wheel", 0);
    return Promise.resolve(result);
  }
  return post("/api/wheel/spin", token, { mode });
}

export function fetchStreak(token: string): Promise<StreakState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.streak());
  return request("/api/streak", {}, token);
}

export function claimStreak(token: string): Promise<StreakClaimResponse> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.claimStreak());
  return post("/api/streak/claim", token, {});
}

export function fetchRushPass(token: string): Promise<RushPassState> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.rushPass());
  return request("/api/rush-pass", {}, token);
}

export function claimRushPass(
  token: string,
  tier: number,
  track: RushPassTrack,
): Promise<RushPassClaimResponse> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.claimRushPass(tier, track));
  return post("/api/rush-pass/claim", token, { tier, track });
}

export function fetchHotShift(token: string): Promise<HotShiftStatus> {
  if (isLocalPoki()) return Promise.resolve(pokiProfile.hotShift());
  return request("/api/hot-shift", {}, token);
}

export function fetchHotShiftLeaderboard(
  day?: string,
  limit = 20,
): Promise<HotShiftLeaderboardEntry[]> {
  const params = new URLSearchParams({ limit: String(limit) });
  if (day) params.set("day", day);
  return request(`/api/hot-shift/leaderboard?${params.toString()}`);
}

export function postFirstDrive(
  token: string,
  ms: number,
  options?: { quality?: string; fromRookie?: boolean },
): Promise<void> {
  if (isLocalPoki()) {
    postMetricEvent(pokiProfile.id, "firstDrive", ms, options?.quality);
    if (options?.fromRookie) {
      postMetricEvent(pokiProfile.id, "rookieToLive", ms, options?.quality);
    }
    return Promise.resolve();
  }
  return post("/api/metrics/first-drive", token, {
    ms: Math.round(ms),
    ...(options?.quality ? { quality: options.quality } : {}),
    ...(options?.fromRookie ? { fromRookie: true } : {}),
  });
}
