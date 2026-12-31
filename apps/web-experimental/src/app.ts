// What every page of this app needs: its elements, a line to the API, and the
// way to the sign-in.
import {
  type QuickdrawConnection,
  createQuickdrawConnection,
  signInUrl,
  signOutEverywhere,
} from "@fitzzero/quickdraw-core/client/core";
import { previewApiUrl } from "./from-standard/preview";
import { chooseStandard, isLike } from "./ours";
import { inTab } from "./storage";

/** scripts/parts.ts writes in here the API's address, whether `bun run dev` made this, and which pages only this app has. */
declare const API_URL: string;
declare const WATCHING: boolean;
declare const ONLY_HERE: readonly string[];
/** The build runs this file as well, in Node, where there's no `location`. */
const beside =
  typeof location !== "undefined" && WATCHING
    ? previewApiUrl(API_URL, location.hostname)
    : undefined;
/** The API's address, as in the standard app's `lib/api.ts`. */
export const API = beside ?? API_URL;

export const HOME = "/";

/**
 * A server that has just started can take a connection and say nothing for a while. Socket.IO would
 * give it 20 seconds, and then pause for up to five more.
 */
const PATIENCE = { timeout: 8_000, reconnectionDelayMax: 3_000 };

export const connect = (): QuickdrawConnection =>
  createQuickdrawConnection({ url: API, socketOptions: PATIENCE });

/** Where one signs in, in both apps. The API sends whoever couldn't sign in there, too. */
export const SIGN_IN_AT = "/auth/login";
/** Whoever signs in now comes back to this page. The tab keeps that for as long as they are at `SIGN_IN_AT`. */
export function comeBackHere(): void {
  inTab.set("returnTo", location.pathname + location.search + location.hash);
}
// On any other page they are back, or have gone elsewhere, so the next sign-in counts anew. Whoever only calls it off
// at a provider lands on `SIGN_IN_AT` again, and still gets to where they wanted to
if (typeof location !== "undefined" && location.pathname !== SIGN_IN_AT) inTab.remove("returnTo");
export function signIn(): void {
  comeBackHere();
  location.assign(SIGN_IN_AT);
}
/**
 * Where somebody wanted to go when they came to sign in, or else our home page. It's a path of this
 * site and nothing else, as in the standard app's `signInReturnTo`.
 */
function wanted(): string {
  const address = inTab.get("returnTo") ?? "";
  return /^\/(?![/\\\t\n\r])/u.test(address) ? address : HOME;
}
/** Goes there now, for somebody who is signed in already. The next time counts anew. */
export function goOn(): void {
  const address = wanted();
  inTab.remove("returnTo");
  location.replace(address);
}
/** Loads another page in the place of this one, so Back doesn't lead here again. Either app can have it. */
export function goInstead(path: string): void {
  location.replace(path);
}
/** Signs in with this provider of the server, such as Google, and comes back to where one wanted to go. */
export function signInWith(provider: string): void {
  const returnTo = new URL(wanted(), location.origin).href;
  location.assign(signInUrl(provider, { apiUrl: API, returnTo }));
}

/** Signs out on all devices, here too. When that fails, the sessions may still be there, so one stays. */
export async function leaveEverywhere(): Promise<void> {
  await signOutEverywhere({ apiUrl: API });
  location.assign(SIGN_IN_AT);
}

export function reload(): void {
  location.reload();
}

/** Changes over to the standard app, at the same address. Where only this app has a page, that one begins at home. */
export function toStandard(): void {
  chooseStandard(true);
  if (ONLY_HERE.some((address) => isLike(location.pathname, address))) location.assign(HOME);
  else location.reload();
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
