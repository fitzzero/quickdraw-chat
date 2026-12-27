// What this app puts into the upper corners of a board: the way back and the title at the left,
// "Share" and "Agents" at the right. The board stands them there beside its own things, inside of
// its shadow root. So their style comes along with them (board.html), and board.css can't reach them.
import type { Corners } from "@fitzzero/quickdraw-ui/web/board";
import { find } from "../app";

/** In a window that is less wide, the board has its tools at the bottom. */
const WIDE = 900;
/** In a wider one, so much of each half belongs to them. */
const TOOLS = 246;
/** Otherwise so much belongs to the other corner: the way back, and a title that one can still read. */
const TITLE = 148;
/** What "Share" and "Agents" are, as long as there's room for that. Each person who comes takes some of it. */
const STEPS = ["words", "signs", "only share"] as const;

/** Take what is in them from the page first, because `find` doesn't see it at a board. */
export function cornersOf(): Corners {
  const [start, end] = [find("#start", HTMLElement), find("#end", HTMLElement)];
  const fit = (corner: HTMLElement): void => {
    const { innerWidth: wide } = window;
    const isWide = wide >= WIDE;
    const room = isWide ? wide / 2 - TOOLS : wide - TITLE;
    for (const step of isWide ? STEPS : STEPS.slice(1)) {
      end.dataset["are"] = step;
      if (corner.offsetWidth <= room) return;
    }
  };
  /** Whoever knocks makes room for the threads. Their button is beside ours, and says whether they're open. */
  const watchesThreads = new MutationObserver(([change]) => {
    const { parentElement: corner } = end;
    if (change === undefined || corner === null) return;
    const isOpen = corner.querySelector(':scope > [aria-expanded="true"]') !== null;
    document.body.classList.toggle("talks", isOpen);
  });
  const watchesRoom = new ResizeObserver(() => {
    const { parentElement: corner } = end;
    if (corner === null) return;
    // Each board has corners of its own, and to watch the same one twice changes nothing
    watchesRoom.observe(corner);
    watchesThreads.observe(corner, { subtree: true, attributeFilter: ["aria-expanded"] });
    fit(corner);
  });
  watchesRoom.observe(end);
  window.addEventListener("resize", () => {
    if (end.parentElement !== null) fit(end.parentElement);
  });
  return { start, end };
}
