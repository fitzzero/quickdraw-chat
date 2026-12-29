// Notifications on this device, against the real server and with a browser that a test has in its hand.
import { expect, it, onTestFinished, vi } from "vitest";
import { testPrisma } from "@project/db/testing";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { calls, connect, refuse } from "./chat-fixture";
import { Notifications } from "./notifications";

const ENDPOINT = "https://fcm.googleapis.com/fcm/send/1";
/** A browser that can push. It asks its user, and knows whether this page is subscribed. */
function browser(says: NotificationPermission = "granted") {
  const now = { permission: "default" as NotificationPermission, isOn: false, isBroken: false };
  const subscription = {
    endpoint: ENDPOINT,
    toJSON: () => ({ endpoint: ENDPOINT, keys: { p256dh: "p", auth: "a" } }),
    unsubscribe: () => {
      now.isOn = false;
      return Promise.resolve(true);
    },
  };
  const pushManager = {
    getSubscription: () => Promise.resolve(now.isOn ? subscription : null),
    subscribe: () => {
      if (now.isBroken) return Promise.reject(new DOMException("No push service", "AbortError"));
      now.isOn = true;
      return Promise.resolve(subscription);
    },
  };
  const register = vi.fn(() => Promise.resolve());
  vi.stubGlobal("window", globalThis);
  vi.stubGlobal("PushManager", vi.fn());
  vi.stubGlobal("Notification", {
    get permission() {
      return now.permission;
    },
    requestPermission: () => {
      now.permission = says;
      return Promise.resolve(says);
    },
  });
  vi.stubGlobal("navigator", {
    serviceWorker: { ready: Promise.resolve({ pushManager }), register },
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return { now, register };
}
/** Somebody's page, and on how many of their devices the server knows of it. */
async function open(key = "AAAA") {
  const { id: userId } = await createTestUser();
  const connection = connect(userId);
  connection.open();
  const push = new Notifications({ connection, api: "http://api", key }, () => undefined);
  push.start();
  const devices = (): Promise<number> => testPrisma.pushSubscription.count({ where: { userId } });
  return { push, devices };
}

it("switches them on and off, here and on the server", async () => {
  const { now, register } = browser();
  const { push, devices } = await open();
  expect(push.now).toEqual({ support: "supported", isBlocked: false, isOn: false, isBusy: false });
  expect(register).toHaveBeenCalledWith("/sw.js?apiUrl=http%3A%2F%2Fapi");
  const turning = push.turn();
  expect(push.now.isBusy).toBe(true);
  expect(await turning).toBeUndefined();
  expect(push.now).toMatchObject({ isOn: true, isBusy: false });
  expect([now.isOn, await devices()]).toEqual([true, 1]);
  expect(await push.turn()).toBeUndefined();
  expect(push.now.isOn).toBe(false);
  expect([now.isOn, await devices()]).toEqual([false, 0]);
});

it("knows that they're on when somebody comes back", async () => {
  browser().now.isOn = true;
  const { push } = await open();
  await vi.waitFor(() => {
    expect(push.now.isOn).toBe(true);
  });
});

it("says why there can be none", async () => {
  vi.stubGlobal("window", globalThis);
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  expect((await open()).push.now.support).toBe("no_browser_support");
  const { register } = browser();
  expect((await open("")).push.now.support).toBe("not_set_up");
  expect(register).not.toHaveBeenCalled();
});

it("says that somebody hasn't allowed them, and that they're blocked from then on", async () => {
  browser("denied");
  const { push } = await open();
  expect(await push.turn()).toBe(
    "Notifications not switched on: You didn't allow them in your browser.",
  );
  expect(push.now).toMatchObject({ isBlocked: true, isOn: false, isBusy: false });
});

it("says when the browser or the server refuses, and leaves nothing half done", async () => {
  const { now } = browser();
  now.isBroken = true;
  const server = refuse((asked) => calls(asked, "subscribePush"), "FORBIDDEN");
  const { push, devices } = await open();
  expect(await push.turn()).toBe(
    "Notifications not switched on: Your browser couldn't do it. Try again.",
  );
  now.isBroken = false;
  expect(await push.turn()).toBe(
    "Notifications not switched on: You don't have permission to do that.",
  );
  // The browser's half is taken back
  expect([push.now.isOn, now.isOn]).toEqual([false, false]);
  server.mend();
  expect(await push.turn()).toBeUndefined();
  expect(await devices()).toBe(1);
});

it("stays on when the server doesn't switch them off", async () => {
  const { now } = browser();
  const server = refuse((asked) => calls(asked, "unsubscribePush"), "TIMEOUT");
  const { push } = await open();
  await push.turn();
  expect(await push.turn()).toBe(
    "Notifications not switched off: The server took too long. Try again.",
  );
  expect([push.now.isOn, now.isOn]).toEqual([true, true]);
  server.mend();
});

it("sends a test, or says why none has come", async () => {
  browser();
  const server = refuse((asked) => calls(asked, "sendTestPush"), "FORBIDDEN");
  const { push } = await open();
  expect(await push.test()).toBe(
    "Test notification not sent: You don't have permission to do that.",
  );
  server.mend();
  // This server has no keys, so it reaches no device
  expect(await push.test()).toBe("No push subscriptions found for your account");
});
