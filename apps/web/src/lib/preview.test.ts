// The API's address beside a Conveyor preview.
import { describe, expect, it } from "vitest";
import { previewApiUrl } from "./preview";

const POD = "abc1def2ghi3jkl4mno5pqr6s";
const LOCAL = "http://localhost:4000";
/** The API's, which is another one in an app that was given its own. */
const { port: PORT } = new URL(LOCAL);

describe("previewApiUrl", () => {
  it("gives a preview's own name with the API's port", () => {
    expect(previewApiUrl(LOCAL, `3000-${POD}-preview.example.net`)).toBe(
      `https://${PORT}-${POD}-preview.example.net`,
    );
    expect(previewApiUrl("http://localhost:4010", `3000-${POD}.preview.example.net`)).toBe(
      `https://4010-${POD}.preview.example.net`,
    );
  });

  it("takes the API's usual port for an address without one", () => {
    expect(previewApiUrl("https://api.example.com", `3000-${POD}-preview.example.net`)).toBe(
      `https://${PORT}-${POD}-preview.example.net`,
    );
  });

  it("knows no preview at localhost or an ordinary domain", () => {
    for (const host of [
      "localhost",
      "127.0.0.1",
      "app.example.com",
      "3000-short.example.net",
      `${POD}-preview.example.net`,
    ]) {
      expect(previewApiUrl(LOCAL, host)).toBeUndefined();
    }
  });
});
