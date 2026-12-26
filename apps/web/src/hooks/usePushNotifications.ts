"use client";

import * as React from "react";
import { qd } from "../lib/quickdraw";
// Non-secret by design — safe to inline into the client bundle.
const VAPID_PUBLIC_KEY = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;

/**
 * What this hook uses of the service worker's registration. Typed here:
 * the type-aware lint reads ServiceWorkerRegistration's `pushManager`
 * (lib.dom declares it on PushManagerAttribute) as `any`.
 */
interface PushRegistration {
  readonly pushManager: PushManager;
}

/** Web Push applicationServerKey wants the VAPID key as raw bytes. */
function urlBase64ToUint8Array(base64String: string): Uint8Array<ArrayBuffer> {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

/** How long to wait for the service worker, which never gets ready when it failed to register. */
const WORKER_TIMEOUT_MS = 10_000;

/**
 * Whether push can work here: `"checking"` until mounted (SSR-stable), then
 * `"no_browser_support"` when the browser can't do it, or `"not_set_up"` when
 * this deployment has no VAPID key.
 */
export type PushSupport = "checking" | "supported" | "no_browser_support" | "not_set_up";

/**
 * Why the browser's part of a change failed: the user did not allow
 * notifications, or the browser or its push service failed (`cause`).
 */
export class PushError extends Error {
  readonly reason: "not_allowed" | "browser_failed";

  constructor(reason: PushError["reason"], options?: ErrorOptions) {
    super(`Push notifications: ${reason}`, options);
    this.name = "PushError";
    this.reason = reason;
  }
}

/** Runs a step of the browser's; its failure becomes a `PushError`. */
async function inBrowser<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (cause) {
    throw new PushError("browser_failed", { cause });
  }
}

/** The page's push manager, once its service worker is ready. */
async function pushManager(): Promise<PushManager> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => {
      reject(new Error("The service worker did not get ready"));
    }, WORKER_TIMEOUT_MS);
  });
  try {
    const registration: PushRegistration = await Promise.race([
      navigator.serviceWorker.ready,
      timeout,
    ]);
    return registration.pushManager;
  } finally {
    clearTimeout(timer);
  }
}

/** Subscribes this browser at its push service: what the server needs to reach it. */
async function subscribeBrowser(vapidKey: string): Promise<{
  readonly subscription: PushSubscription;
  readonly endpoint: string;
  readonly keys: { readonly p256dh: string; readonly auth: string };
}> {
  const manager = await pushManager();
  const subscription = await manager.subscribe({
    userVisibleOnly: true,
    applicationServerKey: urlBase64ToUint8Array(vapidKey),
  });
  const { endpoint, keys } = subscription.toJSON();
  const p256dh = keys?.p256dh ?? "";
  const auth = keys?.auth ?? "";
  if (endpoint === undefined || endpoint === "" || p256dh === "" || auth === "") {
    throw new Error("The browser's push subscription has no endpoint or keys");
  }
  return { subscription, endpoint, keys: { p256dh, auth } };
}

function detectSupport(): PushSupport {
  const canPush =
    "Notification" in window && "PushManager" in window && "serviceWorker" in navigator;
  if (!canPush) return "no_browser_support";
  return VAPID_PUBLIC_KEY === undefined || VAPID_PUBLIC_KEY === "" ? "not_set_up" : "supported";
}

export interface UsePushNotificationsResult {
  support: PushSupport;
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
  const [support, setSupport] = React.useState<PushSupport>("checking");
  const [permission, setPermission] = React.useState<NotificationPermission>("default");
  const [isSubscribed, setIsSubscribed] = React.useState(false);
  const [isBusy, setIsBusy] = React.useState(false);

  const { mutateAsync: subscribePush } = qd.pushService.subscribePush.useMutation();
  const { mutateAsync: unsubscribePush } = qd.pushService.unsubscribePush.useMutation();

  // Detect support + current state after mount (keeps SSR markup stable)
  React.useEffect(() => {
    const detected = detectSupport();
    setSupport(detected);
    if (detected !== "supported") return;

    setPermission(Notification.permission);
    void navigator.serviceWorker.ready.then((registration: PushRegistration) =>
      registration.pushManager.getSubscription().then((sub) => {
        setIsSubscribed(!!sub);
      }),
    );
  }, []);

  const subscribe = React.useCallback(async (): Promise<void> => {
    if (VAPID_PUBLIC_KEY === undefined || VAPID_PUBLIC_KEY === "") return;
    setIsBusy(true);
    try {
      const result = await inBrowser(() => Notification.requestPermission());
      setPermission(result);
      if (result !== "granted") throw new PushError("not_allowed");

      const { subscription, endpoint, keys } = await inBrowser(() =>
        subscribeBrowser(VAPID_PUBLIC_KEY),
      );
      try {
        await subscribePush({ endpoint, keys });
      } catch (error) {
        // The server doesn't know this device: take the browser's half back,
        // or the switch would show "on" after a reload
        await subscription.unsubscribe().catch(() => false);
        throw error;
      }
      setIsSubscribed(true);
    } finally {
      setIsBusy(false);
    }
  }, [subscribePush]);

  const unsubscribe = React.useCallback(async (): Promise<void> => {
    setIsBusy(true);
    try {
      const subscription = await inBrowser(async () => (await pushManager()).getSubscription());
      if (subscription) {
        // The server first: refused, nothing has changed and the switch stays on
        await unsubscribePush({ endpoint: subscription.endpoint });
        await inBrowser(() => subscription.unsubscribe());
      }
      setIsSubscribed(false);
    } finally {
      setIsBusy(false);
    }
  }, [unsubscribePush]);

  return { support, permission, isSubscribed, isBusy, subscribe, unsubscribe };
}
