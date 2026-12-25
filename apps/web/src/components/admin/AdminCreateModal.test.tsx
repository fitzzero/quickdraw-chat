// The admin create form on the mock client (no server): a menu carries its
// field's label as its name, as a screen reader announces it.

import * as React from "react";
import { render, screen } from "@testing-library/react";
import { adminOf } from "@fitzzero/quickdraw-core/client";
import { createMockClient } from "@fitzzero/quickdraw-core/testing/client";
import { contracts, type AdminServiceMeta } from "@project/shared";
import { describe, expect, it } from "vitest";
import { IntlProvider } from "../../providers/IntlProvider";
import { AdminCreateModal } from "./AdminCreateModal";

const mock = createMockClient(contracts, { userId: "user-ada" });
const { adminCreate } = adminOf(mock, "userService");
if (adminCreate === undefined) throw new Error("the user admin kit exposes adminCreate");

const META: AdminServiceMeta = {
  serviceName: "userService",
  displayName: "Users",
  fields: [
    {
      name: "role",
      type: "enum",
      label: "Role",
      required: false,
      editable: true,
      showInTable: true,
      sortable: false,
      enumValues: ["member", "guest"],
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

describe("AdminCreateModal", () => {
  it("names a menu by its field's label", () => {
    render(
      <AdminCreateModal
        open
        onClose={(): void => undefined}
        adminCreate={adminCreate}
        meta={META}
        onSuccess={(): void => undefined}
      />,
      { wrapper: Providers },
    );
    expect(screen.getByRole("combobox", { name: "Role" }).textContent).toBe("member");
  });
});
