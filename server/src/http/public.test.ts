import { createHash } from "node:crypto";
import { mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { brotliCompressSync } from "node:zlib";
import Fastify from "fastify";
import { SCHOOL_LEVEL_ID, cityPackFilename } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { CityStore } from "../cities/cityStore.ts";
import type { ShiftRepository } from "../db/shifts.ts";
import { registerPublicRoutes } from "./public.ts";

const DATA_DIRECTORY = fileURLToPath(new URL("../../../shared/data", import.meta.url));

async function request(
  url: string,
  {
    healthy = true,
    cities = {} as CityStore,
    headers = {},
  }: { healthy?: boolean; cities?: CityStore; headers?: Record<string, string> } = {},
) {
  const app = Fastify();
  registerPublicRoutes(app, {
    pool: { query: async () => ({ rows: [] }) } as never,
    redis: { ping: async () => "PONG" },
    cities,
    shifts: {} as ShiftRepository,
    worlds: { healthy: () => healthy },
    today: () => "2026-12-06",
  });
  const response = await app.inject({ url, headers });
  await app.close();
  return response;
}

function health(healthy: boolean) {
  return request("/health", { healthy });
}

function withShippedLevels() {
  return { cities: new CityStore(DATA_DIRECTORY, { warn: () => undefined }) };
}

describe("GET /health", () => {
  describe("with stores up but no world worker alive", () => {
    it("reports unavailable", async () => {
      const response = await health(false);
      expect(response.statusCode).toBe(503);
      expect(response.json()).toEqual({ ok: false });
    });
  });

  describe("with stores and world workers up", () => {
    it("is ok", async () => {
      const response = await health(true);
      expect(response.statusCode).toBe(200);
    });
  });
});

describe("GET /api/cities/:id", () => {
  describe("with the school level", () => {
    it("serves the level", async () => {
      const response = await request(`/api/cities/${SCHOOL_LEVEL_ID}`, withShippedLevels());
      expect(response.statusCode).toBe(200);
      expect(response.json()).toMatchObject({ id: SCHOOL_LEVEL_ID, adSlots: [] });
    });
  });

  describe("with an unknown id", () => {
    it("is not found", async () => {
      const response = await request("/api/cities/nope", withShippedLevels());
      expect(response.statusCode).toBe(404);
    });
  });

  describe("with a district id", () => {
    it("is not found", async () => {
      const response = await request("/api/cities/london-soho", withShippedLevels());
      expect(response.statusCode).toBe(404);
    });
  });
});

describe("GET /api/cities/:id/events", () => {
  describe("with a district id", () => {
    it("returns empty events for the day", async () => {
      const response = await request(
        "/api/cities/london-soho/events?day=2026-12-06",
        withShippedLevels(),
      );
      expect(response.statusCode).toBe(200);
      expect(response.json()).toEqual({ day: "2026-12-06", events: [] });
    });
  });
});

describe("GET /api/cities/:id/pack/:quality", () => {
  it("rejects unknown city or quality with 404", async () => {
    const unknownCity = await request("/api/cities/nope/pack/desktop", withShippedLevels());
    const unknownQuality = await request(
      `/api/cities/${SCHOOL_LEVEL_ID}/pack/ultra`,
      withShippedLevels(),
    );
    expect(unknownCity.statusCode).toBe(404);
    expect(unknownQuality.statusCode).toBe(404);
  });

  it("serves pre-baked brotli pack with immutable caching when versioned", async () => {
    const dir = mkdtempSync(join(tmpdir(), "taxiworld-pack-"));
    try {
      const schoolJson = readFileSync(join(DATA_DIRECTORY, `${SCHOOL_LEVEL_ID}.json`), "utf8");
      writeFileSync(join(dir, `${SCHOOL_LEVEL_ID}.json`), schoolJson);
      const hash = createHash("sha256").update(schoolJson).digest("base64url").slice(0, 22);
      const payload = Buffer.from("TWCT-test-pack");
      mkdirSync(join(dir, ".baked"), { recursive: true });
      writeFileSync(
        join(dir, ".baked", `${cityPackFilename(SCHOOL_LEVEL_ID, hash, "desktop")}.br`),
        brotliCompressSync(payload),
      );
      const store = new CityStore(dir, { warn: () => undefined });

      const unversioned = await request(`/api/cities/${SCHOOL_LEVEL_ID}/pack/desktop`, {
        cities: store,
        headers: { "accept-encoding": "br" },
      });
      expect(unversioned.statusCode).toBe(200);
      expect(unversioned.headers["cache-control"]).toBe("no-cache");
      expect(unversioned.headers["content-encoding"]).toBe("br");

      const versioned = await request(`/api/cities/${SCHOOL_LEVEL_ID}/pack/desktop?v=${hash}`, {
        cities: store,
        headers: { "accept-encoding": "br" },
      });
      expect(versioned.statusCode).toBe(200);
      expect(versioned.headers["cache-control"]).toBe("public, max-age=31536000, immutable");

      const notModified = await request(`/api/cities/${SCHOOL_LEVEL_ID}/pack/desktop?v=${hash}`, {
        cities: store,
        headers: { "if-none-match": `"${hash}-desktop"` },
      });
      expect(notModified.statusCode).toBe(304);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("serves compact london-westminster baked pack keyed by london hash", async () => {
    const dir = mkdtempSync(join(tmpdir(), "taxiworld-westminster-pack-"));
    try {
      const londonJson = readFileSync(join(DATA_DIRECTORY, "london.json"), "utf8");
      writeFileSync(join(dir, "london.json"), londonJson);
      const hash = createHash("sha256").update(londonJson).digest("base64url").slice(0, 22);
      const payload = Buffer.from("TWCT-westminster");
      mkdirSync(join(dir, ".baked"), { recursive: true });
      writeFileSync(
        join(dir, ".baked", `${cityPackFilename("london-westminster", hash, "low")}.br`),
        brotliCompressSync(payload),
      );
      const store = new CityStore(dir, { warn: () => undefined });

      const response = await request(`/api/cities/london-westminster/pack/low?v=${hash}`, {
        cities: store,
        headers: { "accept-encoding": "br" },
      });
      expect(response.statusCode).toBe(200);
      expect(response.headers["content-encoding"]).toBe("br");
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("GET /api/leaderboard", () => {
  describe("with the school level as city", () => {
    it("rejects it", async () => {
      const response = await request(`/api/leaderboard?city=${SCHOOL_LEVEL_ID}`);
      expect(response.statusCode).toBe(400);
    });
  });
});
