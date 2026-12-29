// The boxes of the page with one's account, beside the frame: how large they are, and what for.
import { dialog, inTheMiddle, lookOf, pageTitle, small } from "../looks/look";
import Drawing from "./account-drawing";

/** A few settings that belong together. */
const card = { pad: 20, gap: 8, round: 18, job: "surface" } as const;
const heading = { words: { size: 17, line: 24 } } as const;
const name = { words: { weight: 600 } } as const;
const line = { words: small, job: "soft" } as const;
/** A setting, and what one can press for it. */
const setting = { pad: [6, 0], gap: 12 } as const;
/** What a switch does stands below its words, and not below its own sign. */
const below = { gap: 0 } as const;
const gray = { round: 8, job: "gray" } as const;
const [soft, room, still] = [{ job: "soft" }, { job: "room" }, { job: "still" }] as const;

export const look = lookOf(Drawing, "My account", {
  "My account.Page.Main.Top.Account Settings": pageTitle,
  "My account.Page.Main.Who I am.Information": card,
  "My account.Page.Main.Who I am.Information.Account Information": heading,
  "My account.Page.Main.Who I am.Information.What's in there": soft,
  "My account.Page.Main.Who I am.Information.Both": { pad: [4, 0], gap: 8 },
  "My account.Page.Main.Who I am.Information.Both.My email": { gap: 12 },
  "My account.Page.Main.Who I am.Information.Both.My email.Email": soft,
  "My account.Page.Main.Who I am.Information.Both.My name": { gap: 12 },
  "My account.Page.Main.Who I am.Information.Both.My name.Display Name": soft,
  "My account.Page.Main.Who I am.Information.Both.Gray words": gray,
  "My account.Page.Main.Who I am.Failed": { pad: [32, 0], gap: 12 },
  "My account.Page.Main.Who I am.Failed.Couldn't load your account": inTheMiddle,
  "My account.Page.Main.Who I am.Failed.Why": soft,
  "My account.Page.Main.Choices": card,
  "My account.Page.Main.Choices.Preferences": heading,
  "My account.Page.Main.Choices.What they change": soft,
  "My account.Page.Main.Choices.Switches": { gap: 8 },
  "My account.Page.Main.Choices.Switches.For notifications.Below it": below,
  "My account.Page.Main.Choices.Switches.For notifications.Below it.As wide as its sign": room,
  "My account.Page.Main.Choices.Switches.For notifications.Below it.What it does": line,
  "My account.Page.Main.Choices.Switches.Try": { gap: 12 },
  "My account.Page.Main.Choices.Switches.For the night.Below that": below,
  "My account.Page.Main.Choices.Switches.For the night.Below that.As wide as that sign": room,
  "My account.Page.Main.Choices.Switches.For the night.Below that.When it's dark": line,
  "My account.Page.Main.Choices.Switches.Gray switch": { ...gray, round: 12 },
  "My account.Page.Main.Safety": card,
  "My account.Page.Main.Safety.Security": heading,
  "My account.Page.Main.Safety.What it's about": soft,
  "My account.Page.Main.Safety.Other accounts": setting,
  "My account.Page.Main.Safety.Other accounts.Words.Connected Accounts": name,
  "My account.Page.Main.Safety.Other accounts.Words.What they are": line,
  // Nobody can press this one yet, nor "Delete"
  "My account.Page.Main.Safety.Other accounts.Manage": still,
  "My account.Page.Main.Safety.All devices": setting,
  "My account.Page.Main.Safety.All devices.Where that is": soft,
  "My account.Page.Main.Danger": { ...card, job: "danger" },
  "My account.Page.Main.Danger.Danger Zone": { ...heading, job: "wrong" },
  "My account.Page.Main.Danger.Be careful": soft,
  "My account.Page.Main.Danger.All of it": setting,
  "My account.Page.Main.Danger.All of it.Words too.Delete Account": name,
  "My account.Page.Main.Danger.All of it.Words too.What goes then": line,
  "My account.Page.Main.Danger.All of it.Delete": still,
  "My account.Question.Ask": dialog,
  "My account.Question.Ask.Answers.Cancel": { job: "can" },
  "My account.Question.Ask.Answers.Do it": { job: "first" },
});
