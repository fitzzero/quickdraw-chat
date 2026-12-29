// The boxes of the page about oneself, beside the frame: how large they are, and what for.
import { inTheMiddle, lookOf, only, pageTitle, small, wrongWords } from "../looks/look";
import Drawing from "./profile-drawing";

const gray = { round: 8, job: "gray" } as const;
const soft = { job: "soft" } as const;

export const look = lookOf(Drawing, "My profile", {
  "My profile.Page.Main.Top.Profile": pageTitle,
  "My profile.Page.Main.Mine": { gap: 12 },
  "My profile.Page.Main.Mine.Card": { pad: 20, gap: 20, round: 18, job: "surface" },
  "My profile.Page.Main.Mine.Card.Face": {
    ...{ circle: 40, words: { size: 30, line: 40 }, job: "face" },
  },
  "My profile.Page.Main.Mine.Card.Beside": { pad: [7, 0], gap: 4 },
  "My profile.Page.Main.Mine.Card.Beside.Name and pencil": { gap: 4 },
  "My profile.Page.Main.Mine.Card.Beside.Name and pencil.My name": { job: "named" },
  "My profile.Page.Main.Mine.Card.Beside.Name and pencil.Edit": only,
  "My profile.Page.Main.Mine.Card.Beside.My email": soft,
  "My profile.Page.Main.Mine.Card.Beside.Editing": { gap: 8 },
  "My profile.Page.Main.Mine.Card.Beside.Editing.Why not": { ...wrongWords, middle: false },
  "My profile.Page.Main.Mine.Card.Beside.Editing.Both": { gap: 8 },
  "My profile.Page.Main.Mine.Card.Beside.Editing.Both.Save": { job: "first" },
  "My profile.Page.Main.Mine.Card.Beside.Editing.Both.Cancel": { job: "can" },
  "My profile.Page.Main.Mine.Card.Beside.Gray name": gray,
  "My profile.Page.Main.Mine.Card.Beside.Gray email": gray,
  "My profile.Page.Main.Mine.Others": { pad: 20, gap: 8, round: 18, job: "surface" },
  "My profile.Page.Main.Mine.Others.How others see me": soft,
  "My profile.Page.Main.Mine.Others.In chats": soft,
  // ── quickdraw-game:start ──
  "My profile.Page.Main.Mine.Others.In the game": soft,
  // ── quickdraw-game:end ──
  "My profile.Page.Main.Mine.Slow": { pad: [10, 0], words: small, job: "soft" },
  "My profile.Page.Main.Mine.Failed": { pad: [32, 0], gap: 12 },
  "My profile.Page.Main.Mine.Failed.Couldn't load your profile": inTheMiddle,
  "My profile.Page.Main.Mine.Failed.Why": soft,
});
