import { writeFile } from "node:fs/promises";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { Plugin } from "vite";
import { z } from "zod";
import { formatMix, MIX_SAVE_PATH, mixSchema } from "../audio/mixFile.ts";

const MAX_BODY_BYTES = 64 * 1024;

export interface MixSaveRequest {
  method: string | undefined;
  url: string | undefined;
  contentType: string | undefined;
  origin: string | undefined;
  host: string | undefined;
  body: string;
}

export interface MixSaveResult {
  status: number;
  message: string;
  file?: string;
}

export function mixSaveResult(request: MixSaveRequest): MixSaveResult {
  if (request.url !== "/") return { status: 404, message: `Only ${MIX_SAVE_PATH} is served.` };
  if (request.method !== "POST") return { status: 405, message: "Only POST is allowed." };
  if (request.origin !== undefined && originHost(request.origin) !== request.host) {
    return { status: 403, message: "Cross-origin saves are refused." };
  }
  if (!request.contentType?.startsWith("application/json")) {
    return { status: 415, message: "Send the mix as application/json." };
  }
  let json: unknown;
  try {
    json = JSON.parse(request.body);
  } catch {
    return { status: 400, message: "The body is not valid JSON." };
  }
  const parsed = mixSchema.safeParse(json);
  if (!parsed.success) return { status: 422, message: z.prettifyError(parsed.error) };
  return { status: 200, message: "Saved.", file: formatMix(parsed.data) };
}

function originHost(origin: string): string | undefined {
  return URL.canParse(origin) ? new URL(origin).host : undefined;
}

export function mixSavePlugin(file: string): Plugin {
  return {
    name: "taxiworld-mix-save",
    apply: "serve",
    configureServer(server) {
      server.middlewares.use(MIX_SAVE_PATH, (request, response) => {
        save(request, response, file).catch((error: unknown) => {
          if (!response.headersSent) send(response, 500, `Cannot save the mix: ${String(error)}`);
        });
      });
    },
  };
}

async function save(
  request: IncomingMessage,
  response: ServerResponse,
  file: string,
): Promise<void> {
  const body = await readBody(request);
  if (body === undefined) {
    send(response, 413, "The body is too large.");
    return;
  }
  const result = mixSaveResult({
    method: request.method,
    url: request.url,
    contentType: request.headers["content-type"],
    origin: request.headers.origin,
    host: request.headers.host,
    body,
  });
  if (result.file === undefined) {
    send(response, result.status, result.message);
    return;
  }
  await writeFile(file, result.file);
  send(response, result.status, result.message);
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

function send(response: ServerResponse, status: number, message: string): void {
  response.statusCode = status;
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  response.end(message);
}
