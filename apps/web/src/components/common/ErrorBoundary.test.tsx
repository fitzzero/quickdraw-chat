// The boundary's fallback inside the app's providers, as the root layout
// mounts it: it reads their translations, so a page that throws shows the
// fallback instead of a second crash.

import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IntlProvider } from "../../providers/IntlProvider";
import { ErrorBoundary } from "./ErrorBoundary";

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
      <IntlProvider>
        <ErrorBoundary>
          <Page />
        </ErrorBoundary>
      </IntlProvider>,
    );
    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.queryByText("The page")).toBeNull();

    failing.now = false;
    fireEvent.click(screen.getByRole("button", { name: "Try Again" }));
    expect(screen.getByText("The page")).toBeTruthy();
    consoleError.mockRestore();
  });
});
