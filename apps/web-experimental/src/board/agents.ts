// "Agents", at the corner of a board: the keys with which they draw along from
// other machines. Our engine draws that page over the board. It's in a shadow
// root, so the board's style sheet stays out of it.
import type { QuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { play } from "@fitzzero/quickdraw-ui/web";
import { find } from "../app";
import { Keys } from "./keys";
import { keysScreen } from "./keys-screen";
import { keysLook } from "./look";

const STYLE = `
  :host { position: fixed; inset: 0; z-index: 2; display: grid; place-items: center; background: #0007; }
  .page { width: 100%; height: 100%; }
  @media (min-width: 700px) {
    .page { width: 520px; height: min(640px, 96dvh); border-radius: 20px; }
  }
`;

/** Offers them where the server takes keys. */
export function offerAgents(connection: QuickdrawConnection): void {
  const button = find("#agents", HTMLButtonElement);
  const behind = [find("header", HTMLElement), find("main", HTMLElement)];
  const keys = new Keys(connection);
  connection.onHello(({ userId }) => {
    if (userId === null) return;
    void keys.areTaken().then((areTaken) => {
      button.hidden = !areTaken;
    });
  });

  button.addEventListener("click", () => {
    const [host, style, root] = [
      document.createElement("section"),
      document.createElement("style"),
      document.createElement("div"),
    ];
    host.setAttribute("role", "dialog");
    host.setAttribute("aria-label", "Agents");
    host.tabIndex = -1;
    style.textContent = STYLE;
    root.className = "page";
    host.attachShadow({ mode: "open" }).append(style, root);
    document.body.append(host);
    for (const element of behind) element.inert = true;

    const isOver = new AbortController();
    const close = (): void => {
      isOver.abort();
      page.close();
      host.remove();
      for (const element of behind) element.inert = false;
      button.focus();
    };
    const copy = (text: string): Promise<void> => navigator.clipboard.writeText(text);
    const page = play(root, keysScreen({ keys, copy, close }), { skin: keysLook });
    host.focus();
    // Unless it has closed something on that page already
    const escape = (event: KeyboardEvent): void => {
      if (event.key === "Escape" && !event.defaultPrevented) close();
    };
    window.addEventListener("keydown", escape, { signal: isOver.signal });
  });
}
