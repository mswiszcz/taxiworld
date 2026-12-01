import type {
  AdminAdvertiserView,
  AdminCreativeView,
  AdSlotKind,
  AdvertiserAuthResponse,
  AdvertiserView,
  CampaignInput,
  CampaignPatch,
  CampaignView,
  CheckoutResponse,
  CreativeStatus,
  CreativeView,
  LedgerEntryView,
  LoginRequest,
  RefundResponse,
  ReportRow,
  SignupRequest,
  UnsentRefundView,
} from "@taxiworld/shared";

const API_BASE = "/api/ads";
const UNAUTHORIZED = 401;
const NO_CONTENT = 204;
const FALLBACK_ERROR = "Request failed";
export const TOKEN_KEY = "taxiworld.ads.token";

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = "ApiError";
  }
}

export interface TokenStore {
  get(): string | null;
  set(token: string | null): void;
}

export function localTokenStore(getStorage: () => Storage): TokenStore {
  return {
    get() {
      try {
        return getStorage().getItem(TOKEN_KEY);
      } catch {
        return null;
      }
    },
    set(token) {
      try {
        if (token === null) getStorage().removeItem(TOKEN_KEY);
        else getStorage().setItem(TOKEN_KEY, token);
      } catch {
        return;
      }
    },
  };
}

export interface Api {
  signup(body: SignupRequest): Promise<AdvertiserAuthResponse>;
  login(body: LoginRequest): Promise<AdvertiserAuthResponse>;
  logout(): Promise<void>;
  me(): Promise<AdvertiserView>;
  uploadCreative(kind: AdSlotKind, name: string, file: Blob): Promise<CreativeView>;
  creatives(): Promise<CreativeView[]>;
  creativePreview(id: string): Promise<Blob>;
  createCampaign(input: CampaignInput): Promise<CampaignView>;
  campaigns(): Promise<CampaignView[]>;
  updateCampaign(id: string, patch: CampaignPatch): Promise<CampaignView>;
  campaignReport(id: string): Promise<ReportRow[]>;
  checkout(amountPence: number): Promise<CheckoutResponse>;
  ledger(): Promise<LedgerEntryView[]>;
  adminCreatives(status: CreativeStatus): Promise<AdminCreativeView[]>;
  approveCreative(id: string): Promise<CreativeView>;
  rejectCreative(id: string, note: string): Promise<CreativeView>;
  pullCreative(id: string, note: string): Promise<CreativeView>;
  adminAdvertisers(): Promise<AdminAdvertiserView[]>;
  refund(id: string, amountPence: number, requestId: string): Promise<RefundResponse>;
  unsentRefunds(): Promise<UnsentRefundView[]>;
}

interface CallOptions {
  body?: BodyInit;
  contentType?: string;
}

const jsonBody = (value: unknown): CallOptions => ({
  body: JSON.stringify(value),
  contentType: "application/json",
});

async function responseError(response: Response): Promise<string> {
  const body: unknown = await response.json().catch(() => undefined);
  if (
    typeof body === "object" &&
    body !== null &&
    "error" in body &&
    typeof body.error === "string"
  ) {
    return body.error;
  }
  return FALLBACK_ERROR;
}

export function errorText(error: unknown): string {
  return error instanceof Error ? error.message : FALLBACK_ERROR;
}

export function createApi(fetchFn: typeof fetch, tokens: TokenStore): Api {
  async function call(method: string, path: string, options: CallOptions = {}): Promise<Response> {
    const headers = new Headers();
    const token = tokens.get();
    if (token !== null) headers.set("authorization", `Bearer ${token}`);
    if (options.contentType !== undefined) headers.set("content-type", options.contentType);
    const response = await fetchFn(`${API_BASE}${path}`, { method, headers, body: options.body });
    if (response.ok) return response;
    if (response.status === UNAUTHORIZED) tokens.set(null);
    throw new ApiError(response.status, await responseError(response));
  }

  async function data<T>(method: string, path: string, options?: CallOptions): Promise<T> {
    const response = await call(method, path, options);
    if (response.status === NO_CONTENT) return undefined as T;
    return (await response.json()) as T;
  }

  async function signIn(
    path: string,
    body: SignupRequest | LoginRequest,
  ): Promise<AdvertiserAuthResponse> {
    const auth = await data<AdvertiserAuthResponse>("POST", path, jsonBody(body));
    tokens.set(auth.token);
    return auth;
  }

  return {
    signup: (body) => signIn("/auth/signup", body),
    login: (body) => signIn("/auth/login", body),
    async logout() {
      try {
        await data<void>("POST", "/auth/logout");
      } finally {
        tokens.set(null);
      }
    },
    me: () => data("GET", "/me"),
    uploadCreative(kind, name, file) {
      const query = new URLSearchParams({ kind, name }).toString();
      return data("POST", `/creatives?${query}`, { body: file, contentType: "image/png" });
    },
    creatives: () => data("GET", "/creatives"),
    async creativePreview(id) {
      const response = await call("GET", `/creatives/${encodeURIComponent(id)}/preview`);
      return response.blob();
    },
    createCampaign: (input) => data("POST", "/campaigns", jsonBody(input)),
    campaigns: () => data("GET", "/campaigns"),
    updateCampaign: (id, patch) =>
      data("PATCH", `/campaigns/${encodeURIComponent(id)}`, jsonBody(patch)),
    campaignReport: (id) => data("GET", `/campaigns/${encodeURIComponent(id)}/report`),
    checkout: (amountPence) => data("POST", "/billing/checkout", jsonBody({ amountPence })),
    ledger: () => data("GET", "/billing/ledger"),
    adminCreatives(status) {
      const query = new URLSearchParams({ status }).toString();
      return data("GET", `/admin/creatives?${query}`);
    },
    approveCreative: (id) => data("POST", `/admin/creatives/${encodeURIComponent(id)}/approve`),
    rejectCreative: (id, note) =>
      data("POST", `/admin/creatives/${encodeURIComponent(id)}/reject`, jsonBody({ note })),
    pullCreative: (id, note) =>
      data("POST", `/admin/creatives/${encodeURIComponent(id)}/pull`, jsonBody({ note })),
    adminAdvertisers: () => data("GET", "/admin/advertisers"),
    refund: (id, amountPence, requestId) =>
      data(
        "POST",
        `/admin/advertisers/${encodeURIComponent(id)}/refund`,
        jsonBody({ amountPence, requestId }),
      ),
    unsentRefunds: () => data("GET", "/admin/refunds/unsent"),
  };
}
