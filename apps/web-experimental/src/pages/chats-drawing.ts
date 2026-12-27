import {
  box,
  button,
  column,
  drawing,
  field,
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

  "Your chats": screen.row.wide(1280).high(800)({
    Sidebar: same("Frame.Sidebar"),
    Page: column.rest({
      Bar: same("Frame.Page.Bar"),
      Main: column.rest.scrolls({
        Top: row.wide(800).at("top middle")({
          "Your Chats": title("Your Chats").rest,
          "New Chat": button("New Chat"),
        }),
        All: column
          .wide(800)
          .at("top middle")
          .states({
            filled: {
              "Your chat": link.column.many({
                "Chat title": text("Weekend trip").example,
                About: text("3 members · Last message 12/26/2026").example,
              }),
            },
            loading: {
              Loading: column({
                "Gray row": box.many.high(66),
                Slow: text("Warming up the server… (demo budget ☕)")
                  .at("top middle")
                  .onlyIn("slow"),
              }),
            },
            empty: {
              Empty: column({
                "Nothing yet": text("You don't have any chats yet.").at("top middle"),
                "Create Your First Chat": button("Create Your First Chat").at("top middle"),
              }),
            },
            failed: {
              Failed: column({
                "Couldn't load your chats": title("Couldn't load your chats").at("top middle"),
                Why: text("The server took too long. Try again.").example.at("top middle"),
                "Try again": button("Try again").at("top middle"),
              }),
            },
          }),
      }),
    }),
    "User menu": same("Frame.User menu").over("Your chats").at("bottom left"),
    "Page menu": same("Frame.Page menu").over("Your chats.Page.Main").at("top left"),
    "Lost connection": same("Frame.Lost connection").over("Your chats").at("bottom middle"),
    Toast: same("Frame.Toast").over("Your chats").at("bottom middle"),
    "Name the chat": column.wide(444).over("Your chats").at("middle")({
      Ask: column({
        "Create New Chat": title("Create New Chat"),
        "Chat Title": field("Chat Title"),
        "Why not": text("Something went wrong. Try again.").example.onlyIn("refused"),
        Both: row.at("right")({
          Cancel: button("Cancel"),
          Create: button("Create"),
        }),
      }),
    }),
  }),

  "Your chats phone": screen.wide(390).high(844)({
    Bar: same("Frame phone.Bar"),
    Main: same("Your chats.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("Your chats phone").at("left"),
    "User menu": same("Frame.User menu").over("Your chats phone").at("bottom left"),
    "Page menu": same("Frame.Page menu").over("Your chats phone.Main").at("top left"),
    "Lost connection": same("Frame.Lost connection").over("Your chats phone").at("bottom middle"),
    Toast: same("Frame.Toast").over("Your chats phone").at("bottom middle"),
    "Name the chat": same("Your chats.Name the chat")
      .wide(382)
      .over("Your chats phone")
      .at("middle"),
  }),
});
