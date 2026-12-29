import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { chooseStandard, isStandardChosen } from "@project/web-experimental/ours";
import { IntlProvider } from "../../providers/IntlProvider";
import { ExperimentalSwitch } from "./ExperimentalSwitch";

const route = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({ usePathname: () => route.pathname }));

const [reload, assign] = [vi.fn(), vi.fn()];

/** The switch, on this page of the standard app. */
function show(pathname: string): void {
  route.pathname = pathname;
  vi.stubGlobal("location", { protocol: "https:", pathname, reload, assign });
  render(
    <IntlProvider>
      <ExperimentalSwitch />
    </IntlProvider>,
  );
}
const press = (): void => {
  fireEvent.click(screen.getByRole("button", { name: "quickdraw-ui app" }));
};
/** Somebody comes back, and the browser has kept the page as it was. */
const comeBack = (): void => {
  window.dispatchEvent(new PageTransitionEvent("pageshow", { persisted: true }));
};

describe("ExperimentalSwitch", () => {
  beforeEach(() => {
    vi.stubGlobal("location", { protocol: "http:" });
    chooseStandard(true);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.clearAllMocks();
    chooseStandard(false);
  });

  it.each(["/", "/chats", "/chats/abc"])("loads %s again, which both apps have", (pathname) => {
    show(pathname);
    press();
    expect(isStandardChosen()).toBe(false);
    expect(reload).toHaveBeenCalledOnce();
    expect(assign).not.toHaveBeenCalled();
  });

  it.each(["/admin", "/admin/userService"])(
    "goes home from %s, which only this app has",
    (pathname) => {
      show(pathname);
      press();
      expect(isStandardChosen()).toBe(false);
      expect(assign).toHaveBeenCalledExactlyOnceWith("/");
      expect(reload).not.toHaveBeenCalled();
    },
  );

  it("loads a page again that the browser has kept, once somebody has chosen the other app", () => {
    show("/chats");
    comeBack();
    expect(reload).not.toHaveBeenCalled();
    chooseStandard(false);
    comeBack();
    expect(reload).toHaveBeenCalledOnce();
  });

  it("keeps a page that only this app has", () => {
    show("/admin");
    chooseStandard(false);
    comeBack();
    expect(reload).not.toHaveBeenCalled();
  });
});
