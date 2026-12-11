import { describe, expect, it } from "vitest";
import { emptyCityEdits } from "@taxiworld/shared";
import {
  devIndexRedirectUrl,
  legacyCameraRedirectUrl,
  parseCityEditorRoute,
  validateCityEditorSave,
  type CityEditorSaveRequest,
} from "./cityEditorEndpoint.ts";

function makeSaveRequest(overrides: Partial<CityEditorSaveRequest> = {}): CityEditorSaveRequest {
  return {
    method: "POST",
    contentType: "application/json",
    origin: "http://localhost:5173",
    host: "localhost:5173",
    body: JSON.stringify(emptyCityEdits()),
    ...overrides,
  };
}

describe("parseCityEditorRoute", () => {
  it("parses valid city data and bake routes", () => {
    expect(parseCityEditorRoute("/london")).toEqual({ cityId: "london", action: "data" });
    expect(parseCityEditorRoute("/london-westminster?foo=1")).toEqual({
      cityId: "london-westminster",
      action: "data",
    });
    expect(parseCityEditorRoute("/london/bake")).toEqual({ cityId: "london", action: "bake" });
  });

  it.each(["/", "/../secret", "/london/../../etc/passwd", "/London", "/london/other", undefined])(
    "rejects invalid route %j",
    (url) => {
      expect(parseCityEditorRoute(url)).toBeNull();
    },
  );
});

describe("legacyCameraRedirectUrl", () => {
  it("redirects /dev/camera.html to /dev/city-editor.html preserving query params", () => {
    expect(legacyCameraRedirectUrl("/dev/camera.html")).toBe("/dev/city-editor.html");
    expect(legacyCameraRedirectUrl("/dev/camera.html?shot=corner&profile=desktop")).toBe(
      "/dev/city-editor.html?shot=corner&profile=desktop",
    );
  });

  it("ignores unrelated routes", () => {
    expect(legacyCameraRedirectUrl("/dev/city-editor.html?city=london")).toBeNull();
    expect(legacyCameraRedirectUrl("/dev/camera.html/extra")).toBeNull();
    expect(legacyCameraRedirectUrl(undefined)).toBeNull();
  });
});

describe("devIndexRedirectUrl", () => {
  it("redirects /dev to /dev/ preserving query params", () => {
    expect(devIndexRedirectUrl("/dev")).toBe("/dev/");
    expect(devIndexRedirectUrl("/dev?foo=bar")).toBe("/dev/?foo=bar");
  });

  it("ignores /dev/ and other routes", () => {
    expect(devIndexRedirectUrl("/dev/")).toBeNull();
    expect(devIndexRedirectUrl("/dev/models.html")).toBeNull();
    expect(devIndexRedirectUrl(undefined)).toBeNull();
  });
});

describe("validateCityEditorSave", () => {
  it("accepts a valid CityEdits payload", () => {
    const res = validateCityEditorSave(makeSaveRequest());
    expect(res.status).toBe(200);
    expect(res.edits).toEqual(emptyCityEdits());
  });

  it.each([
    ["GET method", { method: "GET" }, 405],
    ["cross-origin", { origin: "https://evil.example" }, 403],
    ["non-json content type", { contentType: "text/plain" }, 415],
    ["malformed JSON", { body: "{" }, 400],
    ["schema mismatch", { body: JSON.stringify({ version: 2 }) }, 422],
  ] as const)("rejects %s with %i", (_label, overrides, status) => {
    const res = validateCityEditorSave(makeSaveRequest(overrides));
    expect(res.status).toBe(status);
    expect(res.edits).toBeUndefined();
  });
});
