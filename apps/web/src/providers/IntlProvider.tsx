"use client";

import { NextIntlClientProvider } from "next-intl";
import enMessages from "../messages/en.json";

/**
 * The app's translations (next-intl), in English, the one locale the
 * template ships. A fork that adds a language adds its messages here, and a
 * way for a user to pick it. Its date formatting runs in UTC, the same on
 * the server and in every browser: without a time zone next-intl falls back
 * to the runtime's, and logs ENVIRONMENT_FALLBACK.
 */
export function IntlProvider({
  children,
}: {
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={enMessages}>
      {children}
    </NextIntlClientProvider>
  );
}
