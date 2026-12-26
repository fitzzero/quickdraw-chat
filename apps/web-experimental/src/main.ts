// The home page. quickdraw-ui draws the boxes, and the words are ordinary HTML
// in index.html.
import { createPlayer } from "@fitzzero/quickdraw-ui/web";
import { HERE, connect, find, reload, signIn } from "./app";
import { drawHome } from "./home";
import { type Seen, follow } from "./live";

const words = find("#words", HTMLElement);
const next = find("#next", HTMLButtonElement);

function say(text: string, button = "", press: () => void = () => undefined): void {
  words.textContent = text;
  next.textContent = button;
  next.hidden = button === "";
  next.onclick = press;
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
  const connection = connect();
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
