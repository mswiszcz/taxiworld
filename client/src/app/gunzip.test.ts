import { gzipSync } from "node:zlib";
import { afterEach, describe, expect, it, vi } from "vitest";
import { maybeGunzip } from "./gunzip.ts";

describe("maybeGunzip", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("passes non-gzipped buffers through unchanged", async () => {
    const raw = new Uint8Array([0x54, 0x57, 0x43, 0x54, 1, 2, 3, 4]).buffer;
    expect(await maybeGunzip(raw)).toBe(raw);
  });

  it("decompresses gzipped buffers with DecompressionStream", async () => {
    const payload = new Uint8Array(4096);
    for (let i = 0; i < payload.length; i++) payload[i] = i & 0xff;
    const compressed = gzipSync(payload);
    const ab = compressed.buffer.slice(
      compressed.byteOffset,
      compressed.byteOffset + compressed.byteLength,
    );
    const out = await maybeGunzip(ab);
    expect(new Uint8Array(out)).toEqual(payload);
  });

  it("throws on gzipped input when DecompressionStream is unavailable", async () => {
    vi.stubGlobal("DecompressionStream", undefined);
    const compressed = gzipSync(Buffer.from("hello world"));
    const ab = compressed.buffer.slice(
      compressed.byteOffset,
      compressed.byteOffset + compressed.byteLength,
    );
    await expect(maybeGunzip(ab)).rejects.toThrow("DecompressionStream unavailable");
  });
});
