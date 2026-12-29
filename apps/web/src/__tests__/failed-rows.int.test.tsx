// A row the server failed to read: the page says so, and "Try again" shows it
// once the server can read it. It asks for the row alone, so the page isn't
// loaded anew and the rest of it stays as it is. Against the real server and
// hooks (renderWithQuickdraw), as failed-lists.int.test.tsx does for lists.

import * as React from "react";
import { fireEvent, waitFor } from "@testing-library/react";
import { renderWithQuickdraw } from "@fitzzero/quickdraw-core/testing/client";
import { afterAll, beforeAll, beforeEach, expect, it, vi } from "vitest";
import { createTestChat } from "../../../api/src/__tests__/factories/chat-factory";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { startTestApp, user, type ApiTestApp } from "../../../api/src/__tests__/utils/app";
import AccountPage from "../app/account/page";
import ChatPage from "../app/chats/[chatId]/page";
import ProfilePage from "../app/profile/page";
import { UserServiceAccessEditor } from "../components/admin/UserServiceAccessEditor";
import { qd } from "../lib/quickdraw";
import { IntlProvider } from "../providers/IntlProvider";
import { LayoutProvider } from "../providers/LayoutProvider";
import { ToastProvider } from "../providers/ToastProvider";

// The route the chat's page reads
const route = vi.hoisted(() => ({ chatId: "" }));
vi.mock("next/navigation", () => ({
  useParams: () => ({ chatId: route.chatId }),
  usePathname: () => `/chats/${route.chatId}`,
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

function AppProviders({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  return (
    <ToastProvider>
      <IntlProvider>
        <LayoutProvider>{children}</LayoutProvider>
      </IntlProvider>
    </ToastProvider>
  );
}

let app: ApiTestApp;
/** While true, every read of a live row fails on the server, as when its database is away. */
let failing = false;

/** Whether a packet's field is its acknowledgement: the callback that answers it. */
function isAck(field: unknown): field is (answer: unknown) => void {
  return typeof field === "function";
}

beforeAll(async () => {
  app = await startTestApp();
  app.server.io.on("connection", (socket) => {
    socket.use(([event, , reply], next) => {
      if (failing && event === "qd:sub" && isAck(reply)) {
        reply({ ok: false, e: { code: "INTERNAL", message: "The server failed" } });
      } else {
        next();
      }
    });
  });
});

afterAll(async () => {
  await app.close();
});

beforeEach(() => {
  failing = false;
});

const EMAIL = "ada@example.com";

it.each([
  ["a chat", <ChatPage key="chat" />, "Couldn't load this chat", /^No messages yet/u],
  ["my profile", <ProfilePage key="profile" />, "Couldn't load your profile", EMAIL],
  ["my account", <AccountPage key="account" />, "Couldn't load your account", EMAIL],
  ["a user's rights", null, "Couldn't load this user's rights", "Admin: Users"],
])("Try again reads %s again, and nothing else", async (_what, page, failed, shown) => {
  const ada = await createTestUser({
    name: "Ada",
    email: EMAIL,
    serviceAccess: { userService: "Admin" },
  });
  const chat = await createTestChat({ title: "Standup", members: [{ userId: ada.id }] });
  route.chatId = chat.id;
  failing = true;
  const view = await renderWithQuickdraw(
    <>
      <input aria-label="Elsewhere" />
      {page ?? <UserServiceAccessEditor userId={ada.id} />}
    </>,
    { app, as: user(ada.id), client: qd, wrapper: AppProviders },
  );
  await view.findByText(failed);
  const elsewhere = view.getByLabelText("Elsewhere");
  fireEvent.change(elsewhere, { target: { value: "Half a sentence" } });

  // in vain at first: it says the same, and one can press again
  const again = (): HTMLElement => view.getByRole("button", { name: "Try again" });
  fireEvent.click(again());
  await waitFor(() => {
    expect(again().hasAttribute("disabled")).toBe(false);
  });
  expect(view.getByText(failed)).toBeTruthy();

  failing = false;
  fireEvent.click(again());
  await view.findByText(shown);
  expect(view.queryByText(failed)).toBeNull();
  expect(view.getByDisplayValue("Half a sentence")).toBe(elsewhere);
});
