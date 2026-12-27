// What this app takes from the standard one, so that a fork changes it only there: its name, its
// words for what went wrong, and where its code is.
import { GITHUB_URL } from "../../web/src/lib/site";
import { Errors, Sidebar } from "../../web/src/messages/en.json";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { isUnknownOutcome } from "@fitzzero/quickdraw-core/client/core";

export const APP = Sidebar.appName;
export const CODE = GITHUB_URL;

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
