import type * as React from "react";

/**
 * Whether a key belongs to an input method that still composes a word
 * (Japanese, Chinese, Korean): Enter then takes the word and Escape drops it,
 * and neither may send or close the field. The key handler of every text field
 * starts with it.
 */
export function isComposing(event: React.KeyboardEvent): boolean {
  if (event.nativeEvent.isComposing) return true;
  // Safari ends the composition before it sends that Enter, and then only this
  // old key code tells
  // oxlint-disable-next-line typescript/no-deprecated -- nothing newer says it
  return event.keyCode === 229;
}
