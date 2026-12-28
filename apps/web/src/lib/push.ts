/**
 * Web Push in this browser: whether it can work, and switching it on and off.
 * It knows no React, so every web app of this template can use it.
 */

/**
 * What this uses of the service worker's registration. Typed here: the
 * type-aware lint reads ServiceWorkerRegistration's `pushManager` (lib.dom
 * declares it on PushManagerAttribute) as `any`.
 */
interface PushRegistration {
  readonly pushManager: PushManager;
}

/**
 * Whether push can work here: `"no_browser_support"` when the browser can't
 * do it, or `"not_set_up"` when this deployment has no VAPID key.
 */
export type PushSupport = "supported" | "no_browser_support" | "not_set_up";

/** `vapidKey` is the server's public key, which a build has in its code. */
export function pushSupport(vapidKey: string | undefined): PushSupport {
  const canPush =
    "Notification" in window && "PushManager" in window && "serviceWorker" in navigator;
  if (!canPush) return "no_browser_support";
  return vapidKey === undefined || vapidKey === "" ? "not_set_up" : "supported";
}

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

/** The server's half: `pushService`'s two mutations. */
export interface PushServer {
  readonly subscribePush: (input: {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }) => Promise<unknown>;
  readonly unsubscribePush: (input: { endpoint: string }) => Promise<unknown>;
}

/**
 * Registers the service worker (`public/sw.js`), which shows what is pushed.
 * The API origin travels in the registration query string so the worker's
 * `pushsubscriptionchange` handler knows where to renew subscriptions: a
 * worker can't read NEXT_PUBLIC_* env, and the web app and the API are
 * separate origins.
 */
export function registerServiceWorker(apiUrl: string): void {
  if (!("serviceWorker" in navigator)) return;
  navigator.serviceWorker.register(`/sw.js?apiUrl=${encodeURIComponent(apiUrl)}`).catch(() => {
    // Non-fatal: private browsing modes and older browsers just skip PWA
  });
}

/** Whether this browser is subscribed. It never answers without a service worker. */
export async function isPushOn(): Promise<boolean> {
  const registration: PushRegistration = await navigator.serviceWorker.ready;
  return (await registration.pushManager.getSubscription()) !== null;
}

/**
 * Asks for the permission, registers this browser at its push service, and
 * tells the server. Rejects with a `PushError`, or with the server's
 * `QuickdrawError`; push is then still off.
 */
export async function switchPushOn(vapidKey: string, server: PushServer): Promise<void> {
  const permission = await inBrowser(() => Notification.requestPermission());
  if (permission !== "granted") throw new PushError("not_allowed");
  const { subscription, endpoint, keys } = await inBrowser(() => subscribeBrowser(vapidKey));
  try {
    await server.subscribePush({ endpoint, keys });
  } catch (error) {
    // The server doesn't know this device: take the browser's half back,
    // or the switch would show "on" after a reload
    await subscription.unsubscribe().catch(() => false);
    throw error;
  }
}

/** Rejects as `switchPushOn` does; push is then still on. */
export async function switchPushOff(server: PushServer): Promise<void> {
  const subscription = await inBrowser(async () => (await pushManager()).getSubscription());
  if (subscription === null) return;
  // The server first: refused, nothing has changed and the switch stays on
  await server.unsubscribePush({ endpoint: subscription.endpoint });
  await inBrowser(() => subscription.unsubscribe());
}

/** Runs a step of the browser's; its failure becomes a `PushError`. */
async function inBrowser<T>(step: () => Promise<T>): Promise<T> {
  try {
    return await step();
  } catch (cause) {
    throw new PushError("browser_failed", { cause });
  }
}

/** How long to wait for the service worker, which never gets ready when it failed to register. */
const WORKER_TIMEOUT_MS = 10_000;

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
