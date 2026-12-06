import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  passportPage,
  type CityData,
  type Landmark,
  type PassportResponse,
} from "@taxiworld/shared";
import type { FastifyInstance } from "fastify";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { PassportRepository } from "../db/passport.ts";
import { createCityRuntime } from "../game/simulation.ts";
import { buildTestApp, registerUser } from "../test/app.ts";
import { startTestDatabase, type TestDatabase } from "../test/database.ts";
import { buildTestCity } from "../test/fixtures.ts";

let database: TestDatabase;
let app: FastifyInstance;

const testRuntime = createCityRuntime("london", buildTestCity());
const page = passportPage(testRuntime.data.landmarks, testRuntime.dropoffs);

beforeAll(async () => {
  database = await startTestDatabase();
});
afterAll(async () => database.stop());
beforeEach(async () => {
  await database.reset();
  app = (await buildTestApp(database)).app;
});
afterEach(async () => app.close());

function cityWithIsland(): CityData {
  const base = buildTestCity();
  const island: Landmark = { id: "island", name: "Island", position: [5000, 5000] };
  return { ...base, landmarks: [...base.landmarks, island] };
}

async function appWithCity(city: CityData): Promise<FastifyInstance> {
  const directory = await mkdtemp(join(tmpdir(), "taxiworld-island-cities-"));
  await writeFile(join(directory, "london.json"), JSON.stringify(city));
  return (await buildTestApp(database, { cityDirectory: directory })).app;
}

function getPassport(token: string | null, query = "?city=london") {
  return app.inject({
    url: `/api/passport${query}`,
    headers: token ? { authorization: `Bearer ${token}` } : {},
  });
}

describe("GET /api/passport", () => {
  it("requires a session", async () => {
    expect((await getPassport(null)).statusCode).toBe(401);
  });

  describe("when the city is missing or unknown", () => {
    it("answers 400 without a city", async () => {
      const { token } = await registerUser(app);
      const response = await getPassport(token, "");
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Unknown city" });
    });

    it("answers 400 for a non-public city", async () => {
      const { token } = await registerUser(app);
      const response = await getPassport(token, "?city=london-soho");
      expect(response.statusCode).toBe(400);
      expect(response.json()).toEqual({ error: "Unknown city" });
    });

    it("answers 404 without city data", async () => {
      const empty = await mkdtemp(join(tmpdir(), "taxiworld-empty-cities-"));
      const emptyApp = (await buildTestApp(database, { cityDirectory: empty })).app;
      const { token } = await registerUser(emptyApp);
      const response = await emptyApp.inject({
        url: "/api/passport?city=london",
        headers: { authorization: `Bearer ${token}` },
      });
      expect(response.statusCode).toBe(404);
      expect(response.json()).toEqual({ error: "Unknown city" });
      await emptyApp.close();
    });
  });

  describe("when the player holds stamps", () => {
    it("lists the page in order with states", async () => {
      const { token, user } = await registerUser(app);
      const [first, second] = page;
      await new PassportRepository(database.pool).save(database.pool, user.id, "london", [
        { landmark: first!, gold: true },
      ]);
      const body: PassportResponse = (await getPassport(token)).json();
      expect(body.city).toBe("london");
      expect(body.stamps.map((stamp) => stamp.landmark)).toEqual(page);
      expect(body.stamps[0]).toEqual({
        landmark: first,
        name: testRuntime.data.landmarks.find((landmark) => landmark.id === first)!.name,
        gold: true,
      });
      expect(body.stamps[1]).toMatchObject({ landmark: second, gold: null });
    });

    it("leaves out landmarks without a drop-off", async () => {
      const city = cityWithIsland();
      const runtime = createCityRuntime("london", city);
      const expected = passportPage(runtime.data.landmarks, runtime.dropoffs);
      expect(runtime.data.landmarks.map((landmark) => landmark.id)).toContain("island");
      expect(expected).not.toContain("island");
      const islandApp = await appWithCity(city);
      const { token } = await registerUser(islandApp);
      const body: PassportResponse = (
        await islandApp.inject({
          url: "/api/passport?city=london",
          headers: { authorization: `Bearer ${token}` },
        })
      ).json();
      expect(body.stamps.map((stamp) => stamp.landmark)).toEqual(expected);
      expect(body.total).toBe(expected.length);
      await islandApp.close();
    });

    it("reports a plain stamp as gold false", async () => {
      const { token, user } = await registerUser(app);
      await new PassportRepository(database.pool).save(database.pool, user.id, "london", [
        { landmark: page[0]!, gold: false },
      ]);
      const body: PassportResponse = (await getPassport(token)).json();
      expect(body.stamps[0]).toMatchObject({ gold: false });
    });

    it("hides stamps off the page", async () => {
      const { token, user } = await registerUser(app);
      await new PassportRepository(database.pool).save(database.pool, user.id, "london", [
        { landmark: "removed-landmark", gold: true },
      ]);
      const body: PassportResponse = (await getPassport(token)).json();
      expect(body.stamps.map((stamp) => stamp.landmark)).toEqual(page);
      expect(body.stamps.every((stamp) => stamp.gold === null)).toBe(true);
    });

    it("counts the page as total", async () => {
      const { token } = await registerUser(app);
      const body: PassportResponse = (await getPassport(token)).json();
      expect(body.total).toBe(page.length);
      expect(body.total).toBe(body.stamps.length);
    });

    it("does not show another player's stamps", async () => {
      const owner = await registerUser(app, "cabbie_carl");
      const other = await registerUser(app, "cabbie_dana");
      await new PassportRepository(database.pool).save(database.pool, owner.user.id, "london", [
        { landmark: page[0]!, gold: true },
      ]);
      const body: PassportResponse = (await getPassport(other.token)).json();
      expect(body.stamps.every((stamp) => stamp.gold === null)).toBe(true);
    });
  });
});
