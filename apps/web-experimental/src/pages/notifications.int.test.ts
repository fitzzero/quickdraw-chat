// Notifications on this device, against the real server and with a browser that a test has in its hand.
import { expect, it, onTestFinished, vi } from "vitest";
import { testPrisma } from "@project/db/testing";
import { createTestUser } from "../../../api/src/__tests__/factories/user-factory";
import { calls, connect, refuse } from "./chat-fixture";
import { notificationsOf } from "./notifications";

/** A browser that can push. It asks its user, and knows whether this page is subscribed. */
function browser(says: NotificationPermission = "granted") {
  const now = {
    permission: "default" as NotificationPermission,
    isOn: false,
    isBroken: false,
    endpoint: "https://fcm.googleapis.com/fcm/send/1",
  };
  const subscription = {
    get endpoint() {
      return now.endpoint;
    },
    toJSON: () => ({ endpoint: now.endpoint, keys: { p256dh: "p", auth: "a" } }),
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
  const registration = { pushManager };
  const register = vi.fn(() => Promise.resolve(registration));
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
    serviceWorker: {
      ready: Promise.resolve(registration),
      getRegistration: () => Promise.resolve(registration),
      register,
    },
  });
  onTestFinished(() => {
    vi.unstubAllGlobals();
  });
  return { now, register };
}
/** Somebody's page, what it says in a toast, and on how many of their devices the server knows of it. */
async function open(key = "AAAA") {
  const { id: userId } = await createTestUser();
  const connection = connect(userId);
  connection.open();
  const said: string[] = [];
  const push = notificationsOf(connection, key, (words) => {
    said.push(words);
  });
  onTestFinished(push.subscribe(() => undefined));
  const devices = (): Promise<number> => testPrisma.pushSubscription.count({ where: { userId } });
  return { push, said, devices };
}

it("switches them on and off, here and on the server", async () => {
  const { now, register } = browser();
  const { push, said, devices } = await open();
  expect(push.current()).toMatchObject({ isOn: false, isBusy: false, whyUnavailable: undefined });
  expect(register).toHaveBeenCalledOnce();
  push.current().toggle.onToggle?.(true);
  expect(push.current().isBusy).toBe(true);
  await vi.waitFor(() => {
    expect(push.current()).toMatchObject({ isOn: true, isBusy: false });
  });
  expect([now.isOn, await devices()]).toEqual([true, 1]);
  push.current().toggle.onToggle?.(false);
  await vi.waitFor(() => {
    expect(push.current()).toMatchObject({ isOn: false, isBusy: false });
  });
  expect([now.isOn, await devices()]).toEqual([false, 0]);
  expect(said).toEqual([]);
});

it("says why there can be none", async () => {
  expect((await open()).push.current().whyUnavailable).toBe(
    "This browser can't show notifications. Try another one.",
  );
  const { now, register } = browser();
  expect((await open("")).push.current().whyUnavailable).toBe(
    "Notifications aren't set up on this server",
  );
  expect(register).not.toHaveBeenCalled();
  now.permission = "denied";
  expect((await open()).push.current()).toMatchObject({
    whyUnavailable: "This browser blocks notifications from here. Allow them in its settings.",
    toggle: { on: false, onToggle: null },
  });
});

it("says that somebody hasn't allowed them, and that they're blocked from then on", async () => {
  browser("denied");
  const { push, said } = await open();
  await push.turn();
  expect(said).toEqual(["Notifications not switched on: You didn't allow them in your browser."]);
  expect(push.current()).toMatchObject({ isBlocked: true, isOn: false, isBusy: false });
});

it("says when the browser or the server refuses, and leaves nothing half done", async () => {
  const { now } = browser();
  now.isBroken = true;
  const server = refuse((asked) => calls(asked, "subscribePush"), "FORBIDDEN");
  const { push, said, devices } = await open();
  await push.turn();
  expect(said.splice(0)).toEqual([
    "Notifications not switched on: Your browser couldn't do it. Try again.",
  ]);
  now.isBroken = false;
  await push.turn();
  expect(said.splice(0)).toEqual([
    "Notifications not switched on: You don't have permission to do that.",
  ]);
  // The browser's half is taken back
  expect([push.current().isOn, now.isOn]).toEqual([false, false]);
  server.mend();
  await push.turn();
  expect([said, await devices()]).toEqual([[], 1]);
});

it("says that the server doesn't know this browser's push service", async () => {
  const { now } = browser();
  now.endpoint = "https://push.example.com/1";
  const { push, said, devices } = await open();
  await push.turn();
  expect(said).toEqual([
    "Notifications not switched on: This server doesn't know your browser's push service.",
  ]);
  expect([push.current().isOn, now.isOn, await devices()]).toEqual([false, false, 0]);
});

it("stays on when the server doesn't switch them off", async () => {
  const { now } = browser();
  const server = refuse((asked) => calls(asked, "unsubscribePush"), "TIMEOUT");
  const { push, said } = await open();
  await push.turn();
  await push.turn();
  expect(said).toEqual(["Notifications not switched off: The server took too long. Try again."]);
  expect([push.current().isOn, now.isOn]).toEqual([true, true]);
  server.mend();
});

it("says why no test has come", async () => {
  browser();
  const server = refuse((asked) => calls(asked, "sendTestPush"), "FORBIDDEN");
  const { push, said } = await open();
  await push.turn();
  await push.test();
  server.mend();
  // This server has no keys, so it reaches no device
  await push.test();
  expect(said).toEqual([
    "Test notification not sent: You don't have permission to do that.",
    "Test notification not sent: None of your browsers took it.",
  ]);
});
