import { beforeEach, describe, expect, it, vi } from "vitest";
import { loadKtx2, probeCompressionSupport, releaseKtx2 } from "./ktx2.ts";

const transcoder = vi.hoisted(() => ({
  construct: vi.fn(),
  loadAsync: vi.fn(),
  dispose: vi.fn(),
}));

vi.mock("three/examples/jsm/loaders/KTX2Loader.js", () => ({
  KTX2Loader: class {
    constructor() {
      transcoder.construct();
    }
    detectSupport() {
      return this;
    }
    setWorkerLimit() {
      return this;
    }
    loadAsync(url: string) {
      return transcoder.loadAsync(url);
    }
    dispose() {
      transcoder.dispose();
    }
  },
}));

interface Extensions {
  [name: string]: unknown;
}

function fakeContext(extensions: Extensions): WebGL2RenderingContext {
  return {
    getExtension: (name: string) => extensions[name] ?? null,
  } as unknown as WebGL2RenderingContext;
}

describe("probeCompressionSupport", () => {
  describe("when the context has a compression extension", () => {
    it("reports it as supported", () => {
      const support = probeCompressionSupport(() =>
        fakeContext({ EXT_texture_compression_bptc: {} }),
      );
      expect(support.extensions.has("EXT_texture_compression_bptc")).toBe(true);
    });
  });

  describe("when the context lacks a compression extension", () => {
    it("reports it as unsupported", () => {
      const support = probeCompressionSupport(() => fakeContext({}));
      expect(support.extensions.has("WEBGL_compressed_texture_s3tc")).toBe(false);
    });

    it("returns nothing from get", () => {
      const support = probeCompressionSupport(() => fakeContext({}));
      expect(support.extensions.get("WEBGL_compressed_texture_s3tc")).toBeUndefined();
    });
  });

  describe("when ASTC is present", () => {
    it("returns its supported profiles", () => {
      const support = probeCompressionSupport(() =>
        fakeContext({
          WEBGL_compressed_texture_astc: { getSupportedProfiles: () => ["ldr", "hdr"] },
        }),
      );
      const astc = support.extensions.get("WEBGL_compressed_texture_astc") as {
        getSupportedProfiles(): string[];
      };
      expect(astc.getSupportedProfiles()).toEqual(["ldr", "hdr"]);
    });
  });

  describe("when probing finishes", () => {
    it("releases the context", () => {
      const loseContext = vi.fn();
      probeCompressionSupport(() => fakeContext({ WEBGL_lose_context: { loseContext } }));
      expect(loseContext).toHaveBeenCalledOnce();
    });
  });

  describe("without a context", () => {
    it("reports every format unsupported", () => {
      const support = probeCompressionSupport(() => null);
      expect(support.extensions.has("EXT_texture_compression_bptc")).toBe(false);
    });
  });

  describe("when creating the context throws", () => {
    it("reports every format unsupported", () => {
      const support = probeCompressionSupport(() => {
        throw new Error("no webgl");
      });
      expect(support.extensions.has("EXT_texture_compression_bptc")).toBe(false);
    });
  });
});

describe("loadKtx2", () => {
  beforeEach(() => {
    releaseKtx2();
    vi.clearAllMocks();
  });

  describe("when a load fails", () => {
    it("the next load uses a new loader", async () => {
      transcoder.loadAsync.mockRejectedValueOnce(new Error("offline"));
      await expect(loadKtx2("a.ktx2")).rejects.toThrow("offline");
      transcoder.loadAsync.mockResolvedValueOnce({});
      await loadKtx2("b.ktx2");
      expect(transcoder.construct).toHaveBeenCalledTimes(2);
    });
  });

  describe("when releaseKtx2 runs", () => {
    it("disposes the loader", async () => {
      transcoder.loadAsync.mockResolvedValue({});
      await loadKtx2("a.ktx2");
      releaseKtx2();
      expect(transcoder.dispose).toHaveBeenCalledOnce();
    });

    it("the next load constructs again", async () => {
      transcoder.loadAsync.mockResolvedValue({});
      await loadKtx2("a.ktx2");
      releaseKtx2();
      await loadKtx2("b.ktx2");
      expect(transcoder.construct).toHaveBeenCalledTimes(2);
    });
  });
});
