// What stands above the app's name on the home page: the tree. An app with a sign of its own takes that one out with one line,
// and then the folder ../tree can go:
//
//   import { LOGO as sign } from "../standard";
import { tree as sign } from "../tree/tree";

/** The tree has another size on a phone, and a logo is small enough for all windows. */
export const signOn = (device: "on a desk" | "on a phone") =>
  ({
    Pitch: "src" in sign ? "with a logo" : device,
    ...{ Tree: sign, "Small tree": sign, "Large logo": sign },
  }) as const;
