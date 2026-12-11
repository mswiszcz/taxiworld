import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { readdir, readFile, writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import { join } from "node:path";
import { promisify } from "node:util";
import type { CityData } from "../../../shared/src/city.ts";
import {
  applyCityEdits,
  cityEditsSchema,
  emptyCityEdits,
  formatCityEdits,
  type CityEdits,
} from "../../../shared/src/cityEdits.ts";
import type { Plugin } from "vite";
import { z } from "zod";
import { CITY_EDITOR_API_PREFIX } from "./cityEditor/types.ts";

export { CITY_EDITOR_API_PREFIX };

const execFileAsync = promisify(execFile);

const MAX_BODY_BYTES = 4 * 1024 * 1024;
const CITY_ROUTE_RE = /^\/([a-z0-9-]+)(?:\/(bake))?$/;

export interface CityEditorRoute {
  cityId: string;
  action: "data" | "bake";
}

export function parseCityEditorRoute(url: string | undefined): CityEditorRoute | null {
  if (!url) return null;
  const pathOnly = url.split("?")[0] ?? "";
  const match = CITY_ROUTE_RE.exec(pathOnly);
  if (!match) return null;
  return {
    cityId: match[1]!,
    action: match[2] === "bake" ? "bake" : "data",
  };
}

export function legacyCameraRedirectUrl(url: string | undefined): string | null {
  if (!url) return null;
  const qIndex = url.indexOf("?");
  const pathOnly = qIndex >= 0 ? url.slice(0, qIndex) : url;
  if (pathOnly !== "/dev/camera.html") return null;
  const query = qIndex >= 0 ? url.slice(qIndex) : "";
  return `/dev/city-editor.html${query}`;
}

export function devIndexRedirectUrl(url: string | undefined): string | null {
  if (!url) return null;
  const qIndex = url.indexOf("?");
  const pathOnly = qIndex >= 0 ? url.slice(0, qIndex) : url;
  if (pathOnly !== "/dev") return null;
  const query = qIndex >= 0 ? url.slice(qIndex) : "";
  return `/dev/${query}`;
}

export interface CityEditorSaveRequest {
  method: string | undefined;
  contentType: string | undefined;
  origin: string | undefined;
  host: string | undefined;
  body: string;
}

export interface CityEditorSaveResult {
  status: number;
  message: string;
  edits?: CityEdits;
}

function originHost(origin: string): string | undefined {
  return URL.canParse(origin) ? new URL(origin).host : undefined;
}

export function sameOriginRequest(origin: string | undefined, host: string | undefined): boolean {
  return origin === undefined || originHost(origin) === host;
}

export function validateCityEditorSave(request: CityEditorSaveRequest): CityEditorSaveResult {
  if (request.method !== "POST") return { status: 405, message: "Only POST is allowed." };
  if (!sameOriginRequest(request.origin, request.host)) {
    return { status: 403, message: "Cross-origin saves are refused." };
  }
  if (!request.contentType?.startsWith("application/json")) {
    return { status: 415, message: "Send city edits as application/json." };
  }
  let json: unknown;
  try {
    json = JSON.parse(request.body);
  } catch {
    return { status: 400, message: "The body is not valid JSON." };
  }
  const parsed = cityEditsSchema.safeParse(json);
  if (!parsed.success) {
    return { status: 422, message: z.prettifyError(parsed.error) };
  }
  return { status: 200, message: "Valid.", edits: parsed.data };
}

export function cityEditorPlugin(dataDir: string, rootDir: string): Plugin {
  return {
    name: "taxiworld-city-editor",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use((request, response, next) => {
        const redirectTarget =
          devIndexRedirectUrl(request.url) ?? legacyCameraRedirectUrl(request.url);
        if (redirectTarget) {
          response.statusCode = 302;
          response.setHeader("Location", redirectTarget);
          response.end();
          return;
        }
        next();
      });
      server.middlewares.use(CITY_EDITOR_API_PREFIX, (request, response) => {
        handleRequest(request, response, dataDir, rootDir).catch((error: unknown) => {
          if (!response.headersSent) {
            sendJson(response, 500, { error: `City editor server error: ${String(error)}` });
          }
        });
      });
    },
  };
}

async function handleRequest(
  request: IncomingMessage,
  response: ServerResponse,
  dataDir: string,
  rootDir: string,
): Promise<void> {
  const route = parseCityEditorRoute(request.url);
  if (!route) {
    sendJson(response, 404, { error: "Unknown city editor route." });
    return;
  }

  if (route.action === "bake") {
    if (request.method !== "POST") {
      sendJson(response, 405, { error: "Only POST is allowed." });
      return;
    }
    if (!sameOriginRequest(request.headers.origin, request.headers.host)) {
      sendJson(response, 403, { error: "Cross-origin requests are refused." });
      return;
    }
    const tsxBin = join(rootDir, "node_modules/.bin/tsx");
    const script = join(rootDir, "tools/citybake/index.ts");
    try {
      const { stdout, stderr } = await execFileAsync(tsxBin, [script, "--force", route.cityId], {
        cwd: rootDir,
        maxBuffer: 4 * 1024 * 1024,
      });
      sendJson(response, 200, { ok: true, output: [stdout, stderr].filter(Boolean).join("\n") });
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      sendJson(response, 500, { ok: false, error: msg });
    }
    return;
  }

  const cityPath = join(dataDir, `${route.cityId}.json`);
  const editsPath = join(dataDir, `${route.cityId}.edits.json`);

  if (request.method === "GET") {
    const cityJson = await readFile(cityPath, "utf8").catch((err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return null;
      throw err;
    });
    if (cityJson === null) {
      sendJson(response, 404, { error: `City "${route.cityId}" not found.` });
      return;
    }
    const editsRaw = await readFile(editsPath, "utf8").catch((err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return null;
      throw err;
    });
    const edits = editsRaw ? cityEditsSchema.parse(JSON.parse(editsRaw)) : emptyCityEdits();
    const entries = await readdir(dataDir);
    const availableCities = entries
      .filter((name) => name.endsWith(".json") && !name.endsWith(".edits.json"))
      .map((name) => name.slice(0, -5))
      .sort();
    sendJson(response, 200, {
      city: JSON.parse(cityJson) as CityData,
      edits,
      hasEditsFile: editsRaw !== null,
      availableCities,
    });
    return;
  }

  if (request.method === "POST") {
    const body = await readBody(request);
    if (body === undefined) {
      sendJson(response, 413, { error: "Payload exceeds 4 MB limit." });
      return;
    }
    const validation = validateCityEditorSave({
      method: request.method,
      contentType: request.headers["content-type"],
      origin: request.headers.origin,
      host: request.headers.host,
      body,
    });
    if (!validation.edits) {
      sendJson(response, validation.status, { error: validation.message });
      return;
    }
    const cityJson = await readFile(cityPath, "utf8").catch((err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return null;
      throw err;
    });
    if (cityJson === null) {
      sendJson(response, 404, { error: `City "${route.cityId}" not found.` });
      return;
    }
    const prevRaw = await readFile(editsPath, "utf8").catch((err: NodeJS.ErrnoException) => {
      if (err.code === "ENOENT") return null;
      throw err;
    });
    const previousEdits = prevRaw ? cityEditsSchema.parse(JSON.parse(prevRaw)) : undefined;
    const currentCity = JSON.parse(cityJson) as CityData;
    const updatedCity = applyCityEdits(currentCity, validation.edits, previousEdits);
    const updatedJson = JSON.stringify(updatedCity);
    const cityHash = createHash("sha256").update(updatedJson).digest("base64url").slice(0, 22);
    await writeFile(editsPath, formatCityEdits(validation.edits), "utf8");
    await writeFile(cityPath, updatedJson, "utf8");
    sendJson(response, 200, {
      ok: true,
      cityHash,
      summary: {
        addProps: validation.edits.addProps.length,
        excludeProps: validation.edits.excludeProps.length,
        addBridges: validation.edits.addBridges.length,
        excludeBridges: validation.edits.excludeBridges.length,
        streetPropsAdd: validation.edits.streetProps.add.length,
        streetPropsExclude: validation.edits.streetProps.exclude.length,
        hasPodium: validation.edits.podium !== null,
        orbSpawns: validation.edits.orbSpawns.length,
        coinSpawns: validation.edits.coinSpawns.manual.length,
        parcelSpawns: validation.edits.parcelSpawns.manual.length,
        eventSpawns: validation.edits.eventSpawns.manual.length,
      },
    });
    return;
  }

  sendJson(response, 405, { error: "Only GET and POST are allowed." });
}

async function readBody(request: IncomingMessage): Promise<string | undefined> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > MAX_BODY_BYTES) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks).toString("utf8");
}

function sendJson(response: ServerResponse, status: number, payload: unknown): void {
  response.statusCode = status;
  response.setHeader("Content-Type", "application/json; charset=utf-8");
  response.end(JSON.stringify(payload));
}
