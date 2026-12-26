// The one page of the experimental app so far. quickdraw-ui draws the boxes.
// It has no letters yet, so the words are ordinary HTML in index.html.
import { createQuickdrawConnection } from "@fitzzero/quickdraw-core/client/core";
import { createPlayer } from "@fitzzero/quickdraw-ui/web";
import { drawHome } from "./home";
import { type Seen, follow } from "./live";

/** The API's address, which scripts/build.ts writes in here. */
declare const API_URL: string;

/** Where the standard app serves this one (its next.config.mjs). */
const HERE = "/experimental";

function find<T extends Element>(selector: string, type: new () => T): T {
  const element = document.querySelector(selector);
  if (!(element instanceof type)) throw new Error(`index.html has no ${selector}`);
  return element;
}

const words = find("#words", HTMLElement);
const next = find("#next", HTMLButtonElement);

function say(text: string, button = "", press: () => void = () => undefined): void {
  words.textContent = text;
  next.textContent = button;
  next.hidden = button === "";
  next.onclick = press;
}

/** To the standard app's sign-in, which comes back to the page in "returnTo". */
function signIn(): void {
  sessionStorage.setItem("returnTo", location.pathname + location.search);
  location.assign("/auth/login");
}

function reload(): void {
  location.reload();
}

function tell(seen: Seen): void {
  switch (seen.is) {
    case "connecting":
      say("Connecting…");
      break;
    case "signed out":
      say("You are signed out.", "Sign in", signIn);
      break;
    case "failed":
      say("Your chats didn't load.", "Try again", reload);
      break;
    case "signed in":
      say(`${seen.name ?? "You"}: ${String(seen.chats)} ${seen.chats === 1 ? "chat" : "chats"}`);
  }
}

function start(page: string): void {
  const canvas = find("canvas", HTMLCanvasElement);
  const player = createPlayer(canvas);
  let chats = 0;
  const draw = (): void => {
    player.draw(drawHome(canvas.clientWidth, canvas.clientHeight, chats));
  };
  draw();
  window.addEventListener("resize", draw);
  if (page !== "") {
    say("This page isn't here yet.");
    return;
  }
  const connection = createQuickdrawConnection({ url: API_URL });
  follow(connection, (seen) => {
    chats = seen.is === "signed in" ? seen.chats : 0;
    draw();
    tell(seen);
  });
  connection.open();
}

// Both apps have the same addresses, this one with HERE in front.
const page = location.pathname.slice(HERE.length).replace(/^\/+/, "/");
find("#standard", HTMLAnchorElement).href = `${page === "" ? "/" : page}${location.search}`;
try {
  start(page);
} catch (error) {
  // quickdraw-ui says what is missing: WebGL2, for example
  say(error instanceof Error ? error.message : "This page didn't start.");
}
