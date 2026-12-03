import Fastify from "fastify";
import { describe, expect, it } from "vitest";
import type { CityStore } from "../cities/cityStore.ts";
import type { ShiftRepository } from "../db/shifts.ts";
import { registerPublicRoutes } from "./public.ts";

async function health(healthy: boolean) {
  const app = Fastify();
  registerPublicRoutes(app, {
    pool: { query: async () => ({ rows: [] }) } as never,
    redis: { ping: async () => "PONG" },
    cities: {} as CityStore,
    shifts: {} as ShiftRepository,
    worlds: { healthy: () => healthy },
  });
  const response = await app.inject("/health");
  await app.close();
  return response;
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
