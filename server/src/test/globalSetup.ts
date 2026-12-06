import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { TestProject } from "vitest/node";
import { writeMigratedDatabase } from "./database.ts";

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  const directory = await mkdtemp(join(tmpdir(), "taxiworld-test-db-"));
  const path = join(directory, "migrated.tar");
  try {
    await writeMigratedDatabase(path);
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
  project.provide("migratedDatabase", path);
  return () => rm(directory, { recursive: true, force: true });
}
