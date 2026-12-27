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
import { frame } from "./frame-drawing";

export default drawing({
  ...frame,

  Home: screen.row.wide(1280).high(800)({
    Sidebar: same("Frame.Sidebar"),
    Page: column.rest({
      Bar: same("Frame.Page.Bar"),
      Main: column.rest.scrolls({
        // As wide as the page, for the light behind it
        Top: column({
          Pitch: column.wide(640).at("top middle")({
            "Large logo": picture.wide(96).high(96).at("top middle"),
            Name: title("quickdraw").example.at("top middle"),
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
        "What you get": column.wide(1040).at("top middle")({
          Over: text("What you get").example,
          Promise: title("Everything wired, nothing hidden").example,
          Shelf: row.many({
            Feature: button.column.many.rest({
              Sign: text("⚡").example,
              "Feature title": text("Typed realtime services").example,
              Short: text("Methods, live rows and live lists over Socket.IO").example,
              "View the code": text("View the code").example.at("bottom"),
            }),
            // So that the last cards aren't wider than all others
            Gap: box.many.rest,
          }),
        }),
        "Quick start": column.wide(800).at("top middle")({
          "Over it": text("Quick start").example,
          "In four commands": title("Zero to realtime in four commands").example,
          Terminal: row.scrolls({
            All: column({
              Command: row.many({ Prompt: text("$"), Types: text("bun run dev").example }),
              Then: text("# then make it yours — one script renames everything:").example,
              Fork: row({
                "Another prompt": text("$"),
                "Fork command": text("./scripts/init-fork.sh my-app --scope @my").example,
              }),
            }),
          }),
          Links: row.at("top middle")({
            Source: link("GitHub").example,
            Core: link("quickdraw-core on npm").example,
          }),
          License: text("MIT licensed. Fork it and go.").example.at("top middle"),
        }),
      }),
    }),
    "User menu": same("Frame.User menu").over("Home").at("bottom left"),
    "Page menu": same("Frame.Page menu").over("Home.Page.Main").at("top left"),
    "Lost connection": same("Frame.Lost connection").over("Home").at("bottom middle"),
    Toast: same("Frame.Toast").over("Home").at("bottom middle"),
    // quickdraw-ui, to go with a later version: a dialog isn't cut to the window by itself. This one
    // has a height, which is, and so a long story scrolls in it. A short one leaves room below
    "One feature": column.wide(884).high(860).over("Home").at("middle")({
      Story: column.rest.scrolls({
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
        Both: row.at("bottom right")({
          Close: button("Close"),
          "View source": link("View source on GitHub").example,
        }),
      }),
    }),
  }),

  "Home phone": screen.wide(390).high(844)({
    Bar: same("Frame phone.Bar"),
    Main: same("Home.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("Home phone").at("left"),
    "User menu": same("Frame.User menu").over("Home phone").at("bottom left"),
    "Page menu": same("Frame.Page menu").over("Home phone.Main").at("top left"),
    "Lost connection": same("Frame.Lost connection").over("Home phone").at("bottom middle"),
    Toast: same("Frame.Toast").over("Home phone").at("bottom middle"),
    "One feature": same("Home.One feature").over("Home phone").at("middle"),
  }),
});
