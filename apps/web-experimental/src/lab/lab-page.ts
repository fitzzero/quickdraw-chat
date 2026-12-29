// The app's own component library: every part and every page in all its looks, side by side. All of it
// comes from the drawings, so whoever draws one more state sees one more look here, and writes no story.
import type { Drawing } from "@fitzzero/quickdraw-ui/draw";
import { type LabSkin, openLab } from "@fitzzero/quickdraw-ui/web/lab";
import { HOME } from "../app";
import { PUTS } from "../looks/every";
import { lettersOf } from "../looks/kept";
import type { Puts } from "../looks/look";
import { EACH_LOOK, LOOKS } from "../looks/names";
import { library } from "./library";

const [all] = await Promise.all([library(), ...EACH_LOOK.map(lettersOf)]);
const inLook =
  (puts: Puts): LabSkin =>
  (name) =>
    all[name].wears(puts);
openLab(document.body, {
  drawings: Object.fromEntries(
    Object.entries(all).map(([name, { drawing }]): [string, Drawing] => [name, drawing]),
  ),
  skins: Object.fromEntries(EACH_LOOK.map((look) => [LOOKS[look].name, inLook(PUTS[look])])),
  home: HOME,
});
