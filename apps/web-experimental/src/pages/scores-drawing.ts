import {
  box,
  button,
  column,
  drawing,
  picture,
  row,
  same,
  screen,
  text,
  title,
} from "@fitzzero/quickdraw-ui/draw";
import { frame } from "./frame-drawing";

export default drawing({
  ...frame,

  "High Scores": screen.row.wide(1280).high(800)({
    Sidebar: same("Frame.Sidebar"),
    Page: column.rest({
      Header: same("Frame.Page.Header"),
      Main: column.rest.scrolls({
        Title: row.wide(640).at("top middle")({
          Cup: text("🏆"),
          "High Scores": title("High Scores").rest,
        }),
        Best: column
          .wide(640)
          .at("top middle")
          .states({
            there: {
              Heads: row({
                Number: text("#").wide(40),
                Player: text("Player").rest,
                Longest: row.wide(48)({ Best: text("Best").at("right") }),
              }),
              Runs: column.states({
                filled: {
                  Run: row.many({
                    Place: column.wide(40).states({
                      "one of many": { Rank: text("4").example.at("middle") },
                      first: { First: text("1").wide(34).high(34).at("middle") },
                      second: { Second: text("2").wide(34).high(34).at("middle") },
                      third: { Third: text("3").wide(34).high(34).at("middle") },
                    }),
                    Face: picture.wide(32).high(32),
                    Name: text("Ada Moss").example.rest,
                    Guest: text("Guest").at("right middle").onlyIn("guest"),
                    You: text("You").at("right middle").onlyIn("you"),
                    Longest: row.wide(48)({ Length: text("128").example.at("right") }),
                  }),
                },
                loading: {
                  Loading: column({
                    "Gray row": box.many.high(44),
                    Slow: text("Warming up the server… (demo budget ☕)")
                      .at("top middle")
                      .onlyIn("slow"),
                  }),
                },
                empty: { Nobody: text("No scores yet — go play!").at("top middle") },
              }),
            },
            failed: {
              Failed: column({
                "Couldn't load the high scores": title("Couldn't load the high scores").at(
                  "top middle",
                ),
                Why: text("The server took too long. Try again.").example.at("top middle"),
                "Try again": button("Try again").at("top middle"),
              }),
            },
          }),
      }),
    }),
    "User menu": same("Frame.User menu").over("High Scores"),
    "Page menu": same("Frame.Page menu").over("High Scores"),
    "Lost connection": same("Frame.Lost connection").over("High Scores").at("bottom middle"),
    Toast: same("Frame.Toast").over("High Scores").at("bottom middle"),
  }),

  "High Scores phone": screen.wide(390).high(844)({
    Header: same("Frame phone.Header"),
    Main: same("High Scores.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("High Scores phone").at("left"),
    "User menu": same("Frame.User menu").over("High Scores phone"),
    "Page menu": same("Frame phone.Page menu").over("High Scores phone"),
    "Lost connection": same("Frame.Lost connection").over("High Scores phone").at("bottom middle"),
    Toast: same("Frame.Toast").over("High Scores phone").at("bottom middle"),
  }),
});
