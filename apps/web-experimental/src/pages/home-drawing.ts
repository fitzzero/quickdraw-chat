import {
  box,
  button,
  column,
  drawing,
  link,
  picture,
  row,
  same,
  screen,
  text,
  title,
} from "@fitzzero/quickdraw-ui/draw";
import { frame } from "./frame-parts";

export default drawing({
  ...frame,

  // It stands free: nothing of the frame is around it, and its own bar lies over it
  Home: screen.wide(1280).high(800)({
    Main: column.rest.scrolls({
      "First screen": row({
        // quickdraw-ui, to go with a later version: no box can say how much of the window it takes at least. So this one is
        // that high (home-look.ts), and one sees nothing of it
        "So high": box.wide(2),
        Around: column.rest({
          Pitch: column.wide(640).at("middle")({
            // 264 of that are the tree itself, and 204 on a phone. All around it, there's room for its light and its shadow
            Tree: picture.wide(364).high(318).at("top middle").onlyIn("on a desk"),
            "Small tree": picture.wide(290).high(246).at("top middle").onlyIn("on a phone"),
            "Large logo": picture.wide(96).high(96).at("top middle").onlyIn("with a logo"),
            Name: title("quickdraw").example,
            Tagline: text("The realtime fullstack starter for quickdraw-core").example,
            Subtitle: text("Typed realtime services, access policies on every row, and a full auth")
              .example,
            Ways: row.at("top middle")({
              // ── quickdraw-game:start ──
              "Play the demo": link("Play the demo").example,
              // ── quickdraw-game:end ──
              "View on GitHub": link("View on GitHub").example,
            }),
            "Built with": column.at("top middle")({
              Parts: row.many.at("top middle")({ Part: text("Bun").example.many }),
            }),
          }),
        }),
      }),
      // The cards are 1,156 wide together, and the terminal is 852. The rest is room at their sides. So three cards have 376
      // each, on whole pixels. Between two, their words would look a bit different once the engine draws them
      "What you get": column.wide(1180).at("top middle")({
        Over: text("What you get").example,
        Promise: title("Everything wired, nothing hidden").example,
        // So wide that three have room beside each other at most
        Shelf: row.wraps({
          Feature: button.column.wide(280).rest.many({
            Sign: text("⚡").example,
            "Feature title": text("Typed realtime services").example,
            Short: text("Methods, live rows and live lists over Socket.IO").example,
            "View the code": text("View the code").example.at("bottom"),
          }),
        }),
      }),
      "Quick start": column.wide(876).at("top middle")({
        "Over it": text("Quick start").example,
        "In four commands": title("Zero to realtime in four commands").example,
        Terminal: row.scrolls({
          All: column({
            Command: row.many({ Prompt: text("$"), Types: text("bun run dev").example }),
            // ── quickdraw-template:start ──
            Then: text("# then make it yours — one script renames everything:").example,
            Fork: row({
              "Another prompt": text("$"),
              "Fork command": text("./scripts/init-fork.sh my-app --scope @my").example,
            }),
            // ── quickdraw-template:end ──
          }),
        }),
        Links: row.at("top middle")({
          Source: link("GitHub").example,
          Core: link("quickdraw-core on npm").example,
        }),
        License: text("MIT licensed. Fork it and go.").example.at("top middle"),
      }),
    }),
    // ── quickdraw-game:start ──
    Above: picture.over("Home"),
    // ── quickdraw-game:end ──
    // quickdraw-ui, to go with a later version: what lies on top is no `<header>`, and Tab comes to it after the page
    Bar: row.high(56).over("Home").at("top")({
      Brand: link.row({ Logo: picture.wide(28).high(28), App: text("quickdraw").example }),
      Menu: row.rest({
        Start: link("Home"),
        Chats: link("Chats").onlyIn("with chats"),
        // ── quickdraw-game:start ──
        Play: link("Game"),
        Scores: link("High Scores"),
        // ── quickdraw-game:end ──
        Boards: link("Boards"),
      }),
      User: row.states({
        "signed in": { Me: button.row({ Face: picture.wide(36).high(36) }) },
        "signed out": { "Sign In": link("Sign In") },
        // Whatever comes in its place, nothing beside it moves
        connecting: { "Gray me": box.wide(76).high(36).at("left middle") },
        slow: { Slow: text("Warming up the server… (demo budget ☕)").wide(160) },
        "too old": {
          Old: text("There's a new version of this page.").wide(140),
          "Load again": button("Load again"),
        },
      }),
      Standard: button.row.wide(44).high(44)({ Swap: text("⇄").at("middle") }),
      Code: link("GitHub"),
    }),
    Looks: row.over("Home").at("bottom middle")({
      All: row({ "Each look": button("Bones").example.many }),
    }),
    "User menu": same("Frame.User menu").below("Home.Bar.User.Me").at("right"),
    "Lost connection": same("Frame.Lost connection").above("Home.Looks").at("middle"),
    Toast: same("Frame.Toast").above("Home.Looks").at("middle"),
    "One feature": column.wide(884).over("Home").at("middle")({
      Story: column.scrolls({
        Head: row({
          "Its sign": text("⚡").example,
          "Its title": title("Typed realtime services").example.rest,
        }),
        "Its story": text("A contract declares each method once.").example,
        Code: row.scrolls({
          Lines: column({
            Line: row.many.high(20)({
              Piece: row.many.states({
                plain: { Plain: text("chat").example },
                comment: { Comment: text("// The contract").example },
                string: { String: text('"byChat"').example },
                keyword: { Keyword: text("const").example },
                number: { Number: text("40").example },
                type: { Type: text("Chat").example },
                fn: { Fn: text("mutation").example },
              }),
            }),
          }),
        }),
        "Where it is": text("apps/api/src/services/chat/index.ts").example,
        Both: row.at("right")({
          Close: button("Close"),
          "View source": link("View source on GitHub").example,
        }),
      }),
    }),
  }),

  "Home phone": screen.wide(390).high(844)({
    Main: same("Home.Main"),
    // ── quickdraw-game:start ──
    Above: same("Home.Above").over("Home phone"),
    // ── quickdraw-game:end ──
    // Before the sidebar, so that lies over both of them
    Bar: row.high(56).over("Home phone").at("top")({
      Open: same("Frame phone.Header.Open"),
      Brand: same("Home.Bar.Brand"),
      Standard: same("Home.Bar.Standard").at("right middle"),
    }),
    Looks: column.over("Home phone").at("bottom")({
      All: row.at("top middle").scrolls({ "Each look": button("Bones").example.many }),
      "Below them": box.high(12),
    }),
    Sidebar: same("Frame.Sidebar").over("Home phone").at("left"),
    "User menu": same("Frame.User menu"),
    "Lost connection": same("Frame.Lost connection").above("Home phone.Looks").at("middle"),
    Toast: same("Frame.Toast").above("Home phone.Looks").at("middle"),
    "One feature": same("Home.One feature"),
  }),
});
