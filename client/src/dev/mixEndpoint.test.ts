import { describe, expect, it } from "vitest";
import { mixStore } from "../audio/mix.ts";
import { mixSaveResult, type MixSaveRequest } from "./mixEndpoint.ts";

const mix = structuredClone(mixStore.levels);

function request(overrides: Partial<MixSaveRequest> = {}): MixSaveRequest {
  return {
    method: "POST",
    url: "/",
    contentType: "application/json",
    origin: "http://localhost:5173",
    host: "localhost:5173",
    body: JSON.stringify(mix),
    ...overrides,
  };
}

describe("mixSaveResult", () => {
  it("returns the file for a valid mix", () => {
    const result = mixSaveResult(request());
    expect(result.status).toBe(200);
    expect(JSON.parse(result.file!)).toEqual(mix);
    expect(result.file!.endsWith("}\n")).toBe(true);
  });

  it("accepts a save without an origin", () => {
    expect(mixSaveResult(request({ origin: undefined })).status).toBe(200);
  });

  it.each([
    ["a GET", { method: "GET" }, 405],
    ["a subpath", { url: "/../../package.json" }, 404],
    ["another origin", { origin: "https://evil.example" }, 403],
    ["an opaque origin", { origin: "null" }, 403],
    ["plain text", { contentType: "text/plain" }, 415],
    ["broken JSON", { body: "{" }, 400],
  ] as const)("refuses %s", (_name, overrides, status) => {
    const result = mixSaveResult(request(overrides));
    expect(result.status).toBe(status);
    expect(result.file).toBeUndefined();
  });

  describe("when the mix breaks the schema", () => {
    it.each([
      ["a level above the range", { ...mix, sfx: { ...mix.sfx, tick: 40 } }],
      ["a missing sound", { ...mix, sfx: { ...mix.sfx, tick: undefined } }],
      ["an unknown sound", { ...mix, sfx: { ...mix.sfx, siren: 0 } }],
      ["an unknown section", { ...mix, extra: {} }],
      ["a string level", { ...mix, buses: { ...mix.buses, master: "0" } }],
    ])("refuses %s with 422", (_name, body) => {
      const result = mixSaveResult(request({ body: JSON.stringify(body) }));
      expect(result.status).toBe(422);
      expect(result.message).not.toBe("");
      expect(result.file).toBeUndefined();
    });
  });
});
