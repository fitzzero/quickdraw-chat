// sessionEnded(): which states of the connection the web shows as signed
// out (AuthGate, UserMenu, the navigation), for every status, before the
// server's hello and after it. And signInReturnTo(): the page a sign-in comes
// back to, never one of another site.

import type { QuickdrawStatus } from "@fitzzero/quickdraw-core/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { forgetReturnTo, RETURN_TO_KEY, sessionEnded, signInReturnTo } from "./auth";

type Status = QuickdrawStatus["status"];

/** The connection with nobody known yet (or any more). */
function nobodyKnown(status: Status, refusal: QuickdrawStatus["refusal"] = null): boolean {
  return sessionEnded({ isKnown: false, status, refusal });
}

describe("sessionEnded", () => {
  it("is true once the server ended the session or refused a connect for it", () => {
    expect(nobodyKnown("disconnected")).toBe(true);
    expect(nobodyKnown("refused", { code: "UNAUTHENTICATED" })).toBe(true);
    expect(nobodyKnown("refused", { code: "REFUSED", message: "Forbidden" })).toBe(true);
  });

  it("is false while the connection is still on its way to the hello", () => {
    expect(nobodyKnown("idle")).toBe(false);
    expect(nobodyKnown("connecting")).toBe(false);
    expect(nobodyKnown("connected")).toBe(false);
  });

  it("is false for a server of another protocol, which signing in again would not help", () => {
    expect(nobodyKnown("refused", { code: "PROTOCOL_MISMATCH", expected: 6 })).toBe(false);
  });

  it("is false once the hello named who the connection is, whatever the status", () => {
    const statuses: Status[] = ["idle", "connecting", "connected", "disconnected", "refused"];
    for (const status of statuses) {
      expect(sessionEnded({ isKnown: true, status, refusal: null })).toBe(false);
    }
  });
});

describe("the page a sign-in comes back to", () => {
  const ORIGIN = "https://app.example";

  afterEach(() => {
    vi.unstubAllGlobals();
    sessionStorage.clear();
  });

  it.each(["/", "/chats", "/chat/1?tab=members#last"])("is the stored path %s", (path) => {
    sessionStorage.setItem(RETURN_TO_KEY, path);
    expect(signInReturnTo(ORIGIN)).toBe(`${ORIGIN}${path}`);
  });

  it.each([
    null,
    "",
    "chats",
    "https://other.example",
    "//other.example",
    "/\\other.example",
    "/\t/other.example",
    "/\n/other.example",
    "/\r/other.example",
  ])("is home when what is stored is no path of this site (case %#)", (stored) => {
    if (stored !== null) sessionStorage.setItem(RETURN_TO_KEY, stored);
    expect(signInReturnTo(ORIGIN)).toBe(`${ORIGIN}/`);
  });

  it("stays while one is at the login, a sign-in called off included, and is gone on any other page", () => {
    sessionStorage.setItem(RETURN_TO_KEY, "/game");
    forgetReturnTo("/auth/login");
    expect(signInReturnTo(ORIGIN)).toBe(`${ORIGIN}/game`);
    forgetReturnTo("/game");
    expect(signInReturnTo(ORIGIN)).toBe(`${ORIGIN}/`);
  });

  it("is home where the browser keeps nothing, and no page breaks for that", () => {
    const refuse = (): never => {
      throw new Error("nothing is kept");
    };
    vi.stubGlobal("sessionStorage", { getItem: refuse, removeItem: refuse });
    expect(signInReturnTo(ORIGIN)).toBe(`${ORIGIN}/`);
    expect(() => {
      forgetReturnTo("/chats");
    }).not.toThrow();
  });
});
