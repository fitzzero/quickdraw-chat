// What the list of somebody's chats looks like, beside the frame.
import { APART, lookOf, small, wrongWords } from "../looks/look";
import Drawing from "./chats-drawing";

/** What stands there while there's no list. */
const instead = { pad: [32, 0], gap: 12 } as const;

export const look = lookOf(Drawing, "Your chats", {
  sizes: {
    "Your chats.Page.Main.Top.Your Chats": { words: { size: 28, line: 36, track: -0.6 } },
    "Your chats.Page.Main.All": { gap: APART },
    "Your chats.Page.Main.All.Your chat": { pad: [12, 16], round: 14 },
    "Your chats.Page.Main.All.Your chat.Chat title": { words: { weight: 600 } },
    "Your chats.Page.Main.All.Your chat.About": { words: small },
    "Your chats.Page.Main.All.Loading": { gap: APART },
    "Your chats.Page.Main.All.Loading.Gray row": { round: 14 },
    "Your chats.Page.Main.All.Loading.Slow": { pad: [10, 0], words: small },
    "Your chats.Page.Main.All.Empty": instead,
    "Your chats.Page.Main.All.Failed": instead,
    "Your chats.Name the chat.Ask": { pad: 24, gap: 16, round: 24 },
    "Your chats.Name the chat.Ask.Why not": wrongWords,
  },
  bones: ({ surface, quiet, top, loud, wrong, can }) => ({
    "Your chats.Page.Main.Top.New Chat": loud,
    "Your chats.Page.Main.All.Your chat": surface,
    "Your chats.Page.Main.All.Your chat.About": quiet,
    "Your chats.Page.Main.All.Loading.Gray row": surface,
    "Your chats.Page.Main.All.Loading.Slow": quiet,
    "Your chats.Page.Main.All.Empty.Nothing yet": quiet,
    "Your chats.Page.Main.All.Failed.Why": quiet,
    "Your chats.Name the chat.Ask": top,
    "Your chats.Name the chat.Ask.Why not": wrong,
    "Your chats.Name the chat.Ask.Both.Cancel": can,
    "Your chats.Name the chat.Ask.Both.Create": loud,
  }),
  glass: ({ thing, soft, top, first, wrong }) => ({
    "Your chats.Page.Main.Top.New Chat": first,
    "Your chats.Page.Main.All.Your chat": thing,
    "Your chats.Page.Main.All.Your chat.About": soft,
    "Your chats.Page.Main.All.Loading.Slow": soft,
    "Your chats.Page.Main.All.Empty.Nothing yet": soft,
    "Your chats.Page.Main.All.Failed.Why": soft,
    "Your chats.Name the chat.Ask": top,
    "Your chats.Name the chat.Ask.Why not": wrong,
    "Your chats.Name the chat.Ask.Both.Create": first,
  }),
});
