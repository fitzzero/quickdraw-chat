// What a chat looks like, beside the frame.
import { lookOf, small, wrongWords } from "../looks/look";
import Drawing from "./chat-drawing";

/** What somebody has said. */
const bubble = { pad: [10, 14], gap: 2, round: 16 } as const;
const face = { round: 18 } as const;
const letter = { words: { weight: 600 } } as const;
const who = { words: { size: 13, line: 18, weight: 600 } } as const;
/** What stands in the place of a chat. */
const instead = { gap: 12 } as const;
const way = { pad: [8, 20], words: { weight: 600 } } as const;

export const look = lookOf(Drawing, "One chat", {
  sizes: {
    "One chat.Page.Main": { pad: 0, gap: 0 },
    "One chat.Page.Main.Messages": { pad: [16, 24] },
    "One chat.Page.Main.Messages.Talk": { gap: 12 },
    "One chat.Page.Main.Messages.Talk.Message.Theirs": { gap: 8 },
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Face": face,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Face.Letter": letter,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble": bubble,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.Who": who,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.When": { words: small },
    "One chat.Page.Main.Messages.Talk.Message.Mine": { gap: 8 },
    "One chat.Page.Main.Messages.Talk.Message.Mine.Face": face,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Face.Letter": letter,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble": bubble,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.My name": who,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.When it went": { words: small },
    "One chat.Page.Main.Messages.Talk.Message.Refused": { ...bubble, gap: 6 },
    "One chat.Page.Main.Messages.Talk.Message.Refused.Why not": wrongWords,
    "One chat.Page.Main.Messages.Talk.Message.Refused.Then": { gap: 8 },
    "One chat.Page.Main.Messages.Talk.Loading": { gap: 12 },
    "One chat.Page.Main.Messages.Talk.Loading.Gray theirs": { round: 16 },
    "One chat.Page.Main.Messages.Talk.Loading.Gray mine": { round: 16 },
    "One chat.Page.Main.Messages.Talk.Loading.Gray theirs too": { round: 16 },
    "One chat.Page.Main.Messages.Talk.No messages yet": { pad: [32, 0] },
    "One chat.Page.Main.Write": { pad: [12, 24], gap: 8 },
    "One chat.Page.Main.Write.Send": { round: 24, pad: 0 },
    "One chat.Page.Main.Closed": instead,
    "One chat.Page.Main.Closed.Back to Chats": way,
    "One chat.Page.Main.Failed": instead,
  },
  bones: ({ surface, quiet, sign, loud, wrong, can }) => ({
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Face": sign,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble": surface,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.Who": quiet,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.When": quiet,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Face": sign,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble": sign,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.My name": quiet,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.When it went": quiet,
    "One chat.Page.Main.Messages.Talk.Message.Refused": surface,
    "One chat.Page.Main.Messages.Talk.Message.Refused.Why not": wrong,
    "One chat.Page.Main.Messages.Talk.Message.Refused.Then.Retry": loud,
    "One chat.Page.Main.Messages.Talk.Message.Refused.Then.Dismiss": can,
    "One chat.Page.Main.Messages.Talk.Loading.Gray theirs": surface,
    "One chat.Page.Main.Messages.Talk.Loading.Gray mine": surface,
    "One chat.Page.Main.Messages.Talk.Loading.Gray theirs too": surface,
    "One chat.Page.Main.Messages.Talk.No messages yet": quiet,
    "One chat.Page.Main.Write.Send": loud,
    "One chat.Page.Main.Closed.Either": quiet,
    "One chat.Page.Main.Closed.Gone": quiet,
    "One chat.Page.Main.Closed.Back to Chats": loud,
    "One chat.Page.Main.Failed.Why": quiet,
  }),
  glass: ({ surface, soft, sign, first, wrong }) => ({
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Face": sign,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble": surface,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.Who": soft,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.When": soft,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Face": sign,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble": {
      ...surface,
      fill: { from: 0x5c36c4ff, to: 0x46289cff },
    },
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.My name": soft,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.When it went": soft,
    "One chat.Page.Main.Messages.Talk.Message.Refused": surface,
    "One chat.Page.Main.Messages.Talk.Message.Refused.Why not": wrong,
    "One chat.Page.Main.Messages.Talk.No messages yet": soft,
    "One chat.Page.Main.Write.Send": first,
    "One chat.Page.Main.Closed.Either": soft,
    "One chat.Page.Main.Closed.Gone": soft,
    "One chat.Page.Main.Closed.Back to Chats": first,
    "One chat.Page.Main.Failed.Why": soft,
  }),
});
