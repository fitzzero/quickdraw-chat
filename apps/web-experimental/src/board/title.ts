// The board's title, at the top left. A press on it turns it into a field.
import { find } from "../app";

export interface Title {
  readonly show: (words: string, canChange: boolean) => void;
  readonly hide: () => void;
}

/** `rename` stores a new one, and rejects when that didn't work. */
export function titleOf(rename: (title: string) => Promise<void>): Title {
  const heading = find("h1", HTMLElement);
  const button = find("#title", HTMLButtonElement);
  const field = find("#name", HTMLInputElement);
  const only = find("#only", HTMLElement);
  let shown = "";
  let isTyping = false;

  function turn(isNow: boolean): void {
    const hasFocus = field.matches(":focus");
    isTyping = isNow;
    [heading.hidden, field.hidden] = [isNow, !isNow];
    field.removeAttribute("aria-invalid");
    // Whoever came here with the keyboard stays here
    if (hasFocus) button.focus();
  }
  async function save(): Promise<void> {
    const words = field.value.trim();
    if (!isTyping || field.readOnly) return;
    if (words === "" || words === shown) {
      turn(false);
      return;
    }
    field.readOnly = true;
    try {
      await rename(words);
      button.textContent = words;
      turn(false);
    } catch {
      // The words stay, so one can try again
      field.setAttribute("aria-invalid", "true");
    }
    field.readOnly = false;
  }

  button.addEventListener("click", () => {
    field.value = shown;
    turn(true);
    field.select();
  });
  field.addEventListener("keydown", (event) => {
    if (event.isComposing) return;
    if (event.key === "Enter") void save();
    if (event.key === "Escape") turn(false);
  });
  field.addEventListener("blur", () => void save());

  return {
    show: (words, canChange) => {
      shown = words;
      button.textContent = words;
      button.disabled = !canChange;
      only.hidden = canChange;
      if (!isTyping || !canChange) turn(false);
      document.title = words;
    },
    hide: () => {
      [heading.hidden, field.hidden, only.hidden] = [true, true, true];
      // it's nobody's business any more, also in the browser's tab
      [button.textContent, field.value, document.title] = ["", "", "Board"];
    },
  };
}
