---
paths:
  - "apps/web-experimental/**/*"
  - "apps/api/src/services/board/**/*"
  - "apps/api/src/board-tools*"
  - "apps/api/src/__tests__/**/board*"
  - "apps/api/src/services/inputs/**/*"
  - "packages/shared/src/contracts/board.ts"
  - "packages/shared/src/contracts/inputs.ts"
  - "packages/shared/src/board-wire.ts"
  - "apps/web/next.config.mjs"
  - "apps/web/src/components/layout/ExperimentalSwitch*"
  - "apps/browser-tests/tests/both-apps.spec.ts"
  - "apps/browser-tests/tests/board.spec.ts"
  - "apps/browser-tests/tests/pages.spec.ts"
  - "apps/browser-tests/tests/admin-here.spec.ts"
  - "apps/browser-tests/tests/looks.spec.ts"
  - "apps/browser-tests/tests/wave-here.spec.ts"
  - "apps/browser-tests/look-steps.ts"
  - "apps/browser-tests/tests/files-here.spec.ts"
  - "apps/browser-tests/tests/develop-here.spec.ts"
  - "apps/browser-tests/develop-steps.ts"
  - "apps/browser-tests/tests/first-here.spec.ts"
  - "apps/browser-tests/first-steps.ts"
  - "apps/browser-tests/tests/home-here.spec.ts"
  - "apps/browser-tests/tests/inputs-here.spec.ts"
  - "apps/browser-tests/tests/tree-here.spec.ts"
  # ── quickdraw-game:start ──
  - "apps/browser-tests/tests/snakes-here.spec.ts"
  # ── quickdraw-game:end ──
  - "apps/browser-tests/tests/letters-here.spec.ts"
  - "apps/browser-tests/letters.ts"
  - "apps/browser-tests/tests/lab.spec.ts"
  - "apps/browser-tests/tests/mine-here.spec.ts"
  - "apps/browser-tests/tests/scripts-here.spec.ts"
  - "apps/browser-tests/alone*"
---

# The quickdraw-ui app

The web app that everybody gets, drawn on a canvas by `@fitzzero/quickdraw-ui`. The
standard one in `apps/web` (Next.js and Material UI) is one press away. Both have the same
addresses, server, session and live data. The folder and the markers have their names from
the time when it was an experiment.

- **No React, no Next.js, no Material UI.** quickdraw-core comes from
  `@fitzzero/quickdraw-core/client/core`. Its `/client` entry brings React
  along, and then the build refuses.
- **Next.js sends it, beside the standard app.** That app's build ends with `bundle`
  here, which puts plain files into `apps/web/public/_ui/`, and Next.js sends them
  (`apps/web/next.config.mjs`). No page can have that address, because Next.js makes none
  of a folder whose name begins with an underscore. Bundling comes last, because a server
  that is built where it runs serves the new files at once, and only knows their names after
  its restart. Without the standard app, it's a folder that quickdraw-ui's own server sends
  ([below](#without-the-standard-app)).
- **A new page** stands in the frame that all pages of the app share (below). It's one line
  in `src/ours.ts`, with its address and the name of its HTML. Then the compiler asks for its
  entry in the table of pages (`src/pages/pages.ts`), the build writes its HTML, the web server
  sends it, and the browser tests of the standard app's page run against it. For Cloudflare without the
  standard app, it also needs its line in `apps/web-cloudflare/alone/wrangler.jsonc`, and a unit test asks
  for that. Its code comes only when somebody goes there. Only what isn't a page of the app, such as a board in the whole
  window, is an HTML file with a script of its own: both are in `scripts/parts.ts`, and its
  address is in `src/ours.ts` (`DOCUMENTS` in each). What several scripts have in common
  ends up in files that they share.
- **A page that quickdraw-ui draws has a file for each of these,** as a chat in
  `src/pages/`: the drawing (`chat-drawing.ts`), what it shows for which state
  (`chat-screen.ts`), its live data (`chat.ts`), and its look (`chat-look.ts`).
  The live data knows no page, so a test runs it against the real server.
- **The page itself is the `export default` of its screen,** as quickdraw-ui's `docs/pages.md` has it:
  what stands in the browser's tab, what it wears, how its state begins, what it listens to as long as
  somebody is there (`follow`), and what it shows for all that is true right now (`show`). Its type is `OurPage`, which asks
  each page for its `skin: ({ puts }) => puts(look)`.
- **Words that only show what can stand there are an `.example`** in the drawing, such as
  a name in a list. Then the compiler asks the screen for the real ones.
- **The browser tests of the standard app are this app's too**
  (`apps/browser-tests`), and each of our pages has to pass them. One that doesn't do yet
  what the standard one does stands in `begun` there (`apps.ts`). They need real links,
  buttons, fields, headings, rows, dialogs and a `main`, with the standard app's
  names. These may be invisible, but they lie where the thing is drawn, or a
  click goes nowhere.
- **One signs in on a page of our own** (`src/pages/signin-screen.ts`), and `comeBackHere`
  (`src/app.ts`) leaves where from. `signInWith` gives that page to the server as `returnTo`, and every provider
  leads straight back there. A sign-in that failed or was called off lands on `/auth/login`, and the tab still
  knows where one came from. On any other page `app.ts` forgets it. `waysToSignIn` of quickdraw-core says which
  ways the server has, and asks it once more when it doesn't answer.
- **Who is at a page** is `whoIsHere(connection)` of quickdraw-core: one for each connection, made before that
  opens. `Frame` and `Boards` have their own, and the page of a board hands its one to `openOne` and `Door`. It
  loads the page anew for somebody else, and asks the server again when somebody comes back to a page whose
  session is over.
- **What the browser keeps goes through `src/storage.ts`.** Some browsers keep nothing for
  some pages, and throw when they're only asked.
- **The name of each script, style sheet and font says what is in it.** All of them are in `chunks`, and a browser
  keeps what is there for a year (`KEPT` in `apps/web/next.config.mjs`), so a second visit asks for none of it. One rule by
  path is enough for that, on every server. During a deploy, a new page can ask an old server for a name
  that only the new one has. That's a 404, and nobody keeps it. `scripts/served.ts` looks at all of it on the finished
  image, and `files-here.spec.ts` at what a browser makes of it.
- **A page loads only the functions of quickdraw-core that it uses.** `forPages`, from core's `bundler`, does
  that in `scripts/together.ts`: it reads the names in each `import { … }`, so an `import * as` would bring all of
  core along. Of a contract, a page gets what the client reads (`packages/shared/tsup.config.ts`), and none of
  its schemas and descriptions. While one develops, all of core is there.
- **In a finished build, a drawing is data** (`scripts/drawings.ts`): what quickdraw-ui's `drawing` makes of it, which
  its docs call a `tree`. So no phone looks for mistakes in it again, and no page loads the words that one can draw
  with. Such a file has nothing but `export default drawing({ … })`, and its name ends with `-drawing.ts`. Three words bring
  code along, `table`, `choice` and `slider`, and quickdraw-ui's `writeData` writes a file that asks for that by itself. While
  one develops, that word is there. So only a finished build shows when that goes wrong: then nobody can choose anything.
- **Whatever fills a drawing takes `fill` and `each` from `/draw/fill`.** `/draw` has them, too, but also all words that one
  can draw with. A board and the library know those, so each page would load them, and the build refuses that (`checkInputs`
  in `scripts/written.ts`).
- **A page loads some twenty-five files, and not forty** (`scripts/together.ts`). esbuild makes a file for whatever exactly
  the same scripts need, and here each page and each look needs something else. So in a finished build, every script also
  names what all pages have. A page names all of that, but a look, a board or the library only what is quickdraw-ui's:
  if one of those named `pages.ts`, it would open a second line to the server.
- **Nothing stands behind the address of a script,** such as `?v=`. Another script would ask for it without that, and a
  browser runs a file once for each address that leads to it. `files-here.spec.ts` counts how often each of them runs.
- **A page that is opened during a deploy gets well by itself.** Without its scripts nothing
  on it would run. So it asks for itself every two seconds, stays as it is until the web server
  answers, asks for its files past the browser's cache, and then loads again
  (`comeAgain` in `scripts/parts.ts`). And a server that takes a connection and says nothing is asked
  again after eight seconds (`src/app.ts`).
- **What draws a page comes behind it, and a page works without that.** Until then, the browser shows the page as
  HTML. quickdraw-ui asks for these files by itself, once the page is there. When they don't come, as after a deploy,
  it says so in one line of the console, and asks again when the line is back. So `comeAgain` hears nothing of it, and
  such a page isn't loaded again. `files-here.spec.ts` signs in and sends a message on one. Since nobody would see
  that they're missing, `scripts/served.ts` looks for them on the finished image.
  - The HTML doesn't name them. On a slow phone, the first press would work 0.1 seconds later, wherever a web server
    doesn't send first what is urgent.
  - A board draws from the first moment on, so its own script has all that it needs for that. The lab never asks for
    these files, because the browser draws everything there.
- **The browser runs our scripts, and no others.** Each page has its policy in its own HTML, before anything
  else (`scripts/policy.ts`). It's enforced on every server, and in `bun run dev`, too. A file runs when it
  comes from this site, and a script in the HTML when the policy names it by what is in it.
  - _A script in the HTML_ works by itself, as long as nothing changes the page after `sent`
    (`scripts/parts.ts`). In a finished build it stands there without its spaces and remarks.
  - _Code in an attribute never runs,_ such as `onclick="…"`, nor does an address that begins with
    `javascript:`, or a text that is made into code. Listen for the event instead.
  - _Something from elsewhere_ is one address in `policyFor`: a script that counts visits, or a server that a
    page asks. A sound, a video or a frame needs a line there even when it comes from this site. A CDN can add a
    script by itself, and that one is refused, too. A page never loads again for it.
  - _In a browser test, a refusal is an error:_ it says which page asked for what. quickdraw's `open` hears it.
    `scripts-here.spec.ts` opens every page, and puts scripts into it by
    force. `scripts/served.ts` looks whether a server sends each page with its policy.
  - _Styles may still stand in the HTML,_ because quickdraw-ui writes some while a page runs.

## While one develops

`bun run dev` runs `scripts/dev.ts`. It makes each file when a browser asks for it, and after a change only what is
another one, all in memory. It listens 10,000 above the web server's port, where only this computer reaches it, and
Next.js passes on what is ours (`from` in `apps/web/next.config.mjs`). So a phone in the same network and a
preview have it at the same address, and hear of changes, too.

`bun run dev:alone` shows this app by itself, without Next.js. `scripts/dev.ts --alone` listens at the web server's port
then, for the whole network, and knows each address itself (`nameAt`). With it run the API, and the packages whose changes
come to a page or start the API anew (`with` in `turbo.json`). All below holds for both commands.

- **A change in a drawing, a look or a screen comes into the page that is open,** in about a quarter of a
  second. Everything stays: the text in a field with its cursor, dialogs and menus, and how far one had scrolled.
- **Any other change loads the page, by itself:** in what all pages begin with, such as `frame.ts`, in the HTML and
  the CSS, in quickdraw-ui or the contracts, and also in the list of boards, a board or the lab. After about half a
  second, the page goes on with what was typed and open, and where one was. Two things begin anew: a list has its
  newest rows, without older ones that somebody had loaded, and a board has its own zoom.
- **For quickdraw-ui, an open page stays the same one,** and only its code is another (`src/dev/standing.ts`). With
  another drawing or look, the old code goes on, so its live data does, too. Other code first has to show the page as
  it is. When that goes wrong, nothing has changed. Then its live data begins anew.
- **What is open or typed stands in the state of its screen, as a word:** `question: "delete"`, or the id of what a
  dialog is about. The next code begins with that (`src/dev/going-on.ts`). Whatever is on its way is a `true`, such as
  `isSaving`, and never goes over, because only the old code would hear the answer. What is open and stands anywhere
  else closes with each change. What `editsOf` keeps does, too, once the page has other code: what saves by itself is
  sent then, and what waits for a button is gone.
- **A mistake is one line at the top of the page,** with the file and the line, and the page stays as it was. When
  the code only fails as it runs, there's just the file, and the browser's console says more.
- **A page that is open doesn't get a file that is only half written.** Most editors empty a file before they write it.
  So a build waits for one that has just become empty, for a second at most (`EMPTY` in `scripts/dev.ts`). And when
  somebody saves something while it runs, no page gets that build, but the next one. Only a page that is loaded in
  exactly that moment can still say that something is missing, until the file is written.
- **A new page needs `bun run dev` or `bun run dev:alone` anew,** because the web server reads `src/ours.ts` only when it
  starts. So does a change in `scripts/`.
- **A script is called by what is in it** (`scripts/named.ts`), so the old code and the new one share whatever hasn't
  changed, such as the frame and the line to the server. Whoever takes a change back gets the first file again, as it
  was left. So no code may write into what a file exports.
- **A finished build has nothing of this.** The build writes `WATCHING` into the code, and whoever uses `src/dev`
  asks for that first. `scripts/served.ts` looks for its names (`DEV` in `src/ours.ts`) in all that a server sends.
  And `develop-here.spec.ts` changes a copy of the app, never the repository.

## Without the standard app

`bun run build:alone` makes `apps/web-experimental/dist`, and `bun run --cwd apps/web-experimental start` sends it:
`quickdraw-ui start`, which needs only Node, at the port that `PORT` says. `docs/hosts.md` of quickdraw-ui says where else such
a folder runs. On Cloudflare's server, it has a small Worker beside it (`apps/web-cloudflare/alone`, `web-cloudflare.md`).
What is deployed, the web image and the Worker at Cloudflare, still has both apps.

- **It's the same build, with other names for the HTML** (`fileFor` in `scripts/alone.ts`): each page lies where its
  address says, such as `chats/any.html` for every chat. `404.html` is for all that nobody has.
- **Two lists in there say what a server does.** `_redirects` has the pages with an id in their address, and `_headers` what
  protects a page and what a browser may keep. Whoever changes a header in `apps/web/next.config.mjs` changes it in
  `scripts/alone.ts` as well. `PROTECTS` in there also counts for `bun run dev:alone`.
- **The icons, the service worker and the words of the home page** still come from `apps/web`, when it's built.
- **`bun run test:alone` tries it:** `scripts/served.ts --alone` asks that server first, as it asks the other two, and a
  wrong header ends the run there. Then come the browser tests about what a server says, and about signing in
  (`apps/browser-tests/alone.config.ts`). `bun run test:alone-cloudflare` does the same on Cloudflare's server
  (`alone-cloudflare.config.ts`). In CI, the job `alone` tries both.
- **What only the standard app has isn't there:** the pages of each of the admin's services, for example, are "Not
  Found". And the button "Standard app" loads the same page again, or the home page from one that only this app has.

## Two apps at the same addresses

- **A cookie says who wants the standard app** (`CHOICE` in `src/ours.ts`), and everybody else
  gets this one. `apps/web/next.config.mjs` sends our HTML before Next.js looks for a page of its
  own, unless the cookie is there. It has to be a cookie, because the server decides before it
  sends anything. Whoever sends a link around sends it for both apps.
- **A page that only one app has is there for everybody.** The game, the page of each of the
  admin's services (`/admin/<service>`) and `/discord` are the standard app's, and
  the boards, the lab and the page with every input are ours. An address that no page has is our "Not Found",
  with status 404. A rewrite answers 200 with each file that it sends, so a route of Next's sends this one
  (`apps/web/src/app/%5Fui/nowhere`). And a page of ours that waits for the web server takes a 404 for an
  answer, too.
- **The switch stands in the bar of both apps** (`toStandard` in `src/app.ts`, and
  `ExperimentalSwitch.tsx` in the standard one). It changes the cookie and loads the same address
  again. From a page that only one app has, the other one begins at its home page. Which ones are only
  ours, the build finds out (`ONLY_HERE` in `scripts/parts.ts`).
- **On a phone, the switch is only its sign ⇄,** in both apps: on a small one, a title leaves no room
  for the words. Whoever listens hears them all the same. Other computers have wider letters than yours,
  also the one in CI. So `pages.spec.ts` looks at the bar with wider ones than any phone has.
- **From one app to the other there's always a real load.** quickdraw-ui only goes to what stands in the
  table of pages (`src/pages/pages.ts`), and any other link is the browser's. Next's own router asks for
  the page of a link by script, gets one line instead of our HTML (`elsewhere.txt`), and then loads the
  page. And after a change, Back can come to an entry that the other app has made without loading
  anything. Then quickdraw-ui loads the page when it isn't in the table, and Next.js does so by itself.
- **Nobody gets the other app out of a cache** (`keptAt` in `next.config.mjs`). A browser may keep our
  page, and asks again when the cookies are others. It keeps none of the standard app's there, because
  Next.js writes its own `Vary` over ours. A page that comes back whole with Back looks at the cookie
  itself (`pageshow`, in both apps). `scripts/served.ts` checks what the web image says, and
  `both-apps.spec.ts` what a browser makes of it.
- **It was below `/experimental` until 29 December 2026.** Whatever has that in front leads to the
  same page without it, with its question, because links to boards were sent around.
- **The home page says the same to a search and below a link in both apps:** its words are in
  `apps/web/src/lib/site.ts`, and `aboutOf` (`src/pages/written.ts`) writes them into the HTML of each
  page that isn't only for whoever is signed in.

## Pages in the frame

`src/pages/`, at `/` and below. The home page has no frame around it (below), and all else holds for that one, too.

- **One script for all of them** (`pages-page.ts`), one line to the server, and one `Frame`:
  who is here, and their latest chats. So nothing of that is asked for again when somebody goes on, and
  every page has it in what is true there (`Shared` in `pages.ts`). A page borrows the frame's parts in
  its drawing (`frame-parts.ts`), and its screen fills them with `onDesk` and `onPhone`. What lies over a page, such
  as a menu, stands in the page's own state (`open`), so it closes when somebody goes on. The frame by itself
  (`frame-drawing.ts`) is only for the library and for types. No page may load it, or each phone would draw it for
  nothing.
- **Each page is there before the script comes,** because the build writes it into its HTML
  (`written.ts`, and `scripts/written.ts`): what its own screen shows as long as nobody is known and
  nothing has come (`first.ts`), for each width of the window (`windows.ts`), by day and at night.
  Nobody keeps a second page for that. Then quickdraw-ui takes over what stands there and writes
  nothing anew (`written-here.ts`), if both are from the same build. So a page's first state is what most
  people see of it on a slow phone, and whatever would blink or move a moment later doesn't belong
  there: where "Sign in" or a name will be, there's a gray place, as high as that.
- **What the build can't know, a few lines in the HTML do** (`scripts/written.ts`): which window this
  is, which look and ink somebody has chosen, and how far somebody had scrolled who comes back. The page
  for a phone stands in there, and those for wider windows in a `<noscript>` each, so nobody finds
  anything twice. Every other look has style sheets in files of its own (`sheetsOf`). And what somebody has
  typed or pressed before the script came isn't lost, nor is Enter in a field that does something with it. The page
  does that first, and hears of all news right after somebody sees what came of it (`catchUp` in `written-here.ts`):
  they have pressed it on the page that they saw, and a long list takes a while.
- **Letters are as large as somebody has set them,** in their browser or on their iPhone, from the first picture
  on. In a page that runs, quickdraw-ui does that. Before that, the HTML looks whether they're the usual ones, and
  asks for one more style sheet if not (`letters-<look>`, `lettersFor` in `src/pages/rules.ts`). Until
  the script comes, only a `row.wraps` goes on in a new line, so any other that is very wide can reach out of the
  window then. Chrome on Android wants to be asked for it (`text-scale` in `pages.html`). Only a board doesn't ask,
  because its bars have fixed sizes. In a row, a width that a drawing gives to words grows with them, but one on a box
  around them doesn't.
  **So a number in a table has no box with a width of its own,** such as `row.wide(48)`: it would break in the middle.
  What is too long for its place, such as somebody's address in the menu, goes on in the next line, and that's fine.
  `letters-here.spec.ts` reads each word of all pages at twice the size.
- **What the device remembers for the first picture is no secret** (`awaited.ts`): how many chats stood
  in the menu. No name, no title and no id, because the next person here would see that before the
  server has said who they are.
- **`first-here.spec.ts` compares the picture of a page before its script with the one after it,** and
  `scripts/served.ts` what a server sends: each address its own HTML, which asks for its scripts in its first
  lines and has at most 20 KB. So it has no rules for what no box in there is, such as disabled
  (`src/pages/rules.ts`). Only an address that no page has gets `pages.html`, which is empty until the
  script comes. What a page reads behind the `?` stands in the table with its address (`/auth/login?error`).
  No build knows that, so such a page is written anew when it's there.
- **The first title that is there right now is the page's main one.** While a page runs, quickdraw-ui hands
  that on in `aria-level`, which Playwright's `level` doesn't read. A test asks `mainTitles(page)`
  (`pages-steps.ts`), or looks for a title in the bar (`banner`).
- **Whoever has done something since the HTML came isn't sent back** to where they were when they load a
  page again or come back to it. quickdraw-ui sees that, because the HTML says how far it has scrolled a
  list by itself (`dataset.scrolled` in `scripts/written.ts`). So a test of that also goes there with
  `reload` and `goBack`, and not only for the first time.
- **quickdraw-ui goes from page to page without loading.** So whatever a browser would do by itself is
  its matter: a new tab with Ctrl or the middle button, Back and forward, the title in the tab, and that only
  the last press counts. It asks for the code of a page as soon as the mouse or a finger is on its link.
  From our code, one goes there by address: `app.go("/chats/[chatId]", { chatId })`.
- **Any other link is the browser's.** The standard app can have that page, or nobody has it, and then the
  web server says so with our "Not Found". A link to another site opens beside this one (`pages-page.ts`).
- **After a deploy the code of the next page has another name.** When it doesn't come, the address is loaded
  for real, but only once the web server answers. Until then, the page before it stays, and after a second it
  says "Reconnecting…" (`here.goingTo`). It also does that when the code only takes long.
- **Where somebody is on a page, only quickdraw-ui knows:** how far each list is scrolled, and what has the
  focus. It keeps that in each entry of the browser's history. The app looks nothing up and scrolls nothing
  by itself.
- **Whoever comes back sees at once what was there.** `start` gets what was true on the page when they left
  (`before`), and a chat has a `Chatting` of its own for as long as the app is open. When another person
  signs in, the page loads anew.
- **After an update of the server** that a page is too old for, quickdraw-core loads it again
  once. When that didn't help, the frame says so (`who` is "too old") and offers it.
- **What this app takes from the standard one comes through `src/from-standard`,** and for the scripts
  through `scripts/standard.ts`. Each file there has the name of the one it's from, and only hands on what is
  used here. A new thing from over there gets such a door, too: `only-here.int.test.ts` is red without one.
- **The app's name, its words for errors and the address of its code** come from there (`standard.ts`), so a
  fork changes them in one place, which is the standard app's own files.
- **The words of the home page don't take that way,** or all pages would load them: only their type has a door.
  The build writes them into the code (`landing` in `scripts/standard.ts`, `LANDING`). The page's lists come
  through doors, but only `home-words.ts` imports them, and not `standard.ts`, for the same reason.
- **What quickdraw-ui can't do yet** is marked with `quickdraw-ui, to go with a later version`,
  beside the smallest thing that does it here. A newer version takes both away. Right now: a row that goes on in the next
  line begins each of them at the left, so the names of what this is built with are cut into rows (`inRows` in
  `home-screen.ts`). A long title in the bar goes on in the next line. A page's policy still allows styles in the HTML
  (`scripts/policy.ts`). No box
  can say how much of the window it takes at least (`So high` in `home-drawing.ts`). What lies on top of a page is no
  `<header>`, and Tab only comes to it after the page (`Bar`, in the same file). A sheet that ends in one point is half as
  strong there, so a leaf has a blunt tip (`src/tree/crown.ts`). A
  stroke that has waited for long is made anew (`OLD` in `board-wire.ts`). And the server counts what a `Room` leaves
  out of its weight (`weight.ts`), asks it with an empty stroke whether it has drawn one already (`drawing.ts`),
  shortens what it keeps of a refusal (`size.ts`), and gives out copies of an older drawing (`pins.ts`).
  <!-- ── quickdraw-game:start ── -->
- **A query that somebody watches** is `watchQuery` (`watched.ts`): it asks again when its
  models have changed, and after a lost connection. Core's `holdQuery` does that too, but the page
  that asks would load 3 KB more for it.
  <!-- ── quickdraw-game:end ── -->
- **A box called `Main` is the page's `<main>`, and `Header` its `<header>`,** on a desk and on a
  phone. So every page has a `Main` that is always there, and has its states inside of it.
- **Cards go on in the next line by themselves** (`row.wraps`), by the width that the drawing gives them at least:
  `Card: link.column.wide(250).rest.many({ … })`. No word says how many stand beside each other at most. So that width is
  large enough that a fourth one has no room. One or two cards alone share the whole line. On the home page, three cards and
  the room between them are as wide as their section, in whole pixels (`What you get` in `home-drawing.ts`). Between two
  pixels, their words would look a bit different once the engine draws them, and `first-here.spec.ts` sees that.
- **A menu stands at its button** (`above` and `below` in `frame-parts.ts`), and so it does on
  every page that borrows both of them. On a phone, what is about oneself opens at a button in the
  sidebar, so that stays open meanwhile (`onPhone`).
- **A page that's only for whoever is signed in** shows `signedOut(now)` as long as `who` is "nobody"
  (`nowhere-screen.ts`). That's a page of its own, "Sign In Required", and quickdraw-ui puts it there at the same
  address, with its title in the tab. The private one keeps its state meanwhile. So when somebody signs in
  again in another window and comes back to this one, what they had typed is still there. No server tells this window
  of it, so it asks as soon as somebody looks at it (`whoIsHere`). Whoever signs in with the
  button of this page loads it anew, and what they had typed is gone. `editsOf` keeps what
  isn't saved while the session has ended, too, and has it again once the same person signs in. When somebody else
  does, it's gone. So no page needs a copy of that in its own state.
- **`me` is known before `who`** (`frame.ts`): whose session it is, before what they're called. A page
  asks for its data with `me`, so it waits for no name, and it's there when that never comes.
- **At `/admin` and below, the menu has the services in the place of the pages** (`Admin menu` beside `Menu` in
  `frame-parts.ts`), with "Back to App" at its lower end. All else of the frame stays. Whoever has nothing to
  look after, or isn't signed in, keeps the menu of the pages (`hasServices` in `frame-screen.ts`).
- **What somebody may look after** is `watchServices` (`admin.ts`), which is `holdAdminServices` of quickdraw-core. That
  one says itself why a service gave no answer (`error`), and asks again (`refresh()`). `watchServices` keeps what is
  shown while it's loading (`isLoading`), but for what somebody has no right to any more, and gives the `error` only when
  no service has answered. The admin's page asks for it on the first visit and hands
  it to the frame (`services`), and from then on it stays live. With only one service, the page goes on to that by a
  real load that takes its own place in the history (`goInstead`), because the standard app has the tables.
- **When the server takes long to wake up, the page itself says so** (`isSlow`), as the sidebar does,
  which nobody sees on a phone. The words come below the gray places, so nothing moves for them.
- **On paper, nothing stands beside the page** (`pages.css`): neither the menu nor a chat's members.
- **What the chat is called that somebody is in** stands in the bar and in the browser's tab. Its page
  hands it to the parts of the frame (`chat` in `frame-screen.ts`). Until somebody knows it, that's `null`,
  and its place is gray.
- **`myChats` is one subscription,** for the sidebar and the list. So nobody asks for it with a
  `limit`: the first who holds a list says how large its pages are.
- **A message is the same object as long as nothing in it changes** (`chat.ts`), so a new one costs one
  row and not a thousand. What is on its way and what was refused stand in lists of their own below
  the others, because a row has the boxes of all its states in the page, also those that aren't there.
- **Enter in a chat is never forgotten** (`chat-writing.ts`). While the messages aren't there, or
  the last one is still on its way, nothing can go. So it goes as soon as it can: once, and what stands in
  the field by then. Whoever has emptied the field sends nothing, and whoever has gone on doesn't have to
  come back for it.
- **What somebody does is there at once,** by core's `mutationOf`: a message, and the new name of a chat. When
  the server refuses, core takes it back. The list says which messages are on their way
  (`pending`), which ones have lost their answer with the line (`checking`), so that core asks the server
  about them, and which ones were `refused`, each with its `retry()` and `dismiss()`. And when the server
  refuses the list just as the line comes back, core asks for it again by itself, after about a second and then
  less and less often. So nothing in `chat.ts` does. What one types or chooses goes by `editsOf` ("What somebody
  changes").
- **A late answer changes nothing on the page after that.** What somebody has done outlives the page
  where they did it: core keeps a message that is refused meanwhile for whoever comes back, and
  `details-screen.ts` what became of an invitation. And what says its
  first word at once does that in a `start` of its own, because that word can lead back to the place
  where it's just being made. A page that leads elsewhere does it by `frame.follow`, and never while it
  says what it shows: quickdraw-ui refuses that.
- **The messages of the last five chats that somebody has left go on listening** (`resting.ts`), so
  whoever comes back has all of them at once, with the news in them and at the same line. There's one
  `LiveChat` for each chat as long as the app is open. It tells its page from `start` to `rest`, and
  holds what it has from the server until `end`. What has failed doesn't rest, and what has closed
  meanwhile is asked for anew.
- **Who's in a chat is only live for the one that somebody looks at** (`members.ts`). The server tells
  each connection of one chat's members: of those that it has asked for last. So they're asked for with
  every visit, and until the answer the old ones stay on the page. A chat that rests never asks, or it
  would take the place of the one that is there.
- **What somebody may do comes from the server,** and only decides which buttons and questions are there.
  A question goes with the right to answer it. The server looks at every call by itself.
- **What stands beside a page** is drawn once, inside of what goes around it on a desk (`Aside`) and
  over the page (`About the chat`). `hasRoom` (`frame-screen.ts`) says which one is there.
- **Who has written a message** is said once for as long as they go on: within five minutes, and on
  the same day. Each message looks at the one above it. So when that one goes, or older ones come in,
  the next one says it.
- **What a page says that has nothing to show** is `sorry` (`frame-screen.ts`), with the button
  that helps then.
- **Notifications are quickdraw's push kit** (`pushOf`), as in the standard app (`usePush`).
  `notifications.ts` only has the words for what went wrong.
- **A page can have no frame,** such as the one where one signs in. Then its look has no name
  (`lookOf(Drawing, undefined, …)`), and nothing of the frame is in it.
- **What went wrong has one tone,** `wrong` with `wrongWords`: words in the middle, by themselves,
  that nobody takes for a field or a button. What is wrong with a field, a choice or a switch stands below it, at
  its left edge. Then its own edge is thicker, and as red as those words: `putsOn` in `look.ts` says that for each
  look. The bones have no red, so there it's only thicker.
- **All that holds for the pages holds in each look.** Their browser tests run in the bones, and once more
  in the glass (`playwright.config.ts`).

## What somebody changes

`/inputs` has every input that quickdraw-core and quickdraw-ui have, and each of them holds a real value, in the
row that a person has in `inputsService`. So one sees there how each is saved, refused, and followed by another
window.

- **`editsOf` keeps what somebody changes until the server has it** (`inputs.ts`, `profile.ts`). The row itself comes
  from where the page has it already. `edits.of(row)` gives each input just what its box takes, so an input is one
  line: `Name: its.text("name")`.
- **There's one for each kind of box:** `text`, `long` (many lines) and `number` for a `field`, `toggle` for a `toggle`,
  and `choice`. When a field may be empty, the line says what it is then: `its.text("email", null)`.
- **There are three ways to save.** With `"each"`, the usual one, every input saves by itself: with Enter, as somebody
  leaves it, a text of many lines after a pause as well, and a switch or a choice at once. With `"together"`, nothing goes
  before somebody presses `save`. And `"new"` is for a row that isn't there yet.
- **`its.save` and `its.back` go to a button as they are.** They are `null` as long as there's nothing to press for, and
  `save` also while it's on its way. In code, that's `its.save?.()`.
- **What is wrong stands at its field, in the words of the contract's schema:** `.min(1, "What are you called?")`. The
  server says them, because no page has a schema. `check` is for what a page can say by itself, such as two days in the
  wrong order, or a number that is none. It's only asked about what somebody has changed. A change is everywhere at once,
  until the server refuses it. So whatever must never be seen needs a `check`, too: the menu would have an account without
  a name. `refused` has the words for a "no" that is an answer and no error, and `its.wrong` those that belong to no field.
- **The drawing has a text for that,** below the field: `text("What are you called?").for("Name").onlyIn("wrong")`. Code
  says nothing about it, only `wrong` at the field, and that's in what `editsOf` gives.
- **What `editsOf` gives stands in the state of the page.** `follow` puts the newest one there at once, and with each
  change. While one develops, other code would go on with the old one otherwise.
- **"Saved" is a promise about the whole page.** So where a page has two of them, it only says so when nothing is left in
  either (`standsOf` in `inputs-screen.ts`).
- **Whoever asks for a row that isn't there hears "forbidden",** because it's nobody's. So `open` makes it, and only then
  the page holds it (`watchMine`).
- **An agent changes it as well, and the page has that at once.** Only what the MCP server over stdio writes comes with the
  page's next read: that is a process of its own, and no page listens to it.
- **The next input needs no migration.** The table has a column for each one that is planned. So it's a box, a line, and a
  word in both tests (`inputs.int.test.ts` and `inputs-here.spec.ts`).

## The home page

`home-*.ts` in `src/pages/`, at `/`.

- **It stands free:** nothing of the frame is around it, also for somebody who is signed in. Its own bar (`home-bar.ts`) lies
  over the page and has what is in the menu of all others. On a phone, that same menu opens at the same button.
- **What stands beside something else in the bar has the letters of all looks,** so the app's name there is `named`. As a
  `title`, it would be wider in Book, and all pages beside it would move.
- **The first screen is as high as 76 % of the window,** and 480 pixels at least. quickdraw-ui can't say that yet. So a box that
  nobody sees is that high (`So high`), and its look comes from `lookIn(high)`. The window's height is in what all pages share,
  because a page may only choose its look by that. Until the script comes, `pages.css` says the same.
- **What code draws there is in `home-sketches.ts`:** the tree, and a little light that goes with the mouse. The light has its
  color in a look (`atMouse`), and a look without one has none. It only lies on the page once somebody moves a mouse, so a
  phone never has it. `home-here.spec.ts` looks whether one can read all words in it.
- **The tree is in `src/tree/`,** and nothing else needs that folder. An app with a sign of its own changes one line at the top
  of `home-sketches.ts`. Then the folder and `tree-here.spec.ts` can go.
  - `figure.ts` has its shape and `leaves.ts` its leaves, both only in numbers. `tree.ts` says when it moves.
  - It knows no color: `tree` in each look has all of them (`TreeColors` in `look.ts`). The bones have none, so there it's a
    drawing in thin lines.
  - There are two of it. The plain one (`plain.ts`) is in the HTML, on paper, and where there's no graphics card. The real one
  (`body.ts`, `crown.ts`) comes once the engine draws, and no other page asks for it.
  <!-- ── quickdraw-game:start ── -->
- **The snakes of the game are in `src/snakes/`,** and come once the engine draws: one sketch behind the page beside the
  mouse light, and one in `Above` over the cards and below the bar. They keep off words and buttons, make room for the
  mouse, and after eight quiet seconds the one with wings flies.
  <!-- ── quickdraw-game:end ── -->
- **It only moves while somebody sees it.** On a slow device it has 30 pictures a second. When a picture takes more than 60
  milliseconds even so, it stands still, and tries again after a pause. For whoever wants less motion, it never moves. While another look comes, it
  waits: only when both looks draw the same shapes in the same order, the one glides into the other. So each look draws all
  of them, also those that nobody sees in it.
- **Code that draws asks `engine` who draws the page right now** (`engine.ts`): quickdraw-ui, or still the browser.
- **What code draws in a first picture goes into the style sheets of each look** (`drawn.ts`), in as few letters as possible.
  quickdraw-ui would write it into the HTML, in the colors of one look, and that has to be the same in all of them. It can only
  be lines, sheets and dots in one color. Anything else stops the build.
- **A test stops the page's clock before it looks at the tree** (`stopTime` and `goOnBy` in `pages-steps.ts`). A computer without
  a graphics card draws so few pictures that the tree would stand still. And whoever compares two pictures of a page covers
  what lives on it (`cover` in `first-steps.ts`).

## Looks

`src/looks/`: Bones, Office, Quickdraw, Day and Book, in the order in which one chooses (`names.ts`).

- **A page says what each of its boxes is there for, and a look what that looks like.** There are some
  fifty such jobs (`Jobs` and `Inks` in `look.ts`): what one mostly presses, a surface, small words, what
  went wrong. A page has one list with the size and the job of each box (`chat-look.ts`). It has no
  color, and neither it nor its drawing or its screen knows which look is on. The compiler knows the addresses in there.
- **A new look is one file,** which says something about every job, and an entry in `names.ts`, `kept.ts` and
  `every.ts`. The compiler asks for all of that. Then everybody can choose it, the build writes the first
  picture of each page in it, the lab has it, and `looks.spec.ts` and `first-here.spec.ts` try it.
  Quickdraw and Day are the same glass (`glass.ts`) in another light. What stands out is a button on one
  page and a link on another. So a look says all about it below the hand, too (`StandsOut`), or the quiet
  look of a link shows through.
- **Nothing moves when somebody takes another look.** Room, gaps and sizes are the page's, and a look adds
  colors, shadows and light. It says how round a corner is at most, too. `looks.spec.ts` compares the
  place of everything on a page.
- **So letters are the same in all looks, but for a few words of ours that have a line for themselves**
  (`name`, `headline`, `title`). Book has a serif there, cut about as wide as the others. What somebody
  has called something, and the title of a narrow card, is `named`: in other letters it would take
  another number of lines. And a title in the middle has all the room beside it (`inTheMiddle`).
- **One can read all words in each look,** also below the hand and while it holds something down. There has
  to be 4.5 to 1 between a word and each pixel behind it, and `looks.spec.ts` measures that in a picture
  (`contrast.ts`). What nobody can use may be paler.
- **A look says each of its main colors once,** by quickdraw-ui's `palette`: `tone.blue`, and `tone.blue.at(25)` for a
  quarter of it, through which one sees the rest. What stands there only once may be a number. What our own code draws
  with, such as the colors of the tree, always is one: `tone.blue.day`. And the bones have no palette, because an ink only
  has numbers. `palette` is in `/flesh`, so only the file of a look imports it, and never `look.ts`, which every page loads.
- **The color around a page is in two places,** and both have to be the same. quickdraw-ui sets it on `<html>`, and for the bar
  of a phone's browser, out of `behind` in the look: a color that runs counts as the one in its middle. Before any script, the
  HTML does that, out of `around` in `names.ts`. `first-here.spec.ts` compares the bars.
- **Which look is on stands in `data-wears`** at `<html>`. `data-look` is quickdraw-ui's, for a first picture that it has
  written itself: with that, it would put each look on twice, and begin the first page twice.
- **Nobody loads a look that they don't wear** (`kept.ts`): neither its colors nor its letters, nor what of
  quickdraw-ui only that one needs. The HTML asks for all of that at once (`scripts/looks.ts`), and the
  build refuses when a page would load a look for everybody (`checkInputs` in `scripts/written.ts`).
- **Whoever has chosen none has the usual one, by day and at night** (`USUAL` in `names.ts`). Both stand in
  the HTML. Whoever chooses what they would see anyway goes with their device again (`worn.ts`).
- **The first picture has most rules once, for all looks,** and only what makes a look beside them
  (`src/pages/written.ts`). That's what keeps the HTML below 20 KB. So a look has no sizes of its own.
- **Day and night are the device's,** until somebody chooses the other one with the switch on their account
  page (`light.ts`). The bones have both sides, in each ink. Quickdraw and Day are each other's (`other`), so
  there the switch leads to the other look. Office and Book are always bright, and nobody can switch that.
  A board has the same light as the pages, and so has all that opens at it (`wearing` in `src/board/look.ts`).
- **One chooses on the home page, or in the bar of any other page.** At home all names stand at the lower edge.
  Elsewhere there's a button with the name of the look that is on, and a menu. On a phone they stand in the
  sidebar. The menu stays open, so one can try them all.
- **Another look comes as a wave from where somebody has pressed** (`pressed.ts`), once its file is there. With the
  keyboard, and for a press from before the script, that's the middle of the button. What comes by itself has no such
  place, so all of the page glides at the same time: the light of the device, and the switch for the night. quickdraw-ui
  asks for the skin with its next picture and would put it on without a place, so `wear` in `pages-page.ts` begins the
  wave right before that. From the bones and to them, the page changes at once: they have no light that could glide.
  `wave-here.spec.ts` stops the page's clock and looks at the middle of it.
- **In Quickdraw, Day and Book, what one can press on a page is a thing:** a button, or a `thing` such as a
  chat in the list. It has a side, comes toward the mouse, leans a little, and goes in when pressed. Its side
  lies below its lower edge and takes no room, so there's `APART` between two of them, in all looks.
  What stands in the bar or in the menu stays flat, and so do rows and messages: when everything rises,
  nothing does. Whoever wears a flat look loads nothing of that.
- **What scrolls cuts off the light around whatever is close to its edge,** and also what lies over a page does. So
  there's room for that (`LIGHT`), and the light around such a box is small.
- **What quickdraw-ui's types say about a look stands in `look.ts` alone.** They change with a later version.

## quickdraw-ui

- **From npm, and the same version three times:** this app, the API and the shared package name it, because
  the page of a board and the server that keeps it have to agree. Patches come with Dependabot's monthly pull
  request, in all three at once.
- **Any other version is one command:** `bun run --cwd apps/web-experimental ui:update` takes the newest one, or
  the one that stands behind it (`0.4.1`). It checks the types, runs the tests about boards, and uses every page in a
  real browser on a desk, also a board and the library. That takes some minutes. Then have a look at `/lab` yourself.
  "What to change in your app" in its [changelog](https://github.com/fitzzero/quickdraw-ui/blob/main/CHANGELOG.md) says what
  to change here. The package from npm doesn't have that file. And the types don't know everything: a page can fail to start
  although they are green, so open one before anything else.
- **Something that has no version yet** works, too: name a commit, a branch (`refs/heads/dev`) or a pull request
  (`refs/pull/10/head`). That comes from GitHub, as TypeScript, which Node refuses inside `node_modules`. The API's
  build takes it in anyway, as all that is only there for the build. And the browser tests, which run the API from
  its source, read it through a hook (`apps/browser-tests/fixtures.ts`). Before you merge, take a version again.
- **A new one goes to the server first, then to the pages.** One deploy brings both. How two versions
  get on with each other meanwhile stands below, under "Boards".
- **What comes from its `/unstable` can be different in any version,** also in a patch, and no changelog says so:
  `Copy`, with which the tests have a page, and what `again.ts`, `pins.ts` and the server's text of a board need
  besides. Then Dependabot's pull request is red, and somebody finishes it. Whatever of that gets a place in `Room`
  one day goes from here.
- **From disk:** with `QUICKDRAW_UI=../quickdraw-ui` in `.env.local`,
  `bun run dev` links that folder instead, and each change there loads the page
  by itself. Its types count too: when they are red, the folder may be
  half-finished. `bun install` brings the one from npm back, and a build takes
  nothing else. The API keeps that one, also then.

## The library

`src/lab/`, at `/lab`: every part and every page of this app in all its states, side by
side, by quickdraw-ui's `openLab`.

- **Nobody writes a story.** All of it comes from the drawings, so a new state in a drawing is there by
  itself. A new page comes by itself, out of the table of pages. Any other drawing goes into
  `library.ts` or `boards.ts`, by the name that people look for, and a test says when one is missing.
- **It wears whatever the app can wear,** with the bones in the chosen ink, on a desk or a phone, by day or at
  night. Its long words show at once where a page has no room for them. So have a look there before you
  say that a page is done.
- **It shows no data,** only the examples of the drawings. What a page does with the server, only the
  page itself shows.
- **No other page loads any of it,** and nothing but `lab-page.ts` imports `web/lab`.

## Boards

A board is a drawing that people and agents change together. Its pages are in
`src/board/`: the list at `/board`, and one board in the whole window at `/board/<id>`. The
server is `boardService`.

- **What a box, a stroke or a hand is, only quickdraw-ui knows.** Its `openBoard`
  draws a board and does everything that a hand does there. Its `Room` puts strokes in
  order on the server, and its `Copy` does it for a page. `wrongSent` refuses what no drawing
  can have, and `Room.hold` gives back what the others may see of a hand. Code here that would
  have to know what a box is belongs over there. The contract only says who may do what, and how
  long a message can be.
- **Our title, "Share" and "Agents" stand in the upper corners of the board**
  (`corners.ts`), beside its own things. The board takes both elements into its shadow root.
  There, buttons and links look like its own, `board.css` can't reach them, and `find`
  doesn't see them. So their style is in `board.html` beside them, by ids and not by classes,
  because the board has classes of its own in the same place. With more people there's less
  room, so the words go first, and then "Agents". The editor of whatever is selected stands
  below them. The lower corners are the board's own, with its menu and the die that turns it.
- **What this page has besides is ordinary HTML:** a few words and a way back where there's no
  board, and the cards: of those who knock, and one that says when the server has no room for more.
  Those lie over no thread, no question at the corner, and no button of an open dialog.
- **A board and all that opens at it have the ink** that somebody has chosen there, on this device
  (`src/ink.ts`). Only its name is kept. They take every color from it, also in their style sheet (`dye`), and
  have none of their own. On all other pages it's the ink of the bones, and the list of boards wears the look
  of those.
- **`BoardWire` is a page's line to a board** (`packages/shared/src/board-wire.ts`).
  On every new connection it enters first, with `enter({ id, page })`, then it follows
  `strokes` and `hands`, and only then the line is up. By `enter` the server knows whose
  hand it is, whether it may draw, and what is free again when the socket goes. It also
  looks whether another server has drawn on the board. The API's tests have pages with
  the same line, so it isn't in the app, and has an entry of its own
  (`@project/shared/board-wire`): no server needs the client that it brings along.
- **quickdraw-ui sends one stroke at a time.** One without an answer goes again with the
  same `id`, also on another connection and after a restart, and is drawn once.
- **A page that has missed a stroke follows anew,** and then the whole board comes once more
  (`BoardWire.follow`). It stays at the board meanwhile, so the others see nothing of that.
- **`FORBIDDEN`, `NOT_FOUND` and `VALIDATION` are final:** the board takes the stroke
  back and says why. After any other error it keeps it. `CONFLICT` says that the page has
  to enter first, or once more, or that a newer server has the board.
- **What is too long for its connection a page doesn't send** (`tooLong` in the contract). It would
  break off, come back and send the same again, for ever. An undo can have almost 1 MB, because all
  that is gone comes back with it.
- **Somebody's new level** comes to all of their pages as the event `level`, once it's
  stored. Whoever may not see the board any more hears that by the end of its streams.
- **Who may come is the sharing kit's** (`shares.ts` on the server and on the page), also by
  name. Names are compared without their capital letters, because a phone writes them its
  own way. Nobody is found by an email address: anybody can make a board, and so they
  could find out who has an account. Sharing only adds people, and `setLevel` changes them.
- **Whoever is on somebody else's board can leave it** (`leave`), and its owner can only
  delete it. Whoever is at a board while it's deleted hears that right after its streams have
  ended. So a page that has been there asks the server once more before it says that the
  board isn't shared any more.
- **A closed door says the same everywhere** (`door.ts`): that the board isn't shared, or
  that there's none. It opens by itself with the event `level`. After every new connection
  it asks once, because it may have missed that, and knocks again if it had.
- **Whoever knocks is kept by the board's id alone,** in the server's memory (`doors.ts`),
  and nothing looks whether there is such a board. So the answer and its time are the same
  for every address, without anybody taking care of it. And each person at a door has an
  app room of their own, because quickdraw tells whoever joins a room who else is in it:
  strangers would learn of each other.
- **Once the session has ended, nothing of a board stays on the page,** not even hidden:
  not the drawing, not its title in the browser's tab, no panel. When another person has
  signed in meanwhile, the page loads anew, or what the first one drew without a connection
  would go out under the other one's name.
- **What opens at the corner of a board** ("Share", "Agents") is a page of our own engine
  over it (`panel.ts`), with the four parts of such a page.
- **Whoever keeps the server busy waits** (`turns.ts`), ten times as long as their last stroke took,
  or the opening of a large board. A hand never notices.
- **`strokes` begins with the whole board** and goes on with every stroke. The
  whole board can also come again in the middle. Or `isNewer` comes in its place (below). `hands`
  begins with everybody who is there. A hand with nothing in it has gone.
- **Whoever may only look** is seen where they point, and from which side they look at the board, so others can follow
  them. They hold nothing, so they can't keep others from drawing.
- **An open board lives in memory** (`open-board.ts`, and its drawing in `drawing.ts`), and its row follows. So
  nothing else writes a board's `drawing`, `beside` and `n`, and no second
  process has boards: the MCP server doesn't serve them. `boardService` opens
  them in its `onStart` (`createBoards`), and closes them before anybody is disconnected.
  From then on it takes no stroke, so everything that was answered is stored.
- **How large a board gets, and how long a stroke may take, the `Room` says,** and it takes one that
  makes a full board smaller. It counts boxes and letters. What a board costs the server besides,
  `size.ts` counts here: how long the row gets, and how much memory the open board takes. Both are asked
  before a stroke is done, so it says what a stroke adds at most (`growthOf`). A small one only needs room beside
  what stands on the board, because it takes the place of an old one.
- **What an open board takes in memory** says `weight.ts`: what its `Room` knows of itself, and what that leaves
  out, such as long addresses, what a box says about itself, and where a stroke has put pages. `weight.test.ts`
  compares it with the real heap. Look into both first when a later quickdraw-ui has something new that a stroke
  can bring, or when the image gets another Node. The numbers are those of Node 24, and a pod can have another one.
- **All open boards have a third of the server's heap together** (`space.ts`), and each counts for a quarter
  of a megabyte at least, so whoever is at a small one can always draw there. When it's in use, those close
  that nobody is at, the one first that has rested longest (`open-boards.ts`). After that, whoever wants one
  more waits. Somebody with more than a quarter waits sooner, once only a quarter is left, also with their
  strokes, and any two together leave an eighth. A page that comes back says so (`at` in `enter`), and gets in
  up to a quarter beyond all of it. What only takes something away goes on for longer. But a page sends one
  stroke after the other, so while one waits there, somebody can only make room from another tab.
  `DEPLOYMENT.md` says how many boards that is.
- **Nothing that somebody has drawn may depend on that.** Three rules, and `board-space`, `board-full` and
  `board-size` in the API's tests watch over them:
  - A board with somebody at it never closes and never begins anew. That's also a page whose line has broken
    within the last ten minutes, an agent that waits, and somebody for whom it was opened just now
    (`OpenBoard.isFree`). Nor does one close that isn't stored.
  - Old strokes are the room's matter alone. An open board gets a new `Room` only after another server has
    written it (`catchUp`). Otherwise, a page that was away could lose what it hasn't sent.
  - Whoever waits makes no work for others. The database says what a board would take before anybody
    reads it (`weightOfRow`), and when it takes more, that's known the next time (`weigh`). Each person opens one
    after the other, and nothing is sent to anybody else.
- **That there's no room is no error for a page** (`isNoRoom`). It stays at the board, keeps the stroke and
  sends it again after 5 seconds, then after 10, 20 and 30. Meanwhile it hears the others and says why it
  waits (`onWaits`). When only too much of the same person's waits already (`isOnlyYours`), it doesn't say
  anything, since that goes out by itself. A server only knows the last 400 strokes, so when the others have drawn hundreds by then,
  the page makes its own anew (`OLD`). And the board remembers which strokes have taken away a lot, and what each
  page wants to take back (`large` and `wanted` in `drawing.ts`). So an undo is still one after that, also when it
  comes for the first time then. A page whose board isn't open yet asks for that in the same way. When one that
  comes back has to wait even so, or gets in and its strokes wait, it can lose what it hasn't sent: once others have
  drawn more than 400 strokes at the older server meanwhile (`DEPLOYMENT.md`).
- **A page that closes says so,** with a hand that has nothing in it (`BoardWire.close`, at `pagehide`).
  Without that, the server waits ten minutes for it to come back. It waits ten seconds all the same, because
  whoever loads a page again closes it first.
- **A row has all of `room.start()`,** and `readBoard` gives all of it back (`database.ts`). Without
  `words`, quickdraw-ui takes the board for an older one, and a box with an arrow in its name is gone.
  What it couldn't read of a row stays there as `original`, and the log says so once.
- **A stroke that comes again is known among the last 400,** also after a restart, since a row has
  their ids, and whose they were (`drawnIn` in `database.ts`). A page and an id are one stroke.
- **Two servers can have a board open, during a deploy.** Whoever finds the row
  written by the other one takes it, and does its own strokes again on it
  (`again.ts`). What can't be done again is in the log. And nobody comes to a board before the server has looked
  at its row (`look`), also when somebody else has just opened it. Otherwise a page could know more than the
  board, and drop what it hasn't sent.
- **A newer one can have written it with words that this one can't read** (`isNewer`). Then this server
  lets go of the board (`OpenBoard.letGo`), whether it's just opening it, looks at the row or wants to
  write it: it never writes that row again, nor anything about its threads. It takes no stroke, no undo
  and no word there, and refuses each with an error. After an answer without a number, a page would
  throw its stroke away. The pages stay, read that a newer version has drawn the board, and keep what
  they haven't sent for the newer server. An agent is told to call again in a minute. What was drawn here
  and isn't stored yet is lost, at most five seconds of it, and the log has its ids. A page that has heard
  one of these strokes then also throws away all that waits on it: for quickdraw-ui, that board went back.
- **After a rest, a server looks at the row before it takes a stroke** (`lookAfterRest`). Nobody else tells it
  that another one has drawn, and it would only find out as it stores, when all that it has taken is lost.
  As long as something isn't stored, it has looked less than five seconds ago. All who draw in the same
  moment wait for one look, so they keep their order.
- **An agent has no connection that stays** (`agents.ts`). It calls `read`, `change`,
  `undo`, `point`, `speak`, `ask`, `answer` and `wait` over HTTP, with a key for boards
  (`auth.md`), and only agents may. The others see it for a minute after each call, and one
  person has five of them at a board at most.
- **Each call says which drawing the agent knows** (`at`), and each answer tells what
  the others have done since. Its lines and addresses are read on the drawing as it was
  then. The server keeps none of that, so an answer that gets lost loses nothing. The
  MCP server's tools (`apps/api/src/board-tools.ts`) remember it, and bring the pages
  about the language with the first answer.
- **`at` is a mark that only the server reads:** a stroke with the run of the server that
  it's from, and up to when the agent has heard what was said. After a crash a board can
  lack its last strokes, and then others get their numbers. An agent that knew the lost
  ones is told to read the board again.
- **`wait` answers when it's an agent's turn** (`listeners.ts`): a person has drawn
  something, and everybody has rested for 2.5 seconds. A hand that draws, carries or types
  isn't resting, until it hasn't moved for 30. But a word for this agent ends its wait at
  once, because whoever presses Enter is done. Agents don't wake each other. While one
  waits, nothing asks the database and nothing ticks. As long as it has only looked at a
  board it doesn't wait there: it's its turn, and people wait for it.
- **"Try" belongs to the board alone:** it lays the page over everything, our corners too, and
  adds one entry to the browser's history, so nothing here may take that away from it. Only
  its files are our matter: they come right after the board (`prepareToTry`), because a page
  stays open for days, and after a deploy they have other names.
- **Which state of a box somebody looks at is their own view,** such as an empty list. The
  server never hears of it, and an agent reads all of them in the text (`only in empty`).
  Which one people see at first, only quickdraw-ui says, and it tells the agents, too
  (`BOARD_PAGE`). A second rule about that here would soon be a wrong one.
- **A page says when its hand lets go,** with the next hand or with a stroke.
  Otherwise the agents wait half a minute longer.
- **What stands at the end of another answer, `wait` tells again,** because an agent
  that is busy drawing passes over it. So the tools have two numbers for each board:
  what the agent has seen, and what it has heard.
- **People and agents talk in threads beside the drawing** (`talk.ts`), never in it, so
  undo takes nothing back that somebody has said. A word is stored before it's answered. The
  open board has the threads in its memory too, and `matters.ts` has their rows. A page gets
  all threads by one stream, each with its newest word, and the words before that by a query
  (`BoardWire.talk`).
- **Each thread is the matter of one agent** (`helper.ts`), or two would draw the same. It's
  the one that has drawn at its boxes last, or else the one that has waited longest. When it
  goes, somebody else gets the thread with the next word, or at once if it hasn't heard the
  last one. That one also goes on to an agent that waits after five seconds, since nobody can
  see whether the first one still draws. With no agent there, a word waits for whoever comes.
- **An agent hears a word once** (`told.ts`), in front of its next answer, whichever that is.
  Its mark says what it has heard, so a word whose answer got lost is told again. What it
  says first after that stands in the same thread, whatever title it gives. Once it has drawn,
  only nearly the same title does that, or the address of a box that the thread is about, since a
  finding of its own has a thread of its own.
- **As long as a person is there, whatever an agent does ends with "wait again".** Without
  that, a small model left after its first answer, and nobody heard the next word.
- **A deploy takes a few seconds, and nobody has to do anything about it.** A word that
  somebody writes then goes out as soon as the line is back, and an agent's `read` and `wait`
  ask again. After half a minute, the page says that the word hasn't arrived. A stroke of an
  agent never goes twice by itself, because the first one may have arrived.
- **A thread points at boxes with numbers that never change** (`pins.ts`). The server counts
  them, and quickdraw-ui follows a pin's box through every stroke (`Room.follow`). A pin whose
  box is deleted has no address, until somebody takes that back. An agent writes `[Home.Menu]` where people read
  `[1]`.
- **An agent's question is a word with `asks`,** and the next word of a person in that thread
  is the answer. An agent has one open there at a time. When its person answers in the chat,
  it brings that to the board (`answer`), in their words.
- **An agent always hears whose words it reads,** by a mark that only the server writes, and above
  each answer what a board is for (`whose.ts`). So a name goes to an agent by `named` (`told.ts`), which
  also says who its own person is and who may only look. What somebody wrote goes by `quoted`, a line of
  the drawing by `unmarked`, and an address by `addressIn`.
- **"Not to be seen yet:" is no "no".** quickdraw-ui also says something about lines that it has taken (`isHint`), such as
  a part in a state that nobody has drawn. An agent hears that apart from "Not done:", or it would write the line again.
- **`fits.ts` tells an agent what it can't see:** what sticks out, and words that
  don't fit. quickdraw-ui does the layout, with the widths of one font. It looks at a page as
  one sees it at first, and then at each other state of each box. And `states.ts` says when the
  rows are still there in a list that is empty.
- **An agent says in words where pages stand, never in pixels** (`rows.ts`), and
  quickdraw-ui knows the words. One `change` can draw pages and line them up: both are one
  stroke, and one undo takes back both. The places are those on the board as it lies now,
  but a page has the name under which the agent has seen it.
- **The server writes who has said something,** in a thread and in a remark (`by`), so no page
  can use somebody else's name. Only `answer` names another one: "Ada, in the chat".
- **Where something lies is no news to an agent.** A page or a sentence that is only moved
  wakes nobody, and no answer tells it. `read` says how the pages lie in rows.
- **`board-page.ts` in the API's tests is a whole page without a picture,**
  `board-agent.ts` an agent without a model, and `other-server.ts` another server beside this one,
  also a newer one. It stores as every server does: only over what it knows.
  In the browser tests, that's `boards.agentOf(id)` and `boards.newerDraws(board, …)`.
  A test in which somebody waits because they keep the server busy
  takes their turn with `takeATurn` (`board-turn.ts`). After real strokes the wait
  depends on the machine. An agent's own turn has a test with a clock that it moves
  (`board-wait.int.test.ts`).
