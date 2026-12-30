// Where somebody has pressed last. Another look comes as a wave from there. A press in a drawing doesn't say where it
// was, but the window does, right before that.

/** A place in the window. */
export type Place = readonly [x: number, y: number];

let last: Place | undefined;
/**
 * With a key, nobody presses anywhere, nor when the page does a press again that came before its script
 * (../pages/written-here.ts). Then it's the middle of what was pressed. Something else can have the focus.
 */
function placeOf({ detail, clientX, clientY, target }: MouseEvent): Place | undefined {
  if (detail > 0) return [clientX, clientY];
  if (!(target instanceof Element)) return undefined;
  const { left, top, width, height } = target.getBoundingClientRect();
  return [left + width / 2, top + height / 2];
}
window.addEventListener(
  "click",
  (event) => {
    last = placeOf(event);
  },
  { capture: true },
);
/** Only right for whoever asks during the press. */
export const lastPress = (): Place | undefined => last;
