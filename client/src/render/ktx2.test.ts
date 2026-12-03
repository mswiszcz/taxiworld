import { describe, expect, it, vi } from "vitest";
import { probeCompressionSupport } from "./ktx2.ts";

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
