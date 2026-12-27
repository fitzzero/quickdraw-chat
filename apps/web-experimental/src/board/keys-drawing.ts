import {
  button,
  column,
  drawing,
  field,
  row,
  screen,
  text,
  title,
} from "@fitzzero/quickdraw-ui/draw";

export default drawing({
  Agents: screen.wide(390).high(844)({
    Head: row.high(56)({
      Heading: title("Agents").rest,
      Close: button("Close"),
    }),
    About: text("A key opens your boards to an agent on another machine, and nothing else."),
    New: row({
      Name: field("Where does it run?").rest,
      Make: button("Make a key"),
    }),
    Wrong: text("There is a key with that name already.").example.onlyIn("wrong"),
    List: column.rest.scrolls.states({
      there: {
        Key: row.many({
          Column: column.rest({
            Called: text("My laptop").example,
            About: text("Last used an hour ago").example,
          }),
          "Take back": button("Take back"),
        }),
      },
      empty: {
        Nothing: text("No agent has a key yet.").at("middle"),
      },
      connecting: {
        Wait: text("Connecting…").at("middle"),
      },
      failed: {
        Sorry: text("Your keys didn't load.").at("middle"),
      },
    }),
    "New key": column.wide(330).over("Agents").at("middle")({
      Once: text(
        "Put these two lines into .env.local where your agent runs. You see them only now.",
      ),
      Lines: text("BOARD_ADDRESS=…\nBOARD_KEY=…").example,
      Copy: button("Copy").example,
      Done: button("Done"),
    }),
  }),
});
