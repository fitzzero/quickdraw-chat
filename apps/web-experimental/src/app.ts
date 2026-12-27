// What every page of this app needs: its elements, a line to the API, and the
// way to the sign-in.
import {
  type QuickdrawConnection,
  createQuickdrawConnection,
} from "@fitzzero/quickdraw-core/client/core";

/** The API's address, which scripts/build.ts writes in here. */
declare const API_URL: string;
export const API = API_URL;

/** Where the standard app serves this one (its next.config.mjs). */
export const HERE = "/experimental";

/**
 * A server that has just started can take a connection and say nothing for a while. Socket.IO would
 * give it 20 seconds, and then pause for up to five more.
 */
const PATIENCE = { timeout: 8_000, reconnectionDelayMax: 3_000 };

export const connect = (): QuickdrawConnection =>
  createQuickdrawConnection({ url: API_URL, socketOptions: PATIENCE });

/** To the standard app's sign-in, which comes back to the page in "returnTo". */
export function signIn(): void {
  sessionStorage.setItem("returnTo", location.pathname + location.search);
  location.assign("/auth/login");
}

export function reload(): void {
  location.reload();
}

/** It rejects where a browser gives no page the clipboard: anywhere but at https and on localhost. */
export async function copy(text: string): Promise<void> {
  await navigator.clipboard.writeText(text);
}

/** An element that the page's HTML has. */
export function find<T extends Element>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`This page has no ${selector}`);
  return element;
}
