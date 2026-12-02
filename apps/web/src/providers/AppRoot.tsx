import type * as React from "react";
import { ErrorBoundary } from "../components/common/ErrorBoundary";
import { Providers } from "./index";

/**
 * What the root layout renders around every page: the app's providers, and
 * inside them the error boundary, whose fallback reads their translations
 * and theme (outside them, a page that throws would crash the fallback too).
 */
export function AppRoot({ children }: { readonly children: React.ReactNode }): React.ReactElement {
  return (
    <Providers>
      <ErrorBoundary>{children}</ErrorBoundary>
    </Providers>
  );
}
