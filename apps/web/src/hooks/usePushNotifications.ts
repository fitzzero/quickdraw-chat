"use client";

import * as React from "react";
import { type PushSupport, isPushOn, pushSupport, switchPushOff, switchPushOn } from "../lib/push";
import { qd } from "../lib/quickdraw";
// Non-secret by design — safe to inline into the client bundle.
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

export interface UsePushNotificationsResult {
  /** `"checking"` until mounted (SSR-stable). */
  support: PushSupport | "checking";
  permission: NotificationPermission;
  isSubscribed: boolean;
  isBusy: boolean;
  /** Rejects with a `PushError`, or with the server's `QuickdrawError`; push is then still off. */
  subscribe: () => Promise<void>;
  /** Rejects as `subscribe` does; `isSubscribed` then stays true. */
  unsubscribe: () => Promise<void>;
}

/**
 * Browser push-notification opt-in for the current device. `subscribe()`
 * runs the permission prompt, registers the endpoint with the push service,
 * and records it via pushService.subscribePush; `unsubscribe()` reverses it.
 * Both reject when a step fails: the caller says so.
 */
export function usePushNotifications(): UsePushNotificationsResult {
  const [support, setSupport] = React.useState<PushSupport | "checking">("checking");
  const [permission, setPermission] = React.useState<NotificationPermission>("default");
  const [isSubscribed, setIsSubscribed] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);

  const { mutateAsync: subscribePush } = qd.pushService.subscribePush.useMutation();
  const { mutateAsync: unsubscribePush } = qd.pushService.unsubscribePush.useMutation();
  const server = React.useMemo(
    () => ({ subscribePush, unsubscribePush }),
    [subscribePush, unsubscribePush],
  );

  // Detect support + current state after mount (keeps SSR markup stable)
  React.useEffect(() => {
    const detected = pushSupport(VAPID_PUBLIC_KEY);
    setSupport(detected);
    if (detected !== "supported") return;
    setPermission(Notification.permission);
    void isPushOn().then(setIsSubscribed);
  }, []);

  const subscribe = React.useCallback(async (): Promise<void> => {
    if (VAPID_PUBLIC_KEY === undefined || VAPID_PUBLIC_KEY === "") return;
    setIsBusy(true);
    try {
      await switchPushOn(VAPID_PUBLIC_KEY, server);
      setIsSubscribed(true);
    } finally {
      setPermission(Notification.permission);
      setIsBusy(false);
    }
  }, [server]);

  const unsubscribe = React.useCallback(async (): Promise<void> => {
    setIsBusy(true);
    try {
      await switchPushOff(server);
      setIsSubscribed(false);
    } finally {
      setIsBusy(false);
    }
  }, [server]);

  return { support, permission, isSubscribed, isBusy, subscribe, unsubscribe };
}
