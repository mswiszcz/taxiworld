import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

const ALLOWED = "https://www.crazygames.com";
const FOREIGN = "https://evil.example.com";
const CREATIVE = "/api/ads/creatives/parody-crack-on-wide.webp";

let database: TestDatabase;
let adDirectory: string;
let app: FastifyInstance;

beforeAll(async () => {
  database = await startTestDatabase();
  adDirectory = await mkdtemp(join(tmpdir(), "taxiworld-cors-ads-"));
  await writeFile(join(adDirectory, "parody-crack-on-wide.webp"), "webp-bytes");
});
afterAll(async () => database.stop());
afterEach(async () => app.close());

async function start(corsOrigins?: string[]): Promise<void> {
  await database.reset();
  app = (await buildTestApp(database, { adDirectory, corsOrigins })).app;
}

function preflight(origin: string) {
  return app.inject({
    method: "OPTIONS",
    url: "/api/me",
    headers: {
      origin,
      "access-control-request-method": "GET",
      "access-control-request-headers": "authorization",
    },
  });
}

describe("CORS", () => {
  describe("with allowed origins", () => {
    beforeEach(async () => start(["https://*.crazygames.com"]));

    it("answers a preflight from an allowed origin", async () => {
      const response = await preflight(ALLOWED);
      expect(response.statusCode).toBe(204);
      expect(response.headers["access-control-allow-origin"]).toBe(ALLOWED);
      expect(response.headers["access-control-allow-headers"]).toBe("Authorization, Content-Type");
      expect(response.headers["access-control-allow-credentials"]).toBeUndefined();
    });

    it("gives a foreign origin no grant", async () => {
      const response = await preflight(FOREIGN);
      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
    });

    it("lets an allowed origin read creatives", async () => {
      const response = await app.inject({ url: CREATIVE, headers: { origin: ALLOWED } });
      expect(response.statusCode).toBe(200);
      expect(response.headers["access-control-allow-origin"]).toBe(ALLOWED);
    });

    it("lets an allowed origin read the API and exposes ETag", async () => {
      const response = await app.inject({ url: "/health", headers: { origin: ALLOWED } });
      expect(response.headers["access-control-allow-origin"]).toBe(ALLOWED);
      expect(String(response.headers["access-control-expose-headers"]).toLowerCase()).toContain(
        "etag",
      );
    });
  });

  describe("without allowed origins", () => {
    beforeEach(async () => start());

    it("sends no CORS headers", async () => {
      const response = await preflight(ALLOWED);
      expect(response.headers["access-control-allow-origin"]).toBeUndefined();
      const creative = await app.inject({ url: CREATIVE, headers: { origin: ALLOWED } });
      expect(creative.headers["access-control-allow-origin"]).toBeUndefined();
    });
  });
});
