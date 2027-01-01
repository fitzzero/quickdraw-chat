// The notifications' switch on the account page: what it says when the browser
// can't show them, and when switching them on or off fails.

import * as React from "react";
import { QuickdrawError } from "@fitzzero/quickdraw-core";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import AccountPage from "../app/account/page";
import { IntlProvider } from "../providers/IntlProvider";
import { ToastProvider } from "../providers/ToastProvider";

// The hook reads the key when its module loads
vi.hoisted(() => {
  vi.stubEnv("NEXT_PUBLIC_VAPID_PUBLIC_KEY", "AAAA");
});

/** The typed client the screens import, with stubs. */
const { qd: mock } = await vi.hoisted(async () => {
  const { createMockClient } = await import("@fitzzero/quickdraw-core/testing/client");
  const shared = await import("@project/shared");
  return { qd: createMockClient(shared.contracts, { userId: "user-ada" }) };
});
vi.mock("../lib/quickdraw", () => ({ qd: mock }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: vi.fn() }) }));

function show(ui: React.ReactElement): void {
  render(
    <mock.$Provider>
      <ToastProvider>
        <IntlProvider>{ui}</IntlProvider>
      </ToastProvider>
    </mock.$Provider>,
  );
}

/** The browser's half: what a test makes fail. It remembers whether it's subscribed, and is asked after each press. */
const browser = {
  isSubscribed: false,
  requestPermission: vi.fn<() => Promise<NotificationPermission>>(),
  subscribe: vi.fn<() => Promise<unknown>>(),
  getSubscription: () => Promise.resolve(browser.isSubscribed ? subscription : null),
  unsubscribe: vi.fn<() => Promise<boolean>>(),
};
const subscription = {
  endpoint: "https://push.example.com/1",
  toJSON: () => ({ endpoint: "https://push.example.com/1", keys: { p256dh: "p", auth: "a" } }),
  unsubscribe: browser.unsubscribe,
};

function browserWithPush(): void {
  const registration = { pushManager: browser };
  vi.stubGlobal("PushManager", vi.fn());
  vi.stubGlobal("Notification", {
    permission: "default",
    requestPermission: browser.requestPermission,
  });
  Object.defineProperty(navigator, "serviceWorker", {
    value: {
      ready: Promise.resolve(registration),
      register: () => Promise.resolve(registration),
      getRegistration: () => Promise.resolve(registration),
    },
    configurable: true,
  });
}

function notifications(): HTMLInputElement {
  return screen.getByRole<HTMLInputElement>("switch", { name: "Notifications" });
}

/** Presses the switch, and expects this in a toast and the switch where it was. */
async function expectRefused(message: string, isOn: boolean): Promise<void> {
  fireEvent.click(notifications());
  expect((await screen.findByRole("alert")).textContent).toContain(message);
  expect(notifications().checked).toBe(isOn);
  expect(notifications().disabled).toBe(false);
}

beforeEach(() => {
  browser.requestPermission.mockReset().mockResolvedValue("granted");
  browser.isSubscribed = false;
  browser.subscribe.mockReset().mockImplementation(() => {
    browser.isSubscribed = true;
    return Promise.resolve(subscription);
  });
  browser.unsubscribe.mockReset().mockImplementation(() => {
    browser.isSubscribed = false;
    return Promise.resolve(true);
  });
  mock.pushService.subscribePush.mockResolvedValue({ success: true });
  mock.pushService.unsubscribePush.mockResolvedValue({ success: true });
  browserWithPush();
});
afterEach(() => {
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "serviceWorker");
  Reflect.deleteProperty(navigator, "standalone");
});

describe("the notifications' switch", () => {
  it("says that a browser without PushManager can't show them", async () => {
    vi.unstubAllGlobals();
    show(<AccountPage />);
    expect(
      await screen.findByText("This browser can't show notifications. Try another one."),
    ).toBeTruthy();
    expect(notifications().disabled).toBe(true);
  });

  it("says what to do on an iPhone where the app isn't on the home screen", async () => {
    vi.unstubAllGlobals();
    Object.defineProperty(navigator, "standalone", { value: false, configurable: true });
    show(<AccountPage />);
    expect(
      await screen.findByText(
        "Put this app on your home screen first. Notifications only work from there.",
      ),
    ).toBeTruthy();
    expect(notifications().disabled).toBe(true);
  });

  it("switches them on, and off again", async () => {
    show(<AccountPage />);
    fireEvent.click(notifications());
    await waitFor(() => {
      expect(notifications().checked).toBe(true);
    });
    fireEvent.click(notifications());
    await waitFor(() => {
      expect(notifications().checked).toBe(false);
    });
    expect(browser.unsubscribe).toHaveBeenCalledOnce();
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("says why when I didn't allow them", async () => {
    browser.requestPermission.mockResolvedValue("default");
    show(<AccountPage />);
    await expectRefused(
      "Notifications not switched on: You didn't allow them in your browser.",
      false,
    );
  });

  it("says so when the browser's push service refuses", async () => {
    browser.subscribe.mockRejectedValue(new DOMException("push service error", "AbortError"));
    show(<AccountPage />);
    await expectRefused(
      "Notifications not switched on: Your browser couldn't do it. Try again.",
      false,
    );
  });

  it("says why when the server refuses, and takes the browser's half back", async () => {
    mock.pushService.subscribePush.mockRejectedValue(new QuickdrawError("RATE_LIMITED", "slow"));
    show(<AccountPage />);
    await expectRefused("Notifications not switched on: Too many requests.", false);
    expect(browser.unsubscribe).toHaveBeenCalledOnce();
  });

  it("stays on, and says why, when the server refuses to switch them off", async () => {
    browser.isSubscribed = true;
    mock.pushService.unsubscribePush.mockRejectedValue(new QuickdrawError("TIMEOUT", "late"));
    show(<AccountPage />);
    await waitFor(() => {
      expect(notifications().checked).toBe(true);
    });
    await expectRefused("Notifications not switched off: The server took too long.", true);
    expect(browser.unsubscribe).not.toHaveBeenCalled();
  });

  it("sends a test, and says when none of my browsers took it", async () => {
    browser.isSubscribed = true;
    mock.pushService.sendTestPush.mockResolvedValue({ sent: 1 });
    show(<AccountPage />);
    fireEvent.click(await screen.findByRole("button", { name: "Send test" }));
    expect(await screen.findByText("Test notification sent.")).toBeTruthy();

    mock.pushService.sendTestPush.mockResolvedValue({ sent: 0 });
    fireEvent.click(screen.getByRole("button", { name: "Send test" }));
    expect(
      await screen.findByText("Test notification not sent: None of your browsers took it."),
    ).toBeTruthy();
  });
});
