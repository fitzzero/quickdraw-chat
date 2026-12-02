// The boundary as the root layout mounts it (AppRoot): inside the app's
// providers, so its fallback reads their translations and theme, and a page
// that throws shows the fallback instead of a second crash. The providers
// stand in for the real ones (a socket, the app's shell) with what the
// fallback reads: the translations and the theme.

import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { AppRoot } from "../../providers/AppRoot";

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
  it("shows its fallback for a page that throws, and the page again after Try Again", () => {
    // React reports the caught error on the console; the test expects it
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    failing.now = true;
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
    consoleError.mockRestore();
  });
});
