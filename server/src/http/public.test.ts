import { fileURLToPath } from "node:url";
import Fastify from "fastify";
import { SCHOOL_LEVEL_ID } from "@taxiworld/shared";
import { describe, expect, it } from "vitest";
import { CityStore } from "../cities/cityStore.ts";
import type { ShiftRepository } from "../db/shifts.ts";
import { registerPublicRoutes } from "./public.ts";

const DATA_DIRECTORY = fileURLToPath(new URL("../../../shared/data", import.meta.url));

async function request(url: string, { healthy = true, cities = {} as CityStore } = {}) {
  const app = Fastify();
  registerPublicRoutes(app, {
    pool: { query: async () => ({ rows: [] }) } as never,
    redis: { ping: async () => "PONG" },
    cities,
    shifts: {} as ShiftRepository,
    worlds: { healthy: () => healthy },
    today: () => "2026-12-06",
  });
  const response = await app.inject(url);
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
});

describe("GET /api/leaderboard", () => {
  describe("with the school level as city", () => {
    it("rejects it", async () => {
      const response = await request(`/api/leaderboard?city=${SCHOOL_LEVEL_ID}`);
      expect(response.statusCode).toBe(400);
    });
  });
});
