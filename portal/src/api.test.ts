import { describe, expect, it, vi } from "vitest";
import { ApiError, createApi, type TokenStore } from "./api.ts";

function memoryTokens(initial: string | null = null): TokenStore & { current(): string | null } {
  let token = initial;
  return {
    get: () => token,
    set: (next) => {
      token = next;
    },
    current: () => token,
  };
}

function jsonResponse(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

function recordingFetch(respond: () => Response) {
  return vi.fn<typeof fetch>(async () => respond());
}

describe("with a stored advertiser token", () => {
  it("sends it as a bearer header", async () => {
    const fetchFn = recordingFetch(() => jsonResponse(200, { id: "a1" }));
    const api = createApi(fetchFn, memoryTokens("secret"));

    await api.me();

    const init = fetchFn.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer secret");
  });

  it("clears the token on a 401 response", async () => {
    const tokens = memoryTokens("secret");
    const api = createApi(
      recordingFetch(() => jsonResponse(401, { error: "Authentication required" })),
      tokens,
    );

    await expect(api.me()).rejects.toBeInstanceOf(ApiError);
    expect(tokens.current()).toBeNull();
  });
});

describe("without a stored token", () => {
  it("sends no authorization header", async () => {
    const fetchFn = recordingFetch(() => jsonResponse(200, { id: "a1" }));
    const api = createApi(fetchFn, memoryTokens());

    await api.me();

    const init = fetchFn.mock.calls[0]?.[1];
    expect(new Headers(init?.headers).has("authorization")).toBe(false);
  });
});

describe("when signing up", () => {
  it("stores the returned token", async () => {
    const tokens = memoryTokens();
    const auth = { token: "new-token", advertiser: { id: "a1", email: "x@y.z" } };
    const api = createApi(
      recordingFetch(() => jsonResponse(201, auth)),
      tokens,
    );

    await api.signup({
      email: "x@y.z",
      password: "long-enough-pw",
      company: "Acme",
      acceptTerms: true,
    });

    expect(tokens.current()).toBe("new-token");
  });
});

describe("when the server rejects a request", () => {
  it("surfaces the error text from the body", async () => {
    const api = createApi(
      recordingFetch(() =>
        jsonResponse(409, { error: "An account with this email already exists" }),
      ),
      memoryTokens(),
    );

    const failure = await api
      .signup({ email: "x@y.z", password: "long-enough-pw", company: "Acme", acceptTerms: true })
      .catch((error: unknown) => error);

    expect(failure).toBeInstanceOf(ApiError);
    expect(failure).toMatchObject({
      status: 409,
      message: "An account with this email already exists",
    });
  });

  it("falls back to a generic message", async () => {
    const api = createApi(
      recordingFetch(() => new Response("oops", { status: 500 })),
      memoryTokens(),
    );

    await expect(api.me()).rejects.toMatchObject({ status: 500, message: "Request failed" });
  });
});

describe("when uploading a creative", () => {
  it("sends kind and name as query with png", async () => {
    const fetchFn = recordingFetch(() => jsonResponse(201, { id: "ad-1" }));
    const api = createApi(fetchFn, memoryTokens("secret"));
    const file = new Blob(["png"], { type: "image/png" });

    await api.uploadCreative("billboard", "Night Mural", file);

    const [url, init] = fetchFn.mock.calls[0] ?? [];
    expect(url).toBe("/api/ads/creatives?kind=billboard&name=Night+Mural");
    expect(init?.method).toBe("POST");
    expect(new Headers(init?.headers).get("content-type")).toBe("image/png");
    expect(init?.body).toBe(file);
  });
});

describe("when logging out", () => {
  it("resolves on a 204 response", async () => {
    const tokens = memoryTokens("secret");
    const api = createApi(
      recordingFetch(() => new Response(null, { status: 204 })),
      tokens,
    );

    await expect(api.logout()).resolves.toBeUndefined();
    expect(tokens.current()).toBeNull();
  });

  it("clears the token when the request fails", async () => {
    const tokens = memoryTokens("secret");
    const api = createApi(
      vi.fn<typeof fetch>(async () => {
        throw new TypeError("Failed to fetch");
      }),
      tokens,
    );

    await expect(api.logout()).rejects.toThrow("Failed to fetch");
    expect(tokens.current()).toBeNull();
  });
});
