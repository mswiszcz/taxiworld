import type { CompressedTexture } from "three";
import { KTX2Loader } from "three/examples/jsm/loaders/KTX2Loader.js";

export interface CompressionSupport {
  extensions: { has(name: string): boolean; get(name: string): unknown };
}

export const COMPRESSION_EXTENSIONS: readonly string[] = [
  "WEBGL_compressed_texture_astc",
  "WEBGL_compressed_texture_etc1",
  "WEBGL_compressed_texture_etc",
  "WEBGL_compressed_texture_s3tc",
  "EXT_texture_compression_bptc",
  "WEBGL_compressed_texture_pvrtc",
  "WEBKIT_WEBGL_compressed_texture_pvrtc",
];

const ASTC = "WEBGL_compressed_texture_astc";

interface SupportedExtensions {
  present: Set<string>;
  astcProfiles: string[];
}

function defaultContext(): WebGL2RenderingContext | null {
  return document.createElement("canvas").getContext("webgl2");
}

function probeExtensions(gl: WebGL2RenderingContext): SupportedExtensions {
  const present = new Set<string>();
  let astcProfiles: string[] = [];
  for (const name of COMPRESSION_EXTENSIONS) {
    const extension: unknown = gl.getExtension(name);
    if (!extension) continue;
    present.add(name);
    if (name === ASTC) {
      astcProfiles = (extension as { getSupportedProfiles(): string[] }).getSupportedProfiles();
    }
  }
  return { present, astcProfiles };
}

function supportFrom({ present, astcProfiles }: SupportedExtensions): CompressionSupport {
  return {
    extensions: {
      has: (name) => present.has(name),
      get: (name) => {
        if (!present.has(name)) return undefined;
        if (name === ASTC) return { getSupportedProfiles: () => astcProfiles };
        return {};
      },
    },
  };
}

const NOTHING_SUPPORTED: CompressionSupport = supportFrom({ present: new Set(), astcProfiles: [] });

export function probeCompressionSupport(
  createContext: () => WebGL2RenderingContext | null = defaultContext,
): CompressionSupport {
  let gl: WebGL2RenderingContext | null;
  try {
    gl = createContext();
  } catch {
    return NOTHING_SUPPORTED;
  }
  if (!gl) return NOTHING_SUPPORTED;
  const supported = probeExtensions(gl);
  gl.getExtension("WEBGL_lose_context")?.loseContext();
  return supportFrom(supported);
}

let loader: KTX2Loader | undefined;
let releaseTimer: ReturnType<typeof setTimeout> | undefined;

function workerCount(): number {
  const cores = typeof navigator !== "undefined" ? navigator.hardwareConcurrency || 4 : 4;
  return Math.min(Math.max(cores, 2), 6);
}

function createLoader(): KTX2Loader {
  return new KTX2Loader()
    .detectSupport(probeCompressionSupport() as never)
    .setWorkerLimit(workerCount());
}

export function releaseKtx2(): void {
  if (releaseTimer !== undefined) {
    clearTimeout(releaseTimer);
    releaseTimer = undefined;
  }
  loader?.dispose();
  loader = undefined;
}

/** Keeps KTX2 WASM workers warm across immediate transitions, releasing after idle. */
export function scheduleKtx2Release(delayMs = 30_000): void {
  if (releaseTimer !== undefined) clearTimeout(releaseTimer);
  releaseTimer = setTimeout(releaseKtx2, delayMs);
}

export async function loadKtx2(url: string): Promise<CompressedTexture> {
  if (releaseTimer !== undefined) {
    clearTimeout(releaseTimer);
    releaseTimer = undefined;
  }
  loader ??= createLoader();
  try {
    return await loader.loadAsync(url);
  } catch (error) {
    releaseKtx2();
    throw error;
  }
}
