// A Discord activity that can't sign in: one plain sentence and "Try again",
// the technical reason in the console alone.

import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { IntlProvider } from "../../providers/IntlProvider";
import { DiscordActivityShell } from "./DiscordActivityShell";

const { qd: mock } = await vi.hoisted(async () => {
  const { createMockClient } = await import("@fitzzero/quickdraw-core/testing/client");
  const shared = await import("@project/shared");
  return { qd: createMockClient(shared.contracts, { userId: "user-ada" }) };
});
vi.mock("../../lib/quickdraw", () => ({ qd: mock }));
vi.mock("../game", () => ({ GameSurface: () => <output>The game</output> }));
vi.mock("@fitzzero/quickdraw-core/client", async (original) => ({
  ...(await original<object>()),
  QuickdrawProvider: ({ children }: { readonly children: React.ReactNode }) => children,
}));

/** How many SDKs the page made: Discord answers the first one only. */
const sdks = vi.hoisted(() => ({ made: 0 }));
vi.mock("@discord/embedded-app-sdk", () => ({
  DiscordSDK: class {
    commands = { authorize: () => Promise.resolve({ code: "a-code" }) };
    constructor() {
      sdks.made += 1;
    }
    ready(): Promise<void> {
      return Promise.resolve();
    }
  },
}));

beforeEach(() => {
  sdks.made = 0;
  vi.stubEnv("NEXT_PUBLIC_DISCORD_CLIENT_ID", "client-1");
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("says so when the sign-in answers 500, and Try again signs in", async () => {
  const logged = vi.spyOn(console, "error").mockImplementation(() => {});
  const exchange = vi
    .fn<() => Promise<Response>>()
    .mockResolvedValueOnce(new Response("down", { status: 500 }))
    .mockResolvedValueOnce(Response.json({ token: "a-token" }));
  vi.stubGlobal("fetch", exchange);
  render(<DiscordActivityShell />, { wrapper: IntlProvider });

  expect((await screen.findByRole("alert")).textContent).toBe("Couldn't sign you in with Discord.");
  expect(screen.queryByText(/500/u)).toBeNull();
  expect(logged).toHaveBeenCalledWith(
    "Discord sign-in failed:",
    expect.objectContaining({ message: "Auth exchange failed (500)" }),
  );

  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("The game")).toBeTruthy();
  expect(exchange).toHaveBeenCalledTimes(2);
  expect(sdks.made).toBe(1);
});
