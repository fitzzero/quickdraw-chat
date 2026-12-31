// What stands around every page: the sidebar, the bar, and what opens over them. A page has it by
// borrowing these parts, on a desk as on a phone. They're no drawing by themselves (frame-drawing.ts): whatever a page
// imports has to be ready before anybody can press something, and that would be one more.
import {
  box,
  button,
  column,
  link,
  picture,
  row,
  same,
  screen,
  text,
  title,
} from "@fitzzero/quickdraw-ui/draw";

export const frame = {
  Frame: screen.row.wide(1280).high(800)({
    Sidebar: column.wide(280)({
      Head: row.high(64)({
        Logo: picture.wide(32).high(32),
        App: text("quickdraw").example.rest,
      }),
      Menu: column.rest.scrolls.onlyIn("with the pages")({
        Home: link("Home"),
        Chats: column.onlyIn("with chats")({
          Head: row({
            "All chats": link("Chats").rest,
            Fold: button.row.wide(44)({ Arrow: text("⌄").example.at("middle") }),
          }),
          Latest: column.states({
            filled: { Chat: link("Weekend trip").example.many },
            // As high as a chat, so nothing below it moves when that comes
            loading: {
              "Gray chat": row.many.high(44)({
                "Gray line": box.wide(160).high(20).at("left middle"),
              }),
            },
            failed: {
              Failed: column({
                Sorry: text("Couldn't load your chats"),
                Again: button("Try again").at("top left"),
              }),
            },
          }),
        }),
        // ── quickdraw-game:start ──
        Play: link("Game"),
        Scores: link("High Scores"),
        // ── quickdraw-game:end ──
        "Only here": column({
          Inputs: link("Inputs"),
          Boards: link("Boards"),
          Lab: link("Lab"),
        }),
        // Where the bar has no room for it
        Code: link("GitHub").onlyIn("with the code"),
      }),
      // In the place of the pages, for whoever looks after the app
      "Admin menu": column.rest.onlyIn("with the services")({
        Services: column.rest.scrolls({
          Service: link("Chats").example.many,
          "Gray service": row.many.high(44).onlyIn("loading")({
            "Gray word": box.wide(140).high(20).at("left middle"),
          }),
        }),
        "Below them": column({ "Back to App": link("Back to App") }),
      }),
      // On a phone, the bar has no room for their button
      Looks: column.onlyIn("with the looks")({
        "Some looks": row.many({ "One look": button("Bones").example.many }),
      }),
      User: column.states({
        "signed in": {
          Me: button.row({
            Face: picture.wide(36).high(36),
            Called: column.rest({
              Name: text("Ada Moss").example,
              Email: text("ada@example.com").example,
            }),
          }),
        },
        "signed out": { "Sign In": link("Sign In") },
        // As high as the row with a name, so nothing blinks from one to the other
        connecting: { "Gray me": box.high(54) },
        // And this as well, or whatever stands right above it would move
        slow: { Slow: text("Warming up the server… (demo budget ☕)").high(54) },
        "too old": {
          Old: text("There's a new version of this page."),
          "Load again": button("Load again"),
        },
      }),
    }),
    Page: column.rest({
      Header: row.high(64)({
        Where: row.rest({
          Here: button.row.high(44).at("left middle").onlyIn("on a page")({
            Title: text("High Scores").example,
            More: text("⌄"),
          }),
          // quickdraw-ui, to go with a later version: it goes on in the next line where there's no
          // room, and with `linesUpTo(2)` it will end in "…"
          "This chat": title("Weekend trip").example.rest.onlyIn("in a chat"),
          "Gray name": box.wide(140).high(20).at("left middle").onlyIn("in some chat"),
        }),
        Look: button.row.high(44).at("right middle")({
          Half: text("◐").at("middle"),
          // As wide as the longest name, so nothing beside it moves
          "Its name": text("Quickdraw").example.wide(96).onlyIn("with its name"),
        }),
        Standard: button.row
          .high(44)
          .at("right middle")
          .states({
            "in words": { Words: text("Standard app").at("middle") },
            // In a narrow window, the name of a chat needs the room more
            "as a sign": { Swap: text("⇄").at("middle") },
          }),
        Code: link("GitHub").onlyIn("with room"),
        // Where a window has no room for them beside the page
        Details: button.row.wide(44).high(44).at("right middle").onlyIn("with details")({
          About: text("ⓘ").at("middle"),
        }),
      }),
      Main: box.rest,
    }),
    "User menu": column.over("Frame").above("Frame.Sidebar.User.Me")({
      Admin: link("Admin").onlyIn("admin"),
      Profile: link("Profile"),
      Account: link("Account"),
      "Sign Out": button("Sign Out"),
    }),
    "Page menu": column.wide(220).over("Frame").below("Frame.Page.Header.Where.Here")({
      "Other page": link("Game").example.many,
    }),
    "Look menu": column.wide(180).over("Frame").below("Frame.Page.Header.Look")({
      "Each look": button("Bones").example.many,
    }),
    "Lost connection": column.over("Frame").at("bottom middle")({
      Reconnecting: text("Reconnecting…"),
    }),
    Toast: column.over("Frame").at("bottom middle")({
      "What happened": text("Not signed out: the server took too long.").example,
    }),
  }),

  "Frame phone": screen.wide(390).high(844)({
    Header: row.high(64)({
      Open: button.row.wide(44).high(44).at("left middle")({ Lines: text("☰").at("middle") }),
      Logo: picture.wide(28).high(28).at("left middle"),
      Where: row.rest({
        Here: button.row.high(44).at("left middle").onlyIn("on a page")({
          Title: text("High Scores").example,
          More: text("⌄"),
        }),
        "This chat": title("Weekend trip").example.rest.onlyIn("in a chat"),
        "Gray name": box.wide(140).high(20).at("left middle").onlyIn("in some chat"),
      }),
      // On a small phone, a title leaves no room for the words
      Standard: button.row.wide(44).high(44).at("right middle")({ Swap: text("⇄").at("middle") }),
      Details: button.row.wide(44).high(44).at("right middle").onlyIn("with details")({
        About: text("ⓘ").at("middle"),
      }),
    }),
    Main: box.rest,
    Sidebar: same("Frame.Sidebar").over("Frame phone").at("left"),
    "Page menu": same("Frame.Page menu").below("Frame phone.Header.Where.Here"),
  }),
};
