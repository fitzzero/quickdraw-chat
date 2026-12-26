// The grants editor on the mock client (no server): a save writes the
// administrator's own changes on top of the grants the live row has then.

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

/** The rights listed under the switches; none when there is no list. */
function otherRights(): (string | null)[] {
  const list = screen.queryByRole("list", { name: /^Other rights of this user/u });
  return list === null
    ? []
    : within(list)
        .getAllByRole("listitem")
        .map((item) => item.textContent);
}

/** Opens Bob's grants, for an administrator of the users and the chats. */
async function openEditor(serviceAccess: Grants | null): Promise<void> {
  bobHolds(serviceAccess);
  render(<UserServiceAccessEditor userId={BOB} />, { wrapper: Providers });
  await screen.findByLabelText("Admin: Users");
}

function toggle(displayName: string): void {
  fireEvent.click(screen.getByLabelText(`Admin: ${displayName}`));
}

function isOn(displayName: string): boolean {
  return screen.getByLabelText<HTMLInputElement>(`Admin: ${displayName}`).checked;
}

/** Presses Save and expects one write, of exactly these grants. */
async function expectSaved(serviceAccess: Grants): Promise<void> {
  fireEvent.click(screen.getByRole("button", { name: "Save Access" }));
  await waitFor(() => {
    expect(mock.userService.admin.adminUpdate.calls).toEqual([
      { id: BOB, data: { serviceAccess } },
    ]);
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

  it("leaves a grant removed that was removed while the editor was open", async () => {
    await openEditor({ chatService: "Admin" });
    toggle("Users");
    act(() => {
      bobHolds({});
    });
    await waitFor(() => {
      expect(isOn("Chats")).toBe(false);
    });
    expect(isOn("Users")).toBe(true);
    await expectSaved({ userService: "Admin" });
  });

  it("keeps a grant that was given while the editor was open", async () => {
    await openEditor({});
    toggle("Users");
    act(() => {
      bobHolds({ documentService: "Read" });
    });
    await expectSaved({ documentService: "Read", userService: "Admin" });
  });

  it("grants all the services it shows, and leaves the others", async () => {
    await openEditor({ messageService: "Moderate" });
    fireEvent.click(screen.getByRole("button", { name: "Grant All" }));
    await expectSaved({ messageService: "Moderate", userService: "Admin", chatService: "Admin" });
  });

  it("revokes all the services it shows, whatever their level, and leaves the others", async () => {
    await openEditor({ messageService: "Moderate", userService: "Admin", chatService: "Read" });
    fireEvent.click(screen.getByRole("button", { name: "Revoke All" }));
    await expectSaved({ messageService: "Moderate" });
  });

  it("has nothing to save once a switch is put back", async () => {
    await openEditor({ chatService: "Moderate" });
    toggle("Chats");
    toggle("Users");
    toggle("Chats");
    await expectSaved({ chatService: "Moderate", userService: "Admin" });
    toggle("Users");
    expect(screen.queryByRole("button", { name: "Save Access" })).toBeNull();
  });

  it("lists a right on a service the administrator has no switch for", async () => {
    await openEditor({ messageService: "Admin", userService: "Admin" });
    expect(otherRights()).toEqual(["messageService: Admin"]);
    fireEvent.click(screen.getByRole("button", { name: "Revoke All" }));
    expect(isOn("Users")).toBe(false);
    expect(otherRights()).toEqual(["messageService: Admin"]);
  });

  it("lists a right on a service whose admin screen did not load", async () => {
    mock.chatService.admin.adminMeta.mockRejectedValue(new QuickdrawError("INTERNAL", "down"));
    await openEditor({ chatService: "Admin" });
    expect(screen.queryByLabelText("Admin: Chats")).toBeNull();
    expect(otherRights()).toEqual(["chatService: Admin"]);
    fireEvent.click(screen.getByRole("button", { name: "Revoke All" }));
    expect(otherRights()).toEqual(["chatService: Admin"]);
  });

  it("lists a right below Admin, whose switch is off, while a save would keep it", async () => {
    await openEditor({ chatService: "Moderate", userService: "Read" });
    expect(isOn("Chats")).toBe(false);
    expect(otherRights()).toEqual(["Chats: Moderate", "Users: Read"]);
    fireEvent.click(screen.getByRole("button", { name: "Revoke All" }));
    expect(otherRights()).toEqual([]);
    // on and off again: no change is left, so the save would keep the right
    toggle("Chats");
    toggle("Chats");
    expect(isOn("Chats")).toBe(false);
    expect(otherRights()).toEqual(["Chats: Moderate"]);
  });

  it("saves for a user with a stored level the app does not know", async () => {
    // written past the app: the server reads it as no right, and refuses it in a write
    const stored: unknown = { documentService: "Owner", messageService: "Read" };
    // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- a value the type rules out
    await openEditor(stored as Grants);
    expect(otherRights()).toEqual(["messageService: Read"]);
    toggle("Users");
    await expectSaved({ messageService: "Read", userService: "Admin" });
  });

  it("offers no save while the row has no rights to put the changes on", async () => {
    await openEditor({ messageService: "Moderate" });
    toggle("Users");
    act(() => {
      bobHolds(undefined);
    });
    expect(await screen.findByRole("progressbar")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save Access" })).toBeNull();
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
    mock.userService.admin.adminUpdate.mockRejectedValue(new QuickdrawError("INTERNAL", "down"));
    toggle("Users");
    fireEvent.click(screen.getByRole("button", { name: "Save Access" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(isOn("Users")).toBe(true);

    mock.userService.admin.adminUpdate.mockResolvedValue(bob({ userService: "Admin" }));
    fireEvent.click(screen.getByRole("button", { name: "Save Access" }));
    await waitFor(() => {
      expect(screen.queryByRole("button", { name: "Save Access" })).toBeNull();
    });
    expect(mock.userService.admin.adminUpdate.calls).toHaveLength(2);
    // the live row alone decides again: it has not changed here
    expect(isOn("Users")).toBe(false);
  });
});
