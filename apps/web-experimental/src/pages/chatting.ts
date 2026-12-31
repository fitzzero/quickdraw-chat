// A chat for as long as the app is open: when it begins to listen and when it ends. So whoever comes back finds what
// became of what they have done.
import type { Resting } from "../resting";
import { LiveChat } from "./chat";
import type { Does, Own } from "./chat-own";
import { Writing } from "./chat-writing";
import { type Beside, BesideChat } from "./details-screen";
import type { Open } from "./frame-screen";
import { type Setter, app, connection, frame } from "./pages";

/** What is only true on the page of a chat. */
export interface State extends Own, Open {
  readonly beside: Beside;
}

export class Chatting {
  /** It isn't there before it's known who is here. */
  private live: LiveChat | undefined;
  public readonly writing = new Writing((words) => {
    this.live?.send(words);
  });
  public readonly beside: BesideChat;
  /** What each press does. */
  public readonly does: Does;

  /** `left` has the chats that go on listening after somebody has left them. */
  constructor(
    private readonly id: string,
    private readonly left: Resting,
  ) {
    const leave = (): void => {
      app.go("/chats");
    };
    this.beside = new BesideChat({ id, connection, leave }, async (title) => {
      await this.live?.rename(title);
    });
    this.does = {
      ...{ type: this.writing.type, send: this.writing.send },
      older: () => {
        this.live?.older();
      },
      again: () => {
        this.live?.again();
      },
    };
  }

  /** Somebody is here, and it's known who. What comes back ends that. When somebody else signs in, the page loads anew. */
  public begin(me: string, set: Setter<State>): () => void {
    const { id, left, beside, writing } = this;
    left.wake(id);
    const live = (this.live ??= new LiveChat(connection, { id, me }));
    live.start((talk) => {
      writing.take({ talk });
    });
    beside.start(me, (now) => {
      set(() => ({ beside: now }));
    });
    // The line can be back, too
    const stop = frame.follow(() => {
      writing.take({});
    });
    return () => {
      stop();
      if (!this.isStill) {
        writing.leave();
        beside.close();
      }
      live.rest();
      beside.rest();
      const end = (): void => {
        live.end();
        beside.end();
      };
      if (live.isWell) left.leave(id, end);
      else end();
    };
  }
  /** The page only begins once more, by its own link or with new code (../dev/standing.ts). So whoever types there goes on. */
  private get isStill(): boolean {
    const path = app.to("/chats/[chatId]", { chatId: this.id });
    return frame.now.me !== undefined && location.pathname === path;
  }
}
