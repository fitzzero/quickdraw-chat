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

  "One chat": screen.row.wide(1280).high(800)({
    Sidebar: same("Frame.Sidebar"),
    Page: column.rest({
      Bar: same("Frame.Page.Bar"),
      Main: column.rest.states({
        open: {
          Messages: column.rest.scrolls({
            Talk: column
              .wide(800)
              .at("top middle")
              .states({
                filled: {
                  "Load older messages": button("Load older messages")
                    .at("top middle")
                    .onlyIn("older"),
                  Message: column.many.states({
                    theirs: {
                      Theirs: row({
                        Face: column.wide(36).high(36)({ Letter: text("B").example.at("middle") }),
                        Beside: column.rest({
                          Bubble: column.at("top left")({
                            Who: text("Ben Okafor").example,
                            "What they wrote": text("Who's in for Saturday?").example,
                            When: text("5:37 PM").example,
                          }),
                        }),
                      }),
                    },
                    mine: {
                      Mine: row({
                        Beside: column.rest({
                          Bubble: column.at("top right")({
                            "My name": text("Ada Moss").example,
                            "What I wrote": text("I'll come by at three.").example,
                            "When it went": text("5:41 PM").example,
                          }),
                        }),
                        Face: column.wide(36).high(36)({ Letter: text("A").example.at("middle") }),
                      }),
                    },
                    refused: {
                      Refused: column.at("top right")({
                        "What didn't go": text("See you on Saturday").example,
                        "Why not": text("Not sent: Too many requests.").example,
                        Then: row.at("right")({
                          Retry: button("Retry"),
                          Dismiss: button("Dismiss"),
                        }),
                      }),
                    },
                  }),
                },
                loading: {
                  Loading: column({
                    "Gray theirs": box.wide(300).high(84).at("top left"),
                    "Gray mine": box.wide(220).high(84).at("top right"),
                    "Gray theirs too": box.wide(260).high(106).at("top left"),
                  }),
                },
                empty: {
                  "No messages yet": text("No messages yet. Start the conversation!").at(
                    "top middle",
                  ),
                },
              }),
          }),
          Write: row.wide(800).at("top middle")({
            Draft: field("Type a message...").rest,
            Send: button.row.wide(48).high(48)({ Arrow: text("➤").at("middle") }),
          }),
        },
        closed: {
          Closed: column.wide(400).at("middle")({
            "Chat unavailable": title("Chat unavailable").at("top middle").onlyIn("not mine"),
            Either: text("This chat was deleted, or you are not a member of it")
              .at("top middle")
              .onlyIn("not mine"),
            "Not Found": title("Not Found").at("top middle").onlyIn("deleted"),
            Gone: text("Chat not found").at("top middle").onlyIn("deleted"),
            "Back to Chats": link("Back to Chats").at("top middle"),
          }),
        },
        failed: {
          Failed: column.wide(400).at("middle")({
            "Couldn't load this chat": title("Couldn't load this chat").at("top middle"),
            Why: text("The server took too long. Try again.").example.at("top middle"),
            "Try again": button("Try again").at("top middle"),
          }),
        },
      }),
    }),
    "User menu": same("Frame.User menu").over("One chat").at("bottom left"),
    "Page menu": same("Frame.Page menu").over("One chat.Page.Main").at("top left"),
    "Lost connection": same("Frame.Lost connection").over("One chat").at("bottom middle"),
    Toast: same("Frame.Toast").over("One chat").at("bottom middle"),
  }),

  "One chat phone": screen.wide(390).high(844)({
    Bar: same("Frame phone.Bar"),
    Main: same("One chat.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("One chat phone").at("left"),
    "User menu": same("Frame.User menu").over("One chat phone").at("bottom left"),
    "Page menu": same("Frame.Page menu").over("One chat phone.Main").at("top left"),
    "Lost connection": same("Frame.Lost connection").over("One chat phone").at("bottom middle"),
    Toast: same("Frame.Toast").over("One chat phone").at("bottom middle"),
  }),
});
