// The admin sidebar on the mock client (no server): a save shows the row the
// write returned, from the cache, without reading it again, and asks the
// list to read its page again.

import * as React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { adminOf } from "@fitzzero/quickdraw-core/client";
import { createMockClient } from "@fitzzero/quickdraw-core/testing/client";
import { contracts, type AdminServiceMeta } from "@project/shared";
import { describe, expect, it, vi } from "vitest";
import { IntlProvider } from "../../providers/IntlProvider";
import { AdminEntitySidebar } from "./AdminEntitySidebar";

/** The typed client's members, with stubs. */
const mock = createMockClient(contracts, { userId: "user-ada" });
/** The chat service's admin screen, as the admin page takes it (`adminOf`). */
const admin = adminOf(mock, "chatService");
const { adminGet } = admin;
if (adminGet === undefined) throw new Error("the chat admin kit exposes adminGet");

const CHAT = {
  id: "chat-1",
  title: "Standup",
  lastMessageAt: "2026-10-20T09:00:00.000Z",
  createdAt: "2026-10-01T09:00:00.000Z",
  updatedAt: "2026-10-20T09:00:00.000Z",
};
/** What adminUpdate answers: the renamed row, with a time no draft holds. */
const SAVED = { ...CHAT, title: "Renamed", updatedAt: "2026-10-26T09:00:00.000Z" };

/** What `adminMeta` answers for the chats: the title is the field an admin edits. */
const META: AdminServiceMeta = {
  serviceName: "chatService",
  displayName: "Chats",
  fields: [
    {
      name: "id",
      type: "string",
      label: "ID",
      required: false,
      editable: false,
      showInTable: true,
      sortable: false,
    },
    {
      name: "title",
      type: "string",
      label: "Title",
      required: true,
      editable: true,
      showInTable: true,
      sortable: true,
    },
    {
      name: "createdAt",
      type: "date",
      label: "Created",
      required: false,
      editable: false,
      showInTable: true,
      sortable: true,
    },
  ],
};

function Providers({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <IntlProvider>
      <mock.$Provider>{children}</mock.$Provider>
    </IntlProvider>
  );
}

describe("AdminEntitySidebar", () => {
  it("shows the row a save returned, without reading it again", async () => {
    mock.chatService.admin.adminGet.mockResolvedValue(CHAT);
    mock.chatService.admin.adminUpdate.mockResolvedValue(SAVED);
    const onChanged = vi.fn();
    render(
      <AdminEntitySidebar
        admin={admin}
        adminGet={adminGet}
        entryId={CHAT.id}
        meta={META}
        onClose={(): void => undefined}
        onChanged={onChanged}
        onDeleted={(): void => undefined}
      />,
      { wrapper: Providers },
    );
    expect(await screen.findByText("Standup")).toBeTruthy();

    fireEvent.click(screen.getByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    // the write's answer, from the cache (not the draft: its updatedAt is the
    // server's), and one read, the first
    expect(await screen.findByText("Renamed")).toBeTruthy();
    expect(mock.$queryClient.getQueryData(adminGet.key({ id: CHAT.id }))).toEqual(SAVED);
    expect(mock.chatService.admin.adminUpdate.calls).toEqual([
      { id: CHAT.id, data: { title: "Renamed" } },
    ]);
    expect(mock.chatService.admin.adminGet.calls).toEqual([{ id: CHAT.id }]);
    // the list reads its page again
    expect(onChanged).toHaveBeenCalledTimes(1);
  });

  it("names a menu by its field's label", async () => {
    const row = { ...CHAT, kind: "group" };
    mock.chatService.admin.adminGet.mockResolvedValue(row);
    render(
      <AdminEntitySidebar
        admin={admin}
        adminGet={adminGet}
        entryId={CHAT.id}
        meta={{
          ...META,
          fields: [
            {
              name: "kind",
              type: "enum",
              label: "Kind",
              required: true,
              editable: true,
              showInTable: true,
              sortable: false,
              enumValues: ["direct", "group"],
            },
          ],
        }}
        onClose={(): void => undefined}
        onChanged={(): void => undefined}
        onDeleted={(): void => undefined}
      />,
      { wrapper: Providers },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    expect(screen.getByRole("combobox", { name: "Kind" }).textContent).toBe("group");
  });

  it("saves only the fields it shows", async () => {
    const userAdmin = adminOf(mock, "userService");
    const userGet = userAdmin.adminGet;
    if (userGet === undefined) throw new Error("the user admin kit exposes adminGet");
    const user = {
      id: "user-bob",
      email: "bob@example.com",
      name: "Bob",
      image: null,
      serviceAccess: { chatService: "Admin" as const },
      isGuest: false,
      createdAt: "2026-10-01T09:00:00.000Z",
      updatedAt: "2026-10-20T09:00:00.000Z",
    };
    mock.userService.admin.adminGet.mockResolvedValue(user);
    mock.userService.admin.adminUpdate.mockResolvedValue({ ...user, name: "Robert" });
    render(
      <AdminEntitySidebar
        admin={userAdmin}
        adminGet={userGet}
        entryId={user.id}
        meta={{
          serviceName: "userService",
          displayName: "Users",
          fields: [
            {
              name: "name",
              type: "string",
              label: "Name",
              required: false,
              editable: true,
              showInTable: true,
              sortable: true,
            },
            // without its `kind: "grants"`, which renders the grants editor
            {
              name: "serviceAccess",
              type: "json",
              label: "Service access",
              required: false,
              editable: true,
              showInTable: false,
              showInForm: false,
              sortable: false,
            },
          ],
        }}
        onClose={(): void => undefined}
        onChanged={(): void => undefined}
        onDeleted={(): void => undefined}
      />,
      { wrapper: Providers },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    act(() => {
      userGet.setData({ id: user.id }, { ...user, serviceAccess: {} });
    });
    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Robert" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mock.userService.admin.adminUpdate.calls).toEqual([
        { id: user.id, data: { name: "Robert" } },
      ]);
    });
  });

  /** The chat's sidebar with a second editable field, "Topic", being edited. */
  const editChatWithTopic = async (): Promise<{ row: typeof CHAT & { topic: string } }> => {
    const row = { ...CHAT, topic: "Old topic" };
    mock.chatService.admin.adminGet.mockResolvedValue(row);
    mock.chatService.admin.adminUpdate.mockResolvedValue(row);
    const topic = {
      name: "topic",
      type: "string" as const,
      label: "Topic",
      required: false,
      editable: true,
      showInTable: true,
      sortable: false,
    };
    render(
      <AdminEntitySidebar
        admin={admin}
        adminGet={adminGet}
        entryId={CHAT.id}
        meta={{ ...META, fields: [...META.fields, topic] }}
        onClose={(): void => undefined}
        onChanged={(): void => undefined}
        onDeleted={(): void => undefined}
      />,
      { wrapper: Providers },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    return { row };
  };

  it("keeps the new value of a shown field that changed during the edit", async () => {
    const { row } = await editChatWithTopic();
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    act(() => {
      adminGet.setData({ id: CHAT.id }, { ...row, topic: "New topic" });
    });
    expect(await screen.findByDisplayValue("New topic")).toBeTruthy();
    expect(screen.getByDisplayValue("Renamed")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mock.chatService.admin.adminUpdate.calls).toEqual([
        { id: CHAT.id, data: { title: "Renamed" } },
      ]);
    });
  });

  it("does not save a field that was put back", async () => {
    const { row } = await editChatWithTopic();
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Typo" } });
    fireEvent.change(screen.getByLabelText("Topic"), { target: { value: "Old topic" } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    act(() => {
      adminGet.setData({ id: CHAT.id }, { ...row, topic: "New topic" });
    });
    expect(await screen.findByDisplayValue("New topic")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mock.chatService.admin.adminUpdate.calls).toEqual([
        { id: CHAT.id, data: { title: "Renamed" } },
      ]);
    });
  });

  it("does not save a JSON field whose content was put back", async () => {
    const row = { ...CHAT, settings: { size: 1 } };
    mock.chatService.admin.adminGet.mockResolvedValue(row);
    mock.chatService.admin.adminUpdate.mockResolvedValue(SAVED);
    const settings = {
      name: "settings",
      type: "json" as const,
      label: "Settings",
      required: false,
      editable: true,
      showInTable: false,
      sortable: false,
    };
    render(
      <AdminEntitySidebar
        admin={admin}
        adminGet={adminGet}
        entryId={CHAT.id}
        meta={{ ...META, fields: [...META.fields, settings] }}
        onClose={(): void => undefined}
        onChanged={(): void => undefined}
        onDeleted={(): void => undefined}
      />,
      { wrapper: Providers },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Settings"), { target: { value: '{"size":2}' } });
    fireEvent.change(screen.getByLabelText("Settings"), { target: { value: '{"size":1}' } });
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));

    await waitFor(() => {
      expect(mock.chatService.admin.adminUpdate.calls).toEqual([
        { id: CHAT.id, data: { title: "Renamed" } },
      ]);
    });
  });

  /** The sidebar being edited, with one more field that holds `value`. */
  const editField = async (
    field: Pick<AdminServiceMeta["fields"][number], "type" | "required" | "nullable">,
    value: unknown,
  ): Promise<HTMLInputElement | HTMLTextAreaElement> => {
    const row = { ...CHAT, extra: value };
    mock.chatService.admin.adminGet.mockResolvedValue(row);
    mock.chatService.admin.adminUpdate.mockResolvedValue(row);
    const extra = {
      name: "extra",
      label: "Extra",
      editable: true,
      showInTable: false,
      sortable: false,
      ...field,
    };
    render(
      <AdminEntitySidebar
        admin={admin}
        adminGet={adminGet}
        entryId={CHAT.id}
        meta={{ ...META, fields: [...META.fields, extra] }}
        onClose={(): void => undefined}
        onChanged={(): void => undefined}
        onDeleted={(): void => undefined}
      />,
      { wrapper: Providers },
    );
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    return screen.getByLabelText<HTMLInputElement | HTMLTextAreaElement>("Extra");
  };

  /** Saves and answers what was sent. */
  const sent = async (): Promise<unknown> => {
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect(mock.chatService.admin.adminUpdate.calls).toHaveLength(1);
    });
    return mock.chatService.admin.adminUpdate.calls[0]?.data;
  };

  it.each([
    ["string", "a"],
    ["number", "7"],
    ["relation", "a"],
    ["json", "7"],
  ] as const)("sends no %s that was empty and is so again", async (type, typed) => {
    const input = await editField({ type, required: false, nullable: true }, null);
    fireEvent.change(input, { target: { value: typed } });
    expect(input.value).toBe(typed);
    fireEvent.change(input, { target: { value: "" } });
    expect(input.value).toBe("");
    expect(await sent()).toEqual({});
  });

  it.each([
    ["a nullable text", { type: "string", required: false, nullable: true }, "Ada", null],
    ["a nullable number", { type: "number", required: false, nullable: true }, 5, null],
    ["a text with a default", { type: "string", required: false, nullable: false }, "Ada", ""],
    ["a number with a default", { type: "number", required: false, nullable: false }, 5, ""],
    ["a needed text", { type: "string", required: true, nullable: false }, "Ada", ""],
    // never 0: the server says that a number is missing
    ["a needed number", { type: "number", required: true, nullable: false }, 5, ""],
    // an override of the service asks for a value, whatever the column takes
    ["a needed, nullable text", { type: "string", required: true, nullable: true }, "Ada", ""],
    // left out means false
    ["a text with no word on null", { type: "string", required: false }, "Ada", ""],
  ] as const)("sends %s that was emptied without making one up", async (_what, field, was, now) => {
    const input = await editField(field, was);
    fireEvent.change(input, { target: { value: "" } });
    expect(await sent()).toEqual({ extra: now });
  });

  it("sends no number that was emptied and put back", async () => {
    const input = await editField({ type: "number", required: true }, 5);
    fireEvent.change(input, { target: { value: "" } });
    fireEvent.change(input, { target: { value: "5" } });
    expect(await sent()).toEqual({});
  });

  it("keeps the lines of a text", async () => {
    const input = await editField({ type: "string", required: true }, "One\nTwo");
    expect(input.tagName).toBe("TEXTAREA");
    expect(input.value).toBe("One\nTwo");
    fireEvent.change(input, { target: { value: "One\nTwo\nThree" } });
    expect(await sent()).toEqual({ extra: "One\nTwo\nThree" });
  });

  it("sends no text with Windows line ends that was put back", async () => {
    const input = await editField({ type: "string", required: true }, "One\r\nTwo");
    fireEvent.change(input, { target: { value: "One\nTwo!" } });
    fireEvent.change(input, { target: { value: "One\nTwo" } });
    expect(await sent()).toEqual({});
  });

  it("takes no typing while a save runs, which would be lost", async () => {
    const input = await editField({ type: "string", required: true }, "Ada");
    const title = screen.getByLabelText<HTMLInputElement>("Title");
    let fail = (): void => undefined;
    mock.chatService.admin.adminUpdate.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          fail = (): void => {
            reject(new QuickdrawError("INTERNAL", "down"));
          };
        }),
    );
    fireEvent.change(input, { target: { value: "Robin" } });
    expect(input.disabled).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    await waitFor(() => {
      expect([input.disabled, title.disabled]).toEqual([true, true]);
    });
    act(() => {
      fail();
    });
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect([input.disabled, title.disabled]).toEqual([false, false]);
    expect(input.value).toBe("Robin");
  });

  it("starts anew for another row, without a key from its caller", async () => {
    const other = { ...CHAT, id: "chat-2", title: "Retro" };
    mock.chatService.admin.adminGet.mockImplementation(({ id }) => {
      const found = [CHAT, other].find((one) => one.id === id);
      if (found === undefined) throw new Error(`no ${id}`);
      return found;
    });
    mock.chatService.admin.adminUpdate.mockRejectedValue(new QuickdrawError("INTERNAL", "down"));
    const sidebar = (entryId: string): React.ReactElement => (
      <AdminEntitySidebar
        admin={admin}
        adminGet={adminGet}
        entryId={entryId}
        meta={META}
        onClose={(): void => undefined}
        onChanged={(): void => undefined}
        onDeleted={(): void => undefined}
      />
    );
    const { rerender } = render(sidebar(CHAT.id), { wrapper: Providers });
    fireEvent.click(await screen.findByRole("button", { name: "Edit" }));
    fireEvent.change(screen.getByLabelText("Title"), { target: { value: "Renamed" } });
    fireEvent.click(screen.getByRole("button", { name: "Save" }));
    expect(await screen.findByRole("alert")).toBeTruthy();

    rerender(sidebar(other.id));
    expect(await screen.findByText("Retro")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save" })).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
