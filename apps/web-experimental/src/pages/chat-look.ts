// What a chat looks like, beside the frame.
import { lookOf, small, wrongWords } from "../looks/look";
import Drawing from "./chat-drawing";

/** So close stand two messages of one run. */
const close = { pad: 0, gap: 4 } as const;
/** What somebody has said. */
const bubble = { pad: [10, 14], gap: 2, round: 16 } as const;
const beside = { gap: 8 } as const;
const face = { round: 18 } as const;
const who = { words: { size: 13, line: 18, weight: 600 } } as const;
const when = { words: { size: 12, line: 16 } } as const;
const gray = { round: 16 } as const;
const arrow = { words: { size: 19, line: 24 } } as const;
/** A box that only keeps room. */
const nothing = { fill: 0 } as const;
/** What stands in the place of a chat. */
const instead = { gap: 12 } as const;
const way = { pad: [8, 20], words: { weight: 600 } } as const;

export const look = lookOf(Drawing, "One chat", {
  sizes: {
    // What scrolls needs a little room at its sides, or it would cut off the light around a bubble
    "One chat.Page.Main": { pad: [0, 20], gap: 0 },
    "One chat phone.Main": { pad: [0, 8], gap: 0 },
    "One chat.Page.Main.Messages": { pad: [16, 4] },
    "One chat.Page.Main.Messages.Talk": close,
    "One chat.Page.Main.Messages.Talk.Message": close,
    "One chat.Page.Main.Messages.Talk.Message.Theirs": beside,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Side.Face": face,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble": bubble,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.Who": who,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.When": when,
    "One chat.Page.Main.Messages.Talk.Message.Mine": beside,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Side.Face": face,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble": bubble,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.My name": who,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.When it went": when,
    "One chat.Page.Main.Messages.Talk.Coming": close,
    "One chat.Page.Main.Messages.Talk.Coming.On its way": beside,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Side.Face": face,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble": bubble,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble.My own name": who,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble.Sending": when,
    "One chat.Page.Main.Messages.Talk.Refused": close,
    "One chat.Page.Main.Messages.Talk.Refused.Not sent": beside,
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Beside.Bubble": { ...bubble, line: 1 },
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Beside.Bubble.Why not": {
      words: { ...small, ...wrongWords.words },
    },
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Beside.Bubble.Then": { pad: [6, 0], gap: 8 },
    "One chat.Page.Main.Messages.Talk.Loading": { pad: [12, 0], gap: 16 },
    "One chat.Page.Main.Messages.Talk.Loading.Gray theirs": gray,
    "One chat.Page.Main.Messages.Talk.Loading.Gray mine": gray,
    "One chat.Page.Main.Messages.Talk.Loading.Gray theirs too": gray,
    "One chat.Page.Main.Messages.Talk.No messages yet": { pad: [32, 0] },
    "One chat.Page.Main.Write": { pad: [12, 4], gap: 8 },
    "One chat.Page.Main.Write.Send": { round: 24 },
    "One chat.Page.Main.Write.Send.Arrow": arrow,
    "One chat.Page.Main.Write.Send.Pale arrow": arrow,
    "One chat.Page.Main.Closed": instead,
    "One chat.Page.Main.Closed.Back to Chats": way,
    "One chat.Page.Main.Failed": instead,
  },
  bones: ({ surface, mine, quiet, sign, loud, wrong, can }) => ({
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Side.Face": sign,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble": surface,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.Who": quiet,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.When": quiet,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Side.Face": sign,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble": mine,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.My name": quiet,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.When it went": quiet,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Side.Face": surface,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble": surface,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble.My own name": quiet,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble.What I'm sending": quiet,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble.Sending": quiet,
    "One chat.Page.Main.Messages.Talk.Message.Room": nothing,
    "One chat.Page.Main.Messages.Talk.Coming.Room": nothing,
    "One chat.Page.Main.Messages.Talk.Refused.Room": nothing,
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Space": nothing,
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Beside.Bubble": { edge: wrong.ink ?? 0 },
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Beside.Bubble.Why not": wrong,
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Beside.Bubble.Then.Retry": loud,
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Beside.Bubble.Then.Dismiss": can,
    "One chat.Page.Main.Messages.Talk.Loading.Gray theirs": surface,
    "One chat.Page.Main.Messages.Talk.Loading.Gray mine": surface,
    "One chat.Page.Main.Messages.Talk.Loading.Gray theirs too": surface,
    "One chat.Page.Main.Messages.Talk.No messages yet": quiet,
    "One chat.Page.Main.Write.Send": loud,
    "One chat.Page.Main.Write.Send.Arrow": { ink: loud.ink },
    "One chat.Page.Main.Write.Send.Pale arrow": quiet,
    "One chat.Page.Main.Closed.Either": quiet,
    "One chat.Page.Main.Closed.Gone": quiet,
    "One chat.Page.Main.Closed.Back to Chats": loud,
    "One chat.Page.Main.Failed.Why": quiet,
  }),
  glass: ({ surface, soft, sign, first, wrong }) => ({
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Side.Face": sign,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble": surface,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.Who": soft,
    "One chat.Page.Main.Messages.Talk.Message.Theirs.Beside.Bubble.When": soft,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Side.Face": sign,
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble": {
      ...surface,
      fill: { from: 0x5c36c4ff, to: 0x46289cff },
      edge: { from: 0xa58cff99, to: 0x7c4dff33 },
    },
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.My name": { ink: 0xd3c8ffff },
    "One chat.Page.Main.Messages.Talk.Message.Mine.Beside.Bubble.When it went": {
      ink: 0xd3c8ffff,
    },
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Side.Face": sign,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble": {
      ...surface,
      fill: { from: 0x5c36c466, to: 0x46289c66 },
      edge: { from: 0xa58cff4d, to: 0x7c4dff1a },
    },
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble.My own name": soft,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble.What I'm sending": soft,
    "One chat.Page.Main.Messages.Talk.Coming.On its way.Beside.Bubble.Sending": soft,
    "One chat.Page.Main.Messages.Talk.Message.Room": nothing,
    "One chat.Page.Main.Messages.Talk.Coming.Room": nothing,
    "One chat.Page.Main.Messages.Talk.Refused.Room": nothing,
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Space": nothing,
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Beside.Bubble": {
      ...surface,
      edge: 0xff9d9480,
    },
    "One chat.Page.Main.Messages.Talk.Refused.Not sent.Beside.Bubble.Why not": wrong,
    "One chat.Page.Main.Messages.Talk.No messages yet": soft,
    "One chat.Page.Main.Write.Send": first,
    "One chat.Page.Main.Write.Send.Arrow": { ink: 0xffffffff },
    "One chat.Page.Main.Write.Send.Pale arrow": { ink: 0x8790b8ff },
    "One chat.Page.Main.Closed.Either": soft,
    "One chat.Page.Main.Closed.Gone": soft,
    "One chat.Page.Main.Closed.Back to Chats": first,
    "One chat.Page.Main.Failed.Why": soft,
  }),
});
