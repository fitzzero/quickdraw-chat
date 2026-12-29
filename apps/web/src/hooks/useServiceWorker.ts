"use client";

import { useEffect } from "react";
import { registerServiceWorker } from "../lib/push";

/** Register the PWA service worker (`public/sw.js`) for this API origin. */
export function useServiceWorker(apiUrl: string): void {
  useEffect(() => {
    registerServiceWorker(apiUrl);
  }, [apiUrl]);
}
