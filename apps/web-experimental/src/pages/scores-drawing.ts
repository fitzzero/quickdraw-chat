import {
  box,
  button,
  column,
  drawing,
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
      Bar: same("Frame.Page.Bar"),
      Main: column.rest.scrolls({
        Title: row.wide(640).at("top middle")({
          Cup: text("🏆"),
          "High Scores": title("High Scores").rest,
          Slow: text("Warming up the server… (demo budget ☕)").onlyIn("slow"),
        }),
        Best: column
          .wide(640)
          .at("top middle")
          .states({
            there: {
              Heads: row({
                Number: text("#").wide(64),
                Player: text("Player").rest,
                Longest: row.wide(56)({ Best: text("Best").at("right") }),
              }),
              Runs: column.states({
                filled: {
                  Run: row.many({
                    Rank: text("1").example.wide(64),
                    Face: column.wide(32).high(32)({ Letter: text("A").example.at("middle") }),
                    Name: text("Ada Moss").example.rest,
                    Guest: text("Guest").onlyIn("guest"),
                    You: text("You").onlyIn("you"),
                    Longest: row.wide(56)({ Length: text("128").example.at("right") }),
                  }),
                },
                loading: { "Gray row": box.many.high(44) },
                empty: { Nobody: text("No scores yet — go play!").at("top middle") },
              }),
            },
            failed: {
              "Couldn't load the high scores": title("Couldn't load the high scores"),
              Why: text("The server took too long. Try again.").example,
              "Try again": button("Try again"),
            },
          }),
      }),
    }),
    "User menu": same("Frame.User menu").over("High Scores").at("bottom left"),
    "Page menu": same("Frame.Page menu").over("High Scores.Page.Main").at("top left"),
    "Lost connection": same("Frame.Lost connection").over("High Scores").at("bottom middle"),
    Toast: same("Frame.Toast").over("High Scores").at("bottom middle"),
  }),

  "High Scores phone": screen.wide(390).high(844)({
    Bar: same("Frame phone.Bar"),
    Main: same("High Scores.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("High Scores phone").at("left"),
    "User menu": same("Frame.User menu").over("High Scores phone").at("bottom left"),
    "Page menu": same("Frame.Page menu").over("High Scores phone.Main").at("top left"),
    "Lost connection": same("Frame.Lost connection").over("High Scores phone").at("bottom middle"),
    Toast: same("Frame.Toast").over("High Scores phone").at("bottom middle"),
  }),
});
