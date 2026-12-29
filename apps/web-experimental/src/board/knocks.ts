// Whoever is at the door of this board stands above everything else on it, until somebody
// has let them in or not.
import type { Who } from "@fitzzero/quickdraw-ui/board";
import { find } from "../app";
import type { Shares } from "./shares";

/** So many are there at once. Of the others, only the number. */
const SHOWN = 3;

/** Answers with how to show who is there now. */
export function knocksOf(shares: Shares): (people: readonly Who[]) => void {
  const list = find("#knocks", HTMLElement);
  const more = document.createElement("li");
  const cards = new Map<string, HTMLElement>();
  return (people) => {
    const shown = people.slice(0, SHOWN);
    for (const [id, card] of cards) {
      if (shown.some((who) => who.id === id)) continue;
      card.remove();
      cards.delete(id);
    }
    for (const who of shown) {
      if (cards.has(who.id)) continue;
      const card = cardOf(who, shares);
      cards.set(who.id, card);
      list.append(card);
    }
    more.textContent = `And ${people.length - shown.length} more`;
    if (people.length > shown.length) list.append(more);
    else more.remove();
  };
}

function cardOf({ id, name }: Who, shares: Shares): HTMLElement {
  const card = document.createElement("li");
  // whoever hears the buttons one by one hears for whom they are
  card.ariaLabel = name;
  const words = document.createElement("p");
  words.textContent = `${name} would like to come in`;
  const answers = [
    ["Let them draw", () => shares.letIn(id, "draw")],
    ["Only look", () => shares.letIn(id, "look")],
    ["No", () => shares.turnAway(id)],
  ] as const;
  const buttons = answers.map(([says, answer]) => {
    const button = document.createElement("button");
    button.textContent = says;
    button.addEventListener("click", () => {
      for (const one of buttons) one.disabled = true;
      // The card goes when the server says that they aren't there any more
      answer().catch(() => {
        words.textContent = `That didn't work. ${name} is still there`;
        for (const one of buttons) one.disabled = false;
      });
    });
    return button;
  });
  card.append(words, ...buttons);
  return card;
}
