// What the page with one's account looks like, beside the frame.
import { lookOf, small } from "../looks/look";
import Drawing from "./account-drawing";

/** A few settings that belong together. */
const card = { pad: 20, gap: 8, round: 18 } as const;
const heading = { words: { size: 17, line: 24 } } as const;
const name = { words: { weight: 600 } } as const;
const line = { words: small } as const;
/** A setting, and what one can press for it. */
const setting = { pad: [6, 0], gap: 12 } as const;
/** What a switch does stands below its words, and not below its own sign. */
const below = { gap: 0 } as const;
const nothing = { fill: 0 } as const;

export const look = lookOf(Drawing, "My account", {
  sizes: {
    "My account.Page.Main.Top.Account Settings": { words: { size: 28, line: 36, track: -0.6 } },
    "My account.Page.Main.Who I am.Information": card,
    "My account.Page.Main.Who I am.Information.Account Information": heading,
    "My account.Page.Main.Who I am.Information.Both": { pad: [4, 0], gap: 8 },
    "My account.Page.Main.Who I am.Information.Both.My email": { gap: 12 },
    "My account.Page.Main.Who I am.Information.Both.My name": { gap: 12 },
    "My account.Page.Main.Who I am.Information.Both.Gray words": { round: 8 },
    "My account.Page.Main.Who I am.Failed": { pad: [32, 0], gap: 12 },
    "My account.Page.Main.Choices": card,
    "My account.Page.Main.Choices.Preferences": heading,
    "My account.Page.Main.Choices.Switches": { gap: 8 },
    "My account.Page.Main.Choices.Switches.For notifications.Below it": below,
    "My account.Page.Main.Choices.Switches.For notifications.Below it.What it does": line,
    "My account.Page.Main.Choices.Switches.Try": { gap: 12 },
    "My account.Page.Main.Choices.Switches.For the night.Below that": below,
    "My account.Page.Main.Choices.Switches.For the night.Below that.When it's dark": line,
    "My account.Page.Main.Choices.Switches.Gray switch": { round: 12 },
    "My account.Page.Main.Safety": card,
    "My account.Page.Main.Safety.Security": heading,
    "My account.Page.Main.Safety.Other accounts": setting,
    "My account.Page.Main.Safety.Other accounts.Words.Connected Accounts": name,
    "My account.Page.Main.Safety.Other accounts.Words.What they are": line,
    "My account.Page.Main.Safety.All devices": setting,
    "My account.Page.Main.Danger": { ...card, line: 1 },
    "My account.Page.Main.Danger.Danger Zone": heading,
    "My account.Page.Main.Danger.All of it": setting,
    "My account.Page.Main.Danger.All of it.Words too.Delete Account": name,
    "My account.Page.Main.Danger.All of it.Words too.What goes then": line,
    "My account.Question.Ask": { pad: 24, gap: 16, round: 24 },
  },
  bones: ({ surface, mine, top, quiet, wrong, loud, can }) => ({
    "My account.Page.Main.Who I am.Information": surface,
    "My account.Page.Main.Who I am.Information.What's in there": quiet,
    "My account.Page.Main.Who I am.Information.Both.My email.Email": quiet,
    "My account.Page.Main.Who I am.Information.Both.My name.Display Name": quiet,
    "My account.Page.Main.Who I am.Information.Both.Gray words": mine,
    "My account.Page.Main.Who I am.Failed.Why": quiet,
    "My account.Page.Main.Choices": surface,
    "My account.Page.Main.Choices.What they change": quiet,
    "My account.Page.Main.Choices.Switches.For notifications.Below it.As wide as its sign": nothing,
    "My account.Page.Main.Choices.Switches.For notifications.Below it.What it does": quiet,
    "My account.Page.Main.Choices.Switches.For the night.Below that.As wide as that sign": nothing,
    "My account.Page.Main.Choices.Switches.For the night.Below that.When it's dark": quiet,
    "My account.Page.Main.Choices.Switches.Gray switch": mine,
    "My account.Page.Main.Safety": surface,
    "My account.Page.Main.Safety.What it's about": quiet,
    "My account.Page.Main.Safety.Other accounts.Words.What they are": quiet,
    "My account.Page.Main.Safety.All devices.Where that is": quiet,
    "My account.Page.Main.Danger": { ...surface, edge: wrong.ink ?? 0 },
    "My account.Page.Main.Danger.Be careful": quiet,
    "My account.Page.Main.Danger.All of it.Words too.What goes then": quiet,
    "My account.Question.Ask": top,
    "My account.Question.Ask.Answers.Cancel": can,
    "My account.Question.Ask.Answers.Do it": loud,
  }),
  glass: ({ surface, top, soft, first, wrong, can }) => ({
    "My account.Page.Main.Who I am.Information": surface,
    "My account.Page.Main.Who I am.Information.What's in there": soft,
    "My account.Page.Main.Who I am.Information.Both.My email.Email": soft,
    "My account.Page.Main.Who I am.Information.Both.My name.Display Name": soft,
    "My account.Page.Main.Who I am.Failed.Why": soft,
    "My account.Page.Main.Choices": surface,
    "My account.Page.Main.Choices.What they change": soft,
    "My account.Page.Main.Choices.Switches.For notifications.Below it.As wide as its sign": nothing,
    "My account.Page.Main.Choices.Switches.For notifications.Below it.What it does": soft,
    "My account.Page.Main.Choices.Switches.For the night.Below that.As wide as that sign": nothing,
    "My account.Page.Main.Choices.Switches.For the night.Below that.When it's dark": soft,
    "My account.Page.Main.Safety": surface,
    "My account.Page.Main.Safety.What it's about": soft,
    "My account.Page.Main.Safety.Other accounts.Words.What they are": soft,
    // Nobody can press these two yet
    "My account.Page.Main.Safety.Other accounts.Manage": { thick: 0 },
    "My account.Page.Main.Danger.All of it.Delete": { thick: 0 },
    "My account.Page.Main.Safety.All devices.Where that is": soft,
    "My account.Page.Main.Danger": { ...surface, edge: 0xff9d9480 },
    "My account.Page.Main.Danger.Danger Zone": wrong,
    "My account.Page.Main.Danger.Be careful": soft,
    "My account.Page.Main.Danger.All of it.Words too.What goes then": soft,
    "My account.Question.Ask": top,
    "My account.Question.Ask.Answers.Cancel": can,
    "My account.Question.Ask.Answers.Do it": first,
  }),
});
