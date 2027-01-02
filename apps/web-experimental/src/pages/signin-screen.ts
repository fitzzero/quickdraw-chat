// What the page shows where one signs in. There's no frame around it, as in the standard app.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw/fill";
import {
  type AuthProviderInfo,
  type WaysToSignIn,
  waysToSignIn,
} from "@fitzzero/quickdraw-core/client/core";
import { API, goOn, signInWith } from "../app";
import { SIGN_IN } from "../standard";
import type { Around } from "./frame";
import { type OurPage, frame } from "./pages";
import Drawing from "./signin-drawing";
import { look } from "./signin-look";
import { isPhone } from "./windows";

interface State {
  readonly ways: "loading" | "no answer" | WaysToSignIn;
}

/** What the address says about a sign-in that failed. */
function mistake(code = ""): string | undefined {
  if (code === "") return undefined;
  return code === "denied" ? SIGN_IN.cancelled : code === "failed" ? SIGN_IN.failed : SIGN_IN.other;
}

const Way = ({ id, name }: AuthProviderInfo): Fill<typeof Drawing, "Way in"> => ({
  says: SIGN_IN.with(name),
  onPress: () => {
    signInWith(id);
  },
});
const Gray = (_: number): Fill<typeof Drawing, "Gray button"> => ({});

/** Somebody who is here already. A guest has only come to play, and can still sign in. */
const isIn = ({ who }: Around): boolean => typeof who !== "string" && !who.isGuest;

function card(
  { ways, error, ...around }: Around & State & { readonly error?: string | undefined },
  again: () => void,
): Fill<typeof Drawing, "Sign in.Card"> {
  const says = mistake(error);
  // Somebody who is signed in already goes on in a moment. So the ways wait until that's known, and also for them
  const isEarly = (around.who === "connecting" && !around.isSlow) || isIn(around);
  const now = typeof ways !== "string" && isEarly ? "loading" : ways;
  const isThere = typeof now !== "string";
  const { oauth, hasDemo } = isThere ? now : { oauth: [], hasDemo: false };
  const isNone = isThere && oauth.length === 0 && !hasDemo;
  return {
    is: says === undefined ? null : "after a mistake",
    "For what": SIGN_IN.what,
    Mistake: says,
    "Ways in": isNone ? "none" : isThere ? "there" : now,
    Loading: around.isSlow ? "slow" : null,
    Ways: hasDemo ? (oauth.length > 0 ? ["demo", "both"] : "demo") : null,
    "Way in": each(oauth, Way),
    "Continue as demo user": () => {
      signInWith("mock");
    },
    "Gray button": each([1, 2], Gray),
    "Try again": again,
  };
}

let ask = (): void => undefined;
const signIn: OurPage<"/auth/login?error", State> = {
  tab: "Sign In",
  skin: ({ puts }) => puts(look),
  start: () => ({ ways: "loading" }),
  follow: (set) => {
    let isOver = false;
    const hear = (around: Around): void => {
      if (isOver || !isIn(around)) return;
      isOver = true;
      goOn();
    };
    ask = () => {
      set(() => ({ ways: "loading" }));
      void waysToSignIn({ apiUrl: API }).then((ways) => {
        set(() => ({ ways: ways ?? "no answer" }));
      });
    };
    const stop = frame.follow(hear);
    hear(frame.now);
    ask();
    return () => {
      isOver = true;
      stop();
    };
  },
  show: (now) => {
    const { is: Card, ...own } = card(now, () => {
      ask();
    });
    return isPhone(now)
      ? fill(Drawing, "Sign in phone", { Card: { is: Card, ...own } })
      : fill(Drawing, "Sign in", { Card, ...own });
  },
};
export default signIn;
export { look };
