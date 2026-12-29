"use client";

import { useSyncExternalStore } from "react";

const never = (): (() => void) => () => undefined;

/**
 * False in the server's HTML, and true as soon as the page's script answers
 * what somebody does there. On a slow phone, that's seconds later: a press or
 * a word before that would be lost, and nothing would say so.
 */
export function useHasScript(): boolean {
  return useSyncExternalStore(
    never,
    () => true,
    () => false,
  );
}
