// What is as in the standard app. A fork changes it only there: the app's name, its words for what
// went wrong, and where its code is. All of it comes through `from-standard`.
import { GITHUB_URL, SITE_TITLE } from "./from-standard/site";
import { Errors, LoginPage, Sidebar } from "./from-standard/words";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { isUnknownOutcome } from "@fitzzero/quickdraw-core/client/core";

export const APP = Sidebar.appName;
export const CODE = GITHUB_URL;
/** The home page's title, in the browser's tab and in a search. */
export const TITLE = SITE_TITLE;

/** What one reads where one signs in. */
export const SIGN_IN = {
  what: LoginPage.subtitle,
  cancelled: LoginPage.errorCancelled,
  failed: LoginPage.errorFailed,
  other: LoginPage.errorGeneric,
  with: (name: string): string => LoginPage.continueWith.replace("{provider}", name),
};

/** The app's sign. Nobody hears of it, because its name always stands beside it, and one sees through it. */
export const LOGO = { src: "/logo.png", says: "", letter: "" } as const;

/** Why something didn't work, as a sentence. */
export function whyOf(error: unknown): string {
  if (!(error instanceof QuickdrawError)) return Errors.generic;
  switch (error.code) {
    case "UNAUTHENTICATED":
      return Errors.unauthenticated;
    case "FORBIDDEN":
      return Errors.forbidden;
    case "NOT_FOUND":
      return Errors.notFound;
    case "CONFLICT":
      return Errors.conflict;
    case "VALIDATION":
      return Errors.validationGeneric;
    case "RATE_LIMITED":
      return Errors.rateLimited;
    case "TIMEOUT":
      return Errors.timeout;
    case "CANCELLED":
      return Errors.generic;
    case "INTERNAL":
      return isUnknownOutcome(error) ? Errors.connectionLost : Errors.generic;
  }
}
