import { vi } from "vitest";

/**
 * `useIsMobile()` answers as on a phone from now on; `vi.unstubAllGlobals()`
 * ends it. Behavior only: jsdom's window stays 1024 px wide, so `sx`
 * breakpoints still show what a desk shows (the menu's button is hidden, say).
 */
export function onAPhone(): void {
  vi.stubGlobal("matchMedia", (query: string) => ({
    media: query,
    // the one question the app asks: is the window at most so wide
    matches: query.includes("max-width"),
    addEventListener: () => undefined,
    removeEventListener: () => undefined,
  }));
}
