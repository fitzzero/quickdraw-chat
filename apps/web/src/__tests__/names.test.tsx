// The names of controls that show no word of their own: what a screen reader
// says, and what browser tests find them by. A link must not sit inside a
// button, where a screen reader has only the button. (Some fields are found by
// their name in tests of their own.)

import * as React from "react";
import { ThemeProvider } from "@mui/material";
import { fireEvent, render, screen } from "@testing-library/react";
import type { AdminFieldConfig } from "@project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AccountPage from "../app/account/page";
import ProfilePage from "../app/profile/page";
import { AdminTable } from "../components/admin/AdminTable";
import { ChatSidebar } from "../components/chat/ChatSidebar";
import { AppBar } from "../components/layout/AppBar";
import { LeftSidebar } from "../components/layout/LeftSidebar";
import { IntlProvider } from "../providers/IntlProvider";
import { LayoutProvider, useRightSidebar } from "../providers/LayoutProvider";
import { ToastProvider } from "../providers/ToastProvider";
import { theme } from "../theme";
import { onAPhone } from "./screen";

/** The typed client the screens import, with stubs. */
const { qd: mock } = await vi.hoisted(async () => {
  const { createMockClient } = await import("@fitzzero/quickdraw-core/testing/client");
  const shared = await import("@project/shared");
  return { qd: createMockClient(shared.contracts, { userId: "user-ada" }) };
});
vi.mock("../lib/quickdraw", () => ({ qd: mock }));
const route = vi.hoisted(() => ({ pathname: "/" }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.pathname,
  useSelectedLayoutSegments: () => [],
  useRouter: () => ({ push: vi.fn() }),
}));

const TIME = "2026-10-20T09:00:00.000Z";

function show(ui: React.ReactElement): void {
  render(
    <mock.$Provider>
      <ThemeProvider theme={theme}>
        <ToastProvider>
          <IntlProvider>
            <LayoutProvider>{ui}</LayoutProvider>
          </IntlProvider>
        </ToastProvider>
      </ThemeProvider>
    </mock.$Provider>,
  );
}

beforeEach(() => {
  route.pathname = "/";
  mock.$session({ userId: "user-ada" });
  mock.userService.useEntity.mockRow({
    id: "user-ada",
    email: "ada@example.com",
    name: "Ada",
    image: "https://example.com/ada.png",
    serviceAccess: null,
    // ── quickdraw-game:start ──
    isGuest: false,
    // ── quickdraw-game:end ──
    createdAt: TIME,
    updatedAt: TIME,
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("names", () => {
  it("the menu's and the details' buttons in the bar of a phone", () => {
    onAPhone();
    function PageWithDetails(): null {
      useRightSidebar("The details");
      return null;
    }
    show(
      <>
        <PageWithDetails />
        <AppBar />
      </>,
    );
    // hidden in jsdom's window, which is as wide as a desk's: by its label
    expect(screen.getByLabelText("Open menu").tagName).toBe("BUTTON");
    expect(screen.getByRole("button", { name: "Details" })).toBeTruthy();
  });

  it("the sidebar's Chats: a link, and beside it the button for the recent ones", () => {
    mock.chatService.myChats.mockScope("user-ada", [
      { id: "chat-1", title: "Standup", memberCount: 2, lastMessageAt: TIME, createdAt: TIME },
    ]);
    show(<LeftSidebar />);
    expect(screen.getByRole("link", { name: "Chats" }).closest("button")).toBeNull();
    const recent = screen.getByRole("button", { name: "Recent chats" });
    expect(recent.getAttribute("aria-expanded")).toBe("true");
    fireEvent.click(recent);
    expect(recent.getAttribute("aria-expanded")).toBe("false");
  });

  it("the breadcrumbs: a link to the page above, and pages outside the menu by their name", () => {
    route.pathname = "/admin/chatService";
    show(<AppBar />);
    const above = screen.getByRole("link", { name: "Admin" });
    expect(above.getAttribute("href")).toBe("/admin");
    expect(above.closest("button")).toBeNull();
  });

  it.each([
    ["/profile", "Profile"],
    ["/account", "Account"],
  ])("the breadcrumb of %s", (pathname, name) => {
    route.pathname = pathname;
    show(<AppBar />);
    expect(screen.getByText(name)).toBeTruthy();
  });

  it("a chat's sidebar, for its Admin", async () => {
    const chat = { id: "chat-1", title: "Standup", lastMessageAt: TIME, createdAt: TIME };
    mock.chatService.useEntity.mockRow({ ...chat, updatedAt: TIME });
    mock.chatService.getChatMembers.mockResolvedValue([
      { id: "m-1", userId: "user-ada", level: "Admin", user: person("user-ada", "Ada") },
      { id: "m-2", userId: "user-bo", level: "Read", user: person("user-bo", "Bo") },
    ]);
    show(<ChatSidebar chatId="chat-1" />);
    expect(await screen.findByRole("button", { name: "Rename chat" })).toBeTruthy();
    expect(screen.getByRole("textbox", { name: "Username" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "Remove Bo" })).toBeTruthy();
  });

  it("a person's picture beside their name: none, or its address would be read out", () => {
    show(<LeftSidebar />);
    expect(screen.getByText("Ada")).toBeTruthy();
    const picture = document.querySelector("img[src='https://example.com/ada.png']");
    expect(picture?.getAttribute("alt")).toBe("");
  });

  it("the profile's name field", () => {
    show(<ProfilePage />);
    fireEvent.click(screen.getByRole("button", { name: "Edit display name" }));
    expect(screen.getByRole("textbox", { name: "Display name" })).toBeTruthy();
  });

  it("the account's dark mode switch", () => {
    show(<AccountPage />);
    expect(screen.getByRole("switch", { name: "Dark Mode" })).toBeTruthy();
  });

  it("yes and no in an admin table", () => {
    const enabled: AdminFieldConfig = {
      name: "enabled",
      type: "boolean",
      label: "Enabled",
      required: false,
      editable: true,
      showInTable: true,
      sortable: false,
    };
    show(
      <AdminTable
        data={[
          { id: "1", enabled: true },
          { id: "2", enabled: false },
        ]}
        columns={[enabled]}
        isLoading={false}
        selectedId={null}
        onRowSelect={vi.fn()}
        page={1}
        pageSize={20}
        total={2}
        onPageChange={vi.fn()}
        onPageSizeChange={vi.fn()}
        sortField={null}
        sortDirection="asc"
        onSortChange={vi.fn()}
      />,
    );
    expect(screen.getByRole("row", { name: "Yes" })).toBeTruthy();
    expect(screen.getByRole("row", { name: "No" })).toBeTruthy();
  });
});

function person(id: string, name: string) {
  return { id, name, image: null };
}
