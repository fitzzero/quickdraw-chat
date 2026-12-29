// Enter sends a message, but not the Enter that takes a word an input method
// (Japanese, Chinese, Korean) still composes.

import * as React from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { IntlProvider } from "../../providers/IntlProvider";
import { MessageInput } from "./MessageInput";

/** Types `text` and presses a key in the message field; what was sent. */
function pressed(text: string, key: KeyboardEventInit): string[] {
  const sent: string[] = [];
  const onSend = vi.fn((content: string) => {
    sent.push(content);
  });
  render(<MessageInput onSend={onSend} />, { wrapper: IntlProvider });
  const field = screen.getByRole("textbox", { name: "Message" });
  fireEvent.change(field, { target: { value: text } });
  fireEvent.keyDown(field, key);
  return sent;
}

describe("MessageInput", () => {
  it("sends on Enter", () => {
    expect(pressed("Hello", { key: "Enter" })).toEqual(["Hello"]);
  });

  it("makes a new line on Shift+Enter", () => {
    expect(pressed("Hello", { key: "Enter", shiftKey: true })).toEqual([]);
  });

  it("leaves Enter to an input method that is composing", () => {
    expect(pressed("にほんご", { key: "Enter", isComposing: true })).toEqual([]);
  });

  it("does so in Safari, which ends the composition first and tells only by the key code", () => {
    expect(pressed("にほんご", { key: "Enter", keyCode: 229 })).toEqual([]);
  });
});
