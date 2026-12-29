import {
  box,
  button,
  column,
  drawing,
  link,
  row,
  same,
  screen,
  text,
  title,
} from "@fitzzero/quickdraw-ui/draw";
import { frame } from "./frame-drawing";

export default drawing({
  ...frame,

  "Admin home": screen.row.wide(1280).high(800)({
    Sidebar: same("Frame.Sidebar"),
    Page: column.rest({
      Header: same("Frame.Page.Header"),
      Main: column.rest.scrolls.states({
        allowed: {
          Top: column.wide(1040).at("top middle")({
            "Admin Dashboard": title("Admin Dashboard"),
            "What it's for": text("Manage your application services and data."),
          }),
          All: column
            .wide(1040)
            .at("top middle")
            .states({
              filled: {
                Shelf: row.many({
                  // The last cards are as wide as all others
                  Place: column.many.rest({
                    Card: link.column.rest.onlyIn("taken")({
                      Sign: text("📇").at("top middle"),
                      "Service name": text("Chats").example.at("top middle"),
                      "Manage entries": text("Manage entries").at("top middle"),
                    }),
                  }),
                }),
              },
              loading: {
                Loading: column({
                  // As high as a card, so nothing moves when those come
                  "Gray shelf": row.many({ "Gray card": box.many.rest.high(134) }),
                  Slow: text("Warming up the server… (demo budget ☕)")
                    .at("top middle")
                    .onlyIn("slow"),
                }),
              },
              failed: {
                Failed: column({
                  "Couldn't load the services": title("Couldn't load the services"),
                  Why: text("The server took too long. Try again.").example.at("top middle"),
                  "Try again": button("Try again").at("top middle"),
                }),
              },
            }),
        },
        denied: {
          Denied: column.wide(400).at("middle")({
            Stop: text("🚫").at("top middle"),
            "Access Denied": title("Access Denied"),
            Sorry: text("You don't have permission to access this resource").at("top middle"),
            "Go Home": link("Go Home").at("top middle"),
          }),
        },
      }),
    }),
    "User menu": same("Frame.User menu"),
    "Page menu": same("Frame.Page menu"),
    "Look menu": same("Frame.Look menu"),
    "Lost connection": same("Frame.Lost connection"),
    Toast: same("Frame.Toast"),
  }),

  "Admin home phone": screen.wide(390).high(844)({
    Header: same("Frame phone.Header"),
    Main: same("Admin home.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("Admin home phone").at("left"),
    "User menu": same("Frame.User menu"),
    "Page menu": same("Frame phone.Page menu"),
    "Lost connection": same("Frame.Lost connection"),
    Toast: same("Frame.Toast"),
  }),
});
