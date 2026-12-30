// The boxes of a chat, beside the frame: how large they are, and what for.
import { LIGHT, dialog, inTheMiddle, lookOf, only, small } from "../looks/look";
import Drawing from "./chat-drawing";

/** So close stand two messages of one run. */
const close = { pad: 0, gap: 4 } as const;
/** What somebody has said. */
const bubble = { pad: [10, 14], gap: 2, round: 16 } as const;
const beside = { gap: 8 } as const;
const face = { circle: 18, job: "sign" } as const;
const who = { words: { size: 13, line: 18, weight: 600 }, job: "soft" } as const;
const when = { words: { size: 12, line: 16 }, job: "soft" } as const;
const mine = { ...bubble, job: "mine" } as const;
const onMine = { job: "onMineSoft" } as const;
const gray = { round: 16, job: "gray" } as const;
const arrow = { words: { size: 19, line: 24 } } as const;
/** A box that only keeps room. */
const room = { job: "room" } as const;
/** What stands in the place of a chat. */
const instead = { gap: 12 } as const;
/** What stands beside a chat, or on a phone lies over it. */
const pane = { round: 20, pad: [12, 4], job: "side" } as const;
/** All that is in there stands as far from its sides as the list of the members. */
const inPane = { pad: [0, LIGHT] } as const;
/** A small line: what went wrong right here, or what a few boxes are about. */
const line = { words: { ...small, weight: 600 } } as const;
const [wrong, about] = [
  { ...line, job: "wrong" },
  { ...line, job: "soft" },
] as const;
const [soft, first, can] = [{ job: "soft" }, { job: "first" }, { job: "can" }] as const;

export const look = lookOf(
  Drawing,
  "One chat",
  {
    "One chat.Page.Body": { gap: 12 },
    "One chat.Page.Body.Main": { pad: [0, 12], gap: 0 },
    "One chat phone.Main": { pad: 0, gap: 0 },
    "One chat.Page.Body.Main.Messages": { pad: [16, LIGHT] },
    "One chat.Page.Body.Main.Messages.Talk": close,
    "One chat.Page.Body.Main.Messages.Talk.Message": close,
    "One chat.Page.Body.Main.Messages.Talk.Message.Room": room,
    "One chat.Page.Body.Main.Messages.Talk.Message.Theirs": beside,
    "One chat.Page.Body.Main.Messages.Talk.Message.Theirs.Side.Face": face,
    "One chat.Page.Body.Main.Messages.Talk.Message.Theirs.Beside.Bubble": {
      ...{ ...bubble, job: "surface" },
    },
    "One chat.Page.Body.Main.Messages.Talk.Message.Theirs.Beside.Bubble.Who": who,
    "One chat.Page.Body.Main.Messages.Talk.Message.Theirs.Beside.Bubble.When": when,
    "One chat.Page.Body.Main.Messages.Talk.Message.Mine": beside,
    "One chat.Page.Body.Main.Messages.Talk.Message.Mine.Side.Face": face,
    "One chat.Page.Body.Main.Messages.Talk.Message.Mine.Beside.Bubble": mine,
    "One chat.Page.Body.Main.Messages.Talk.Message.Mine.Beside.Bubble.My name": {
      ...{ ...who, ...onMine },
    },
    "One chat.Page.Body.Main.Messages.Talk.Message.Mine.Beside.Bubble.What I wrote": {
      job: "onMine",
    },
    "One chat.Page.Body.Main.Messages.Talk.Message.Mine.Beside.Bubble.When it went": {
      ...{ ...when, ...onMine },
    },
    "One chat.Page.Body.Main.Messages.Talk.Coming": close,
    "One chat.Page.Body.Main.Messages.Talk.Coming.Room": room,
    "One chat.Page.Body.Main.Messages.Talk.Coming.On its way": beside,
    "One chat.Page.Body.Main.Messages.Talk.Coming.On its way.Side.Face": face,
    "One chat.Page.Body.Main.Messages.Talk.Coming.On its way.Beside.Bubble": {
      ...{ ...bubble, job: "going" },
    },
    "One chat.Page.Body.Main.Messages.Talk.Coming.On its way.Beside.Bubble.My own name": who,
    "One chat.Page.Body.Main.Messages.Talk.Coming.On its way.Beside.Bubble.What I'm sending": soft,
    "One chat.Page.Body.Main.Messages.Talk.Coming.On its way.Beside.Bubble.How it goes": when,
    "One chat.Page.Body.Main.Messages.Talk.Refused": close,
    "One chat.Page.Body.Main.Messages.Talk.Refused.Room": room,
    "One chat.Page.Body.Main.Messages.Talk.Refused.Not sent": beside,
    "One chat.Page.Body.Main.Messages.Talk.Refused.Not sent.Space": room,
    "One chat.Page.Body.Main.Messages.Talk.Refused.Not sent.Beside.Bubble": {
      ...{ ...bubble, job: "danger" },
    },
    "One chat.Page.Body.Main.Messages.Talk.Refused.Not sent.Beside.Bubble.Why not": wrong,
    "One chat.Page.Body.Main.Messages.Talk.Refused.Not sent.Beside.Bubble.Then": {
      ...{ pad: [6, 0], gap: 8 },
    },
    "One chat.Page.Body.Main.Messages.Talk.Refused.Not sent.Beside.Bubble.Then.Dismiss": can,
    "One chat.Page.Body.Main.Messages.Talk.Refused.Not sent.Beside.Bubble.Then.Retry": first,
    "One chat.Page.Body.Main.Messages.Talk.Loading": { pad: [12, 0], gap: 16 },
    "One chat.Page.Body.Main.Messages.Talk.Loading.Gray theirs": gray,
    "One chat.Page.Body.Main.Messages.Talk.Loading.Gray mine": gray,
    "One chat.Page.Body.Main.Messages.Talk.Loading.Gray theirs too": gray,
    "One chat.Page.Body.Main.Messages.Talk.Loading.Slow": { words: small, job: "soft" },
    "One chat.Page.Body.Main.Messages.Talk.No messages yet": { pad: [32, 0], job: "soft" },
    "One chat.Page.Body.Main.Write": { pad: [12, LIGHT], gap: 8 },
    "One chat.Page.Body.Main.Write.Send": { circle: 24, job: "first" },
    "One chat.Page.Body.Main.Write.Send.Arrow": { ...arrow, job: "onFirst" },
    "One chat.Page.Body.Main.Write.Send.Pale arrow": { ...arrow, job: "pale" },
    "One chat.Page.Body.Main.Closed": instead,
    "One chat.Page.Body.Main.Closed.Chat unavailable": inTheMiddle,
    "One chat.Page.Body.Main.Closed.Either": soft,
    "One chat.Page.Body.Main.Closed.Not Found": inTheMiddle,
    "One chat.Page.Body.Main.Closed.Gone": soft,
    "One chat.Page.Body.Main.Closed.Back to Chats": {
      ...{ pad: [8, 20], middle: true, words: { weight: 600 }, job: "first" },
    },
    "One chat.Page.Body.Main.Failed": instead,
    "One chat.Page.Body.Main.Failed.Couldn't load this chat": inTheMiddle,
    "One chat.Page.Body.Main.Failed.Why": soft,
    "One chat.Page.Body.Aside": pane,
    "One chat.Page.Body.Aside.Details": { gap: 14 },
    "One chat.Page.Body.Aside.Details.Title": inPane,
    "One chat.Page.Body.Aside.Details.Title.Its title": { gap: 4 },
    "One chat.Page.Body.Aside.Details.Title.Its title.Chat title": {
      ...{ words: { size: 17, line: 24 }, job: "named" },
    },
    "One chat.Page.Body.Aside.Details.Title.Its title.Rename": only,
    "One chat.Page.Body.Aside.Details.Not renamed": { ...inPane, ...wrong },
    "One chat.Page.Body.Aside.Details.Invite": { ...inPane, gap: 6 },
    "One chat.Page.Body.Aside.Details.Invite.Invite User": about,
    "One chat.Page.Body.Aside.Details.Invite.Both": { gap: 6 },
    "One chat.Page.Body.Aside.Details.Invite.Both.Let in": { round: 12, job: "button" },
    "One chat.Page.Body.Aside.Details.Invite.Both.Let in.Plus": { words: { size: 22, line: 26 } },
    "One chat.Page.Body.Aside.Details.Invite.Not invited": wrong,
    "One chat.Page.Body.Aside.Details.Members": { ...inPane, gap: 2 },
    "One chat.Page.Body.Aside.Details.Members.Who's here": about,
    "One chat.Page.Body.Aside.Details.Members.Member": { pad: [6, 0], gap: 10 },
    "One chat.Page.Body.Aside.Details.Members.Member.Face": face,
    "One chat.Page.Body.Aside.Details.Members.Member.Called.Role": { words: small, job: "soft" },
    "One chat.Page.Body.Aside.Details.Members.Member.Remove": only,
    "One chat.Page.Body.Aside.Details.Members.Gray member": { round: 12, job: "gray" },
    "One chat.Page.Body.Aside.Details.Members.Not loaded": { gap: 8 },
    "One chat.Page.Body.Aside.Details.Members.Not loaded.Why no members": wrong,
    "One chat.Page.Body.Aside.Details.Not done": { ...inPane, ...wrong },
    "One chat.Page.Body.Aside.Details.Row": { pad: [0, 8] },
    "One chat.Page.Body.Aside.Details.Row.Delete Chat": { job: "away" },
    "One chat.About the chat.Pane": { ...pane, gap: 4 },
    "One chat.About the chat.Pane.Head": inPane,
    "One chat.About the chat.Pane.Head.Close": only,
    "One chat.Question.Ask": dialog,
    "One chat.Question.Ask.Answers.Cancel": can,
    "One chat.Question.Ask.Answers.Do it": first,
  },
  "One chat.Page.Body.Main",
);
