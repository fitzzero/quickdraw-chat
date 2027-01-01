// The grants editor on the mock client (no server): it shows every grant of
// the live row, and a save sends the administrator's own changes alone.

import * as React from "react";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { AccessLevel, AdminServiceMeta } from "@project/shared";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { IntlProvider } from "../../providers/IntlProvider";
import { UserServiceAccessEditor } from "./UserServiceAccessEditor";

/** The typed client the editor imports, with stubs. */
const { qd: mock } = await vi.hoisted(async () => {
  const { createMockClient } = await import("@fitzzero/quickdraw-core/testing/client");
  const shared = await import("@project/shared");
  return { qd: createMockClient(shared.contracts, { userId: "user-ada" }) };
});
vi.mock("../../lib/quickdraw", () => ({ qd: mock }));

type Grants = Record<string, AccessLevel>;

const BOB = "user-bob";
const EVE = "user-eve";

function Providers({ children }: { readonly children?: React.ReactNode }): React.ReactElement {
  return (
    <IntlProvider>
      <mock.$Provider>{children}</mock.$Provider>
    </IntlProvider>
  );
}

/** What `adminMeta` answers: the editor reads the names alone. */
function meta(serviceName: string, displayName: string): AdminServiceMeta {
  return { serviceName, displayName, fields: [] };
}

/** Bob's row with these grants. */
function bob(serviceAccess: Grants | null) {
  return {
    id: BOB,
    email: "bob@example.com",
    name: "Bob",
    image: null,
    serviceAccess,
    isGuest: false,
    createdAt: "2026-10-01T09:00:00.000Z",
    updatedAt: "2026-10-20T09:00:00.000Z",
  };
}

/** Shows Bob's live row with these grants, as after somebody's write; `undefined`: a row without them. */
function bobHolds(serviceAccess: Grants | null | undefined): void {
  const { serviceAccess: _grants, ...row } = bob(null);
  mock.userService.useEntity.mockRow(serviceAccess === undefined ? row : bob(serviceAccess));
}

/** The rights listed under the menus; none when there is no list. */
function otherRights(): (string | null)[] {
  const list = screen.queryByRole("list", { name: "Other rights of this user" });
  return list === null
    ? []
    : within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent);
}

/** Opens Bob's grants, for an administrator of the users and the chats. */
async function openEditor(serviceAccess: Grants | null): Promise<ReturnType<typeof render>> {
  bobHolds(serviceAccess);
  const view = render(<UserServiceAccessEditor userId={BOB} />, { wrapper: Providers });
  await screen.findByRole("combobox", { name: "Users" });
  return view;
}

/** The administrator loses their own right on the chats, and with it the menu. */
async function loseChatsMenu(): Promise<void> {
  act(() => {
    mock.$session({ userId: "user-ada", serviceAccess: { userService: "Admin" } });
  });
  // the closing list too: it hides the page's roles until it is gone
  await waitFor(() => {
    expect(screen.queryByRole("combobox", { name: "Chats", hidden: true })).toBeNull();
    expect(screen.queryByRole("listbox")).toBeNull();
  });
}

/** Grants as somebody wrote them past the app, whatever they say. */
function written(grants: unknown): Grants {
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a value the type rules out
  return grants as Grants;
}

function levelOf(displayName: string): string | null {
  return screen.getByRole("combobox", { name: displayName, hidden: true }).textContent;
}

/** Opens a service's menu and answers what it offers. */
function offered(displayName: string): HTMLElement[] {
  fireEvent.mouseDown(screen.getByRole("combobox", { name: displayName, hidden: true }));
  return within(screen.getByRole("listbox")).getAllByRole("option");
}

function choose(displayName: string, level: string): void {
  const option = offered(displayName).find((each) => each.textContent === level);
  if (option === undefined) throw new Error(`${displayName} does not offer ${level}`);
  fireEvent.click(option);
}

function press(name: string): void {
  // a menu that closes hides the page from roles until its transition ends
  fireEvent.click(screen.getByRole("button", { name, hidden: true }));
}

function canSave(): boolean {
  return screen.queryByRole("button", { name: "Save Access", hidden: true }) !== null;
}

/** Presses Save and expects one write, of exactly these changes. */
async function expectSaved(changes: Record<string, AccessLevel | null>): Promise<void> {
  press("Save Access");
  await waitFor(() => {
    expect(mock.userService.admin.adminSetGrants.calls).toEqual([{ id: BOB, changes }]);
  });
}

describe("UserServiceAccessEditor", () => {
  beforeEach(() => {
    mock.$session({
      userId: "user-ada",
      serviceAccess: { userService: "Admin", chatService: "Admin" },
    });
    mock.userService.admin.adminMeta.mockResolvedValue(meta("userService", "Users"));
    mock.chatService.admin.adminMeta.mockResolvedValue(meta("chatService", "Chats"));
  });

  it("shows the level of each service, and offers every other", async () => {
    await openEditor({ chatService: "Moderate" });
    expect(levelOf("Chats")).toBe("Moderate");
    expect(levelOf("Users")).toBe("None");
    expect(offered("Chats").map((option) => option.textContent)).toEqual([
      "None",
      "Read",
      "Moderate",
      "Admin",
    ]);
  });

  it.each(["Read", "Moderate", "Admin"] as const)(
    "gives %s, and sends no other right",
    async (level) => {
      await openEditor({ chatService: "Admin", messageService: "Read" });
      choose("Users", level);
      await expectSaved({ userService: level });
    },
  );

  it("takes a right away with None", async () => {
    await openEditor({ chatService: "Read", userService: "Admin" });
    choose("Chats", "None");
    await expectSaved({ chatService: null });
  });

  it("shows a right that changed while the editor was open, and does not send it", async () => {
    await openEditor({ chatService: "Admin" });
    choose("Users", "Read");
    act(() => {
      bobHolds({ documentService: "Read" });
    });
    await waitFor(() => {
      expect(levelOf("Chats")).toBe("None");
    });
    expect(otherRights()).toHaveLength(1);
    expect(levelOf("Users")).toBe("Read");
    await expectSaved({ userService: "Read" });
  });

  it("grants all the services it shows, and leaves the others", async () => {
    await openEditor({ messageService: "Moderate", chatService: "Admin", userService: "Read" });
    press("Grant All");
    expect(levelOf("Users")).toBe("Admin");
    await expectSaved({ userService: "Admin" });
  });

  it("revokes all the services it shows, and leaves the others", async () => {
    await openEditor({ messageService: "Moderate", chatService: "Read" });
    press("Revoke All");
    expect(otherRights()).toEqual(["messageServiceModerateRemove"]);
    await expectSaved({ chatService: null });
  });

  it("keeps a removal below the menus when all are granted or revoked", async () => {
    await openEditor({ messageService: "Moderate", chatService: "Read" });
    press("Remove: messageService");
    press("Grant All");
    press("Revoke All");
    await expectSaved({ messageService: null, chatService: null });
  });

  it("has nothing to save once every right is put back", async () => {
    await openEditor({ chatService: "Moderate", goneService: "Read" });
    choose("Chats", "Admin");
    press("Remove: goneService");
    expect(canSave()).toBe(true);
    choose("Chats", "Moderate");
    press("Undo: goneService");
    expect(canSave()).toBe(false);
  });

  it("removes a right on a service without a menu", async () => {
    await openEditor({ goneService: "Admin", messageService: "Read" });
    expect(otherRights()).toEqual(["goneServiceAdminRemove", "messageServiceReadRemove"]);
    press("Remove: goneService");
    expect(otherRights()).toEqual(["goneServiceAdminUndo", "messageServiceReadRemove"]);
    await expectSaved({ goneService: null });
  });

  it("lists a right on a service whose admin screen did not load", async () => {
    mock.chatService.admin.adminMeta.mockRejectedValue(new QuickdrawError("INTERNAL", "down"));
    await openEditor({ chatService: "Admin" });
    expect(screen.queryByRole("combobox", { name: "Chats" })).toBeNull();
    expect(otherRights()).toEqual(["chatServiceAdminRemove"]);
  });

  it("shows a stored value that is no level as it is, and can put it back", async () => {
    await openEditor(written({ chatService: "Owner", goneService: "Boss", userService: "Public" }));
    expect(levelOf("Chats")).toBe("Owner");
    expect(levelOf("Users")).toBe("Public");
    expect(otherRights()).toEqual(["goneServiceBossRemove"]);
    choose("Chats", "Read");
    expect(levelOf("Chats")).toBe("Read");
    choose("Chats", "Owner");
    expect(canSave()).toBe(false);
    choose("Chats", "None");
    press("Remove: goneService");
    await expectSaved({ chatService: null, goneService: null });
  });

  it("changes nothing while a save runs", async () => {
    await openEditor({ chatService: "Read", goneService: "Admin" });
    let finish = (): void => undefined;
    mock.userService.admin.adminSetGrants.mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = (): void => {
            resolve(bob({ chatService: "Admin", goneService: "Admin" }));
          };
        }),
    );
    choose("Chats", "Admin");
    // the menu is gone, so that the page's controls have their roles again
    await waitFor(() => {
      expect(screen.queryByRole("listbox")).toBeNull();
    });
    press("Save Access");
    const buttons = screen.getAllByRole<HTMLButtonElement>("button");
    await waitFor(() => {
      // Remove, Grant All, Revoke All, Save and Cancel
      expect(buttons.map((button) => button.disabled)).toEqual([true, true, true, true, true]);
    });
    const menus = screen.getAllByRole("combobox");
    expect(menus.map((menu) => menu.getAttribute("aria-disabled"))).toEqual(["true", "true"]);
    await act(async () => {
      finish();
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(canSave()).toBe(false);
    });
    expect(screen.getByRole<HTMLButtonElement>("button", { name: "Grant All" }).disabled).toBe(
      false,
    );
  });

  it("offers no save while the row has no rights to put the changes on", async () => {
    await openEditor({ messageService: "Moderate" });
    choose("Users", "Admin");
    act(() => {
      bobHolds(undefined);
    });
    expect(await screen.findByRole("progressbar", { hidden: true })).toBeTruthy();
    expect(canSave()).toBe(false);
  });

  it("says so when the user can't be read, instead of waiting", async () => {
    mock.userService.useEntity.mockError(BOB, new QuickdrawError("FORBIDDEN", "no"));
    render(<UserServiceAccessEditor userId={BOB} />, { wrapper: Providers });
    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Couldn't load this user's rights");
    expect(alert.textContent).toContain("You don't have permission to do that.");
    expect(within(alert).getByRole("button", { name: "Try again" })).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
  });

  it("keeps the changes after a failed save, and drops them after a good one", async () => {
    await openEditor({});
    mock.userService.admin.adminSetGrants.mockRejectedValue(new QuickdrawError("INTERNAL", "down"));
    choose("Users", "Admin");
    press("Save Access");
    expect(await screen.findByRole("alert", { hidden: true })).toBeTruthy();
    expect(levelOf("Users")).toBe("Admin");

    mock.userService.admin.adminSetGrants.mockResolvedValue(bob({ userService: "Admin" }));
    press("Save Access");
    await waitFor(() => {
      expect(canSave()).toBe(false);
    });
    expect(mock.userService.admin.adminSetGrants.calls).toHaveLength(2);
    // the live row alone decides again: it has not changed here
    expect(levelOf("Users")).toBe("None");
  });

  it("starts anew for another user, without a key from its caller", async () => {
    const { rerender } = await openEditor({});
    mock.userService.useEntity.mockRow({ ...bob({ chatService: "Moderate" }), id: EVE });
    mock.userService.admin.adminSetGrants.mockRejectedValue(new QuickdrawError("INTERNAL", "down"));
    choose("Users", "Admin");
    press("Save Access");
    expect(await screen.findByRole("alert", { hidden: true })).toBeTruthy();

    rerender(<UserServiceAccessEditor userId={EVE} />);
    await waitFor(() => {
      expect(levelOf("Chats")).toBe("Moderate");
    });
    expect(levelOf("Users")).toBe("None");
    expect(canSave()).toBe(false);
    expect(screen.queryByRole("alert", { hidden: true })).toBeNull();
  });

  it("shows a chosen level whose menu is gone, as a save sends it", async () => {
    await openEditor({ chatService: "Read" });
    choose("Chats", "Moderate");
    await loseChatsMenu();
    expect(otherRights()).toEqual(["chatServiceModerateRemove"]);
    await expectSaved({ chatService: "Moderate" });
  });

  it("shows a chosen level whose menu is gone where the user has no right yet", async () => {
    await openEditor({});
    choose("Chats", "Moderate");
    await loseChatsMenu();
    expect(otherRights()).toEqual(["chatServiceModerateRemove"]);
    press("Remove: chatService");
    expect(otherRights()).toEqual([]);
    expect(canSave()).toBe(false);
  });
});
