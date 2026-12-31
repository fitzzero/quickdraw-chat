import {
  box,
  button,
  choice,
  column,
  drawing,
  field,
  row,
  same,
  screen,
  text,
  title,
  toggle,
} from "@fitzzero/quickdraw-ui/draw";
import { frame } from "./frame-parts";

export default drawing({
  ...frame,

  "Every input": screen.row.wide(1280).high(800)({
    Sidebar: same("Frame.Sidebar"),
    Page: column.rest({
      Header: same("Frame.Page.Header"),
      Main: column.rest({
        // It doesn't scroll with the rest, so one sees it from each input
        "How it stands": row
          .wide(600)
          .high(28)
          .at("top middle")
          .states({
            saving: { Saving: text("Saving…") },
            saved: { Saved: text("Saved") },
            waiting: { Waiting: text("No connection. What you change waits here.") },
          }),
        All: column.rest.scrolls({
          Top: column.wide(600).at("top middle")({
            "Every input": title("Every input"),
            "What it's for": text(
              "Open this page in two windows, and change something in one of them.",
            ),
          }),
          Mine: column
            .wide(600)
            .at("top middle")
            .states({
              there: {
                Singles: column({
                  "By themselves": title("Each one saves by itself"),
                  Naming: column({
                    "Name label": text("Your name").for("Name"),
                    Name: field("Ada Moss"),
                    "Name mistake": text("What are you called?").for("Name").onlyIn("wrong"),
                  }),
                  Telling: column({
                    "About label": text("About you").for("About"),
                    About: field("Whatever others would like to know").linesUpTo(5),
                    "About mistake": text("Five hundred letters at most")
                      .for("About")
                      .onlyIn("wrong"),
                  }),
                  Writing: column({
                    "Email label": text("E-mail address, optional").for("Email"),
                    Email: field("ada@example.com").takes("email"),
                    "Email mistake": text("That's no e-mail address").for("Email").onlyIn("wrong"),
                  }),
                  Sitting: column({
                    "Seats label": text("Seats").for("Seats"),
                    "How many": row({
                      "One seat less": button("−").wide(48),
                      Seats: field("How many?").wide(96).takes("number"),
                      "One seat more": button("+").wide(48),
                    }),
                    "Seats mistake": text("Nine at most").for("Seats").onlyIn("wrong"),
                  }),
                  Wearing: column({
                    "Size label": text("Shirt size").for("Size"),
                    Size: choice("Choose a size"),
                    "Size mistake": text("None of these is left").for("Size").onlyIn("wrong"),
                  }),
                  Packing: column({
                    Packed: toggle("I have packed"),
                    "Packed mistake": text("Something went wrong. Try again.")
                      .for("Packed")
                      .onlyIn("wrong"),
                  }),
                }),
                Days: column({
                  "Two together": title("Two that wait for a button"),
                  Beginning: column({
                    "From label": text("From").for("From"),
                    From: field("2027-03-12"),
                    "From mistake": text("Write it as 2027-03-12").for("From").onlyIn("wrong"),
                  }),
                  Ending: column({
                    "Until label": text("Until").for("Until"),
                    Until: field("2027-03-14"),
                    "Until mistake": text("That's before it begins").for("Until").onlyIn("wrong"),
                  }),
                  "Why not": text("The server took too long. Try again.").example.onlyIn(
                    "not saved",
                  ),
                  Both: row({ Save: button("Save"), "Take back": button("Take back") }),
                }),
                Lock: toggle("Nobody may change them"),
              },
              loading: {
                "Gray inputs": box.high(440),
                // Below that, so nothing moves when it comes
                Slow: text("Warming up the server… (demo budget ☕)")
                  .at("top middle")
                  .onlyIn("slow"),
              },
              failed: {
                Failed: column({
                  "Couldn't load them": title("Couldn't load them"),
                  Why: text("The server took too long. Try again.").example.at("top middle"),
                  "Try again": button("Try again").at("top middle"),
                }),
              },
            }),
        }),
      }),
    }),
    "User menu": same("Frame.User menu"),
    "Page menu": same("Frame.Page menu"),
    "Look menu": same("Frame.Look menu"),
    "Lost connection": same("Frame.Lost connection"),
    Toast: same("Frame.Toast"),
  }),

  "Every input phone": screen.wide(390).high(844)({
    Header: same("Frame phone.Header"),
    Main: same("Every input.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("Every input phone").at("left"),
    "User menu": same("Frame.User menu"),
    "Page menu": same("Frame phone.Page menu"),
    "Lost connection": same("Frame.Lost connection"),
    Toast: same("Frame.Toast"),
  }),
});
