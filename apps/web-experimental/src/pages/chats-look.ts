// The boxes of the list of somebody's chats, beside the frame: how large they are, and what for.
import { APART, dialog, inTheMiddle, lookOf, pageTitle, small, wrongWords } from "../looks/look";
import Drawing from "./chats-drawing";

/** What stands there while there's no list. */
const instead = { pad: [32, 0], gap: 12 } as const;
const [soft, first] = [{ job: "soft" }, { job: "first" }] as const;

export const look = lookOf(Drawing, "Your chats", {
  "Your chats.Page.Main.Top.Your Chats": pageTitle,
  "Your chats.Page.Main.Top.New Chat": first,
  "Your chats.Page.Main.All": { gap: APART },
  "Your chats.Page.Main.All.Your chat": { pad: [12, 16], round: 14, job: "thing" },
  "Your chats.Page.Main.All.Your chat.Chat title": { words: { weight: 600 }, job: "named" },
  "Your chats.Page.Main.All.Your chat.About": { words: small, job: "soft" },
  "Your chats.Page.Main.All.Loading": { gap: APART },
  "Your chats.Page.Main.All.Loading.Gray row": { round: 14, job: "gray" },
  "Your chats.Page.Main.All.Loading.Slow": { pad: [10, 0], words: small, job: "soft" },
  "Your chats.Page.Main.All.Empty": instead,
  "Your chats.Page.Main.All.Empty.Nothing yet": soft,
  "Your chats.Page.Main.All.Failed": instead,
  "Your chats.Page.Main.All.Failed.Couldn't load your chats": inTheMiddle,
  "Your chats.Page.Main.All.Failed.Why": soft,
  "Your chats.Name the chat.Ask": dialog,
  "Your chats.Name the chat.Ask.Why not": wrongWords,
  "Your chats.Name the chat.Ask.Both.Cancel": { job: "can" },
  "Your chats.Name the chat.Ask.Both.Create": first,
});
