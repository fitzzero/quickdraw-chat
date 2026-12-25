// The grants editor on the mock client (no server): a save writes the
// administrator's own changes on top of the grants the live row has then.

import * as React from "react";
import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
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

/** Shows Bob's live row with these grants, as after somebody's write. */
function bobHolds(serviceAccess: Grants | null): void {
  mock.userService.useEntity.mockRow({
    id: BOB,
    email: "bob@example.com",
    name: "Bob",
    image: null,
    serviceAccess,
    isGuest: false,
    createdAt: "2026-10-01T09:00:00.000Z",
    updatedAt: "2026-10-20T09:00:00.000Z",
  });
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
});
