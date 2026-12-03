import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  AD_FACES,
  AD_MAX_CREATIVE_BYTES,
  HOUSE_CREATIVES,
  PARODY_CREATIVES,
  type AdSlotKind,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { PNG } from "pngjs";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp, type TestApp } from "../test/app.ts";
import { signUpAdmin, signUpAdvertiser } from "../test/advertisers.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let testApp: TestApp;
let app: FastifyInstance;
let adDirectory: string;
let adminIds: string[];

const CREATIVE_BYTES = Buffer.from("fake-webp-bytes");

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  const root = await mkdtemp(join(tmpdir(), "taxiworld-ad-creatives-"));
  adDirectory = join(root, "ads");
  await mkdir(adDirectory);
  await writeFile(join(adDirectory, "house-parties-wide.webp"), CREATIVE_BYTES);
  await writeFile(join(adDirectory, ".gitkeep"), "");
  await writeFile(join(adDirectory, "house-parties-wide"), CREATIVE_BYTES);
  await writeFile(join(root, "secret.webp"), "outside-the-ad-directory");
  adminIds = [];
  testApp = await buildTestApp(database, { adDirectory, adAdmins: adminIds });
  app = testApp.app;
});
afterEach(async () => app.close());

const LOCKED_DOWN = {
  "x-content-type-options": "nosniff",
  "content-security-policy": "default-src 'none'; sandbox",
};

function lossyWebpDimensions(bytes: Buffer): { width: number; height: number } {
  expect(bytes.toString("ascii", 12, 16)).toBe("VP8 ");
  return { width: bytes.readUInt16LE(26) & 0x3fff, height: bytes.readUInt16LE(28) & 0x3fff };
}

function pngBytes(width: number, height: number): Buffer {
  return PNG.sync.write(new PNG({ width, height }));
}

async function uploadCreative(
  token: string | null,
  options: { kind?: string; name?: string; body?: Buffer; contentType?: string } = {},
) {
  const { kind = "billboard", name = "Spring sale", body = pngBytes(2048, 512) } = options;
  return app.inject({
    method: "POST",
    url: `/api/ads/creatives?kind=${kind}&name=${encodeURIComponent(name)}`,
    headers: {
      ...(token ? { authorization: `Bearer ${token}` } : {}),
      "content-type": options.contentType ?? "image/png",
    },
    payload: body,
  });
}

async function uploadApproved(token: string): Promise<string> {
  const response = await uploadCreative(token);
  const id = response.json<{ id: string }>().id;
  await database.pool.query("UPDATE ad_creatives SET status = 'approved' WHERE id = $1", [id]);
  return id;
}

describe("GET /api/ads/creatives/:file", () => {
  describe("when the creative exists", () => {
    it("serves the webp bytes", async () => {
      const response = await app.inject("/api/ads/creatives/house-parties-wide.webp");
      expect(response.statusCode).toBe(200);
      expect(response.rawPayload).toEqual(CREATIVE_BYTES);
    });

    it("sends webp type and a day of caching", async () => {
      const response = await app.inject("/api/ads/creatives/house-parties-wide.webp");
      expect(response.headers["content-type"]).toBe("image/webp");
      expect(response.headers["cache-control"]).toBe("public, max-age=86400");
    });

    it("forbids sniffing and scripting", async () => {
      const response = await app.inject("/api/ads/creatives/house-parties-wide.webp");
      expect(response.headers).toMatchObject(LOCKED_DOWN);
    });

    it("replies not modified when the etag matches", async () => {
      const first = await app.inject("/api/ads/creatives/house-parties-wide.webp");
      const response = await app.inject({
        url: "/api/ads/creatives/house-parties-wide.webp",
        headers: { "if-none-match": first.headers.etag as string },
      });
      expect(response.statusCode).toBe(304);
      expect(response.rawPayload).toHaveLength(0);
    });
  });

  describe("when the creative is missing", () => {
    it("replies not found", async () => {
      const response = await app.inject("/api/ads/creatives/house-shop-wide.webp");
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "notFound" });
    });
  });

  describe("when the file name is not a creative id", () => {
    it.each([
      "..%2Fsecret.webp",
      "House.webp",
      "house.jpg",
      "house-parties-wide.png",
      "house.webp.webp",
      ".gitkeep",
      "house-parties-wide",
    ])("replies not found for %s", async (file) => {
      const response = await app.inject(`/api/ads/creatives/${file}`);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "notFound" });
    });
  });

  describe("when the database creative is not approved", () => {
    it("replies not found while pending", async () => {
      const token = (await signUpAdvertiser(app)).token;
      const { id } = (await uploadCreative(token)).json<{ id: string }>();
      const response = await app.inject(`/api/ads/creatives/${id}.png`);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "notFound" });
    });

    it("replies not found once pulled", async () => {
      const token = (await signUpAdvertiser(app)).token;
      const id = await uploadApproved(token);
      await database.pool.query("UPDATE ad_creatives SET status = 'pulled' WHERE id = $1", [id]);
      const response = await app.inject(`/api/ads/creatives/${id}.png`);
      expect(response.statusCode).toBe(404);
    });
  });

  describe("when the database creative is approved", () => {
    it("serves the png with short caching", async () => {
      const token = (await signUpAdvertiser(app)).token;
      const id = await uploadApproved(token);
      const response = await app.inject(`/api/ads/creatives/${id}.png`);
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("image/png");
      expect(response.headers["cache-control"]).toBe("public, max-age=300");
      expect(response.headers).toMatchObject(LOCKED_DOWN);
      expect(response.rawPayload).toEqual(pngBytes(2048, 512));
    });
  });

  describe("when the id is malformed", () => {
    it.each(["ad-..%2Fx.png", "ad-ABCDEF.png", "not-an-ad.png"])(
      "replies not found for %s",
      async (file) => {
        const response = await app.inject(`/api/ads/creatives/${file}`);
        expect(response.statusCode).toBe(404);
        expect(response.json()).toEqual({ error: "notFound" });
      },
    );
  });
});

describe("GET /api/ads/creatives/:file with shipped art", () => {
  const shippedDirectory = fileURLToPath(new URL("../../ads", import.meta.url));
  const shipped = [HOUSE_CREATIVES, PARODY_CREATIVES].flatMap((catalog) =>
    (Object.keys(catalog) as AdSlotKind[]).flatMap((kind) =>
      catalog[kind].map((id) => ({ kind, id })),
    ),
  );
  let shippedApp: FastifyInstance;

  beforeEach(async () => {
    shippedApp = (await buildTestApp(database, { adDirectory: shippedDirectory })).app;
  });
  afterEach(async () => shippedApp.close());

  it.each(shipped)("serves $id at 3/4 slot size", async ({ kind, id }) => {
    const response = await shippedApp.inject(`/api/ads/creatives/${id}.webp`);
    expect(response.statusCode).toBe(200);
    expect(response.headers["cache-control"]).toBe("public, max-age=86400");
    const [width, height] = AD_FACES[kind].pixels;
    expect(lossyWebpDimensions(response.rawPayload)).toEqual({
      width: (width * 3) / 4,
      height: (height * 3) / 4,
    });
  });

  it("replies not found for an unknown parody", async () => {
    const response = await shippedApp.inject("/api/ads/creatives/parody-unknown-wide.webp");
    expect(response.statusCode).toBe(404);
    expect(response.json()).toEqual({ error: "notFound" });
  });
});

describe("POST /api/ads/creatives", () => {
  describe("when the png matches the slot size", () => {
    it("answers 201 with a pending creative", async () => {
      const token = (await signUpAdvertiser(app)).token;
      const response = await uploadCreative(token, { name: "Spring sale" });
      expect(response.statusCode).toBe(201);
      expect(response.json()).toMatchObject({
        id: expect.stringMatching(/^ad-[0-9a-f]{24}$/),
        kind: "billboard",
        name: "Spring sale",
        status: "pending",
        reviewNote: null,
      });
    });
  });

  describe("when the png has the wrong size", () => {
    it("answers 400 with the exact size message", async () => {
      const token = (await signUpAdvertiser(app)).token;
      const response = await uploadCreative(token, { body: pngBytes(512, 512) });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({
        error: "Creative must be exactly 2048×512 pixels for a billboard",
      });
    });
  });

  describe("when the body is not a png", () => {
    it("answers 400 for a jpeg sent as image/png", async () => {
      const token = (await signUpAdvertiser(app)).token;
      const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, ...new Array(60).fill(0)]);
      const response = await uploadCreative(token, { body: jpeg });
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Creative must be a PNG image" });
    });

    it("answers 415 for a json body", async () => {
      const token = (await signUpAdvertiser(app)).token;
      const response = await uploadCreative(token, {
        body: Buffer.from("{}"),
        contentType: "application/json",
      });
      expect(response.statusCode).toBe(415);
      expect(response.json()).toEqual({ error: "Creative must be a PNG image" });
    });
  });

  describe("when the body is larger than the limit", () => {
    it("answers 413 one byte over 3 MB", async () => {
      const token = (await signUpAdvertiser(app)).token;
      const response = await uploadCreative(token, {
        body: Buffer.alloc(AD_MAX_CREATIVE_BYTES + 1),
      });
      expect(response.statusCode).toBe(413);
      expect(response.json()).toEqual({ error: "Creative is larger than 3 MB" });
    });
  });

  describe("when the query is invalid", () => {
    it("answers 400 for an unknown kind", async () => {
      const token = (await signUpAdvertiser(app)).token;
      const response = await uploadCreative(token, { kind: "blimp" });
      expect(response.statusCode).toBe(400);
    });
  });

  describe("when the token is missing", () => {
    it("answers 401 for an upload", async () => {
      const response = await uploadCreative(null);
      expect(response.statusCode).toBe(401);
      expect(response.json()).toEqual({ error: "Authentication required" });
    });
  });
});

describe("GET /api/ads/creatives", () => {
  describe("when two advertisers have uploaded", () => {
    it("lists only own creatives, newest first", async () => {
      const mine = (await signUpAdvertiser(app)).token;
      const theirs = (await signUpAdvertiser(app)).token;
      const older = (await uploadCreative(mine, { name: "Older" })).json<{ id: string }>();
      const newer = (await uploadCreative(mine, { name: "Newer" })).json<{ id: string }>();
      await uploadCreative(theirs, { name: "Foreign" });
      await database.pool.query(
        "UPDATE ad_creatives SET created_at = now() - interval '1 day' WHERE id = $1",
        [older.id],
      );

      const response = await app.inject({
        url: "/api/ads/creatives",
        headers: { authorization: `Bearer ${mine}` },
      });
      expect(response.statusCode).toBe(200);
      expect(response.json().map((c: { id: string }) => c.id)).toEqual([newer.id, older.id]);
    });
  });

  describe("when the token is missing", () => {
    it("answers 401", async () => {
      const response = await app.inject("/api/ads/creatives");
      expect(response.statusCode).toBe(401);
    });
  });
});

describe("GET /api/ads/creatives/:id/preview", () => {
  describe("when the requester owns the creative", () => {
    it("serves the bytes without caching", async () => {
      const owner = await signUpAdvertiser(app);
      const { id } = (await uploadCreative(owner.token)).json<{ id: string }>();
      const response = await app.inject({
        url: `/api/ads/creatives/${id}/preview`,
        headers: { authorization: `Bearer ${owner.token}` },
      });
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toBe("image/png");
      expect(response.headers["cache-control"]).toBe("private, no-store");
      expect(response.headers).toMatchObject(LOCKED_DOWN);
      expect(response.rawPayload).toEqual(pngBytes(2048, 512));
    });
  });

  describe("when another advertiser asks", () => {
    it("replies not found", async () => {
      const owner = await signUpAdvertiser(app);
      const stranger = await signUpAdvertiser(app);
      const { id } = (await uploadCreative(owner.token)).json<{ id: string }>();
      const response = await app.inject({
        url: `/api/ads/creatives/${id}/preview`,
        headers: { authorization: `Bearer ${stranger.token}` },
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "Not found" });
    });
  });

  describe("when an admin asks", () => {
    it("serves another advertiser's creative", async () => {
      const owner = await signUpAdvertiser(app);
      const admin = await signUpAdmin(app, adminIds);
      const { id } = (await uploadCreative(owner.token)).json<{ id: string }>();
      const response = await app.inject({
        url: `/api/ads/creatives/${id}/preview`,
        headers: { authorization: `Bearer ${admin.token}` },
      });
      expect(response.statusCode).toBe(200);
    });
  });

  describe("when the creative does not exist", () => {
    it.each(["ad-000000000000000000000000", "not-an-ad", "ad-..%2Fx"])(
      "replies not found for %s",
      async (id) => {
        const owner = await signUpAdvertiser(app);
        const response = await app.inject({
          url: `/api/ads/creatives/${id}/preview`,
          headers: { authorization: `Bearer ${owner.token}` },
        });
        expect(response.statusCode).toBe(404);
        expect(response.json()).toEqual({ error: "Not found" });
      },
    );
  });

  describe("when the token is missing", () => {
    it("answers 401", async () => {
      const owner = await signUpAdvertiser(app);
      const { id } = (await uploadCreative(owner.token)).json<{ id: string }>();
      const response = await app.inject(`/api/ads/creatives/${id}/preview`);
      expect(response.statusCode).toBe(401);
    });
  });
});
