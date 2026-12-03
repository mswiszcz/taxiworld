import { describe, expect, it } from "vitest";
import { MB, uploadVerdict } from "./limits.ts";

describe("uploadVerdict", () => {
  describe("with a small build", () => {
    it("passes without warnings", () => {
      expect(uploadVerdict({ bytes: 5 * MB, files: 40 })).toEqual({ errors: [], warnings: [] });
    });

    it("passes exactly at 20 MB", () => {
      expect(uploadVerdict({ bytes: 20 * MB, files: 1500 })).toEqual({
        errors: [],
        warnings: [],
      });
    });
  });

  describe("when over 20 MB", () => {
    it("warns about the mobile homepage", () => {
      const verdict = uploadVerdict({ bytes: 20 * MB + 1, files: 40 });
      expect(verdict.errors).toEqual([]);
      expect(verdict.warnings).toHaveLength(1);
    });
  });

  describe("when over 50 MB", () => {
    it("fails on the initial download", () => {
      expect(uploadVerdict({ bytes: 50 * MB + 1, files: 40 }).errors).toHaveLength(1);
    });
  });

  describe("when over 250 MB", () => {
    it("fails on both size limits", () => {
      expect(uploadVerdict({ bytes: 250 * MB + 1, files: 40 }).errors).toHaveLength(2);
    });
  });

  describe("when over 1500 files", () => {
    it("fails on the file count", () => {
      const verdict = uploadVerdict({ bytes: MB, files: 1501 });
      expect(verdict.errors).toHaveLength(1);
      expect(verdict.errors[0]).toContain("1501");
    });
  });
});
