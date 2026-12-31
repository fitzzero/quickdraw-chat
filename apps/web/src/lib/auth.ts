import type { AuthRoutesTarget, QuickdrawStatus } from "@fitzzero/quickdraw-core/client";
import { API_URL } from "./api";

/**
 * Where the API's auth routes are (quickdraw's auth routes kit, mounted
 * under `/auth`), for the client's helpers: `authProviders(AUTH_ROUTES)`
 * lists the sign-ins the API serves, `signInUrl(provider, { ...AUTH_ROUTES,
 * returnTo })` starts one that comes back to the page `returnTo`, `signOut(AUTH_ROUTES)` and `signOutEverywhere(AUTH_ROUTES)`
 * end one session or every session of the user (all three reject when the
 * API refuses or cannot be reached: after a sign-out, the session may still
 * be live).
 *
 * Authentication is cookie-based: the API sets an httpOnly session cookie when
 * a sign-in completes, the socket's handshake carries it, and the server's
 * hello names the user (`useQuickdraw().userId`). No tokens are stored
 * client-side. After a sign-out, navigate with a full page load so the
 * socket reconnects signed out.
 */
export const AUTH_ROUTES: AuthRoutesTarget = {
  apiUrl: API_URL,
};

/** Where this tab keeps the page that a sign-in comes back to: a path of this site. */
export const RETURN_TO_KEY = "returnTo";
/** Where one signs in, and where a sign-in that failed or was called off lands. */
const SIGN_IN_PATH = "/auth/login";

/**
 * The page that a sign-in comes back to, for `signInUrl`'s `returnTo`: the
 * stored path on `origin`, or home when what is stored is no path of this
 * site ("/" or "/x...", where x is no slash, backslash, tab or line break).
 * It stays stored, so whoever calls a sign-in off and tries again still gets
 * there; `forgetReturnTo` ends that.
 */
export function signInReturnTo(origin: string): string {
  let stored = "";
  try {
    stored = sessionStorage.getItem(RETURN_TO_KEY) ?? "";
  } catch {
    // This browser keeps nothing for the page
  }
  const isPath = /^\/(?![/\\\t\n\r])/.test(stored);
  return new URL(isPath ? stored : "/", origin).href;
}

/**
 * Forgets that page on every page but the one where one signs in: whoever is
 * there is back, or has gone elsewhere, and the next sign-in counts anew.
 */
export function forgetReturnTo(pathname: string | null): void {
  if (pathname === SIGN_IN_PATH) return;
  try {
    sessionStorage.removeItem(RETURN_TO_KEY);
  } catch {
    // Then nothing was there
  }
}

/**
 * The served sign-ins' query key: the login page reads `authProviders` with
 * plain TanStack Query, since no quickdraw method serves them.
 */
export const SIGN_IN_PROVIDERS_KEY = ["auth", "providers"] as const;

/**
 * Whether the server ended the session (signed out on another device,
 * revoked, expired) or refused a connect for it, from `useQuickdraw()`:
 * nobody is known and the connection stopped (`status` "disconnected", or
 * "refused"), so the page shows the user signed out; what quickdraw cached
 * is gone, and a reload signs back in while the session lives (a socket
 * dropped for flooding a channel). Nobody known under any other status is
 * still connecting, as is a refusal for another protocol
 * (`PROTOCOL_MISMATCH`, which the provider reloads the page for once):
 * signing in again would not help there.
 */
export function sessionEnded({
  isKnown,
  status,
  refusal,
}: Pick<QuickdrawStatus, "isKnown" | "status" | "refusal">): boolean {
  if (isKnown) return false;
  if (status === "disconnected") return true;
  return status === "refused" && refusal?.code !== "PROTOCOL_MISMATCH";
}
