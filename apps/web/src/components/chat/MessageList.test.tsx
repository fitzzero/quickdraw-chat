// The list follows the conversation for whoever sees its end, and leaves
// alone whoever scrolled up to read. jsdom lays nothing out, so each test
// gives the list its height and its place.

import * as React from "react";
import { fireEvent, render, screen, type RenderResult } from "@testing-library/react";
import type { MessageDTO } from "@project/shared";
import { describe, expect, it, vi } from "vitest";
import { IntlProvider } from "../../providers/IntlProvider";
import { MessageList } from "./MessageList";

const ME = "user-ada";
const BO = "user-bo";
/** The part of the list on the screen, in px. */
const WINDOW = 400;

function message(id: string, authorId: string, createdAt = new Date()): MessageDTO {
  return {
    id,
    chatId: "chat-1",
    authorId,
    text: `Message ${id}`,
    role: "user",
    createdAt: createdAt.toISOString(),
    author: { id: authorId, name: authorId, image: null },
  };
}

/** The list, 200 px to a message, with what a person and the browser do to it. */
class ShownList {
  public readonly scrollTo = vi.fn();
  private readonly view: RenderResult;
  private readonly list: Element;
  private messages: MessageDTO[];
  private pending: ReadonlySet<string> = new Set();

  constructor(messages: MessageDTO[]) {
    this.messages = messages;
    this.view = render(this.element(), { wrapper: IntlProvider });
    const { firstElementChild } = this.view.container;
    if (firstElementChild === null) throw new Error("the list rendered nothing");
    this.list = firstElementChild;
    Object.defineProperties(this.list, {
      scrollHeight: { get: () => this.messages.length * 200 },
      clientHeight: { value: WINDOW },
      scrollTo: { value: this.scrollTo },
    });
  }

  /** The list lies at `top`, as after a wheel's turn or one frame of a smooth scroll. */
  public at(top: number): void {
    this.list.scrollTop = top;
    fireEvent.scroll(this.list);
  }

  public arrives(next: MessageDTO): void {
    this.messages = [...this.messages, next];
    this.view.rerender(this.element());
  }

  /** Somebody's message is deleted. */
  public loses(id: string): void {
    this.messages = this.messages.filter((shown) => shown.id !== id);
    this.view.rerender(this.element());
  }

  /** I send one: it shows at once, on its way. */
  public sends(next: MessageDTO): void {
    this.pending = new Set([next.id]);
    this.arrives(next);
  }

  private element(): React.ReactElement {
    return (
      <MessageList
        messages={this.messages}
        pending={this.pending}
        isLoading={false}
        currentUserId={ME}
      />
    );
  }
}

/** Ten messages of Bo's, 2000 px: the end is at 1600. */
function tenMessages(): MessageDTO[] {
  return Array.from({ length: 10 }, (_, index) => message(String(index), BO));
}

describe("MessageList", () => {
  it("stays where somebody reads older messages when another one arrives", () => {
    const list = new ShownList(tenMessages());
    list.at(1600);
    list.at(300);
    list.arrives(message("new", BO));
    expect(list.scrollTo).not.toHaveBeenCalled();
  });

  it("follows again once its end is back in view", () => {
    const list = new ShownList(tenMessages());
    list.at(1600);
    list.at(300);
    list.at(1560);
    list.arrives(message("new", BO));
    expect(list.scrollTo).toHaveBeenCalledWith({ top: 2200, behavior: "smooth" });
  });

  it("goes to the message somebody sends, from anywhere", () => {
    const list = new ShownList(tenMessages());
    list.at(1600);
    list.at(300);
    list.sends(message("mine", ME));
    expect(list.scrollTo).toHaveBeenCalledTimes(1);
  });

  it("stays when the newest message is deleted and the one before it is one's own", () => {
    const list = new ShownList([...tenMessages(), message("mine", ME), message("last", BO)]);
    list.at(2000);
    list.at(300);
    list.loses("last");
    expect(list.scrollTo).not.toHaveBeenCalled();
  });

  it("follows a second message that arrives on the way down to the first", () => {
    const list = new ShownList(tenMessages());
    list.at(1600);
    list.arrives(message("one", BO));
    // the smooth scroll to 1800 is under way, and not near the end
    list.at(1650);
    list.arrives(message("two", BO));
    expect(list.scrollTo).toHaveBeenCalledTimes(2);
    expect(list.scrollTo).toHaveBeenLastCalledWith({ top: 2400, behavior: "smooth" });
  });

  it("shows the day of a message that is not from today", () => {
    const now = new Date();
    const lastWeek = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
    render(
      <MessageList
        messages={[message("old", BO, lastWeek), message("new", BO, now)]}
        isLoading={false}
        currentUserId={ME}
      />,
      { wrapper: IntlProvider },
    );
    expect(screen.getByText(lastWeek.toLocaleString())).toBeTruthy();
    expect(screen.getByText(now.toLocaleTimeString())).toBeTruthy();
  });
});
