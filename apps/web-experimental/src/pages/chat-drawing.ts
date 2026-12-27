import {
  box,
  button,
  column,
  drawing,
  field,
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

  "One chat": screen.row.wide(1280).high(800)({
    Sidebar: same("Frame.Sidebar"),
    Page: column.rest({
      Header: same("Frame.Page.Header"),
      Main: column.rest.states({
        open: {
          Messages: column.rest.scrollsFromTheEnd({
            Talk: column.wide(800).at("top middle")({
              "Load older messages": button("Load older messages").at("top middle").onlyIn("older"),
              // Messages of one run stand close together, and what begins a new one has more room above it
              Message: column.many.states({
                first: { Room: box.high(8) },
                theirs: {
                  Theirs: row.wide(604)({
                    Side: column.wide(36)({
                      Face: picture.wide(36).high(36).onlyIn("first"),
                    }),
                    Beside: column.rest({
                      Bubble: column.at("top left")({
                        Who: text("Ben Okafor").example.onlyIn("first"),
                        "What they wrote": text("Who's in for Saturday?").example,
                        When: text("5:37 PM").example,
                      }),
                    }),
                  }),
                },
                mine: {
                  Mine: row.wide(604).at("top right")({
                    Beside: column.rest({
                      Bubble: column.at("top right")({
                        "My name": text("Ada Moss").example.onlyIn("first"),
                        "What I wrote": text("I'll come by at three.").example,
                        "When it went": text("5:41 PM").example,
                      }),
                    }),
                    Side: column.wide(36)({
                      Face: picture.wide(36).high(36).onlyIn("first"),
                    }),
                  }),
                },
              }),
              // Only my own are ever on their way or refused, and they stand below all others. In
              // lists of their own, they cost the many messages above nothing
              Coming: column.many({
                Room: box.high(8).onlyIn("first"),
                "On its way": row.wide(604).at("top right")({
                  Beside: column.rest({
                    Bubble: column.at("top right")({
                      "My own name": text("Ada Moss").example.onlyIn("first"),
                      "What I'm sending": text("I'll come by at three.").example,
                      Sending: text("Sending…"),
                    }),
                  }),
                  Side: column.wide(36)({
                    Face: picture.wide(36).high(36).onlyIn("first"),
                  }),
                }),
              }),
              Refused: column.many({
                Room: box.high(8),
                "Not sent": row.wide(604).at("top right")({
                  Beside: column.rest({
                    Bubble: column.at("top right")({
                      "What didn't go": text("See you on Saturday").example,
                      "Why not": text("Not sent: Too many requests.").example,
                      Then: row.at("top right")({
                        Dismiss: button("Dismiss"),
                        Retry: button("Retry"),
                      }),
                    }),
                  }),
                  // No face, but as much room
                  Space: box.wide(36),
                }),
              }),
              Loading: column.onlyIn("loading")({
                "Gray theirs": box.wide(300).high(84).at("top left"),
                "Gray mine": box.wide(220).high(84).at("top right"),
                "Gray theirs too": box.wide(260).high(106).at("top left"),
              }),
              "No messages yet": text("No messages yet. Start the conversation!")
                .at("top middle")
                .onlyIn("empty"),
            }),
          }),
          Write: row.wide(808).at("top middle")({
            Draft: field("Type a message...").rest,
            Send: button.row
              .wide(48)
              .high(48)
              .states({
                ready: { Arrow: text("➤").at("middle") },
                "nothing to send": { "Pale arrow": text("➤").at("middle") },
              }),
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
    "User menu": same("Frame.User menu").over("One chat"),
    "Page menu": same("Frame.Page menu").over("One chat"),
    "Lost connection": same("Frame.Lost connection").over("One chat").at("bottom middle"),
    Toast: same("Frame.Toast").over("One chat").at("bottom middle"),
  }),

  "One chat phone": screen.wide(390).high(844)({
    Header: same("Frame phone.Header"),
    Main: same("One chat.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("One chat phone").at("left"),
    "User menu": same("Frame.User menu").over("One chat phone"),
    "Page menu": same("Frame phone.Page menu").over("One chat phone"),
    "Lost connection": same("Frame.Lost connection").over("One chat phone").at("bottom middle"),
    Toast: same("Frame.Toast").over("One chat phone").at("bottom middle"),
  }),
});
