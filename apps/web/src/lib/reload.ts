/**
 * Asks for a row again, by loading the page again: the "Try again" of a row
 * (`useEntity`) that failed to load.
 */
export function reloadPage(): Promise<void> {
  // quickdraw-5.0 finding: `useEntity` has no `refresh`, so a row that failed
  // to load is read again only on the next connection, or with the whole page
  window.location.reload();
  return Promise.resolve();
}
