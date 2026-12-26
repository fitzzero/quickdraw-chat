// The boundary as the root layout mounts it (AppRoot): inside the app's
// providers, so its fallback reads their translations and theme, and a page
// that throws shows the fallback instead of a second crash. The providers
// stand in for the real ones (a socket, the app's shell) with what the
// fallback reads: the translations and the theme. Another page leaves the
// crash behind.

import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi, type MockInstance } from "vitest";
import { AppRoot } from "../../providers/AppRoot";

// The page's address, which the boundary reads
const route = vi.hoisted(() => ({ pathname: "/chats" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

vi.mock("../../providers", async () => {
  const react = await import("react");
  const { ThemeProvider } = await import("@mui/material");
  const { theme } = await import("../../theme");
  const { IntlProvider } = await import("../../providers/IntlProvider");
  function Providers({ children }: { readonly children: React.ReactNode }): React.ReactElement {
    return react.createElement(
      ThemeProvider,
      { theme },
      react.createElement(IntlProvider, null, children),
    );
  }
  return { Providers };
});

/** Throws on render while `failing.now` is true. */
const failing = { now: true };
function Page(): React.ReactElement {
  if (failing.now) throw new Error("the page failed to render");
  return <p>The page</p>;
}

describe("ErrorBoundary", () => {
  let consoleError: MockInstance;
  beforeEach(() => {
    // React reports the caught error on the console; the tests expect it
    consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    failing.now = true;
    route.pathname = "/chats";
  });
  afterEach(() => {
    consoleError.mockRestore();
  });

  it("shows its fallback for a page that throws, and the page again after Try Again", () => {
    render(
      <AppRoot>
        <Page />
      </AppRoot>,
    );
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.queryByText("The page")).toBeNull();

    failing.now = false;
    fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(screen.getByText("The page")).toBeTruthy();
  });

  it("goes away when somebody moves to another page, unless that one throws too", () => {
    const view = render(
      <AppRoot>
        <Page />
      </AppRoot>,
    );
    const goTo = (pathname: string): void => {
      route.pathname = pathname;
      view.rerender(
        <AppRoot>
          <Page />
        </AppRoot>,
      );
    };
    goTo("/scores");
    expect(screen.getByText("Something went wrong")).toBeTruthy();

    failing.now = false;
    // the same page drawn again is no way out, another one is
    goTo("/scores");
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    goTo("/profile");
    expect(screen.getByText("The page")).toBeTruthy();
    expect(screen.queryByText("Something went wrong")).toBeNull();
  });
});
