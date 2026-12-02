"use client";

import { NextIntlClientProvider } from "next-intl";
import enMessages from "../messages/en.json";

/**
 * The app's translations (next-intl), in English, the one locale the
 * template ships. A fork that adds a language adds its messages here, and a
 * way for a user to pick it.
 */
export function IntlProvider({
  children,
}: {
  readonly children: React.ReactNode;
}): React.ReactElement {
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {children}
    </NextIntlClientProvider>
  );
}
