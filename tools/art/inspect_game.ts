import { execFileSync, spawn, type ChildProcess } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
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
    url: { type: "string", default: "http://localhost:5173" },
    out: { type: "string" },
    "diff-against": { type: "string" },
    session: { type: "string", default: "tw-car-sheet" },
  },
});

const cars = positionals.length ? positionals : [...ALL_CARS];
const stamp = new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19);
const outDir = resolve(values.out ?? join(REPO, "tools/art/captures", `game-${stamp}`));
mkdirSync(outDir, { recursive: true });

function browser(...args: string[]): string {
  return execFileSync("agent-browser", ["--session", values.session, ...args], {
    encoding: "utf8",
  }).trim();
}

function evaluate(expr: string): unknown {
  let out: unknown = JSON.parse(browser("eval", `JSON.stringify(${expr})`));
  while (typeof out === "string") out = JSON.parse(out);
  return out;
}

async function isReachable(url: string): Promise<boolean> {
  try {
    const res = await fetch(url);
    return res.ok || res.status < 500;
  } catch {
    return false;
  }
}

async function ensureVite(baseUrl: string): Promise<ChildProcess | undefined> {
  if (await isReachable(baseUrl)) return undefined;
  const parsed = new URL(baseUrl);
  const port = parsed.port || "5173";
  const child = spawn("npx", ["vite", "--port", port, "--strictPort"], {
    cwd: join(REPO, "client"),
    stdio: "ignore",
  });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (await isReachable(baseUrl)) return child;
    await new Promise((r) => setTimeout(r, 300));
  }
  child.kill("SIGTERM");
  throw new Error(`Timed out waiting for Vite at ${baseUrl}`);
}

async function waitForSheetReady(): Promise<void> {
  const deadline = Date.now() + 60_000;
  while (Date.now() < deadline) {
    const state = evaluate(
      "({ ready: window.__carSheet?.ready, error: window.__carSheet?.error })",
    ) as { ready?: boolean; error?: string };
    if (state.error) throw new Error(state.error);
    if (state.ready) return;
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error("Timed out waiting for window.__carSheet.ready");
}

let viteProc: ChildProcess | undefined;
try {
  viteProc = await ensureVite(values.url);
  browser("open", "about:blank");
  browser("set", "viewport", "1920", "1800");
  browser("open", `${values.url}/dev/car-sheet.html?car=${encodeURIComponent(cars[0]!)}`);
  await waitForSheetReady();

  const manifest: Record<string, unknown>[] = [];
  for (let i = 0; i < cars.length; i++) {
    const car = cars[i]!;
    if (i > 0) {
      browser("eval", `void window.__carSheet.renderCar(${JSON.stringify(car)})`);
      const deadline = Date.now() + 30_000;
      while (Date.now() < deadline) {
        const state = evaluate(
          "({ rendering: window.__carSheet.rendering, error: window.__carSheet.error, car: window.__carSheet.lastMetrics?.car })",
        ) as { rendering: boolean; error?: string; car?: string };
        if (state.error) throw new Error(state.error);
        if (!state.rendering && state.car === car) break;
        await new Promise((r) => setTimeout(r, 150));
      }
    }
    const metrics = evaluate("window.__carSheet.lastMetrics") as Record<string, unknown>;
    const pngPath = join(outDir, `${car}_game.png`);
    browser("screenshot", pngPath);
    manifest.push({ file: `${car}_game.png`, ...metrics });
    console.log(`wrote ${pngPath} (${JSON.stringify(metrics)})`);
  }

  writeFileSync(join(outDir, "manifest.json"), `${JSON.stringify(manifest, null, 2)}\n`);

  if (values["diff-against"]) {
    execFileSync(
      "node",
      [join(REPO, "tools/art/diff.ts"), resolve(values["diff-against"]), outDir],
      { stdio: "inherit" },
    );
  }
} finally {
  try {
    browser("close");
  } catch {
    // ignore if session never opened
  }
  if (viteProc) {
    viteProc.kill("SIGTERM");
  }
}
