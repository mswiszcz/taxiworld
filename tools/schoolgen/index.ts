import { writeFile } from "node:fs/promises";
import { join } from "node:path";
import { buildSchoolLevel } from "./layout.ts";

const outFile = join(import.meta.dirname, "../../shared/data/school.json");
await writeFile(outFile, JSON.stringify(buildSchoolLevel()));
console.log(`Wrote ${outFile}`);
