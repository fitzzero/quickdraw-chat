import {
  button,
  column,
  drawing,
  field,
  link,
  row,
  screen,
  text,
  title,
} from "@fitzzero/quickdraw-ui/draw";

export default drawing({
  Boards: screen.wide(390).high(844)({
    Head: row.high(56)({
      Home: link("Home"),
      Heading: title("Boards").rest,
      New: button("New").to("New board", "opens"),
    }),
    List: column.rest.scrolls.states({
      there: {
        Board: link.column.many({
          Name: text,
          About: text,
        }),
      },
      more: {
        Older: button("Older boards"),
      },
      empty: {
        Nothing: text("No boards yet. Make one, and draw.").at("middle"),
      },
      connecting: {
        Wait: text("Connecting…").at("middle"),
      },
      "signed out": {
        Out: text("You are signed out.").at("middle"),
        "Sign in": button("Sign in").at("middle"),
      },
      failed: {
        Sorry: text("Your boards didn't load.").at("middle"),
        Again: button("Try again").at("middle"),
      },
    }),
    Standard: link("Standard app").at("right"),
    "New board": column.wide(300).over("Boards").at("middle")({
      Title: field("Title"),
      Create: button("Create"),
      Wrong: text("It wasn't made. Try again.").onlyIn("wrong"),
    }),
  }),
});
