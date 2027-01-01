/**
 * REST endpoint for service-worker push subscription renewal.
 *
 * When a push subscription expires, the browser fires `pushsubscriptionchange`
 * inside the service worker — which has no Socket.IO connection — so this is
 * one of the few legitimate REST surfaces (see api-conventions.md). The
 * session cookie rides along on the fetch and must stand for a live session
 * of the auth routes kit, exactly as on a socket (`requireSession`), sent
 * from one of the web app's origins: `keys` are the auth routes' own
 * (`auth.keys`), so their allowed origins apply, and the cookie from another
 * site's page answers 403 (the service worker's fetch carries the web app's
 * Origin). The renewal itself is the subscribePush method, called in process
 * as the session's user with their grants (`qd.caller(principal)` loads
 * them, as a socket's handshake does), so its validation, access check and
 * tracked write are the socket path's.
 */

import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { validateRequest } from "@fitzzero/quickdraw-core/server/app";
import { requireSession, sessionOf, type SessionKeys } from "@fitzzero/quickdraw-core/server/auth";
import type { Express, Request, Response } from "express";
import { qd, userPrincipal, type AppPrincipal } from "../../quickdraw.js";
import { logger } from "../../utils/logger.js";
import { pushSubscriptionSchema } from "@project/shared";

export function registerPushRoutes(app: Express, keys: SessionKeys): void {
  // requireSession answers 401 itself (403 for the cookie from another site's
  // page); sessionOf(req) is the session it let through, a person's. A
  // request that names a Bearer token is decided by that token alone: a bad
  // one answers 401, never the cookie's user
  const signedIn = requireSession(keys, {
    loadPrincipal: userPrincipal,
    tokenPrecedence: "bearer-first",
  });
  app.post("/api/push/resubscribe", signedIn, (req: Request, res: Response) => {
    void (async () => {
      const { principal } = sessionOf<AppPrincipal>(req);

      const body = validateRequest(pushSubscriptionSchema, req.body, res);
      if (!body) return;

      try {
        await qd.caller(principal).pushService.subscribePush(body);
        res.json({ success: true });
      } catch (error) {
        // An address of no known push service, which subscribePush has logged
        if (error instanceof QuickdrawError && error.code === "VALIDATION") {
          res.status(400).json({ error: error.code });
          return;
        }
        logger.error("Push resubscribe failed", {
          error: error instanceof QuickdrawError ? error.code : String(error),
        });
        res.status(500).json({ error: "Internal server error" });
      }
    })();
  });
}
