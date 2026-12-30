// Each part by its name: with `export *`, a page could get all of the standard app's words
export { Errors, LoginPage, Sidebar } from "../../../web/src/messages/en.json";
/** The home page's words come only as a type. The build writes them into the code (scripts/standard.ts, `landing`). */
export type Landing = (typeof import("../../../web/src/messages/en.json"))["Landing"];
