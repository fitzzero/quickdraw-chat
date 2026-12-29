// The boxes of the page where one signs in: how large they are, and what for.
import { APART, inTheMiddle, lookOf, pageTitle, small, wrongWords } from "../looks/look";
import Drawing from "./signin-drawing";

const hint = { middle: true, words: small, job: "soft" } as const;

export const look = lookOf(Drawing, undefined, {
  "Sign in.Card": { pad: 32, gap: 16, round: 24, job: "card" },
  "Sign in.Card.Welcome": { ...pageTitle, ...inTheMiddle },
  "Sign in.Card.For what": { job: "soft" },
  "Sign in.Card.Mistake": wrongWords,
  "Sign in.Card.Ways in": { gap: 12 },
  "Sign in.Card.Ways in.Ways": { gap: APART },
  "Sign in.Card.Ways in.Ways.Or": hint,
  "Sign in.Card.Ways in.Ways.Hint": hint,
  "Sign in.Card.Ways in.Loading": { gap: APART },
  "Sign in.Card.Ways in.Loading.Gray button": { round: 12, job: "gray" },
  "Sign in.Card.Ways in.Loading.Slow": hint,
  "Sign in.Card.Ways in.Why": wrongWords,
  "Sign in.Card.Ways in.No way to sign in yet": inTheMiddle,
  "Sign in.Card.Ways in.What to do": { middle: true, job: "soft" },
});
