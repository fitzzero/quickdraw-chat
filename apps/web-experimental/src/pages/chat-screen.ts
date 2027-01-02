// The page of one chat: what stands where on a desk and on a phone.
import { fill } from "@fitzzero/quickdraw-ui/draw/fill";
import { Resting } from "../resting";
import Drawing from "./chat-drawing";
import { look } from "./chat-look";
import { own } from "./chat-own";
import { Chatting, type State } from "./chatting";
import { type Around, hasRoom, onDesk, onPhone } from "./frame-screen";
import { signedOut } from "./nowhere-screen";
import { type OurPage, type Setter, frame } from "./pages";
import { isPhone } from "./windows";

/** What the bar says it's called: nothing yet, or no chat at all where one can't see any. */
const nameOf = ({ title, closed, error }: State["talk"]): string | null | undefined =>
  title ?? (closed === undefined && error === undefined ? null : undefined);

/** So many chats go on listening after somebody has left them. */
const left = new Resting(5);
/** Each one for as long as the app is open. */
const known = new Map<string, Chatting>();
function chattingIn(id: string): Chatting {
  const one = known.get(id) ?? new Chatting(id, left);
  known.set(id, one);
  return one;
}

/** What stands where. */
function pageOf(
  now: Around & State,
  mine: ReturnType<typeof own>,
  beside: Chatting["beside"],
  set: Setter<State>,
) {
  const { Details, Question } = beside.show(now.beside, now.talk.title);
  // Nothing stands beside a chat that isn't there
  const isOpen = mine.Main === "open";
  const isBeside = isOpen && hasRoom(now);
  const close = (): void => {
    beside.close();
    set(() => ({ open: null }));
  };
  const about = { Close: { says: "Close", onPress: close }, onClose: close, Details };
  const over = {
    Question: isOpen ? Question : null,
    "About the chat": isOpen && !isBeside && now.open === "details" ? about : null,
  };
  if (!isPhone(now)) {
    const { is, ...details } = Details;
    const desk = { ...onDesk(now, frame, set), ...mine, ...details, Details: is, ...over };
    // Nor does anybody find a word about its members, not even unseen
    const [Body, who] = isBeside ? (["open", "Members"] as const) : [null, undefined];
    return fill(Drawing, "One chat", { ...desk, Body, "Who's here": who });
  }
  const { Main, ...inside } = mine;
  const phone = { ...onPhone(now, frame, set), Main: { is: Main, ...inside }, ...over };
  return fill(Drawing, "One chat phone", phone);
}

const chat: OurPage<"/chats/[chatId]", State> = {
  // Until it says its own
  tab: ({ talk }) => talk.title ?? "Chat",
  skin: ({ puts }) => puts(look),
  start: ({ chatId }) => {
    const { writing, beside } = chattingIn(chatId);
    return { talk: {}, draft: writing.kept, beside: beside.now };
  },
  follow: (set, { chatId, me }) => {
    const one = chattingIn(chatId);
    one.writing.set = set;
    // While one develops, the page can begin with what another version of it had (../dev/standing.ts)
    set(({ beside }) => {
      one.beside.now = beside;
      return {};
    });
    return me === undefined ? undefined : one.begin(me, set);
  },
  show: (now, set) => {
    const { writing, beside, does } = chattingIn(now.chatId);
    writing.kept = now.draft;
    if (now.who === "nobody") return signedOut(now);
    const around = { ...now, chat: nameOf(now.talk) };
    return pageOf(around, own(around, does), beside, set);
  },
};
export default chat;
export { look };
