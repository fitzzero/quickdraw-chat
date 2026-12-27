// Who is at the page, as far as its connection knows.
import type { ConnectionState } from "@fitzzero/quickdraw-core/client/core";

export type Session =
  | { readonly is: "connecting" | "signed out" | "failed" }
  | { readonly is: "signed in"; readonly userId: string };

export function sessionOf({ hello, status, refusal }: ConnectionState): Session {
  // The server was updated and this page is from before: signing in again
  // would not help, a reload does
  if (refusal?.code === "PROTOCOL_MISMATCH") return { is: "failed" };
  if (hello === null) {
    const hasEnded = status === "disconnected" || status === "refused";
    return { is: hasEnded ? "signed out" : "connecting" };
  }
  const { userId } = hello;
  return userId === null ? { is: "signed out" } : { is: "signed in", userId };
}
