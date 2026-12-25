"use client";

import * as React from "react";
import dynamic from "next/dynamic";
import { usePathname } from "next/navigation";

// Not a plain import: /auth and /admin never show the layout, and would load it anyway.
// Not React.lazy: only next/dynamic names the script in the HTML of the pages that do.
const AppLayout = dynamic(() => import("./AppLayout").then((module) => module.AppLayout));

interface ClientShellProps {
  children: React.ReactNode;
}

/** Routes that should NOT have the AppLayout (auth pages, admin pages with their own layout) */
const EXCLUDED_ROUTES = ["/auth", "/admin"];

/**
 * Client component that conditionally wraps children in AppLayout.
 * Auth pages render without the app shell for a cleaner login experience.
 */
export function ClientShell({ children }: ClientShellProps): React.ReactNode {
  const pathname = usePathname();

  // Check if current route should be excluded from AppLayout
  const shouldExclude = EXCLUDED_ROUTES.some((route) => pathname.startsWith(route));

  if (shouldExclude) {
    return children;
  }

  return <AppLayout>{children}</AppLayout>;
}
