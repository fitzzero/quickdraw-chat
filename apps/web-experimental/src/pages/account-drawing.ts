import {
  box,
  button,
  column,
  drawing,
  row,
  same,
  screen,
  text,
  title,
  toggle,
} from "@fitzzero/quickdraw-ui/draw";
import { frame } from "./frame-drawing";

export default drawing({
  ...frame,

  "My account": screen.row.wide(1280).high(800)({
    Sidebar: same("Frame.Sidebar"),
    Page: column.rest({
      Header: same("Frame.Page.Header"),
      Main: column.rest.scrolls({
        Top: column.wide(600).at("top middle")({ "Account Settings": title("Account Settings") }),
        "Who I am": column
          .wide(600)
          .at("top middle")
          .states({
            there: {
              Information: column({
                "Account Information": title("Account Information"),
                "What's in there": text("Manage your account details and connected services."),
                Both: column.states({
                  known: {
                    "My email": row({
                      Email: text("Email").wide(112),
                      Address: text("ada@example.com").example.rest,
                    }),
                    "My name": row({
                      "Display Name": text("Display Name").wide(112),
                      Called: text("Ada Moss").example.rest,
                    }),
                  },
                  loading: { "Gray words": box.many.high(22) },
                }),
              }),
            },
            failed: {
              Failed: column({
                "Couldn't load your account": title("Couldn't load your account").at("top middle"),
                Why: text("The server took too long. Try again.").example.at("top middle"),
                "Try again": button("Try again").at("top middle"),
              }),
            },
          }),
        Choices: column.wide(600).at("top middle")({
          Preferences: title("Preferences"),
          "What they change": text("Customize your experience."),
          Switches: column.states({
            known: {
              "For notifications": column({
                Notifications: toggle("Notifications").disabled,
                "Below it": row({
                  "As wide as its sign": box.wide(44).high(18),
                  "What it does": text("Receive notifications for new messages").example.rest,
                }),
              }),
              Try: row.onlyIn("with notifications")({
                "Test notification": text("Test notification").rest,
                "Send test": button("Send test"),
              }),
              "For the night": column({
                "Dark Mode": toggle("Dark Mode").disabled,
                "Below that": row({
                  "As wide as that sign": box.wide(44).high(18),
                  "When it's dark": text("As on your device, until you switch it").example.rest,
                }),
              }),
            },
            // As high as a switch with its line
            loading: { "Gray switch": box.many.high(62) },
          }),
        }),
        Safety: column.wide(600).at("top middle")({
          Security: title("Security"),
          "What it's about": text("Manage your security settings."),
          "Other accounts": row({
            Words: column.rest({
              "Connected Accounts": text("Connected Accounts"),
              "What they are": text("Manage OAuth connections"),
            }),
            Manage: button("Manage").disabled,
          }),
          "All devices": row({
            "Where that is": text("Log out from all browsers and devices").rest,
            "Sign Out All Devices": button("Sign Out All Devices"),
          }),
        }),
        Danger: column.wide(600).at("top middle")({
          "Danger Zone": title("Danger Zone"),
          "Be careful": text("Irreversible actions. Please be careful."),
          "All of it": row({
            "Words too": column.rest({
              "Delete Account": text("Delete Account"),
              "What goes then": text("Permanently delete your account and all data"),
            }),
            Delete: button("Delete").disabled,
          }),
        }),
      }),
    }),
    "User menu": same("Frame.User menu").over("My account"),
    "Page menu": same("Frame.Page menu").over("My account"),
    "Lost connection": same("Frame.Lost connection").over("My account").at("bottom middle"),
    Toast: same("Frame.Toast").over("My account").at("bottom middle"),
    Question: column.wide(444).over("My account").at("middle")({
      Ask: column({
        "Sign out all devices?": title("Sign out all devices?"),
        "What happens then": text(
          "This will sign you out from all devices and browsers, including this one. You'll need to sign in again.",
        ),
        Answers: row.at("right")({
          Cancel: button("Cancel"),
          "Do it": button("Sign Out All Devices"),
        }),
      }),
    }),
  }),

  "My account phone": screen.wide(390).high(844)({
    Header: same("Frame phone.Header"),
    Main: same("My account.Page.Main"),
    Sidebar: same("Frame.Sidebar").over("My account phone").at("left"),
    "User menu": same("Frame.User menu").over("My account phone"),
    "Page menu": same("Frame phone.Page menu").over("My account phone"),
    "Lost connection": same("Frame.Lost connection").over("My account phone").at("bottom middle"),
    Toast: same("Frame.Toast").over("My account phone").at("bottom middle"),
    Question: same("My account.Question").wide(382).over("My account phone").at("middle"),
  }),
});
