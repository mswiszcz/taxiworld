import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { captureName, captureQuery, parseSize } from "./captureSpec.ts";
import { parseViews } from "./captureViews.ts";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const READY_TIMEOUT_MS = 180_000;
const POLL_MS = 2000;

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:5173" },
    shots: { type: "string", default: "corner,pickup,traffic" },
    views: { type: "string", default: "" },
    fx: { type: "string", default: "none" },
    cars: { type: "string", default: "cabbie" },
    exhausts: { type: "string", default: "0" },
    blurs: { type: "string", default: "0" },
    query: { type: "string", default: "" },
    tag: { type: "string", default: "" },
    size: { type: "string", default: "1600x900" },
    profiles: { type: "string", default: "desktop,phone,low" },
    session: { type: "string", default: "tw-capture" },
    out: { type: "string" },
  },
});

function browser(...args: string[]): string {
  return execFileSync("agent-browser", ["--session", values.session, ...args], {
    encoding: "utf8",
  }).trim();
}

function evaluate(expression: string): unknown {
  let result: unknown = JSON.parse(browser("eval", `JSON.stringify(${expression})`));
  while (typeof result === "string") result = JSON.parse(result);
  return result;
}

async function waitForCamera(): Promise<void> {
  const deadline = Date.now() + READY_TIMEOUT_MS;
  while (Date.now() < deadline) {
    const state = evaluate("{ ready: window.__camera?.ready, error: window.__camera?.error }") as {
      ready?: boolean;
      error?: string;
    };
    if (state.error) throw new Error(state.error);
    if (state.ready) return;
    await new Promise((done) => setTimeout(done, POLL_MS));
  }
  throw new Error("dev camera was not ready in time");
}

function list(value: string): string[] {
  return value.split(",").filter(Boolean);
}

function stamp(): string {
  const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" }).trim();
  return `${new Date().toISOString().replace(/[:.]/g, "-").slice(0, 19)}-${commit}`;
}

const SIZE = parseSize(values.size);
const out = resolve(values.out ?? join(REPO, "tools/art/captures", stamp()));
mkdirSync(out, { recursive: true });
const entries = [];
try {
  browser("open", "about:blank");
  browser("set", "viewport", String(SIZE.width), String(SIZE.height));
  const targets = list(values.shots).flatMap((shot) =>
    list(values.fx).flatMap((fx) =>
      list(values.cars).flatMap((car) =>
        list(values.exhausts).flatMap((exhaust) =>
          list(values.blurs).flatMap((blur) =>
            list(values.profiles).map((profile) => {
              const spec = {
                shot,
                fx,
                car,
                exhaust,
                blur,
                profile,
                query: values.query,
                tag: values.tag,
              };
              const query = captureQuery(spec);
              query.set("ui", "0");
              return { entry: { name: captureName(spec), ...spec }, query };
            }),
          ),
        ),
      ),
    ),
  );
  const views = parseViews(values.views).map(({ name, ...camera }) => ({
    entry: { name, shot: "free", fx: "none", profile: "desktop" },
    query: new URLSearchParams({
      profile: "desktop",
      ui: "0",
      ...Object.fromEntries(Object.entries(camera).map(([key, value]) => [key, String(value)])),
    }),
  }));
  for (const { entry, query } of [...targets, ...views]) {
    browser("open", `${values.url}/dev/city-editor.html?${query}`);
    await waitForCamera();
    const measured = evaluate("{ look: window.__camera.look(), stats: window.__camera.stats }");
    browser("screenshot", join(out, `${entry.name}.png`));
    entries.push({ ...entry, ...(measured as object) });
    console.log(`captured ${entry.name}`);
  }
} finally {
  browser("close");
}
const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const metrics = { capturedAt: new Date().toISOString(), commit, size: SIZE, entries };
writeFileSync(join(out, "metrics.json"), `${JSON.stringify(metrics, null, 2)}\n`);
console.log(`wrote ${entries.length} captures and metrics.json to ${out}`);
