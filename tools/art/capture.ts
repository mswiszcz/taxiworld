import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const REPO = fileURLToPath(new URL("../..", import.meta.url));
const SIZE = { width: 1600, height: 900 };
const READY_TIMEOUT_MS = 180_000;
const POLL_MS = 2000;

const { values } = parseArgs({
  options: {
    url: { type: "string", default: "http://localhost:5173" },
    shots: { type: "string", default: "corner,pickup,traffic" },
    views: { type: "string", default: "" },
    fx: { type: "string", default: "none" },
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

const out = resolve(values.out ?? join(REPO, "tools/art/captures", stamp()));
mkdirSync(out, { recursive: true });
const entries = [];
try {
  browser("open", "about:blank");
  browser("set", "viewport", String(SIZE.width), String(SIZE.height));
  const targets = list(values.shots).flatMap((shot) =>
    list(values.fx).flatMap((fx) =>
      list(values.profiles).map((profile) => ({
        name: [shot, fx === "none" ? undefined : fx, profile].filter(Boolean).join("-"),
        shot,
        fx,
        profile,
        query: new URLSearchParams({ shot, profile, ...(fx === "none" ? {} : { fx }) }),
      })),
    ),
  );
  const views = values.views
    .split(";")
    .filter(Boolean)
    .map((view) => {
      const [name, camera] = view.split(":");
      const [x, y, h, yaw, pitch, fov] = (camera ?? "").split("/");
      if (!name || fov === undefined)
        throw new Error(`View "${view}" must be name:x/y/h/yaw/pitch/fov`);
      return {
        name,
        shot: "free",
        fx: "none",
        profile: "desktop",
        query: new URLSearchParams({ profile: "desktop", x, y, h, yaw, pitch, fov } as Record<
          string,
          string
        >),
      };
    });
  for (const { query, ...target } of [...targets, ...views]) {
    browser("open", `${values.url}/dev/camera.html?${query}`);
    await waitForCamera();
    const measured = evaluate("{ look: window.__camera.look(), stats: window.__camera.stats }");
    browser("screenshot", join(out, `${target.name}.png`));
    entries.push({ ...target, ...(measured as object) });
    console.log(`captured ${target.name}`);
  }
} finally {
  browser("close");
}
const commit = execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim();
const metrics = { capturedAt: new Date().toISOString(), commit, size: SIZE, entries };
writeFileSync(join(out, "metrics.json"), `${JSON.stringify(metrics, null, 2)}\n`);
console.log(`wrote ${entries.length} captures and metrics.json to ${out}`);
