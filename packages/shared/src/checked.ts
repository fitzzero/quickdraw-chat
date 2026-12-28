// The game's contract with its schemas, in a browser, too. What `@project/shared` gives a page has none
// (tsup.config.ts). But whoever hosts a party is the server of that game, and has to check whatever the
// others send. So that page loads this once it begins to host, with `import()`, and no other page does.

export { gameContract } from "./contracts/game.js";
