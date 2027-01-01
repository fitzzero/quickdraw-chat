import { push } from "@fitzzero/quickdraw-core/server";
import { pushContract } from "@project/shared";
import { qd } from "../../quickdraw.js";

/**
 * The browsers in which somebody wants notifications (the PWA): quickdraw's
 * push kit. It keeps each browser's endpoint for its user, sends with the
 * three VAPID settings (none without them), and forgets a browser that its
 * push service reports gone. Only a person gets at them, no agent. Who hears
 * of a new message is the message service's matter (`message/notify.ts`).
 */
export const pushService = qd.defineService(
  pushContract,
  push.service(pushContract, {
    // A click on the test leads back to the page with the switch
    testNotification: { url: "/account" },
  }),
);
