import { describe, expect, it } from "vitest";
import { PASSWORD_MIN_LENGTH } from "@taxiworld/shared";
import { validateCredentials, validateGuestName } from "./validation.ts";

const goodPassword = "x".repeat(PASSWORD_MIN_LENGTH);

describe("validateCredentials", () => {
  it("accepts valid credentials", () => {
    expect(validateCredentials("nana_pearl", goodPassword)).toEqual({});
  });

  describe("with an empty username", () => {
    it("asks for one", () => {
      expect(validateCredentials("", goodPassword).username).toBe("Enter a username.");
    });
  });

  describe("with bad username characters", () => {
    it("names the allowed characters", () => {
      expect(validateCredentials("no spaces", goodPassword).username).toMatch(/letters/);
    });
  });

  describe("with a too-short username", () => {
    it("states the minimum", () => {
      expect(validateCredentials("ab", goodPassword).username).toMatch(/at least 3/);
    });
  });

  describe("with a too-long username", () => {
    it("states the maximum", () => {
      expect(validateCredentials("a".repeat(21), goodPassword).username).toMatch(/20/);
    });
  });

  describe("with an offensive username", () => {
    it("asks for a different name", () => {
      expect(validateCredentials("B1g_Sh1t", goodPassword).username).toBe("Pick a different name.");
    });
  });

  describe("with a short password", () => {
    it("states the minimum", () => {
      const errors = validateCredentials("dex", "x".repeat(PASSWORD_MIN_LENGTH - 1));
      expect(errors.password).toContain(String(PASSWORD_MIN_LENGTH));
    });
  });
});

describe("validateGuestName", () => {
  it("accepts a plain name", () => {
    expect(validateGuestName("Cabbie_42")).toBeUndefined();
  });

  describe("with an empty name", () => {
    it("asks for one", () => {
      expect(validateGuestName("")).toMatch(/name/);
    });
  });

  describe("with a too-long name", () => {
    it("states the maximum", () => {
      expect(validateGuestName("a".repeat(17))).toMatch(/16/);
    });
  });

  describe("with an offensive name", () => {
    it("asks for a different name", () => {
      expect(validateGuestName("xXfuckXx")).toBe("Pick a different name.");
    });
  });

  describe("with spaces", () => {
    it("names the allowed characters", () => {
      expect(validateGuestName("Big Ben")).toMatch(/letters/);
    });
  });
});
