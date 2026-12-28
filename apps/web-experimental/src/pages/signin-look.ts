// What the page looks like where one signs in.
import { APART, lookOf, small, wrongWords } from "../looks/look";
import Drawing from "./signin-drawing";

export const look = lookOf(Drawing, undefined, {
  sizes: {
    "Sign in.Card": { pad: 32, gap: 16, round: 24 },
    "Sign in.Card.Welcome": { words: { size: 28, line: 36, track: -0.6 } },
    "Sign in.Card.Mistake": wrongWords,
    "Sign in.Card.Ways in.Ways": { gap: APART },
    "Sign in.Card.Ways in.Ways.Or": { words: small },
    "Sign in.Card.Ways in.Ways.Hint": { middle: true, words: small },
    "Sign in.Card.Ways in.Loading": { gap: APART },
    "Sign in.Card.Ways in.Loading.Gray button": { round: 12 },
    "Sign in.Card.Ways in.Loading.Slow": { words: small },
    "Sign in.Card.Ways in": { gap: 12 },
    "Sign in.Card.Ways in.Why": wrongWords,
    "Sign in.Card.Ways in.No way to sign in yet": { middle: true },
    "Sign in.Card.Ways in.What to do": { middle: true },
  },
  bones: ({ surface, quiet, sign, wrong }) => ({
    "Sign in.Card": surface,
    "Sign in.Card.For what": quiet,
    "Sign in.Card.Mistake": wrong,
    "Sign in.Card.Ways in.Why": wrong,
    "Sign in.Card.Ways in.Ways.Or": quiet,
    "Sign in.Card.Ways in.Ways.Hint": quiet,
    "Sign in.Card.Ways in.Loading.Gray button": sign,
    "Sign in.Card.Ways in.Loading.Slow": quiet,
    "Sign in.Card.Ways in.What to do": quiet,
  }),
  glass: ({ top, soft, wrong }) => ({
    "Sign in.Card": top,
    "Sign in.Card.For what": soft,
    "Sign in.Card.Mistake": wrong,
    "Sign in.Card.Ways in.Why": wrong,
    "Sign in.Card.Ways in.Ways.Or": soft,
    "Sign in.Card.Ways in.Ways.Hint": soft,
    "Sign in.Card.Ways in.Loading.Slow": soft,
    "Sign in.Card.Ways in.What to do": soft,
  }),
});
