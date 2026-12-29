// What the page shows where one signs in. There's no frame around it, as in the standard app.
import { type Fill, each, fill } from "@fitzzero/quickdraw-ui/draw";
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import type { AuthProviderInfo } from "@fitzzero/quickdraw-core/client/core";
import { API, goOn, signInWith } from "../app";
import { SIGN_IN } from "../standard";
import type { Code } from "./addresses";
import type { Around, Frame } from "./frame";
import Drawing from "./signin-drawing";
import { look } from "./signin-look";
import { type Ways, askWays } from "./ways";

interface State {
  readonly around: Around;
  readonly ways: "loading" | "no answer" | Ways;
}

/** What the address says about a sign-in that failed. */
function mistake(): string | undefined {
  const code = new URLSearchParams(location.search).get("error");
  if (code === null || code === "") return undefined;
  return code === "denied" ? SIGN_IN.cancelled : code === "failed" ? SIGN_IN.failed : SIGN_IN.other;
}

const Way = ({ id, name }: AuthProviderInfo): Fill<typeof Drawing, "Way in"> => ({
  says: SIGN_IN.with(name),
  onPress: () => {
    signInWith(id);
  },
});
const Gray = (_: number): Fill<typeof Drawing, "Gray button"> => ({});

function card({ around, ways }: State, again: () => void): Fill<typeof Drawing, "Sign in.Card"> {
  const says = mistake();
  // Somebody who is signed in already goes on in a moment, so the ways wait until that's known
  const isEarly = around.who === "connecting" && !around.isSlow;
  const now = typeof ways !== "string" && isEarly ? "loading" : ways;
  const isThere = typeof now !== "string";
  const { others, hasDemo } = isThere ? now : { others: [], hasDemo: false };
  const isNone = isThere && others.length === 0 && !hasDemo;
  return {
    is: says === undefined ? null : "after a mistake",
    "For what": SIGN_IN.what,
    Mistake: says,
    "Ways in": isNone ? "none" : isThere ? "there" : now,
    Loading: around.isSlow ? "slow" : null,
    Ways: hasDemo ? (others.length > 0 ? ["demo", "both"] : "demo") : null,
    "Way in": each(others, Way),
    "Continue as demo user": () => {
      signInWith("mock");
    },
    "Gray button": each([1, 2], Gray),
    "Try again": again,
  };
}

/** Somebody who is here already. A guest has only come to play, and can still sign in. */
const isIn = ({ who }: Around): boolean => typeof who !== "string" && !who.isGuest;

function signInScreen(frame: Frame): Screen<State> {
  let ask = (): void => undefined;
  return {
    start: () => ({ around: frame.now, ways: "loading" }),
    follow: (set) => {
      let isOver = false;
      const show = (around: Around): void => {
        if (!isIn(around)) set(() => ({ around }));
        else if (!isOver) {
          isOver = true;
          goOn();
        }
      };
      ask = () => {
        set(() => ({ ways: "loading" }));
        void askWays(API).then((ways) => {
          if (!isOver) set(() => ({ ways: ways ?? "no answer" }));
        });
      };
      const stop = frame.follow(show);
      show(frame.now);
      ask();
      return () => {
        isOver = true;
        stop();
      };
    },
    show: (state) => {
      const { is: Card, ...own } = card(state, () => {
        ask();
      });
      return state.around.isPhone
        ? fill(Drawing, "Sign in phone", { Card: { is: Card, ...own } })
        : fill(Drawing, "Sign in", { Card, ...own });
    },
  };
}

export const signIn: Code = {
  look,
  open: ({ frame }) => {
    const screen = signInScreen(frame);
    return (show) => {
      show(screen);
    };
  },
};
