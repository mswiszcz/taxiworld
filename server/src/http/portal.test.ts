import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { buildTestApp } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";

let database: TestDatabase;
let app: FastifyInstance;
let portalDirectory: string;
let clientDirectory: string;

async function directoryWith(prefix: string, html: string): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), prefix));
  await writeFile(join(directory, "index.html"), html);
  return directory;
}

beforeAll(async () => {
  database = await startTestDatabase();
  portalDirectory = await directoryWith("taxiworld-portal-", "<p>portal</p>");
  clientDirectory = await directoryWith("taxiworld-client-", "<p>game</p>");
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  app = (await buildTestApp(database, { portalDirectory, clientDirectory })).app;
  await app.ready();
});
afterEach(async () => app.close());

describe("advertiser portal", () => {
  it("serves the portal index", async () => {
    const response = await app.inject({ method: "GET", url: "/advertise/" });
    expect(response.statusCode).toBe(200);
    expect(response.body).toBe("<p>portal</p>");
  });

  it("redirects the bare path", async () => {
    const response = await app.inject({ method: "GET", url: "/advertise" });
    expect(response.statusCode).toBe(301);
    expect(response.headers.location).toBe("/advertise/");
  });

  it("keeps game routes on the client", async () => {
    const response = await app.inject({ method: "GET", url: "/play" });
    expect(response.body).toBe("<p>game</p>");
  });

  describe("with a missing portal file", () => {
    it("answers 404, not the game", async () => {
      const response = await app.inject({ method: "GET", url: "/advertise/missing.js" });
      expect(response.statusCode).toBe(404);
    });
  });

  describe("with the ad timers running", () => {
    it("closes cleanly", async () => {
      await expect(app.close()).resolves.toBeUndefined();
    });
  });
});
