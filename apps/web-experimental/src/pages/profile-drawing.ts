import {
  box,
  button,
  column,
  drawing,
  field,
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

  "My profile": screen.row.wide(1280).high(800)({
    Sidebar: same("Frame.Sidebar"),
    Page: column.rest({
      Header: same("Frame.Page.Header"),
      Main: column.rest.scrolls({
        Top: column.wide(600).at("top middle")({ Profile: title("Profile") }),
        Mine: column
          .wide(600)
          .at("top middle")
          .states({
            there: {
              Card: row({
                Face: picture.wide(80).high(80).at("top"),
                Beside: column.rest.states({
                  seen: {
                    "Name and pencil": row({
                      "My name": title("Ada Moss").example.rest,
                      Edit: button.row.wide(44).high(44)({ Pencil: text("✎").at("middle") }),
                    }),
                    "My email": text("ada@example.com").example,
                  },
                  editing: {
                    Editing: column({
                      "New name": field("Display name"),
                      "Why not": text("That name is already taken").example.onlyIn("not saved"),
                      Both: row({
                        Save: button("Save"),
                        Cancel: button("Cancel"),
                      }),
                    }),
                  },
                  loading: {
                    "Gray name": box.wide(160).high(24),
                    "Gray email": box.wide(200).high(18),
                  },
                }),
              }),
              Others: column({
                "Public Profile": title("Public Profile"),
                "How others see me": text(
                  "This is how others see your profile. Your email is not visible to other users.",
                ),
                "In chats": text("Your display name is shown to other people in chats."),
                // ── quickdraw-game:start ──
                "In the game": text("It's also in the game, and on the high-scores board."),
                // ── quickdraw-game:end ──
              }),
            },
            failed: {
              Failed: column({
                "Couldn't load your profile": title("Couldn't load your profile").at("top middle"),
                Why: text("The server took too long. Try again.").example.at("top middle"),
                "Try again": button("Try again").at("top middle"),
              }),
            },
          }),
      }),
    }),
    "User menu": same("Frame.User menu").over("My profile"),
    "Page menu": same("Frame.Page menu").over("My profile"),
    "Lost connection": same("Frame.Lost connection").over("My profile").at("bottom middle"),
    Toast: same("Frame.Toast").over("My profile").at("bottom middle"),
  }),

  "My profile phone": screen.wide(390).high(844)({
    Header: same("Frame phone.Header"),
    Main: same("My profile.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("My profile phone").at("left"),
    "User menu": same("Frame.User menu").over("My profile phone"),
    "Page menu": same("Frame phone.Page menu").over("My profile phone"),
    "Lost connection": same("Frame.Lost connection").over("My profile phone").at("bottom middle"),
    Toast: same("Frame.Toast").over("My profile phone").at("bottom middle"),
  }),
});
