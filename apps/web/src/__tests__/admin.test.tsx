// The admin screen of one service on the mock client (no server): its pages,
// its rows with the keyboard, and on a phone the drawer that a row opens.

import * as React from "react";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AdminServiceMeta } from "@project/shared";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AdminServicePage from "../app/admin/[serviceName]/page";
import { RightSidebar } from "../components/layout/RightSidebar";
import { IntlProvider } from "../providers/IntlProvider";
import { LayoutProvider, useRightSidebar } from "../providers/LayoutProvider";
import { onAPhone } from "./screen";

/** The typed client the page imports, with stubs. */
const { qd: mock } = await vi.hoisted(async () => {
  const { createMockClient } = await import("@fitzzero/quickdraw-core/testing/client");
  const shared = await import("@project/shared");
  return { qd: createMockClient(shared.contracts, { userId: "user-ada" }) };
});
vi.mock("../lib/quickdraw", () => ({ qd: mock }));
vi.mock("next/navigation", () => ({ useParams: () => ({ serviceName: "chatService" }) }));

const { admin } = mock.chatService;

/** What `adminMeta` answers for the chats, as far as the tests look. */
const META: AdminServiceMeta = {
  serviceName: "chatService",
  displayName: "Chats",
  fields: [
    {
      name: "title",
      type: "string",
      label: "Title",
      required: true,
      editable: true,
      showInTable: true,
      sortable: false,
    },
  ],
};

function chat(number: number) {
  const time = "2026-10-20T09:00:00.000Z";
  return {
    id: `chat-${number}`,
    title: `Chat ${number}`,
    lastMessageAt: time,
    createdAt: time,
    updatedAt: time,
  };
}

/** The chats the server has: `adminList` answers a page of them, `adminDelete` takes one out. */
let chats: ReturnType<typeof chat>[];
function serve(count: number): void {
  chats = Array.from({ length: count }, (_, index) => chat(index + 1));
}

/** The page inside what the layout gives it: the sidebar, or on a phone the drawer. */
function renderPage(page: React.ReactElement = <AdminServicePage />): {
  show: (next: React.ReactElement) => void;
} {
  const around = (content: React.ReactElement): React.ReactElement => (
    <mock.$Provider>
      <IntlProvider>
        <LayoutProvider>
          {content}
          <RightSidebar />
        </LayoutProvider>
      </IntlProvider>
    </mock.$Provider>
  );
  const view = render(around(page));
  return {
    show: (next) => {
      view.rerender(around(next));
    },
  };
}

function row(title: string): Promise<HTMLElement> {
  return screen.findByRole("row", { name: title });
}

beforeEach(() => {
  mock.$session({ userId: "user-ada", serviceAccess: { chatService: "Admin" } });
  serve(3);
  admin.adminMeta.mockResolvedValue(META);
  admin.adminList.mockImplementation((input) => {
    const { page = 1, pageSize = 20 } = input ?? {};
    return {
      items: chats.slice((page - 1) * pageSize, page * pageSize),
      total: chats.length,
      page,
      pageSize,
      totalPages: Math.ceil(chats.length / pageSize),
    };
  });
  admin.adminGet.mockImplementation(({ id }) => {
    const found = chats.find((one) => one.id === id);
    if (found === undefined) throw new Error(`no ${id}`);
    return found;
  });
  admin.adminDelete.mockImplementation(({ id }) => {
    chats = chats.filter((one) => one.id !== id);
    return null;
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("the admin table's pages", () => {
  it("shows as many rows as somebody chooses, from the first page", async () => {
    serve(60);
    renderPage();
    await row("Chat 20");
    fireEvent.click(screen.getByRole("button", { name: "Go to next page" }));
    await row("Chat 21");

    fireEvent.mouseDown(screen.getByRole("combobox", { name: /Rows per page/ }));
    fireEvent.click(screen.getByRole("option", { name: "50" }));
    await row("Chat 50");
    expect(await row("Chat 1")).toBeTruthy();
    expect(screen.getByText("1–50 of 60")).toBeTruthy();
  });

  it("goes back to the page before when the last row of the last one is deleted", async () => {
    serve(21);
    renderPage();
    await row("Chat 20");
    fireEvent.click(screen.getByRole("button", { name: "Go to next page" }));
    fireEvent.click(await row("Chat 21"));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    // the page before has left the cache, as after a long stay on this one
    mock.$queryClient.removeQueries({ type: "inactive" });

    /** Whether the table ever said that there is nothing. */
    let saidNothing = false;
    const watcher = new MutationObserver(() => {
      saidNothing ||= screen.queryByText("No entries found.") !== null;
    });
    watcher.observe(document.body, { childList: true, subtree: true, characterData: true });
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }),
    );
    await screen.findByText("1–20 of 20");
    watcher.disconnect();
    expect(await row("Chat 20")).toBeTruthy();
    expect(saidNothing).toBe(false);
  });
});

describe("an admin row", () => {
  it("opens and closes its details with the keyboard", async () => {
    renderPage();
    const second = await row("Chat 2");
    expect(second.tabIndex).toBe(0);
    fireEvent.keyDown(second, { key: "Enter" });
    expect(await screen.findByRole("button", { name: "Edit" })).toBeTruthy();
    expect(second.getAttribute("aria-selected")).toBe("true");
    fireEvent.keyDown(second, { key: " " });
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Edit" })).toBeNull();
    });
  });
});

describe("an admin row on a phone", () => {
  /**
   * The drawer's own "Close", while it is open: the first one. A real phone
   * hides the details' own by its width, which jsdom's window never has.
   */
  const close = async (): Promise<HTMLElement | undefined> =>
    (await screen.findAllByRole("button", { name: "Close" }))[0];
  const isClosed = async (): Promise<void> => {
    await waitFor(() => {
      expect(screen.queryAllByRole("button", { name: "Close" })).toEqual([]);
    });
  };

  it("opens its details at a tap, also a second time", async () => {
    onAPhone();
    renderPage();
    fireEvent.click(await row("Chat 2"));
    const button = await close();
    if (button !== undefined) fireEvent.click(button);
    await isClosed();

    // the row is still selected: a tap on it means "open", not "let go"
    fireEvent.click(await row("Chat 2"));
    await close();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
  });

  it("leaves the next page's details closed once its own are gone", async () => {
    onAPhone();
    const { show } = renderPage();
    fireEvent.click(await row("Chat 2"));
    fireEvent.click(await screen.findByRole("button", { name: "Delete" }));
    fireEvent.click(
      within(await screen.findByRole("dialog")).getByRole("button", { name: "Delete" }),
    );
    await isClosed();

    /** Another page with details of its own. */
    function NextPage(): React.ReactElement {
      useRightSidebar("Its details");
      return <p>The next page</p>;
    }
    show(<NextPage />);
    expect(screen.getByText("The next page")).toBeTruthy();
    // there, behind the bar's button, and not over the page
    expect(await screen.findByText("Its details")).toBeTruthy();
    await isClosed();
  });
});
