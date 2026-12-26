// On a phone the menu is a drawer over the page. Whoever chooses a page there
// wants to see it, also from the user's own menu at its foot.

import * as React from "react";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminLayout from "../app/admin/layout";
import { AppLayout } from "../components/layout/AppLayout";
import { IntlProvider } from "../providers/IntlProvider";
import { LayoutProvider } from "../providers/LayoutProvider";
import { ToastProvider } from "../providers/ToastProvider";
import { onAPhone } from "./screen";

/** The typed client the layout imports, with stubs. */
const { qd: mock } = await vi.hoisted(async () => {
  const { createMockClient } = await import("@fitzzero/quickdraw-core/testing/client");
  const shared = await import("@project/shared");
  return { qd: createMockClient(shared.contracts, { userId: "user-ada" }) };
});
vi.mock("../lib/quickdraw", () => ({ qd: mock }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useSelectedLayoutSegments: () => [],
}));
// A link that leads nowhere: jsdom can't change the page
vi.mock("next/link", () => ({
  default: ({ onClick, ...link }: React.ComponentProps<"a">) =>
    React.createElement("a", {
      ...link,
      onClick: (event: React.MouseEvent<HTMLAnchorElement>) => {
        event.preventDefault();
        onClick?.(event);
      },
    }),
}));

function renderIn(Layout: (props: { children: React.ReactNode }) => React.ReactNode): void {
  render(
    <mock.$Provider>
      <ToastProvider>
        <IntlProvider>
          <LayoutProvider>
            <Layout>The page</Layout>
          </LayoutProvider>
        </IntlProvider>
      </ToastProvider>
    </mock.$Provider>,
  );
}

/** Opens the menu, and says how to find something that only it holds. */
async function openMenu(inside: string): Promise<{ isClosed: () => Promise<void> }> {
  // by its label: jsdom's window is too wide for the button to show
  fireEvent.click(await screen.findByLabelText("Open menu"));
  await screen.findByRole("link", { name: inside });
  return {
    isClosed: async () => {
      await waitFor(() => {
        expect(screen.queryByRole("link", { name: inside })).toBeNull();
      });
    },
  };
}

beforeEach(() => {
  onAPhone();
  mock.$session({ userId: "user-ada", serviceAccess: { chatService: "Admin" } });
  mock.chatService.admin.adminMeta.mockResolvedValue({
    serviceName: "chatService",
    displayName: "Chats",
    fields: [],
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the menu on a phone", () => {
  it.each(["Profile", "Account", "Admin"])("closes after %s", async (choice) => {
    renderIn(AppLayout);
    const menu = await openMenu("Home");
    fireEvent.click(screen.getByRole("button", { name: "U User" }));
    fireEvent.click(await screen.findByRole("menuitem", { name: choice }));
    await menu.isClosed();
  });

  it("closes after Sign In", async () => {
    mock.$session({ userId: null });
    renderIn(AppLayout);
    const menu = await openMenu("Home");
    fireEvent.click(screen.getByRole("link", { name: "Sign In" }));
    await menu.isClosed();
  });

  it("closes on the way back from the admin pages", async () => {
    renderIn(AdminLayout);
    const menu = await openMenu("Back to App");
    fireEvent.click(screen.getByRole("link", { name: "Back to App" }));
    await menu.isClosed();
  });
});
