import * as React from "react";

/** Whether a page to return to is one of the experimental app's (apps/web-experimental). */
export function isExperimental(returnTo: string | null): boolean {
  return returnTo !== null && /^\/experimental(?:[/?#]|$)/.test(returnTo);
}

/** Where the experimental app says so after a failed sign-in, or `null` when it didn't begin there. */
function pageFor(error: string | null): string | null {
  try {
    if (error === null || error === "") return null;
    if (!isExperimental(sessionStorage.getItem("returnTo"))) return null;
    return `/experimental/auth/login?${new URLSearchParams({ error }).toString()}`;
  } catch {
    // Some browsers keep nothing for some pages, and throw when they're asked
    return null;
  }
}

/**
 * The API sends every failed sign-in to this app's login page, the only
 * address it knows. Someone who began in the experimental app goes on to its
 * own login page, with the same `?error=`: whoever cancels at a provider
 * stays in the app they came from.
 */
export function useExperimentalSignIn(error: string | null): void {
  React.useEffect(() => {
    const page = pageFor(error);
    if (page !== null) window.location.replace(page);
  }, [error]);
}
