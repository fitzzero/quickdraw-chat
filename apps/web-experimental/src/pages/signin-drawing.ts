import {
  box,
  button,
  column,
  drawing,
  same,
  screen,
  text,
  title,
} from "@fitzzero/quickdraw-ui/draw";

export default drawing({
  "Sign in": screen.wide(1280).high(800)({
    Card: column.wide(400).at("middle")({
      Welcome: title("Welcome").at("top middle"),
      "For what": text("Sign in to Quickdraw").example.at("top middle"),
      Mistake: text("Authentication was cancelled").example.onlyIn("after a mistake"),
      "Ways in": column.states({
        there: {
          Ways: column({
            "Way in": button("Continue with Google").example.many,
            Or: text("or").at("top middle").onlyIn("both"),
            "Continue as demo user": button("Continue as demo user").onlyIn("demo"),
            Hint: text("Development only — sign in as a seeded demo account")
              .at("top middle")
              .onlyIn("demo"),
          }),
        },
        loading: {
          Loading: column({
            "Gray button": box.many.high(48),
            Slow: text("Warming up the server… (demo budget ☕)").at("top middle").onlyIn("slow"),
          }),
        },
        "no answer": {
          Why: text("Couldn't reach the server to load the ways to sign in."),
          "Try again": button("Try again"),
        },
        none: {
          "No way to sign in yet": title("No way to sign in yet"),
          "What to do": text(
            "This server has no sign-in provider configured. Whoever runs it can turn on Google or Discord sign-in.",
          ),
        },
      }),
    }),
  }),

  "Sign in phone": screen.wide(390).high(844)({
    Card: same("Sign in.Card"),
  }),
});
