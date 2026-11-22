import type {
  AuthResponse,
  CityData,
  CityId,
  LeaderboardEntry,
  LeaderboardPeriod,
} from "@taxiworld/shared";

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
    response = await fetch(path, { ...init, headers });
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
): Promise<AuthResponse> {
  return request(`/api/auth/${mode}`, {
    method: "POST",
    body: JSON.stringify({ username, password }),
  });
}

export function createGuest(name: string): Promise<AuthResponse> {
  return request("/api/auth/guest", { method: "POST", body: JSON.stringify({ name }) });
}

export function logout(token: string): Promise<void> {
  return request("/api/auth/logout", { method: "POST" }, token);
}

export function fetchMe(token: string): Promise<unknown> {
  return request("/api/me", {}, token);
}

export function fetchCity(city: CityId): Promise<CityData> {
  return request(`/api/cities/${city}`);
}

export function fetchLeaderboard(
  city: CityId,
  period: LeaderboardPeriod,
  limit = 20,
): Promise<LeaderboardEntry[]> {
  return request(`/api/leaderboard?city=${city}&period=${period}&limit=${limit}`);
}
