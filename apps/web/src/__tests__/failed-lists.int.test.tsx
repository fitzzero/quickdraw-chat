// A list the server failed to read: the page says so and why, never that
// there is nothing, and "Try again" shows the list once the server can read
// it. Against the real server and hooks (renderWithQuickdraw): a collection
// whose load failed hands back an empty list that is not loading any more,
// which a page easily takes for "you have none".

import * as React from "react";
import { fireEvent, waitFor } from "@testing-library/react";
import { useQuickdraw } from "@fitzzero/quickdraw-core/client";
import {
  renderWithQuickdraw,
  type QuickdrawRenderResult,
} from "@fitzzero/quickdraw-core/testing/client";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { createTestChat } from "../../../api/src/__tests__/factories/chat-factory";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { startTestApp, user, type ApiTestApp } from "../../../api/src/__tests__/utils/app";
import ChatsPage from "../app/chats/page";
import { qd } from "../lib/quickdraw";
import { IntlProvider } from "../providers/IntlProvider";
// ── quickdraw-game:start ──
import { testDb, testPrisma } from "@project/db/testing";
import { GLOBAL_WORLD_ID } from "@project/shared";
import { ensureGlobalWorld } from "../../../api/src/services/game/bootstrap";
import ScoresPage from "../app/scores/page";
// ── quickdraw-game:end ──

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), prefetch: vi.fn() }),
}));

/** What the pages read their lists with. */
const LISTS: readonly unknown[] = [
  "myChats",
  // ── quickdraw-game:start ──
  "getHighScores",
  // ── quickdraw-game:end ──
];

let app: ApiTestApp;
/** While true, every read of those lists fails on the server, as when its database is away. */
let failing = false;

/** Whether a packet reads one of the lists: it opens a collection (`c`) or calls a method (`m`). */
function readsAList(frame: unknown): boolean {
  if (typeof frame !== "object" || frame === null) return false;
  return ("c" in frame && LISTS.includes(frame.c)) || ("m" in frame && LISTS.includes(frame.m));
}

/** Whether a packet's field is its acknowledgement: the callback that answers it. */
function isAck(field: unknown): field is (answer: unknown) => void {
  return typeof field === "function";
}

beforeAll(async () => {
  app = await startTestApp();
  app.server.io.on("connection", (socket) => {
    socket.use(([, frame, reply], next) => {
      if (failing && readsAList(frame) && isAck(reply)) {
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

async function renderAs(userId: string, ui: React.ReactElement): Promise<QuickdrawRenderResult> {
  return renderWithQuickdraw(ui, { app, as: user(userId), client: qd, wrapper: IntlProvider });
}

/** Presses "Try again", and waits until it can be pressed again: the read failed once more. */
async function tryAgainInVain(view: QuickdrawRenderResult): Promise<void> {
  fireEvent.click(view.getByRole("button", { name: "Try again" }));
  await waitFor(() => {
    expect(view.getByRole("button", { name: "Try again" }).hasAttribute("disabled")).toBe(false);
  });
}

describe("the chats page", () => {
  it("says that the chats did not load and why, and shows them on Try again", async () => {
    const ada = await createTestUser({ name: "Ada" });
    await createTestChat({ title: "Standup", members: [{ userId: ada.id }] });
    failing = true;

    const view = await renderAs(ada.id, <ChatsPage />);
    expect((await view.findByRole("alert")).textContent).toContain("Couldn't load your chats");
    expect(view.getByText("Something went wrong. Try again.")).toBeTruthy();
    expect(view.queryByText("You don't have any chats yet.")).toBeNull();

    await tryAgainInVain(view);
    expect(view.getByText("Couldn't load your chats")).toBeTruthy();

    failing = false;
    fireEvent.click(view.getByRole("button", { name: "Try again" }));
    await view.findByText("Standup");
    expect(view.queryByText("Couldn't load your chats")).toBeNull();
  });

  it("says that there are none when that is so", async () => {
    const ada = await createTestUser({ name: "Ada" });
    const view = await renderAs(ada.id, <ChatsPage />);
    await view.findByText("You don't have any chats yet.");
    expect(view.queryByRole("alert")).toBeNull();
  });

  it("keeps the chats it shows when a later load fails", async () => {
    const ada = await createTestUser({ name: "Ada" });
    await createTestChat({ title: "Standup", members: [{ userId: ada.id }] });
    /** The failure as the client holds it: the page has nothing to say about this one. */
    function ListError(): React.ReactElement {
      const { userId } = useQuickdraw();
      return <output>{qd.chatService.myChats.useCollection(userId).error?.code}</output>;
    }
    const view = await renderAs(
      ada.id,
      <>
        <ChatsPage />
        <ListError />
      </>,
    );
    await view.findByText("Standup");

    // the reconnect loads the list again
    await view.disconnect();
    failing = true;
    await view.reconnect();
    await view.findByText("INTERNAL");
    expect(view.getByText("Standup")).toBeTruthy();
    expect(view.queryByRole("alert")).toBeNull();
  });
});

// ── quickdraw-game:start ──
describe("the high scores page", () => {
  it("says that the scores did not load and why, and shows them on Try again", async () => {
    const ada = await createTestUser({ name: "Ada" });
    await ensureGlobalWorld(testDb);
    await testPrisma.gameScore.create({
      data: { worldId: GLOBAL_WORLD_ID, userId: ada.id, bestLength: 42 },
    });
    failing = true;

    const view = await renderAs(ada.id, <ScoresPage />);
    expect((await view.findByRole("alert")).textContent).toContain("Couldn't load the high scores");
    expect(view.getByText("Something went wrong. Try again.")).toBeTruthy();

    await tryAgainInVain(view);
    expect(view.getByText("Couldn't load the high scores")).toBeTruthy();

    failing = false;
    fireEvent.click(view.getByRole("button", { name: "Try again" }));
    await view.findByText("42");
    expect(view.queryByText("Couldn't load the high scores")).toBeNull();
  });
});
// ── quickdraw-game:end ──
