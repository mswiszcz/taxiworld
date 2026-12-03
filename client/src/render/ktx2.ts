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

function createLoader(): KTX2Loader {
  return new KTX2Loader().detectSupport(probeCompressionSupport() as never).setWorkerLimit(2);
}

export function releaseKtx2(): void {
  loader?.dispose();
  loader = undefined;
}

export async function loadKtx2(url: string): Promise<CompressedTexture> {
  loader ??= createLoader();
  try {
    return await loader.loadAsync(url);
  } catch (error) {
    releaseKtx2();
    throw error;
  }
}
