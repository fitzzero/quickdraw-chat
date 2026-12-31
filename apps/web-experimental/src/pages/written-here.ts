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
/** The page hears of both now, and does `then` once somebody sees what came of it. */
function catchUp({ pressed, entered }: Early, then: () => void): void {
  pressed?.click();
  entered?.dispatchEvent(new KeyboardEvent("keydown", { key: "Enter", bubbles: true }));
  if (pressed ?? entered) requestAnimationFrame(() => setTimeout(then));
  else then();
}

/** Where the first page begins, and what has to happen right after that. */
interface Beginning {
  readonly element: HTMLElement;
  /** `hear` tells the page all that has come by now, and `wear` puts its look on it once more. */
  readonly then: (page: Pick<Playing, "measure">, hear: () => void, wear: () => void) => void;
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
      then: (page, hear) => {
        hear();
        removeFirst();
        // Some of these rules counted more than the page's own
        page.measure();
      },
    };
  }
  // The page was written for letters of the usual size. For any others, the HTML has asked for one more sheet
  // (scripts/looks.ts), and quickdraw-ui has to know that all of these belong to the page. Then it takes that as it is
  const isLarger = sheets.some((sheet) => sheet.matches('[href*=".letters-"]'));
  if (isLarger) for (const sheet of sheets) sheet.dataset["qd"] = "";
  return {
    element: written,
    then: (_, hear, wear) => {
      delete written.dataset.for;
      delete written.dataset.in;
      // Whoever has pressed something did that on the page that they saw. The server may have said by now that they have
      // to sign in, and with that, another page stands there. Or a long list has come, which takes a while to draw. So
      // the press comes first. By now, quickdraw-ui has told the page what somebody has typed
      catchUp(root, hear);
      // For usual letters, quickdraw-ui has written its own sheets by now, with all that the page can ever show. For
      // others, it does so once the page wears its look again, and in letters as large as somebody has set them
      if (isLarger) wear();
      removeFirst();
    },
  };
}
