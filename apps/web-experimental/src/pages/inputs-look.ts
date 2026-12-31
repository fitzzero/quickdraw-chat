// The boxes of the page with every input, beside the frame: how large they are, and what for.
import { LIGHT, inTheMiddle, lookOf, pageTitle, small, wrongWords } from "../looks/look";
import Drawing from "./inputs-drawing";

const soft = { job: "soft" } as const;
const card = { pad: 20, gap: 16, round: 18, job: "surface" } as const;
/** What a few inputs have in common stands above them. */
const heading = { words: { size: 17, line: 24 } } as const;
/** An input with its label above it, and what is wrong with it below. */
const input = { gap: 6 } as const;
const label = { words: small, job: "soft" } as const;
const mistake = { ...wrongWords, middle: false } as const;
/** A button that is a sign beside a field, as high as that. */
const step = { pad: 0, words: { size: 22, line: 26 } } as const;
const state = { middle: true, words: small } as const;

export const look = lookOf(Drawing, "Every input", {
  // What scrolls has the room at its sides by itself, for the light around the cards
  "Every input.Page.Main": { pad: [0, 12], gap: 0 },
  "Every input phone.Main": { pad: 0, gap: 0 },
  "Every input.Page.Main.How it stands": { pad: [0, LIGHT] },
  "Every input.Page.Main.How it stands.Saving": { ...state, job: "soft" },
  "Every input.Page.Main.How it stands.Saved": { ...state, job: "soft" },
  "Every input.Page.Main.How it stands.Waiting": {
    ...{ ...state, words: { ...small, weight: 600 }, job: "strong" },
  },
  // As round as the page itself, or a card would stand over its lower corners
  "Every input.Page.Main.All": { pad: LIGHT, gap: 16, round: 20 },
  "Every input.Page.Main.All.Top": { gap: 4 },
  "Every input.Page.Main.All.Top.Every input": pageTitle,
  "Every input.Page.Main.All.Top.What it's for": soft,
  "Every input.Page.Main.All.Mine": { gap: 16 },
  "Every input.Page.Main.All.Mine.Singles": card,
  "Every input.Page.Main.All.Mine.Singles.By themselves": heading,
  "Every input.Page.Main.All.Mine.Singles.Naming": input,
  "Every input.Page.Main.All.Mine.Singles.Naming.Name label": label,
  "Every input.Page.Main.All.Mine.Singles.Naming.Name mistake": mistake,
  "Every input.Page.Main.All.Mine.Singles.Telling": input,
  "Every input.Page.Main.All.Mine.Singles.Telling.About label": label,
  "Every input.Page.Main.All.Mine.Singles.Telling.About mistake": mistake,
  "Every input.Page.Main.All.Mine.Singles.Writing": input,
  "Every input.Page.Main.All.Mine.Singles.Writing.Email label": label,
  "Every input.Page.Main.All.Mine.Singles.Writing.Email mistake": mistake,
  "Every input.Page.Main.All.Mine.Singles.Sitting": input,
  "Every input.Page.Main.All.Mine.Singles.Sitting.Seats label": label,
  "Every input.Page.Main.All.Mine.Singles.Sitting.How many": { gap: 8 },
  "Every input.Page.Main.All.Mine.Singles.Sitting.How many.One seat less": step,
  "Every input.Page.Main.All.Mine.Singles.Sitting.How many.One seat more": step,
  "Every input.Page.Main.All.Mine.Singles.Sitting.Seats mistake": mistake,
  "Every input.Page.Main.All.Mine.Singles.Wearing": input,
  "Every input.Page.Main.All.Mine.Singles.Wearing.Size label": label,
  "Every input.Page.Main.All.Mine.Singles.Wearing.Size mistake": mistake,
  "Every input.Page.Main.All.Mine.Singles.Packing.Packed mistake": mistake,
  "Every input.Page.Main.All.Mine.Days": card,
  "Every input.Page.Main.All.Mine.Days.Two together": heading,
  "Every input.Page.Main.All.Mine.Days.Beginning": input,
  "Every input.Page.Main.All.Mine.Days.Beginning.From label": label,
  "Every input.Page.Main.All.Mine.Days.Beginning.From mistake": mistake,
  "Every input.Page.Main.All.Mine.Days.Ending": input,
  "Every input.Page.Main.All.Mine.Days.Ending.Until label": label,
  "Every input.Page.Main.All.Mine.Days.Ending.Until mistake": mistake,
  "Every input.Page.Main.All.Mine.Days.Why not": mistake,
  "Every input.Page.Main.All.Mine.Days.Both": { gap: 8 },
  "Every input.Page.Main.All.Mine.Days.Both.Save": { job: "first" },
  "Every input.Page.Main.All.Mine.Days.Both.Take back": { job: "can" },
  "Every input.Page.Main.All.Mine.Gray inputs": { round: 18, job: "gray" },
  "Every input.Page.Main.All.Mine.Slow": { pad: [10, 0], words: small, job: "soft" },
  "Every input.Page.Main.All.Mine.Failed": { pad: [32, 0], gap: 12 },
  "Every input.Page.Main.All.Mine.Failed.Couldn't load them": inTheMiddle,
  "Every input.Page.Main.All.Mine.Failed.Why": soft,
});
