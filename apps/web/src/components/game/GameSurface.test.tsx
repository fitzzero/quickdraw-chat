// What the start dialog says when the server makes no guest, and that it
// leads out of the game on the app's own page only: inside Discord, a link to
// another page would leave the activity. On the mock client (no server),
// without the canvas.

import * as React from "react";
import { renderToString } from "react-dom/server";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { IntlProvider } from "../../providers/IntlProvider";
import { GameSurface } from "./GameSurface";

/** The typed client the surface imports, with stubs. */
const { qd: mock } = await vi.hoisted(async () => {
  const { createMockClient } = await import("@fitzzero/quickdraw-core/testing/client");
  const shared = await import("@project/shared");
  return { qd: createMockClient(shared.contracts) };
});
vi.mock("../../lib/quickdraw", () => ({ qd: mock }));
vi.mock("../../game", () => ({ GameCanvas: () => null }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

const GUEST_URL = "http://localhost:4000/auth/guest";

function Providers({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <IntlProvider>
      <mock.$Provider>{children}</mock.$Provider>
    </IntlProvider>
  );
}

/** The guest sign-in answers with `status`; `null`: nobody answers. */
function guestAnswers(status: number | null): void {
  vi.stubGlobal(
    "fetch",
    vi.fn(() =>
      status === null
        ? Promise.reject(new TypeError("Failed to fetch"))
        : Promise.resolve(Response.json({ error: "refused" }, { status })),
    ),
  );
}

/** Types a name as a signed-out visitor and presses "Play as guest". */
function playAs(name: string): HTMLElement {
  const field = screen.getByRole("textbox", { name: "Snake name" });
  fireEvent.change(field, { target: { value: name } });
  fireEvent.click(screen.getByRole("button", { name: "Play as guest" }));
  return field;
}

beforeEach(() => {
  mock.$session({ userId: null });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("a guest the server does not make", () => {
  it.each([
    ["a name it refuses", 422, "Use only letters, numbers, spaces and - _ . ' in the name."],
    ["too many of them", 429, "Too many requests. Wait a moment and try again."],
    ["a server that fails", 500, "Something went wrong. Try again."],
    ["a server that is away", null, "Something went wrong. Try again."],
  ])("says why: %s", async (_what, status, sentence) => {
    guestAnswers(status);
    render(<GameSurface guestFlow guestAuthUrl={GUEST_URL} />, { wrapper: Providers });
    const field = playAs("Max!");

    const said = await screen.findByText(sentence);
    // read out with the field, which counts as wrong
    expect(field.getAttribute("aria-describedby")).toBe(said.id);
    expect(field.getAttribute("aria-invalid")).toBe("true");
    // the button waits for another try, which starts afresh
    vi.stubGlobal(
      "fetch",
      vi.fn(() => new Promise(() => {})),
    );
    playAs("Max");
    await waitFor(() => {
      expect(screen.queryByText(sentence)).toBeNull();
    });
  });
});

describe("the dialog in the server's HTML", () => {
  it("takes neither a name nor a press, which would be lost, until the script is there", () => {
    const surface = (
      <Providers>
        <GameSurface guestFlow guestAuthUrl={GUEST_URL} />
      </Providers>
    );
    const areDisabled = (): boolean[] => [
      screen.getByRole<HTMLInputElement>("textbox", { name: "Snake name" }).disabled,
      screen.getByRole<HTMLButtonElement>("button", { name: "Log in" }).disabled,
    ];
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(surface);
    expect(areDisabled()).toEqual([true, true]);
    render(surface, { container, hydrate: true });
    expect(areDisabled()).toEqual([false, false]);
  });
});

describe("the link to all high scores", () => {
  it("is there on the app's own page", () => {
    render(<GameSurface guestFlow guestAuthUrl={GUEST_URL} />, { wrapper: Providers });
    expect(screen.getByRole("link", { name: "All high scores" })).toBeTruthy();
  });

  it("is not there inside Discord", () => {
    mock.$session({ userId: "user-ada" });
    render(<GameSurface guestFlow={false} />, { wrapper: Providers });
    expect(screen.getByRole("button", { name: "Start" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "All high scores" })).toBeNull();
  });
});
