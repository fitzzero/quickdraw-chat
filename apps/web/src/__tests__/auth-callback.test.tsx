// The page a sign-in lands on: it goes on to the path a page stored before the
// sign-in, once, or home when what is stored is not a path of this site.

import * as React from "react";
import { render } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import AuthCallbackPage from "../app/auth/callback/page";
import { IntlProvider } from "../providers/IntlProvider";

/** Where the page goes with `returnTo` stored (null: nothing stored). */
function destination(returnTo: string | null, wrapper?: typeof React.StrictMode): unknown {
  if (returnTo !== null) sessionStorage.setItem("returnTo", returnTo);
  const replace = vi.fn<(url: string) => void>();
  vi.stubGlobal("location", { replace });
  render(
    <IntlProvider>
      <AuthCallbackPage />
    </IntlProvider>,
    { wrapper },
  );
  expect(replace).toHaveBeenCalledTimes(1);
  return replace.mock.calls[0]?.[0];
}

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

describe("the sign-in's landing page", () => {
  it.each(["/", "/chats", "/chat/1?tab=members#last"])("goes on to the stored path %s", (path) => {
    expect(destination(path)).toBe(path);
    expect(sessionStorage.getItem("returnTo")).toBeNull();
  });

  it("goes there in development too, where React runs each effect twice", () => {
    expect(destination("/chats", React.StrictMode)).toBe("/chats");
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
  ])("goes home when what is stored is no path of this site (case %#)", (stored) => {
    expect(destination(stored)).toBe("/");
  });
});
