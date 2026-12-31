// What the login page offers for each answer of GET /auth/providers
// (`authProviders()`): a button per sign-in the API serves, named as the API
// names it, and none it does not, the demo-user picker only with the mock,
// and the loading, failed and nothing-served states.

import * as React from "react";
import { fireEvent, render, screen, type RenderResult } from "@testing-library/react";
import type { AuthProviderInfo } from "@fitzzero/quickdraw-core/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { IntlProvider } from "../../providers/IntlProvider";
import { RETURN_TO_KEY } from "../../lib/auth";
import { SignInOptions, type SignInOptionsProps } from "./SignInOptions";

const GOOGLE: AuthProviderInfo = { id: "google", name: "Google", kind: "oauth" };
const DISCORD: AuthProviderInfo = { id: "discord", name: "Discord", kind: "oauth" };
const MOCK: AuthProviderInfo = { id: "mock", name: "Mock", kind: "mock" };
const GUEST: AuthProviderInfo = { id: "guest", name: "Guest", kind: "guest" };

function renderOptions(props: SignInOptionsProps): RenderResult {
  return render(
    <IntlProvider>
      <SignInOptions {...props} />
    </IntlProvider>,
  );
}

/** The buttons' labels, top to bottom. */
function buttons(): string[] {
  return screen.getAllByRole("button").map((button) => button.textContent ?? "");
}

afterEach(() => {
  vi.unstubAllGlobals();
  sessionStorage.clear();
});

/** Where this button leads, on a page of app.example with this path stored to come back to. */
function leadsTo(name: string, stored: string): URL {
  sessionStorage.setItem(RETURN_TO_KEY, stored);
  const location = { origin: "https://app.example", href: "" };
  vi.stubGlobal("location", location);
  renderOptions({ providers: [GOOGLE, MOCK] });
  fireEvent.click(screen.getByRole("button", { name }));
  return new URL(location.href);
}

describe("SignInOptions", () => {
  it.each([
    ["Continue with Google", "/auth/google/start"],
    ["Continue as demo user", "/auth/mock/start"],
  ])("%s comes back to the page the user came from", (name, path) => {
    const url = leadsTo(name, "/game?x=1#top");
    expect(url.pathname).toBe(path);
    expect(url.searchParams.get("returnTo")).toBe("https://app.example/game?x=1#top");
    // Whoever calls it off at the provider tries again from here
    expect(sessionStorage.getItem(RETURN_TO_KEY)).toBe("/game?x=1#top");
  });

  it("comes back home, and never to another site", () => {
    const url = leadsTo("Continue with Google", "//example.com");
    expect(url.searchParams.get("returnTo")).toBe("https://app.example/");
  });

  it("offers every OAuth provider served, by the name the API gives it, then the demo-user picker", () => {
    const github: AuthProviderInfo = { id: "github", name: "GitHub", kind: "oauth" };
    renderOptions({ providers: [GOOGLE, DISCORD, github, MOCK, GUEST] });
    expect(buttons()).toEqual([
      "Continue with Google",
      "Continue with Discord",
      "Continue with GitHub",
      "Continue as demo user",
    ]);
    expect(screen.getByText("or")).toBeTruthy();
    expect(screen.getByText(/Development only/)).toBeTruthy();
    // GitHub's button in its own colors, with its mark
    const githubButton = screen.getByRole("button", { name: "Continue with GitHub" });
    expect(githubButton.querySelector('[data-testid="GitHubIcon"]')).not.toBeNull();
  });

  it("offers the one provider served, and no other", () => {
    renderOptions({ providers: [GOOGLE] });
    expect(buttons()).toEqual(["Continue with Google"]);
    expect(screen.queryByText(/Development only/)).toBeNull();
  });

  it("offers the demo-user picker alone when the mock is all the API serves", () => {
    // a hosted development instance without Google or Discord credentials
    renderOptions({ providers: [MOCK, GUEST] });
    expect(buttons()).toEqual(["Continue as demo user"]);
    expect(screen.queryByText("or")).toBeNull();
  });

  it("says so when the API serves nothing to sign in with (a guest is not offered here)", () => {
    renderOptions({ providers: [GUEST] });
    expect(screen.queryAllByRole("button")).toEqual([]);
    expect(screen.getByText("No way to sign in yet")).toBeTruthy();
    expect(screen.getByText(/no sign-in provider configured/)).toBeTruthy();
  });

  it("waits while the list loads, offering nothing", () => {
    renderOptions({});
    expect(screen.getByRole("progressbar", { name: "Loading the ways to sign in" })).toBeTruthy();
    expect(screen.queryAllByRole("button")).toEqual([]);
  });

  it("says when the API could not be asked, with a retry instead of buttons that could 404", () => {
    const onRetry = vi.fn();
    const view = renderOptions({ failed: true, onRetry });
    expect(screen.getByText(/Couldn't reach the server/)).toBeTruthy();
    expect(buttons()).toEqual(["Try again"]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalledOnce();

    // the retry waits while it asks again
    view.rerender(
      <IntlProvider>
        <SignInOptions failed onRetry={onRetry} retrying />
      </IntlProvider>,
    );
    expect(screen.getByRole("button", { name: "Try again" }).hasAttribute("disabled")).toBe(true);
  });
});
