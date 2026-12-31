// What the page where one signs in counts on, with a server that breaks off. The browser tests ask the real one.
import { type RequestListener, createServer } from "node:http";
import { waysToSignIn } from "@fitzzero/quickdraw-core/client/core";
import { expect, it, onTestFinished } from "vitest";

/** A server that answers like this. Says where it is. */
async function serve(answer: RequestListener): Promise<string> {
  const server = createServer(answer);
  await new Promise<void>((go) => {
    server.listen(0, "127.0.0.1", go);
  });
  onTestFinished(() => {
    server.closeAllConnections();
    server.close();
  });
  const address = server.address();
  if (address === null || typeof address === "string") throw new Error("it has no port");
  return `http://127.0.0.1:${String(address.port)}`;
}
const ALL = JSON.stringify({
  providers: [
    { id: "google", name: "Google", kind: "oauth" },
    { id: "mock", name: "Mock", kind: "mock" },
  ],
});

it("asks once more when the server breaks off, and knows who is a demo", async () => {
  let asked = 0;
  const url = await serve((request, response) => {
    asked += 1;
    if (asked === 1) request.destroy();
    else response.setHeader("Content-Type", "application/json").end(ALL);
  });
  expect(await waysToSignIn({ apiUrl: url })).toMatchObject({
    oauth: [{ id: "google", name: "Google", kind: "oauth" }],
    hasDemo: true,
  });
});

it("has no answer when that doesn't help", async () => {
  let asked = 0;
  const url = await serve((request) => {
    asked += 1;
    request.destroy();
  });
  expect(await waysToSignIn({ apiUrl: url })).toBeUndefined();
  expect(asked).toBe(2);
});
