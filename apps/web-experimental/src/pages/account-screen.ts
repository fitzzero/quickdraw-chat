// The page with one's account: who I am here, notifications, day and night, and signing out everywhere.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw/fill";
import { leaveEverywhere, reload } from "../app";
import { whyOf } from "../standard";
import Drawing from "./account-drawing";
import { look } from "./account-look";
import { type Around, type Open, onDesk, onPhone, onlySide, sorry } from "./frame-screen";
import { type PushSnapshot, notificationsOf } from "./notifications";
import { signedOut } from "./nowhere-screen";
import { type OurPage, type Setter, connection, frame } from "./pages";
import { isPhone } from "./windows";

/** The server's public key for notifications. scripts/parts.ts writes it in here, and nothing when there's none. */
declare const PUSH_KEY: string;

interface State extends Open {
  /** Nothing as long as no browser has been asked. */
  readonly push: PushSnapshot | undefined;
  /** Whether to sign out everywhere, and that it's on its way. */
  readonly question: "sign out" | undefined;
  readonly isGoing: boolean;
}

/**
 * Day and night are the device's, until somebody chooses the other one. All that it can say there is about as long,
 * so it has as many lines on a phone.
 */
function lineAt({ isNight, isNightOutside }: Around): string {
  return isNight === isNightOutside
    ? "As on your device, until you switch it"
    : "Kept here, whatever your device says";
}
const GrayWords = (_: number): Fill<typeof Drawing, "Gray words"> => ({});
const GraySwitch = (_: number): Fill<typeof Drawing, "Gray switch"> => ({});

const toNight = (isNight: boolean): void => {
  frame.set({ isNight });
};
/** The switches, once a browser has been asked. Without `onToggle`, nobody can use one. */
function switches(now: Around & State) {
  const { push } = now;
  // The build doesn't know which look somebody has chosen
  const isOnly = push && onlySide(now);
  // A switch that nobody can use loses the keyboard's focus. While it waits for the browser, it keeps it
  const onToggle = push?.isBusy === true ? () => undefined : push?.toggle.onToggle;
  return {
    Notifications: {
      on: push?.isOn ?? false,
      ...(onToggle && { onToggle }),
    },
    "What it does": push && (push.whyUnavailable ?? "Receive notifications for new messages"),
    "Send test": push?.sendTest ?? null,
    "Dark Mode": {
      on: push !== undefined && now.isNight,
      ...(isOnly === undefined && { onToggle: toNight }),
    },
    "When it's dark": isOnly ?? lineAt(now),
    "Gray switch": each([1, 2], GraySwitch),
  } as const;
}

/** Who I am, on a desk as on a phone. */
function mine(now: Around & State, ask: () => void) {
  const { who, push } = now;
  const me = typeof who === "string" ? undefined : who;
  const isOn = push?.isOn === true ? (["known", "with notifications"] as const) : "known";
  return {
    "Who I am": who === "too old" || me?.error !== undefined ? "failed" : "there",
    Both: me === undefined ? "loading" : "known",
    Address: me?.email,
    Called: me?.name,
    "Gray words": each([1, 2], GrayWords),
    Switches: me === undefined || push === undefined ? "loading" : isOn,
    ...switches(now),
    "Sign Out All Devices": ask,
    ...sorry(now, me?.error, reload),
  } as const;
}

/** Nothing asks anybody. */
const CLOSED = { question: undefined, isGoing: false } as const;
/** What one has to confirm, while it's open. */
function questionOf({ question, isGoing }: State, set: Setter<State>, go: () => void) {
  if (question === undefined) return null;
  const close = (): void => {
    set(() => CLOSED);
  };
  return {
    Cancel: isGoing ? null : close,
    "Do it": isGoing ? null : go,
    onClose: isGoing ? null : close,
  };
}

async function leave(set: Setter<State>): Promise<void> {
  set(() => ({ isGoing: true }));
  try {
    await leaveEverywhere();
  } catch (error) {
    set(() => CLOSED);
    frame.say(`Not signed out: ${whyOf(error)}`);
  }
}
const notifications = notificationsOf(connection, PUSH_KEY, (words) => {
  frame.say(words);
});

const account: OurPage<"/account", State> = {
  tab: "Account Settings",
  skin: ({ puts }) => puts(look),
  start: () => ({ push: undefined, ...CLOSED }),
  follow: (set) => {
    const hear = (): void => {
      set(() => ({ push: notifications.current() }));
    };
    hear();
    return notifications.subscribe(hear);
  },
  show: (now, set) => {
    if (now.who === "nobody") return signedOut(now);
    const own = mine(now, () => {
      set(() => ({ question: "sign out" }));
    });
    const Question = questionOf(now, set, () => {
      void leave(set);
    });
    return isPhone(now)
      ? fill(Drawing, "My account phone", { ...onPhone(now, frame, set), Main: own, Question })
      : fill(Drawing, "My account", { ...onDesk(now, frame, set), ...own, Question });
  },
};
export default account;
export { look };
