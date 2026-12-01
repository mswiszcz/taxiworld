import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp, type TestApp } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let testApp: TestApp;
let app: FastifyInstance;
let adDirectory: string;

const CREATIVE_BYTES = Buffer.from("fake-png-bytes");

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  const root = await mkdtemp(join(tmpdir(), "taxiworld-ad-creatives-"));
  adDirectory = join(root, "ads");
  await mkdir(adDirectory);
  await writeFile(join(adDirectory, "house-parties-wide.png"), CREATIVE_BYTES);
  await writeFile(join(adDirectory, ".gitkeep"), "");
  await writeFile(join(adDirectory, "house-parties-wide"), CREATIVE_BYTES);
  await writeFile(join(root, "secret.png"), "outside-the-ad-directory");
  testApp = await buildTestApp(database, { adDirectory });
  app = testApp.app;
});
afterEach(async () => app.close());

describe("GET /api/ads/creatives/:file", () => {
  describe("when the creative exists", () => {
    it("serves the png bytes", async () => {
      const response = await app.inject("/api/ads/creatives/house-parties-wide.png");
      expect(response.statusCode).toBe(200);
      expect(response.rawPayload).toEqual(CREATIVE_BYTES);
    });

    it("sends png type and a day of caching", async () => {
      const response = await app.inject("/api/ads/creatives/house-parties-wide.png");
      expect(response.headers["content-type"]).toBe("image/png");
      expect(response.headers["cache-control"]).toBe("public, max-age=86400");
    });

    it("replies not modified when the etag matches", async () => {
      const first = await app.inject("/api/ads/creatives/house-parties-wide.png");
      const response = await app.inject({
        url: "/api/ads/creatives/house-parties-wide.png",
        headers: { "if-none-match": first.headers.etag as string },
      });
      expect(response.statusCode).toBe(304);
      expect(response.rawPayload).toHaveLength(0);
    });
  });

  describe("when the creative is missing", () => {
    it("replies not found", async () => {
      const response = await app.inject("/api/ads/creatives/house-shop-wide.png");
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "notFound" });
    });
  });

  describe("when the file name is not a creative id", () => {
    it.each([
      "..%2Fsecret.png",
      "House.png",
      "house.jpg",
      "house.png.png",
      ".gitkeep",
      "house-parties-wide",
    ])("replies not found for %s", async (file) => {
      const response = await app.inject(`/api/ads/creatives/${file}`);
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "notFound" });
    });
  });
});
