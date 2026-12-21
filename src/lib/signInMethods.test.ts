import { describe, expect, it } from "vitest";
import {
  canDisconnect,
  linkResultFromSearch,
  methodsFromAccounts,
  signInErrorMessage,
  unlinkErrorMessage,
} from "./signInMethods";

describe("methodsFromAccounts", () => {
  it("maps the Better Auth providers to sign-in methods", () => {
    expect(
      methodsFromAccounts([
        { id: "a1", providerId: "credential" },
        { id: "a2", providerId: "google" },
        { id: "a3", providerId: "github" },
      ]),
    ).toEqual([
      { kind: "password", accountId: "a1" },
      { kind: "google", accountId: "a2" },
    ]);
  });
});

describe("canDisconnect", () => {
  it("keeps the last method", () => {
    expect(canDisconnect([{ kind: "password", accountId: "a1" }])).toBe(false);
    expect(
      canDisconnect([
        { kind: "password", accountId: "a1" },
        { kind: "google", accountId: "a2" },
      ]),
    ).toBe(true);
  });
});

describe("linkResultFromSearch", () => {
  it("returns nothing without a link result", () => {
    expect(linkResultFromSearch({})).toBeNull();
  });

  it("accepts a connected Google account", () => {
    expect(linkResultFromSearch({ link: "google" })).toEqual({
      ok: true,
      message: expect.stringContaining("connected"),
    });
  });

  it.each([
    ["email_does_not_match", "different email"],
    ["account_already_linked_to_different_user", "another Mentat account"],
    ["unable_to_link_account", "did not confirm"],
    ["something_new", "could not connect"],
  ])("refuses a connection with %s", (error, text) => {
    const result = linkResultFromSearch({ link: "failed", error });
    expect(result?.ok).toBe(false);
    expect(result?.message).toContain(text);
  });
});

describe("signInErrorMessage", () => {
  it("tells the user to connect Google in the Profile tab", () => {
    expect(signInErrorMessage("account_not_linked")).toContain("connect Google in the Profile tab");
  });

  it("returns an empty message without an error", () => {
    expect(signInErrorMessage(undefined)).toBe("");
  });

  it("has a general message for other errors", () => {
    expect(signInErrorMessage("access_denied")).toContain("Google sign-in failed");
  });
});

describe("unlinkErrorMessage", () => {
  it("explains the last-method refusal", () => {
    expect(unlinkErrorMessage("FAILED_TO_UNLINK_LAST_ACCOUNT")).toContain("last sign-in method");
  });

  it("asks for a fresh sign-in", () => {
    expect(unlinkErrorMessage("SESSION_NOT_FRESH")).toContain("sign in again");
  });
});
