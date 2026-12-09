import { describe, expect, it } from "vitest";
import { privacySections } from "./privacy.ts";

function allText(options: { allowsOwnAccounts: boolean; billboards: "paid" | "parody" }): string {
  return privacySections(options)
    .flatMap((section) => [section.heading, ...section.lines])
    .join("\n");
}

describe("privacySections", () => {
  it("omits account, password, and paid-billboard tracking copy in guest/parody mode", () => {
    const text = allText({ allowsOwnAccounts: false, billboards: "parody" });
    expect(text).not.toContain("With an account");
    expect(text).not.toContain("password hash");
    expect(text).not.toContain("advertiser campaign");
    expect(text).not.toContain("Billboards in the city come from our own server");
    expect(text).toContain("random player id");
  });

  it("includes account and advertiser billboard copy when both are enabled", () => {
    const text = allText({ allowsOwnAccounts: true, billboards: "paid" });
    expect(text).toContain("With an account: your username and a password hash.");
    expect(text).toContain("advertiser campaign");
    expect(text).toContain("Billboards in the city come from our own server.");
  });
});
