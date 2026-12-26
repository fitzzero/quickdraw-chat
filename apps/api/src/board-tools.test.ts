// What an agent gets to read from the MCP server: a text as a text.
import { expect, it } from "vitest";
import { plainText } from "./board-tools.js";

/** A message on its way to the agent, and what arrives. */
function sent(message: object): string {
  const output = plainText();
  output.write(`${JSON.stringify(message)}\n`);
  return String(output.read());
}

it.each([
  ["a text", '"Done:\\n  new \\"Save\\": button"', 'Done:\n  new "Save": button'],
  ["anything else", '{ "n": 1 }', '{ "n": 1 }'],
  // as core will send a text one day
  ["a text that is none in JSON", 'Done:\n  new "Save": button', 'Done:\n  new "Save": button'],
])("writes %s as it is", (_what, text, arrives) => {
  const answer = (one: string): object => ({
    jsonrpc: "2.0",
    id: 1,
    result: { content: [{ type: "text", text: one }], isError: true },
  });
  const line = sent(answer(text));
  expect(line).toMatch(/^[^\n]+\n$/u);
  expect(JSON.parse(line)).toEqual(answer(arrives));
});

it("leaves every other message alone", () => {
  const message = { jsonrpc: "2.0", id: 1, result: { tools: [{ name: "board_read" }] } };
  expect(JSON.parse(sent(message))).toEqual(message);
});
