// The build has written the first page into its HTML (written.ts), so somebody sees that before this script has come.
// quickdraw-ui takes it over, and this is what belongs around that.
import type { Playing } from "@fitzzero/quickdraw-ui/web";
import { pageAt } from "./pages";

/** scripts/parts.ts writes in here which build this is. */
declare const BUILT: string;

/**
 * The element of what the build has written for this page and this window: a script in the HTML has taken the right
 * one. During a deploy, the HTML can be from another build than this script. And no build knows what stands behind
 * the `?`.
 */
function writtenIn(root: HTMLElement): HTMLElement | undefined {
  const found = root.querySelector<HTMLElement>(":scope > div[data-in]");
  const { file, asks } = pageAt(location.pathname) ?? {};
  const isIt = file === root.dataset.file && root.dataset.built === BUILT;
  const isAsked = asks !== undefined && new URLSearchParams(location.search).has(asks);
  const isRight = isIt && !isAsked && matchMedia(found?.dataset.in ?? "").matches;
  return isRight && found ? found : undefined;
}

/** What a script in the HTML keeps there for whoever is quicker than this one (scripts/written.ts). */
interface Early {
  /** The button that somebody has pressed last. */
  readonly pressed?: HTMLElement;
  /** The field in which they have pressed Enter. */
  readonly entered?: HTMLElement;
}
/** The page hears of both now. */
function catchUp({ pressed, entered }: Early): void {
  pressed?.click();
  entered?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
}

/** Where the first page begins, and what has to happen right after that. */
interface Beginning {
  readonly element: HTMLElement;
  /** `wear` puts its look on it once more. */
  readonly then: (page: Pick<Playing, "measure">, wear: () => void) => void;
}
/** Its code has to be there by now: until then, somebody can press something, or turn their phone. */
export function beginningIn(root: HTMLElement & Early): Beginning {
  // The style sheets of the first picture. They only know what one sees there (written.ts)
  const sheets = [...document.querySelectorAll<HTMLElement>("[data-first]")].filter(
    (sheet) => sheet !== document.documentElement,
  );
  const removeFirst = (): void => {
    for (const sheet of sheets) sheet.remove();
  };
  const written = writtenIn(root);
  if (written === undefined) {
    return {
      element: root,
      then: (page) => {
        removeFirst();
        // Some of these rules counted more than the page's own
        page.measure();
      },
    };
  }
  // By that, quickdraw-ui knows that these belong to the page, which was written for letters of the usual size
  for (const sheet of sheets) sheet.dataset["qd"] = "";
  return {
    element: written,
    then: (_, wear) => {
      delete written.dataset.for;
      delete written.dataset.in;
      // By now, quickdraw-ui has told the page what somebody has typed, and all else comes behind that
      catchUp(root);
      // It writes others, with all that the page can ever show, and in letters as large as somebody has set them
      wear();
      removeFirst();
    },
  };
}
