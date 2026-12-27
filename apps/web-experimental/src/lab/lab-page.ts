// The app's own component library: every part and every page in all its looks, side by side. All of it
// comes from the drawings, so whoever draws one more state sees one more look here, and writes no story.
import type { Drawing } from "@fitzzero/quickdraw-ui/draw";
import { type LabSkin, openLab } from "@fitzzero/quickdraw-ui/web/lab";
import { HERE } from "../app";
import { keptInk } from "../ink";
import { bones } from "../looks/bones";
import type { Puts } from "../looks/look";
import { quickdraw } from "../looks/quickdraw";
import { library } from "./library";

const all = await library();
const inLook =
  (puts: Puts): LabSkin =>
  (name) =>
    all[name].wears(puts);
openLab(document.body, {
  drawings: Object.fromEntries(
    Object.entries(all).map(([name, { drawing }]): [string, Drawing] => [name, drawing]),
  ),
  skins: { Bones: inLook(bones(keptInk())), Quickdraw: inLook(quickdraw) },
  home: HERE,
});
