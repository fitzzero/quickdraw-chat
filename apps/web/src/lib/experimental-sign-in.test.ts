import { describe, expect, it } from "vitest";
import { isExperimental } from "./experimental-sign-in";

describe("isExperimental", () => {
  it.each([
    "/experimental",
    "/experimental/scores",
    "/experimental?a=b",
    "/experimental/board/x#y",
  ])("%s is a page of the experimental app", (returnTo) => {
    expect(isExperimental(returnTo)).toBe(true);
  });
  it.each([
    null,
    "",
    "/",
    "/experimentalx",
    "//experimental",
    "https://a.b/experimental",
    "/chats",
  ])("%s isn't", (returnTo) => {
    expect(isExperimental(returnTo)).toBe(false);
  });
});
