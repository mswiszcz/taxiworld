import { execFileSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const BLENDER = "/Applications/Blender.app/Contents/MacOS/Blender";
const ALL_CARS = [
  "cabbie",
  "roadster",
  "cruiser",
  "hatch",
  "float",
  "cart",
  "tuktuk",
  "icecream",
  "ecar",
  "cabrio",
  "limo",
  "pickup",
] as const;

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: "string" },
    "blender-only": { type: "boolean", default: false },
    "game-only": { type: "boolean", default: false },
    "diff-against": { type: "string" },
    url: { type: "string", default: "http://localhost:5173" },
  },
});

const cars = positionals.length ? positionals : [...ALL_CARS];
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const outDir = resolve(values.out ?? join(REPO, "tools/art/captures", `cars-${stamp}`));
mkdirSync(outDir, { recursive: true });

function run(cmd: string, args: readonly string[]): void {
  execFileSync(cmd, args, { cwd: REPO, stdio: "inherit" });
}

run("npm", ["run", "art:audit"]);
run("npm", ["run", "art:check"]);

if (!values["game-only"]) {
  const blenderDir = join(outDir, "blender");
  mkdirSync(blenderDir, { recursive: true });
  for (const car of cars) {
    run(BLENDER, [
      "--background",
      "--factory-startup",
      "--python-exit-code",
      "1",
      "--python",
      "tools/art/inspect_model.py",
      "--",
      `client/public/models/${car}.glb`,
      "--out",
      join(blenderDir, `${car}_inspect.png`),
    ]);
  }
  if (values["diff-against"]) {
    run("node", [
      "tools/art/diff.ts",
      join(resolve(values["diff-against"]), "blender"),
      blenderDir,
    ]);
  }
}

if (!values["blender-only"]) {
  const gameDir = join(outDir, "game");
  const args = ["tools/art/inspect_game.ts", ...cars, "--out", gameDir, "--url", values.url];
  if (values["diff-against"]) {
    args.push("--diff-against", join(resolve(values["diff-against"]), "game"));
  }
  run("node", args);
}

console.log(`inspect:cars complete in ${outDir}`);
