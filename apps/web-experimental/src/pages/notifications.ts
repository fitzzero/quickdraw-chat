// Notifications on this device: whether they're on, and switching them. The browser's half is the
// standard app's own code. It knows no page, so a test gives it a browser of its own.
import { type QuickdrawConnection, callData } from "@fitzzero/quickdraw-core/client/core";
import { pushContract } from "@project/shared";
import {
  PushError,
  type PushServer,
  type PushSupport,
  isPushOn,
  pushSupport,
  registerServiceWorker,
  switchPushOff,
  switchPushOn,
} from "../../../web/src/lib/push";
import { whyOf } from "../standard";

export interface Push {
  /** Why there can be none here, or that there can. */
  readonly support: PushSupport;
  /** Somebody has forbidden them, and only the browser itself can allow them again. */
  readonly isBlocked: boolean;
  readonly isOn: boolean;
  /** The browser or the server hasn't answered yet. */
  readonly isBusy: boolean;
}
interface Has {
  readonly connection: QuickdrawConnection;
  /** The API's address. The service worker renews this device there. */
  readonly api: string;
  /** The server's public key, or nothing when it can't push. */
  readonly key: string;
}

/** Why it didn't work, as a sentence. */
function reasonOf(error: unknown): string {
  if (!(error instanceof PushError)) return whyOf(error);
  return error.reason === "not_allowed"
    ? "You didn't allow them in your browser."
    : "Your browser couldn't do it. Try again.";
}

export class Notifications {
  private isOn = false;
  private isBusy = false;

  /** `tell` hears of every change. */
  constructor(
    private readonly has: Has,
    private readonly tell: () => void,
  ) {}

  public get now(): Push {
    const support = pushSupport(this.has.key);
    const isBlocked = support === "supported" && Notification.permission === "denied";
    return { support, isBlocked, isOn: this.isOn, isBusy: this.isBusy };
  }

  /** Asks the browser whether they're on. Until it answers, they're off. */
  public start(): void {
    if (this.now.support !== "supported") return;
    registerServiceWorker(this.has.api);
    void isPushOn().then((isOn) => {
      this.set({ isOn });
    });
  }

  /** Switches them on, or off again. Answers why that didn't work, or nothing. */
  public async turn(): Promise<string | undefined> {
    const { isOn, has } = this;
    this.set({ isBusy: true });
    try {
      await (isOn ? switchPushOff(this.server) : switchPushOn(has.key, this.server));
      this.set({ isOn: !isOn });
      return undefined;
    } catch (error) {
      return `Notifications not switched ${isOn ? "off" : "on"}: ${reasonOf(error)}`;
    } finally {
      this.set({ isBusy: false });
    }
  }

  /** Sends one to each of my devices, and answers what to say about it. */
  public async test(): Promise<string> {
    try {
      const { sent } = await this.ask<{ sent: number }>("sendTestPush", {});
      return sent > 0
        ? "Test notification sent — check this device"
        : "No push subscriptions found for your account";
    } catch (error) {
      return `Test notification not sent: ${reasonOf(error)}`;
    }
  }

  private readonly server: PushServer = {
    subscribePush: (input) => this.ask("subscribePush", input),
    unsubscribePush: (input) => this.ask("unsubscribePush", input),
  };

  private ask<T>(method: string, input: object): Promise<T> {
    const call = { service: pushContract.name, method, kind: "mutation" } as const;
    return callData<T>(this.has.connection, { ...call, input });
  }

  private set({ isOn = this.isOn, isBusy = this.isBusy }: Partial<Push>): void {
    [this.isOn, this.isBusy] = [isOn, isBusy];
    this.tell();
  }
}
