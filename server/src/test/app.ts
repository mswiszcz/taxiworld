import { mkdtemp, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance } from "fastify";
import RedisMock from "ioredis-mock";
import { buildApp, type AppOptions } from "../app.ts";
import type { TestDatabase } from "./database.ts";
import { TEST_DAY, buildTestCity } from "./fixtures.ts";

let fixtureDirectory: Promise<string> | null = null;
let emptyAdDirectory: Promise<string> | null = null;

async function writeFixtureDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), "taxiworld-cities-"));
  await writeFile(join(directory, "london.json"), JSON.stringify(buildTestCity()));
  return directory;
}

export function cityDirectoryWithFixture(): Promise<string> {
  fixtureDirectory ??= writeFixtureDirectory();
  return fixtureDirectory;
}

export function adDirectoryForTests(): Promise<string> {
  emptyAdDirectory ??= mkdtemp(join(tmpdir(), "taxiworld-ads-"));
  return emptyAdDirectory;
}

export interface TestApp {
  app: FastifyInstance;
  redis: InstanceType<typeof RedisMock>;
}

export async function buildTestApp(
  database: TestDatabase,
  overrides: Partial<AppOptions> = {},
): Promise<TestApp> {
  const redis = new RedisMock();
  await redis.flushall();
  const app = await buildApp({
    pool: database.pool,
    redis,
    cityDirectory: await cityDirectoryWithFixture(),
    adDirectory: await adDirectoryForTests(),
    today: () => TEST_DAY,
    paidAds: true,
    ownAccounts: true,
    ...overrides,
  });
  app.addHook("onClose", async () => redis.disconnect());
  return { app, redis };
}

export async function registerUser(
  app: FastifyInstance,
  username = "cabbie_carl",
  password = "correct-horse",
): Promise<{ token: string; user: { id: string; username: string } }> {
  const response = await app.inject({
    method: "POST",
    url: "/api/auth/register",
    payload: { username, password },
  });
  if (response.statusCode !== 201) throw new Error(`register failed: ${response.body}`);
  return response.json();
}
