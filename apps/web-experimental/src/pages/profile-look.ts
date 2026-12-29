// What the page about oneself looks like, beside the frame.
import { lookOf, only, small, wrongWords } from "../looks/look";
import Drawing from "./profile-drawing";

export const look = lookOf(Drawing, "My profile", {
  sizes: {
    "My profile.Page.Main.Top.Profile": { words: { size: 28, line: 36, track: -0.6 } },
    "My profile.Page.Main.Mine": { gap: 12 },
    "My profile.Page.Main.Mine.Card": { pad: 20, gap: 20, round: 18 },
    "My profile.Page.Main.Mine.Card.Face": { round: 40, words: { size: 30, line: 40 } },
    "My profile.Page.Main.Mine.Card.Beside": { pad: [7, 0], gap: 4 },
    "My profile.Page.Main.Mine.Card.Beside.Name and pencil": { gap: 4 },
    "My profile.Page.Main.Mine.Card.Beside.Name and pencil.Edit": only,
    "My profile.Page.Main.Mine.Card.Beside.Editing": { gap: 8 },
    "My profile.Page.Main.Mine.Card.Beside.Editing.Why not": { words: wrongWords.words },
    "My profile.Page.Main.Mine.Card.Beside.Editing.Both": { gap: 8 },
    "My profile.Page.Main.Mine.Card.Beside.Gray name": { round: 8 },
    "My profile.Page.Main.Mine.Card.Beside.Gray email": { round: 8 },
    "My profile.Page.Main.Mine.Others": { pad: 20, gap: 8, round: 18 },
    "My profile.Page.Main.Mine.Slow": { pad: [10, 0], words: small },
    "My profile.Page.Main.Mine.Failed": { pad: [32, 0], gap: 12 },
  },
  bones: ({ surface, mine, quiet, sign, loud, wrong, can }) => ({
    "My profile.Page.Main.Mine.Card": surface,
    "My profile.Page.Main.Mine.Card.Face": sign,
    "My profile.Page.Main.Mine.Card.Beside.Name and pencil.Edit": can,
    "My profile.Page.Main.Mine.Card.Beside.My email": quiet,
    "My profile.Page.Main.Mine.Card.Beside.Editing.Why not": wrong,
    "My profile.Page.Main.Mine.Card.Beside.Editing.Both.Save": loud,
    "My profile.Page.Main.Mine.Card.Beside.Editing.Both.Cancel": can,
    "My profile.Page.Main.Mine.Card.Beside.Gray name": mine,
    "My profile.Page.Main.Mine.Card.Beside.Gray email": mine,
    "My profile.Page.Main.Mine.Others": surface,
    "My profile.Page.Main.Mine.Others.How others see me": quiet,
    "My profile.Page.Main.Mine.Others.In chats": quiet,
    // ── quickdraw-game:start ──
    "My profile.Page.Main.Mine.Others.In the game": quiet,
    // ── quickdraw-game:end ──
    "My profile.Page.Main.Mine.Slow": quiet,
    "My profile.Page.Main.Mine.Failed.Why": quiet,
  }),
  glass: ({ surface, soft, first, wrong, can }) => ({
    "My profile.Page.Main.Mine.Card": surface,
    "My profile.Page.Main.Mine.Card.Beside.Name and pencil.Edit": can,
    "My profile.Page.Main.Mine.Card.Beside.My email": soft,
    "My profile.Page.Main.Mine.Card.Beside.Editing.Why not": wrong,
    "My profile.Page.Main.Mine.Card.Beside.Editing.Both.Save": first,
    "My profile.Page.Main.Mine.Card.Beside.Editing.Both.Cancel": can,
    "My profile.Page.Main.Mine.Others": surface,
    "My profile.Page.Main.Mine.Others.How others see me": soft,
    "My profile.Page.Main.Mine.Others.In chats": soft,
    // ── quickdraw-game:start ──
    "My profile.Page.Main.Mine.Others.In the game": soft,
    // ── quickdraw-game:end ──
    "My profile.Page.Main.Mine.Slow": soft,
    "My profile.Page.Main.Mine.Failed.Why": soft,
  }),
});
