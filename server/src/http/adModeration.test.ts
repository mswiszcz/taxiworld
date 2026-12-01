import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CampaignCatalog } from "../ads/catalog.ts";
import { buildTestApp, type TestApp } from "../test/app.ts";
import { signUpAdvertiser, TEST_ADMIN_EMAIL } from "../test/advertisers.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let testApp: TestApp;
let app: FastifyInstance;
let adminToken: string;
let advertiserToken: string;
let advertiserId: string;
let creativeCounter = 0;

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());

beforeEach(async () => {
  await database.reset();
  testApp = await buildTestApp(database, { adAdmins: [TEST_ADMIN_EMAIL] });
  app = testApp.app;
  adminToken = (await signUpAdvertiser(app, { email: TEST_ADMIN_EMAIL })).token;
  const advertiser = await signUpAdvertiser(app, { email: "owner@example.com", company: "Owner" });
  advertiserToken = advertiser.token;
  advertiserId = advertiser.id;
});
afterEach(async () => {
  vi.restoreAllMocks();
  await app.close();
});

async function seedCreative(status: string, createdAt = "2026-12-01T10:00:00Z"): Promise<string> {
  creativeCounter += 1;
  const id = `ad-${String(creativeCounter).padStart(24, "0")}`;
  await database.pool.query(
    `INSERT INTO ad_creatives (id, advertiser_id, kind, name, image, status, created_at)
     VALUES ($1, $2, 'billboard', $3, $4, $5, $6)`,
    [id, advertiserId, `Creative ${creativeCounter}`, Buffer.from("png"), status, createdAt],
  );
  return id;
}

async function statusOf(id: string): Promise<{ status: string; review_note: string | null }> {
  const { rows } = await database.pool.query<{ status: string; review_note: string | null }>(
    "SELECT status, review_note FROM ad_creatives WHERE id = $1",
    [id],
  );
  return rows[0]!;
}

function adminRequest(method: "GET" | "POST", url: string, payload?: unknown, token = adminToken) {
  return app.inject({
    method,
    url,
    headers: { authorization: `Bearer ${token}` },
    payload: payload as Record<string, unknown> | undefined,
  });
}

describe("when the caller is not an admin", () => {
  it("answers 403 to a non-admin", async () => {
    const pending = await seedCreative("pending");
    const response = await adminRequest(
      "GET",
      "/api/ads/admin/creatives",
      undefined,
      advertiserToken,
    );
    expect(response.statusCode).toBe(403);
    expect((await statusOf(pending)).status).toBe("pending");
  });

  it("answers 403 to a non-admin approve", async () => {
    const pending = await seedCreative("pending");
    const response = await adminRequest(
      "POST",
      `/api/ads/admin/creatives/${pending}/approve`,
      undefined,
      advertiserToken,
    );
    expect(response.statusCode).toBe(403);
    expect((await statusOf(pending)).status).toBe("pending");
  });

  it("answers 401 without a token", async () => {
    const response = await app.inject({ method: "GET", url: "/api/ads/admin/creatives" });
    expect(response.statusCode).toBe(401);
  });
});

describe("when listing the review queue", () => {
  it("lists pending creatives oldest first with company and email", async () => {
    const newer = await seedCreative("pending", "2026-12-01T12:00:00Z");
    const older = await seedCreative("pending", "2026-12-01T08:00:00Z");
    await seedCreative("approved");

    const response = await adminRequest("GET", "/api/ads/admin/creatives");

    expect(response.statusCode).toBe(200);
    const rows = response.json<{ id: string; company: string; email: string }[]>();
    expect(rows.map((row) => row.id)).toEqual([older, newer]);
    expect(rows[0]).toMatchObject({ company: "Owner", email: "owner@example.com" });
  });

  it("lists only the requested status", async () => {
    const approved = await seedCreative("approved");
    await seedCreative("pending");

    const response = await adminRequest("GET", "/api/ads/admin/creatives?status=approved");

    expect(response.json<{ id: string }[]>().map((row) => row.id)).toEqual([approved]);
  });

  it("answers 400 for an unknown status", async () => {
    const response = await adminRequest("GET", "/api/ads/admin/creatives?status=archived");
    expect(response.statusCode).toBe(400);
    expect(response.json()).toEqual({ error: "Unknown status" });
  });
});

describe("when approving a creative", () => {
  it("approves a pending creative with no review note", async () => {
    const id = await seedCreative("pending");

    const response = await adminRequest("POST", `/api/ads/admin/creatives/${id}/approve`);

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ id, status: "approved", reviewNote: null });
    expect(await statusOf(id)).toEqual({ status: "approved", review_note: null });
  });

  it("reinstates a pulled creative", async () => {
    const id = await seedCreative("pulled");

    const response = await adminRequest("POST", `/api/ads/admin/creatives/${id}/approve`);

    expect(response.json()).toMatchObject({ status: "approved" });
  });

  it("answers 404 for an unknown creative id", async () => {
    const response = await adminRequest("POST", "/api/ads/admin/creatives/ad-missing/approve");
    expect(response.statusCode).toBe(404);
  });

  it("answers 409 when the creative is already approved", async () => {
    const id = await seedCreative("approved");

    const response = await adminRequest("POST", `/api/ads/admin/creatives/${id}/approve`);

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: "Creative is not pending or rejected or pulled" });
  });

  it("refreshes the catalog exactly once", async () => {
    const refresh = vi.spyOn(CampaignCatalog.prototype, "refresh").mockResolvedValue();
    const id = await seedCreative("pending");

    await adminRequest("POST", `/api/ads/admin/creatives/${id}/approve`);

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("still approves when the catalog refresh fails", async () => {
    vi.spyOn(CampaignCatalog.prototype, "refresh").mockRejectedValue(new Error("db down"));
    const id = await seedCreative("pending");

    const response = await adminRequest("POST", `/api/ads/admin/creatives/${id}/approve`);

    expect(response.statusCode).toBe(200);
    expect((await statusOf(id)).status).toBe("approved");
  });

  it("does not refresh the catalog when the approval is refused", async () => {
    const refresh = vi.spyOn(CampaignCatalog.prototype, "refresh").mockResolvedValue();
    const id = await seedCreative("approved");

    await adminRequest("POST", `/api/ads/admin/creatives/${id}/approve`);

    expect(refresh).not.toHaveBeenCalled();
  });
});

describe("when rejecting a creative", () => {
  it("answers 400 when the note is missing", async () => {
    const id = await seedCreative("pending");

    const response = await adminRequest("POST", `/api/ads/admin/creatives/${id}/reject`, {});

    expect(response.statusCode).toBe(400);
    expect((await statusOf(id)).status).toBe("pending");
  });

  it("rejects a pending creative and stores the note", async () => {
    const id = await seedCreative("pending");

    const response = await adminRequest("POST", `/api/ads/admin/creatives/${id}/reject`, {
      note: "Contains a logo we cannot verify",
    });

    expect(response.statusCode).toBe(200);
    expect(await statusOf(id)).toEqual({
      status: "rejected",
      review_note: "Contains a logo we cannot verify",
    });
  });

  it("answers 409 when the creative is not pending", async () => {
    const id = await seedCreative("approved");

    const response = await adminRequest("POST", `/api/ads/admin/creatives/${id}/reject`, {
      note: "Too late",
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: "Creative is not pending" });
  });
});

describe("when pulling a creative", () => {
  it("answers 400 when the note is missing", async () => {
    const id = await seedCreative("approved");

    const response = await adminRequest("POST", `/api/ads/admin/creatives/${id}/pull`, {});

    expect(response.statusCode).toBe(400);
    expect((await statusOf(id)).status).toBe("approved");
  });

  it("pulls an approved creative and stores the note", async () => {
    const id = await seedCreative("approved");

    const response = await adminRequest("POST", `/api/ads/admin/creatives/${id}/pull`, {
      note: "Complaint received",
    });

    expect(response.statusCode).toBe(200);
    expect(response.json()).toMatchObject({ status: "pulled", reviewNote: "Complaint received" });
  });

  it("answers 409 when the creative is pending", async () => {
    const id = await seedCreative("pending");

    const response = await adminRequest("POST", `/api/ads/admin/creatives/${id}/pull`, {
      note: "Not live yet",
    });

    expect(response.statusCode).toBe(409);
    expect(response.json()).toEqual({ error: "Creative is not approved" });
  });

  it("refreshes the catalog exactly once", async () => {
    const refresh = vi.spyOn(CampaignCatalog.prototype, "refresh").mockResolvedValue();
    const id = await seedCreative("approved");

    await adminRequest("POST", `/api/ads/admin/creatives/${id}/pull`, { note: "Off brand" });

    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("does not refresh the catalog when the pull is refused", async () => {
    const refresh = vi.spyOn(CampaignCatalog.prototype, "refresh").mockResolvedValue();
    const id = await seedCreative("pending");

    await adminRequest("POST", `/api/ads/admin/creatives/${id}/pull`, { note: "Off brand" });

    expect(refresh).not.toHaveBeenCalled();
  });
});
