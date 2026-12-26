import { render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IntlProvider } from "../../providers/IntlProvider";
import { ExperimentalSwitch } from "./ExperimentalSwitch";

const route = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

describe("ExperimentalSwitch", () => {
  afterEach(() => {
    route.pathname = "/";
  });

  it.each([
    ["/", "/experimental"],
    ["/chats/abc", "/experimental/chats/abc"],
  ])("leads from %s to %s", (pathname, href) => {
    route.pathname = pathname;
    render(
      <IntlProvider>
        <ExperimentalSwitch />
      </IntlProvider>,
    );
    const link = screen.getByRole("link", { name: "Open in the experimental app" });
    expect(link.getAttribute("href")).toBe(href);
  });
});
