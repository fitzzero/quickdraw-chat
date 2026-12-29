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
        Board: row.many({
          Open: link.column.rest({
            Name: text("The lamp shop").example,
            About: text("With Ada and Ben, an hour ago").example,
          }),
          More: button.row.wide(44).to("Goodbye", "opens")({
            Dots: text("⋯").at("middle"),
          }),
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
    Standard: button("Standard app").at("right"),
    "New board": column.wide(300).over("Boards").at("middle")({
      Title: field("Title"),
      Create: button("Create"),
      Wrong: text("It wasn't made. Try again.").onlyIn("wrong"),
    }),
    Goodbye: column.wide(300).over("Boards").at("middle")({
      Question: title("Delete “The lamp shop”?").example,
      Forever: text("Nobody can bring it back.").onlyIn("mine"),
      Others: text("Ada and Ben lose it, too.").example.onlyIn("with others"),
      Owner: text("Ada can let you in again.").example.onlyIn("somebody else's"),
      Delete: button("Delete").onlyIn("mine"),
      Keep: button("Keep it").onlyIn("mine"),
      Leave: button("Leave").onlyIn("somebody else's"),
      Stay: button("Stay").onlyIn("somebody else's"),
      Failed: text("That didn't work. Try again.").onlyIn("wrong"),
    }),
  }),
});
