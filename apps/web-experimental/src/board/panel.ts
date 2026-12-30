// What opens at the corner of a board: "Share" and "Agents". Our engine draws such a
// page over the board. It's in a shadow root, so the board's style sheet stays out of it.
import type { Screen } from "@fitzzero/quickdraw-ui/engine";
import type { Ink, Skin } from "@fitzzero/quickdraw-ui/skin";
import { play } from "@fitzzero/quickdraw-ui/web";
import { find } from "../app";
import { keptInk } from "../ink";
import { inOneLight, keptLight } from "../looks/light";

const STYLE = `
  :host { position: fixed; inset: 0; z-index: 2; display: grid; place-items: center; background: #0007; }
  .page { width: 100%; height: 100%; }
  @media (min-width: 700px) {
    .page { width: 520px; height: min(640px, 96dvh); border-radius: 20px; }
  }
`;

export interface Panel {
  /** Closes it, if it's open. */
  readonly close: () => void;
}

/** Opens with a press on `button`, which also has its name, and gives the focus back to it. */
export function panelOf<State extends object>(
  button: HTMLButtonElement,
  look: (ink: Ink) => Skin,
  screenOf: (close: () => void) => Screen<State>,
): Panel {
  const behind = [find("header", HTMLElement), find("main", HTMLElement)];
  let close = (): void => undefined;

  button.addEventListener("click", () => {
    const [host, style, root] = [
      document.createElement("section"),
      document.createElement("style"),
      document.createElement("div"),
    ];
    host.setAttribute("role", "dialog");
    host.setAttribute("aria-label", button.getAttribute("aria-label") ?? "");
    host.tabIndex = -1;
    style.textContent = STYLE;
    root.className = "page";
    host.attachShadow({ mode: "open" }).append(style, root);
    document.body.append(host);
    for (const element of behind) element.inert = true;

    const isOver = new AbortController();
    close = () => {
      if (isOver.signal.aborted) return;
      isOver.abort();
      page.close();
      host.remove();
      for (const element of behind) element.inert = false;
      button.focus();
    };
    const skin = inOneLight(look(keptInk()), keptLight());
    const page = play(root, screenOf(close), { skin });
    host.focus();
    // Unless it has closed something on that page already
    const escape = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !event.defaultPrevented) close();
    };
    window.addEventListener("keydown", escape, { signal: isOver.signal });
  });
  return {
    close: () => {
      close();
    },
  };
}
