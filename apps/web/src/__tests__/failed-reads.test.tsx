// What the server refused or failed, said where it shows: the recent chats, my
// profile and my account, and an invitation of somebody who is in the chat.

import * as React from "react";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AccountPage from "../app/account/page";
import ProfilePage from "../app/profile/page";
import { ChatSidebar } from "../components/chat/ChatSidebar";
import { LeftSidebar } from "../components/layout/LeftSidebar";
import { IntlProvider } from "../providers/IntlProvider";
import { LayoutProvider } from "../providers/LayoutProvider";
import { ToastProvider } from "../providers/ToastProvider";

/** The typed client the screens import, with stubs. */
const { qd: mock } = await vi.hoisted(async () => {
  const { createMockClient } = await import("@fitzzero/quickdraw-core/testing/client");
  const shared = await import("@project/shared");
  return { qd: createMockClient(shared.contracts, { userId: "user-ada" }) };
});
vi.mock("../lib/quickdraw", () => ({ qd: mock }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/",
  useRouter: () => ({ push: vi.fn() }),
}));

const TIME = "2026-10-20T09:00:00.000Z";
const FAILED = new QuickdrawError("INTERNAL", "The server failed");

function show(ui: React.ReactElement): void {
  render(
    <mock.$Provider>
      <ToastProvider>
        <IntlProvider>
          <LayoutProvider>{ui}</LayoutProvider>
        </IntlProvider>
      </ToastProvider>
    </mock.$Provider>,
  );
}

beforeEach(() => {
  mock.$session({ userId: "user-ada" });
});

describe("the recent chats in the sidebar", () => {
  it("say that they did not load, and show once they do", async () => {
    mock.chatService.myChats.mockError("user-ada", FAILED);
    show(<LeftSidebar />);
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load your chats");
    mock.chatService.myChats.mockScope("user-ada", [
      { id: "chat-1", title: "Standup", memberCount: 2, lastMessageAt: TIME, createdAt: TIME },
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByRole("link", { name: "Standup" })).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

describe("my own row, when it can't be read", () => {
  it("the profile says so, and names nobody", async () => {
    mock.userService.useEntity.mockError("user-ada", FAILED);
    show(<ProfilePage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load your profile");
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByText("Unknown User")).toBeNull();
  });

  it("the account page says so, and keeps what works without it", async () => {
    mock.userService.useEntity.mockError("user-ada", FAILED);
    show(<AccountPage />);
    expect((await screen.findByRole("alert")).textContent).toContain("Couldn't load your account");
    expect(screen.queryByText("Loading...")).toBeNull();
    expect(screen.getByRole("button", { name: "Sign Out All Devices" })).toBeTruthy();
  });
});

describe("an invitation", () => {
  it("of a member says that they are in the chat already", async () => {
    mock.chatService.getChatMembers.mockResolvedValue([
      {
        id: "m-1",
        userId: "user-ada",
        level: "Admin",
        user: { id: "user-ada", name: "Ada", image: null },
      },
    ]);
    mock.chatService.inviteByName.mockResolvedValue({ error: "already_member" });
    show(<ChatSidebar chatId="chat-1" />);
    const field = await screen.findByRole("textbox", { name: "Username" });
    fireEvent.change(field, { target: { value: " Ada " } });
    fireEvent.keyDown(field, { key: "Enter" });
    expect(await screen.findByText("Ada is in this chat already")).toBeTruthy();
    await waitFor(() => {
      expect(mock.chatService.inviteByName.calls).toHaveLength(1);
    });
  });
});
