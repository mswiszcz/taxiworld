import { levelDataId, packLevelId } from "@taxiworld/shared";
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
  LessonId,
  LevelId,
  LessonResultRequest,
  LessonResultResponse,
  PartSlot,
  SchoolState,
  StyleKind,
  CreatePartyResponse,
  LeaderboardEntry,
  LeaderboardPeriod,
  PartyLookupResponse,
  PassportResponse,
  ShopItemId,
  ShopState,
  TuningSlot,
  WheelSpinMode,
  WheelSpinResponse,
  WheelState,
} from "@taxiworld/shared";
import { serverUrl } from "../net/serverUrl.ts";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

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
  return request(
    "/api/auth/guest",
    { method: "POST", body: JSON.stringify({ name }) },
    previousToken,
  );
}

export function logout(token: string): Promise<void> {
  return request("/api/auth/logout", { method: "POST" }, token);
}

export function fetchMe(token: string): Promise<unknown> {
  return request("/api/me", {}, token);
}

const cityHashes = new Map<LevelId, string>();

function rememberCityHash(level: LevelId, etag: string | null): void {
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
  return (await response.json()) as CityData;
}

export async function fetchCityPack(
  level: LevelId,
  quality: CityPackQuality,
  hash?: string,
): Promise<ArrayBuffer | null> {
  const packId = packLevelId(level);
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
  return post("/api/parties", token);
}

export function lookupParty(code: string): Promise<PartyLookupResponse> {
  return request(`/api/parties/${encodeURIComponent(code)}`);
}

export function fetchShop(token: string): Promise<ShopState> {
  return request("/api/shop", {}, token);
}

export function buyItem(token: string, item: ShopItemId): Promise<ShopState> {
  return post("/api/shop/buy", token, { item });
}

export function savePersona(token: string, persona: string): Promise<ShopState> {
  return request("/api/persona", { method: "PUT", body: JSON.stringify({ persona }) }, token);
}

export function equipItem(token: string, item: ShopItemId, car: CarId): Promise<ShopState> {
  return post("/api/shop/equip", token, { item, car });
}

export function unequipTuning(token: string, slot: TuningSlot, car: CarId): Promise<ShopState> {
  return post("/api/shop/unequip", token, { slot, car });
}

export function unequipCosmetic(token: string, kind: StyleKind, car: CarId): Promise<ShopState> {
  return post("/api/shop/unequip", token, { kind, car });
}

export function unequipPart(token: string, part: PartSlot, car: CarId): Promise<ShopState> {
  return post("/api/shop/unequip", token, { part, car });
}

export function fetchChallenges(token: string): Promise<ChallengesResponse> {
  return request("/api/challenges", {}, token);
}

export function fetchPassport(token: string, city: CityId): Promise<PassportResponse> {
  return request(`/api/passport?city=${city}`, {}, token);
}

export function fetchSchool(token: string): Promise<SchoolState> {
  return request("/api/school", {}, token);
}

export function postLessonResult(
  token: string,
  lesson: LessonId,
  score: number,
): Promise<LessonResultResponse> {
  return post("/api/school/results", token, { lesson, score } satisfies LessonResultRequest);
}

export function claimAdBonus(token: string, bonus: string): Promise<AdBonusResponse> {
  return post("/api/wallet/ad-bonus", token, { bonus });
}

export function claimPodiumBoost(token: string, bonus: string): Promise<PodiumBoostResponse> {
  return post("/api/wallet/podium-boost", token, { bonus });
}

export function fetchPerks(token: string): Promise<AdPerksState> {
  return request("/api/wallet/perks", {}, token);
}

export function claimAdTestDrive(token: string, car: CarId): Promise<AdTestDriveResponse> {
  return post("/api/wallet/ad-test-drive", token, { car });
}

export function claimAdCoinBoost(token: string): Promise<AdCoinBoostResponse> {
  return post("/api/wallet/ad-coin-boost", token, {});
}

export function fetchWheel(token: string): Promise<WheelState> {
  return request("/api/wheel", {}, token);
}

export function spinWheel(token: string, mode: WheelSpinMode): Promise<WheelSpinResponse> {
  return post("/api/wheel/spin", token, { mode });
}

export function postFirstDrive(
  token: string,
  ms: number,
  options?: { quality?: string; fromRookie?: boolean },
): Promise<void> {
  return post("/api/metrics/first-drive", token, {
    ms: Math.round(ms),
    ...(options?.quality ? { quality: options.quality } : {}),
    ...(options?.fromRookie ? { fromRookie: true } : {}),
  });
}
