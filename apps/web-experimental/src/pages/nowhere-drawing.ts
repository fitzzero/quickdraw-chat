import { column, drawing, link, same, screen, text, title } from "@fitzzero/quickdraw-ui/draw";
import { frame } from "./frame-drawing";

export default drawing({
  ...frame,

  "Not Found": screen.row.wide(1280).high(800)({
    Sidebar: same("Frame.Sidebar"),
    Page: column.rest({
      Bar: same("Frame.Page.Bar"),
      Main: column.rest({
        Nothing: column
          .wide(400)
          .at("middle")
          .states({
            nowhere: {
              Magnifier: text("🔍").at("top middle"),
              "Not Found": title("Not Found").at("top middle"),
              Sorry: text("The page you're looking for doesn't exist").at("top middle"),
              "Go Home": link("Go Home").at("top middle"),
            },
            "not yet": {
              "Not yet": title("This page isn't here yet.").at("top middle"),
              There: link("Open it in the standard app").at("top middle"),
            },
          }),
      }),
    }),
    "User menu": same("Frame.User menu").over("Not Found").at("bottom left"),
    "Page menu": same("Frame.Page menu").over("Not Found.Page.Main").at("top left"),
    "Lost connection": same("Frame.Lost connection").over("Not Found").at("bottom middle"),
    Toast: same("Frame.Toast").over("Not Found").at("bottom middle"),
  }),

  "Not Found phone": screen.wide(390).high(844)({
    Bar: same("Frame phone.Bar"),
    Main: same("Not Found.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("Not Found phone").at("left"),
    "User menu": same("Frame.User menu").over("Not Found phone").at("bottom left"),
    "Page menu": same("Frame.Page menu").over("Not Found phone.Main").at("top left"),
    "Lost connection": same("Frame.Lost connection").over("Not Found phone").at("bottom middle"),
    Toast: same("Frame.Toast").over("Not Found phone").at("bottom middle"),
  }),
});
